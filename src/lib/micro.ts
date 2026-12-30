// Ao vivo: os pequenos gestos dentro de cada tela (toques, rolagem, campos, erros, troca de aplicativo).
// Cada gesto vira um código fixo desta lista. O texto do botão, o que foi escrito e o que foi escolhido nunca saem daqui.
import { onScreen, sendMicro } from "@/lib/visit";

/** Só nas telas em que a cliente procura e pede. */
const WATCHED = /^\/($|pedir\/?$|faxina-express\/?$|faxina\/[^/]+\/?$|servico\/[^/]+\/?$)/;

/** Nome do botão → código. A primeira regra que servir vale. */
const TAPS: [RegExp, string][] = [
  [/^(mais|menos) quarto/i, "quartos"],
  [/^(mais|menos) banheiro/i, "banheiros"],
  [/^ver o perfil/i, "ver_perfil"],
  [/^você quis dizer/i, "corrigiu_email"],
  [/^pedir preço para todas/i, "pedir_todas"],
  [/^pedir para |^pedir$/i, "pedir_para"],
  [/^pedir de novo/i, "pedir_de_novo"],
  [/^prefiro comparar/i, "comparar_precos"],
  [/^pedir (os preços|o valor)/i, "pedir_precos"],
  [/^chamar as diaristas/i, "chamar"],
  [/^fechar (com|por)/i, "fechar_com"],
  [/^pagar .*pix/i, "pagar_pix"],
  [/^pagar .*cartão/i, "pagar_cartao"],
  [/^avisar/i, "avisar"],
  [/^continuar esperando/i, "esperar"],
  [/^fazer um pedido normal/i, "pedido_normal"],
  [/^escolher (o|outro) dia|^escolha o dia/i, "escolher_dia"],
  [/, às \d/i, "confirmar_dia"],
  [/^quero resolver já|faxina express/i, "ir_express"],
  [/^quero comparar/i, "comparar"],
  [/^mudar|^corrigir/i, "mudar"],
  [/^cancelar/i, "cancelar"],
  [/^voltar/i, "voltar"],
  [/^hoje$/i, "dia_hoje"],
  [/^amanhã$/i, "dia_amanha"],
  [/^(segunda|terça|quarta|quinta|sexta|sábado|domingo)/i, "dia_outro"],
  [/^\d{1,2}(h|:)/i, "horario"],
  [/^menor preço/i, "menor_preco"],
  [/^ver mais/i, "ver_mais"],
  [/^sem número|^✓ sem número/i, "sem_numero"],
  [/^entrar|^já tenho conta|^meus pedidos/i, "entrar"],
  [/^sou diarista|^quero receber pedidos/i, "sou_diarista"],
  [/^privacidade|^termos/i, "termos"],
  [/^lustrei/i, "logo"],
];

function tapCode(node: Element): string {
  if (node.tagName === "SUMMARY") return "duvida";
  const href = node.getAttribute("href") ?? "";
  if (/wa\.me|whatsapp/i.test(href)) return "whatsapp";
  if (node.getAttribute("role") === "option") return "bairro_lista";
  if (node.closest('[role="group"][aria-label="Tipo de faxina"]')) return "tipo_faxina";
  if (/^(radio|checkbox)$/.test(node.getAttribute("role") ?? "")) return "resposta";
  const name = (node.getAttribute("aria-label") ?? node.textContent ?? "").replace(/\s+/g, " ").trim();
  const rule = TAPS.find(([pattern]) => pattern.test(name));
  if (rule) return rule[1];
  if (href.startsWith("/pedir")) return "servico";
  if (node.hasAttribute("aria-pressed")) return "resposta";
  return node.tagName === "A" ? "outro_link" : "outro_botao";
}

type Input = HTMLInputElement | HTMLTextAreaElement;
const isField = (node: unknown): node is Input => (node instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|file)$/.test(node.type)) || node instanceof HTMLTextAreaElement;

const AUTO: Record<string, string> = { name: "nome", tel: "whatsapp", email: "email", "address-line1": "endereco", "street-address": "endereco", "address-line2": "complemento", "postal-code": "cep" };
const LABELS: [RegExp, string][] = [
  [/bairro/i, "bairro"],
  [/cidade/i, "cidade"],
  [/número/i, "numero"],
  [/complemento|apto/i, "complemento"],
  [/whatsapp|celular|telefone/i, "whatsapp"],
  [/e-mail/i, "email"],
  [/nome/i, "nome"],
  [/rua|endereço/i, "endereco"],
  [/recado|contar|observa/i, "recado"],
];

/** Que campo é este, pelo nome dele na tela. */
function fieldCode(field: Element): string {
  const auto = AUTO[field.getAttribute("autocomplete") ?? ""];
  if (auto) return auto;
  const label = [...((field as Input).labels ?? [])].map((item) => item.querySelector("span")?.textContent ?? item.textContent).join(" ") || field.getAttribute("aria-label") || "";
  return LABELS.find(([pattern]) => pattern.test(label))?.[1] ?? "outro";
}

function finished(code: string, value: string): boolean {
  const text = value.trim();
  const digits = text.replace(/\D/g, "").length;
  if (code === "whatsapp") return digits >= 10;
  if (code === "email") return /^\S+@\S+\.\S{2,}$/.test(text);
  if (code === "cep") return digits === 8;
  if (code === "numero") return text.length > 0;
  return text.length >= 2;
}

/** Os erros que apareceram na tela depois de tentar enviar: só de qual campo é cada um. */
function shownErrors(): string[] {
  const codes = new Set<string>();
  document.querySelectorAll<HTMLElement>("form .text-error, form .text-error-deep, fieldset .text-error-deep").forEach((node) => {
    if (!node.textContent?.trim() || node.offsetParent === null) return;
    let box: Element | null = node.parentElement;
    let field: Element | null = null;
    for (let up = 0; box && up < 4 && !field; up += 1) {
      field = box.querySelector("input, textarea");
      box = box.parentElement;
    }
    codes.add(field ? fieldCode(field) : "outro");
  });
  return [...codes];
}

/** Liga a escuta dos gestos. `on` diz se esta visita conta (não é a equipe nem uma versão de teste). */
export function watchMicro(on: () => boolean): () => void {
  const active = () => WATCHED.test(window.location.pathname) && on();
  const send = (code: string) => active() && sendMicro(`m:${code}`);

  const tap = (event: Event) => {
    if (!event.isTrusted || !active() || !(event.target instanceof Element)) return;
    const node = event.target.closest('a, button, summary, [role="button"], [role="option"]');
    if (!node) {
      // Tocar num texto ou desenho que não faz nada: sinal de que parecia um botão.
      if (!event.target.closest("label, input, textarea, select")) send("vazio");
      return;
    }
    send(`bt_${tapCode(node)}`);
    if (node instanceof HTMLButtonElement && node.form && node.type === "submit") window.setTimeout(() => active() && shownErrors().forEach((code) => send(`erro_${code}`)), 350);
  };
  const enter = (event: FocusEvent) => {
    if (isField(event.target)) send(`foco_${fieldCode(event.target)}`);
  };
  const leave = (event: FocusEvent) => {
    const field = event.target;
    if (!isField(field) || !active()) return;
    const code = fieldCode(field);
    if (finished(code, field.value)) sendMicro(`campo_${code}`);
    else send(`${field.value.trim() ? "metade" : "branco"}_${code}`);
  };
  const choose = (event: Event) => {
    if (event.target instanceof HTMLSelectElement) send("filtro");
  };

  // Rolagem: só o ponto mais fundo de cada tela, em três marcas.
  let screen = -1;
  let from = 0;
  let mark = 0;
  let waiting = false;
  const scroll = () => {
    if (waiting) return;
    waiting = true;
    window.setTimeout(() => {
      waiting = false;
      if (!active()) return;
      const top = window.scrollY;
      if (screen !== onScreen()) {
        screen = onScreen();
        from = top;
        mark = 0;
      }
      const page = document.documentElement.scrollHeight;
      if (Math.abs(top - from) < 80 || page < window.innerHeight * 1.15) return;
      const deep = (top + window.innerHeight) / page;
      const now = deep >= 0.95 ? 3 : deep >= 0.5 ? 2 : 1;
      if (now <= mark) return;
      mark = now;
      send(now === 3 ? "rolou_fim" : now === 2 ? "rolou_meio" : "rolou");
    }, 250);
  };
  const visible = () => send(document.visibilityState === "hidden" ? "saiu_aba" : "voltou_aba");

  // Aviso de erro que sobe na tela.
  const toasts = new MutationObserver((changes) => {
    for (const change of changes) for (const node of change.addedNodes) if (node instanceof HTMLElement && node.matches('[data-sonner-toast][data-type="error"]')) send("erro_aviso");
  });
  toasts.observe(document.body, { childList: true, subtree: true });

  document.addEventListener("click", tap, true);
  document.addEventListener("focusin", enter);
  document.addEventListener("focusout", leave);
  document.addEventListener("change", choose);
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("scroll", scroll, { passive: true });
  return () => {
    toasts.disconnect();
    document.removeEventListener("click", tap, true);
    document.removeEventListener("focusin", enter);
    document.removeEventListener("focusout", leave);
    document.removeEventListener("change", choose);
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("scroll", scroll);
  };
}
