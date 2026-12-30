// Conta quantas pessoas chegam a cada passo do pedido e por qual caminho. Aqui fica só o total do dia: nada diz quem é a pessoa.
// O caminho de cada visita, para a tela Ao vivo do painel, vai por visit.ts.
import { isDemoMarket } from "@/lib/market";
import { isPreviewHost } from "@/lib/host";
import { landingOrigin } from "@/lib/origin";
import { supabase } from "@/lib/supabase";
import { watchMicro } from "@/lib/micro";
import { sendVisit } from "@/lib/visit";

const KEY = "lustrei-passos";
const PATH_KEY = "lustrei-caminho";
const TEAM_COOKIE = "lustrei_equipe";

/** Passos que entram no diagrama da jornada. As perguntas do pedido ficam só na contagem simples. */
const JOURNEY = new Set(["inicial", "pagina", "area_diarista", "area_empresa", "area_conta", "tipo", "detalhes", "quando", "dados", "enviado", "express_abriu", "express_contato", "express_chamou", "express_aceitou", "express_fechou"]);

/** Quem abre o painel neste navegador é da equipe: as visitas dela ao site não entram na conta. */
export function markTeamDevice(): void {
  const host = window.location.hostname;
  const domain = host === "lustrei.com.br" || host.endsWith(".lustrei.com.br") ? "; domain=lustrei.com.br" : "";
  document.cookie = `${TEAM_COOKIE}=1${domain}; path=/; max-age=31536000; samesite=lax; secure`;
}

const isTeam = (): boolean => document.cookie.split("; ").includes(`${TEAM_COOKIE}=1`);

// Robôs que se identificam não contam. O "u" fica de fora por causa dos celulares da marca Cubot.
const isRobot = (): boolean => navigator.webdriver === true || /(^|[^u])bot|crawl|spider|headless|lighthouse|inspectiontool/i.test(navigator.userAgent);

// Versão de teste não conta: quem abre é a equipe conferindo.
const counts = (): boolean => Boolean(supabase) && !isDemoMarket() && !isTeam() && !isPreviewHost && !isRobot();

/** Cada passo conta uma vez por visita. Se a conta falhar, o pedido segue normal. */
export function countStep(step: string): void {
  if (!supabase || !counts()) return;
  // Ao vivo, voltar para uma tela também aparece.
  sendVisit(step);
  let path = "";
  try {
    const seen = (window.sessionStorage.getItem(KEY) ?? "").split(",");
    if (seen.includes(step)) return;
    window.sessionStorage.setItem(KEY, [...seen, step].filter(Boolean).join(","));
    if (JOURNEY.has(step)) {
      path = `${window.sessionStorage.getItem(PATH_KEY) ?? landingOrigin()}>${step}`;
      window.sessionStorage.setItem(PATH_KEY, path);
    }
  } catch {
    return; // Sem armazenamento não dá para saber se já contou.
  }
  const quiet = () => undefined;
  void supabase.rpc("count_step", { p_step: step }).then(quiet, quiet);
  if (path) void supabase.rpc("count_journey", { p_path: path }).then(quiet, quiet);
}

/** Páginas que contam só por terem sido abertas. A inicial, o pedido e a express contam nas próprias telas. */
const PAGES: [RegExp, string][] = [
  [/^\/(faxina|servico)\/[^/]+\/?$/, "pagina"],
  // Quem já é diarista e entra na agenda também conta, para não parecer cliente perdida.
  [/^\/(sou-diarista|agenda-gratis|comecar|diarista(\/.*)?)\/?$/, "area_diarista"],
  [/^\/(negocios|temporada|empresas|meu-negocio|parceiro)\/?$/, "area_empresa"],
  [/^\/entrar\/?$/, "area_conta"],
];

export function countPage(pathname: string): void {
  const page = PAGES.find(([pattern]) => pattern.test(pathname));
  if (page) countStep(page[1]);
  else if (/^\/pedido\/[^/]+\/?$/.test(pathname) && counts()) sendVisit("pedido_aberto");
}

/** Uma tela que só interessa ao vivo: não entra na contagem do dia. */
export function liveStep(step: string): void {
  if (counts()) sendVisit(step);
}

/** Ao vivo: toques, rolagem, campos e erros. Devolve como desligar. */
export const watchGestures = (): (() => void) => watchMicro(counts);
