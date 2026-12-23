// Cliente indica a própria diarista. O link leva ?c=código; guardamos neste aparelho para,
// depois do cadastro da diarista, gravar de qual convite ela veio.
import { liveEnabled, supabase } from "./supabase";

const MINE = "lustrei-convite-cliente";
const RECEIVED = "lustrei-convidada-por";
const DAYS = 30;

export interface InviteInfo {
  client: string;
  neighborhood: string;
  city: string;
  joined: string[];
}

const clean = (value: string | null | undefined) => {
  const code = (value ?? "").trim().toLowerCase();
  return /^[a-z0-9]{8}$/.test(code) ? code : null;
};

/** Chamado quando o app abre: guarda o convite que veio no link. */
export function captureClientInvite(): void {
  if (typeof window === "undefined") return;
  const code = clean(new URLSearchParams(window.location.search).get("c"));
  if (code) window.localStorage.setItem(RECEIVED, JSON.stringify({ code, at: Date.now() }));
}

export function receivedInvite(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(RECEIVED) ?? "null") as { code: string; at: number } | null;
    if (!saved?.code || Date.now() - saved.at > DAYS * 86_400_000) return null;
    return clean(saved.code);
  } catch {
    return null;
  }
}

export async function inviteInfo(code: string): Promise<InviteInfo | null> {
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("client_invite_info", { p_code: code });
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    client: String(row.client ?? ""),
    neighborhood: String(row.neighborhood ?? ""),
    city: String(row.city ?? ""),
    joined: Array.isArray(row.joined) ? (row.joined as string[]) : [],
  };
}

/** Depois do cadastro da diarista. Não atrapalha o cadastro se falhar. */
export async function tagMyClientInvite(): Promise<void> {
  const code = receivedInvite();
  if (!code || !supabase) return;
  const { error } = await supabase.rpc("set_my_client_invite", { p_code: code });
  if (error) console.warn("[convite]", error.message);
}

export function myInviteCode(): string | null {
  if (typeof window === "undefined") return null;
  return clean(window.localStorage.getItem(MINE));
}

/** Cria (uma vez por aparelho) o convite desta cliente. */
export async function ensureMyInvite(name: string, neighborhood: string, city: string): Promise<string | null> {
  const existing = myInviteCode();
  if (existing) return existing;
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("create_client_invite", { p_name: name || "Cliente", p_neighborhood: neighborhood, p_city: city });
  if (error || typeof data !== "string") return null;
  window.localStorage.setItem(MINE, data);
  return data;
}

export function inviteLink(code: string): string {
  const base = typeof window === "undefined" ? "https://lustrei.com.br" : window.location.origin;
  return `${base}/sou-diarista?origem=cliente-indica&c=${code}`;
}
