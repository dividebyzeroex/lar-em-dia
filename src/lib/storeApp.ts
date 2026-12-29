// O app da loja (Google Play) abre este mesmo site. A regra da loja não deixa cobrar plano ou taxa
// por fora dentro do app: aqui a gente descobre se está dentro dele para esconder preço e pagamento.
//
// O app divide a memória com o navegador do celular. Por isso a marca de cada abertura fica só
// na sessão, e a marca guardada no aparelho só vale em tela cheia (quando um aviso abre o app).
const SESSION = "lustrei-app-loja";
const LAST = "lustrei-app-loja-visto";
const ORIGIN = "android-app://br.com.lustrei.app";
const DAYS = 60;

function detect(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const url = new URL(window.location.href);
    const launched = url.searchParams.get("app") === "loja";
    if (launched) {
      // Sai do endereço para um link copiado daqui não levar a marca para outro aparelho.
      url.searchParams.delete("app");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    if (launched || document.referrer.startsWith(ORIGIN) || window.sessionStorage.getItem(SESSION) === "1") {
      window.sessionStorage.setItem(SESSION, "1");
      window.localStorage.setItem(LAST, String(Date.now()));
      return true;
    }
    const last = Number(window.localStorage.getItem(LAST) ?? 0);
    return Date.now() - last < DAYS * 24 * 3600 * 1000 && window.matchMedia("(display-mode: standalone)").matches;
  } catch {
    return false;
  }
}

/** Dentro do app baixado na loja: sem preço de plano, sem taxa e sem botão de pagar. */
export const inStoreApp: boolean = detect();

/** Áreas que cobram ou divulgam cobrança e não entram no app da loja. */
const OUTSIDE = ["/negocios", "/temporada", "/meu-negocio", "/empresas", "/parceiro", "/guia"];
export const outsideStoreApp = (path: string): boolean => inStoreApp && OUTSIDE.some((item) => path === item || path.startsWith(`${item}/`));

/** A situação do plano sem mandar pagar. */
export const planLabel = (label: string): string => (inStoreApp && label.includes("Pague") ? "Pedidos novos pausados. A agenda continua grátis." : label);
