// Painel: o que cada gesto quer dizer, em palavras, e como eles se juntam dentro de uma tela.
export interface VisitStep {
  s: string;
  at: string;
}
export interface Note {
  /** Quando aconteceu, em milissegundos desde que a tela abriu. */
  after: number;
  text: string;
  tone: "normal" | "erro" | "parada";
}

const FIELD: Record<string, string> = { nome: "o nome", whatsapp: "o WhatsApp", email: "o e-mail", endereco: "a rua", cep: "o CEP", bairro: "o bairro", cidade: "a cidade", numero: "o número", complemento: "o complemento", recado: "o recado", outro: "um campo" };
const fieldOf = (id: string) => FIELD[id] ?? "um campo";
export const fieldLabel = (step: string) => `Preencheu ${fieldOf(step.slice(6))}`;

const button = (name: string) => `Tocou em “${name}”`;
const TAP: Record<string, string> = {
  quartos: "Mudou os quartos",
  banheiros: "Mudou os banheiros",
  tipo_faxina: "Mudou o tipo de faxina",
  resposta: "Marcou uma opção",
  bairro_lista: "Escolheu o bairro na lista",
  ver_perfil: "Abriu o perfil de uma diarista",
  pedir_para: "Pediu para uma diarista",
  fechar_com: "Tocou para fechar com a diarista",
  servico: "Tocou em um serviço da lista",
  dia_hoje: "Escolheu hoje",
  dia_amanha: "Escolheu amanhã",
  dia_outro: "Escolheu outro dia",
  horario: "Escolheu o horário",
  duvida: "Abriu uma dúvida",
  whatsapp: "Tocou no WhatsApp",
  corrigiu_email: "Aceitou a correção do e-mail",
  termos: "Abriu termos ou privacidade",
  logo: "Tocou no nome Lustrei",
  sem_numero: button("Sem número"),
  confirmar_dia: "Confirmou o dia",
  chamar: button("Chamar as diaristas"),
  pedir_precos: button("Pedir os preços"),
  pedir_todas: button("Pedir para todas"),
  pedir_de_novo: button("Pedir de novo"),
  comparar_precos: button("Prefiro comparar"),
  pagar_pix: button("Pagar no Pix"),
  pagar_cartao: button("Pagar no cartão"),
  avisar: button("Avisar"),
  esperar: button("Continuar esperando"),
  pedido_normal: button("Pedido normal"),
  escolher_dia: button("Escolher o dia"),
  ir_express: button("Express"),
  comparar: button("Quero comparar"),
  mudar: button("Mudar"),
  cancelar: button("Cancelar"),
  voltar: button("Voltar"),
  menor_preco: button("Menor preço"),
  ver_mais: button("Ver mais"),
  entrar: button("Entrar"),
  sou_diarista: button("Sou diarista"),
  outro_link: "Tocou em outro link",
  outro_botao: "Tocou em outro botão",
};
const SCROLL: Record<string, string> = { "m:rolou": "Começou a rolar", "m:rolou_meio": "Rolou até o meio", "m:rolou_fim": "Rolou até o fim" };

export const isGesture = (step: string): boolean => step.startsWith("m:") || step.startsWith("campo_") || step.startsWith("pergunta_");

export function stayText(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min${seconds % 60 && minutes < 5 ? ` ${seconds % 60} s` : ""}` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const STILL_MS = 30_000;

/** Os gestos de uma tela viram poucas linhas: repetidos somam, idas e vindas viram um tempo, e as pausas longas aparecem. */
export function readGestures(items: { s: string; at: number }[], start: number, end: number, open: boolean): { notes: Note[]; away: number; gone: boolean } {
  const raw: (Note & { key: string; n: number })[] = [];
  let away = 0;
  let left: number | null = null;
  let moved = start;
  let empty = 0;
  const add = (key: string, at: number, text: string, tone: Note["tone"] = "normal") => {
    const previous = raw.at(-1);
    if (previous?.key === key) previous.n += 1;
    else raw.push({ key, n: 1, after: Math.max(0, at - start), text, tone });
  };
  const still = (until: number) => {
    if (left === null && until - moved >= STILL_MS) add(`parada${moved}`, moved, `Ficou ${stayText(until - moved)} sem mexer`, "parada");
  };
  items.forEach(({ s, at }, index) => {
    if (s === "m:voltou_aba") {
      if (left !== null) {
        away += Math.max(0, at - left);
        add(`fora${left}`, left, `Saiu da página por ${stayText(at - left)}`, "parada");
      }
      left = null;
      moved = at;
      return;
    }
    still(at);
    moved = at;
    if (s === "m:saiu_aba") return void (left = at);
    if (s === "m:vazio") return void (empty += 1);
    const [kind = "", ...rest] = s.replace(/^m:/, "").split("_");
    const what = rest.join("_");
    if (s in SCROLL) {
      // Do começo ao fim numa rolagem só: vale a marca mais funda.
      const previous = raw.at(-1);
      if (previous?.key === "rolou") previous.text = SCROLL[s]!;
      else add("rolou", at, SCROLL[s]!);
    } else if (kind === "bt") add(s, at, TAP[what] ?? "Tocou em outro botão");
    else if (kind === "campo") add(s, at, fieldLabel(s));
    else if (kind === "metade") add(s, at, `Deixou ${fieldOf(what)} pela metade`, "erro");
    else if (kind === "branco") add(s, at, `Tocou e deixou ${fieldOf(what)} em branco`);
    else if (s === "m:erro_aviso") add(s, at, "Apareceu um aviso de erro", "erro");
    else if (kind === "erro") add(s, at, what === "outro" ? "Erro em um campo" : `Erro: conferir ${fieldOf(what)}`, "erro");
    else if (s === "m:filtro") add(s, at, "Mudou o filtro das diaristas");
    else if (kind === "pergunta") add("pergunta", at, "Respondeu uma pergunta");
    // Entrar no campo só interessa se ela ainda está nele.
    else if (kind === "foco" && !items.slice(index + 1).some((next) => /^(campo|m:metade|m:branco)_/.test(next.s) && next.s.endsWith(`_${what}`))) add(s, at, `Entrou no campo ${fieldOf(what).replace(/^(o|a|um) /, "")}`);
  });
  const gone = left !== null;
  if (left !== null) {
    // Mudou de tela sem avisar que voltou: o tempo fora vai até ali.
    if (!open) away += Math.max(0, end - left);
    add("saiu", left, "Saiu da página", "parada");
  } else still(end);
  if (empty >= 3) raw.push({ key: "vazio", n: 1, after: -1, text: `Tocou ${empty} vezes fora dos botões`, tone: "parada" });
  return { notes: raw.map(({ after, text, tone, n }) => ({ after, tone, text: n > 1 ? `${text} (${n} vezes)` : text })), away, gone };
}
