// O painel mora em admin.lustrei.com.br: outro endereço, outro app no celular, outro login.
// É o mesmo site publicado; aqui fica quem abre o quê em cada endereço.
const SITE = "https://lustrei.com.br";
const ADMIN = "https://admin.lustrei.com.br";

const host = typeof window === "undefined" ? "" : window.location.hostname;
export const isAdminHost: boolean = host.startsWith("admin.");
const isPublicHost = host === "lustrei.com.br" || host === "www.lustrei.com.br";

/** Endereço do site para links que vão para clientes e diaristas. No painel nunca é o endereço do painel. */
export const publicOrigin = (): string => (typeof window === "undefined" || isAdminHost ? SITE : window.location.origin);

/** Telas que a equipe usa sem sair do painel: o próprio painel, pedir por uma cliente e trocar o PIN. */
const PANEL_PATHS = ["/admin", "/pedir", "/novo-pin"];
const isPanelPath = (path: string) => PANEL_PATHS.includes(path.replace(/\/+$/, "") || "/");

/** Para onde mandar quando a tela é do outro endereço. null = é aqui mesmo. */
export function otherAddress(path: string, rest = ""): string | null {
  if (isAdminHost) {
    if (path === "/" || path === "") return `${ADMIN}/admin${rest}`;
    return isPanelPath(path) ? null : `${SITE}${path}${rest}`;
  }
  return isPublicHost && path.replace(/\/+$/, "") === "/admin" ? `${ADMIN}/admin${rest}` : null;
}
