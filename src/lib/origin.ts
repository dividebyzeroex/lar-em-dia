// Canal de origem: o link da divulgação traz ?origem=nome-do-canal. Guardamos neste aparelho
// (o primeiro canal vale por 30 dias) e gravamos no cadastro da diarista ou no pedido de faxina.
import { supabase } from "./supabase";

const KEY = "lustrei-origem";
const DAYS = 30;

export function cleanOrigin(value: string | null | undefined): string | null {
  const clean = (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return clean ? clean : null;
}

/** Lê o canal do endereço da página. Chamado uma vez quando o app abre. */
export function captureOrigin(): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const origin = cleanOrigin(params.get("origem") ?? params.get("utm_source"));
  if (!origin || currentOrigin()) return;
  window.localStorage.setItem(KEY, JSON.stringify({ s: origin, at: Date.now() }));
}

/** Guarda um canal quando a pessoa vem de um botão do próprio site (ex.: vitrine de pedidos). */
export function rememberOrigin(value: string): void {
  const origin = cleanOrigin(value);
  if (!origin || typeof window === "undefined" || currentOrigin()) return;
  window.localStorage.setItem(KEY, JSON.stringify({ s: origin, at: Date.now() }));
}

export function currentOrigin(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { s: string; at: number } | null;
    if (!saved?.s) return null;
    if (Date.now() - saved.at > DAYS * 24 * 3600 * 1000) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    return saved.s;
  } catch {
    return null;
  }
}

/** Depois do cadastro da diarista. Não atrapalha o cadastro se falhar. */
export async function tagMyProfile(): Promise<void> {
  const origin = currentOrigin();
  if (!origin || !supabase) return;
  const { error } = await supabase.rpc("set_my_source", { p_source: origin });
  if (error) console.warn("[origem]", error.message);
}

/** Depois que o pedido de faxina foi enviado. */
export async function tagRequest(id: string, token: string): Promise<void> {
  const origin = currentOrigin();
  if (!origin || !supabase) return;
  const { error } = await supabase.rpc("set_request_source", { p_id: id, p_token: token, p_source: origin });
  if (error) console.warn("[origem]", error.message);
}

/** Endereço com o canal, para o gerador de links do painel. */
export function originLink(path: string, origin: string): string {
  const base = typeof window === "undefined" ? "https://lustrei.com.br" : window.location.origin;
  return `${base}${path}${path.includes("?") ? "&" : "?"}origem=${origin}`;
}
