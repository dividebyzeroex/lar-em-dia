// Promoções: cliente indica cliente e repasse de clientes entre diaristas.
// O link da cliente leva ?amiga=código; guardamos neste aparelho até ela mandar o primeiro pedido.
import { publicOrigin } from "./host";
import { toast } from "sonner";
import { liveEnabled, supabase } from "./supabase";

const KEY = "lustrei-amiga-cliente";
const DAYS = 30;

const clean = (value: string | null | undefined) => {
  const code = (value ?? "").trim().toLowerCase();
  return /^[a-z0-9]{8}$/.test(code) ? code : null;
};

/** Chamado quando o app abre: guarda o convite que veio no link. */
export function captureFriendCode(): void {
  if (typeof window === "undefined") return;
  const code = clean(new URLSearchParams(window.location.search).get("amiga"));
  if (code) window.localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
}

function pendingFriendCode(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { code: string; at: number } | null;
    if (!saved?.code || Date.now() - saved.at > DAYS * 86_400_000) return null;
    return clean(saved.code);
  } catch {
    return null;
  }
}

export interface FriendInvite {
  name: string;
  amount: number;
}

/** Convite guardado neste aparelho, se a promoção estiver ligada e couber no mês. */
export async function pendingFriendInvite(): Promise<FriendInvite | null> {
  const code = pendingFriendCode();
  if (!code || !liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("client_promo_info", { p_code: code });
  const row = data as { name: string; amount: number; open: boolean } | null;
  return error || !row?.open ? null : { name: row.name, amount: Number(row.amount) };
}

const REFUSED: Record<string, string> = {
  ja_cliente: "O desconto do convite é só para a primeira faxina pelo Lustrei. Seu pedido foi enviado normalmente.",
  mesma_pessoa: "O convite vale para outra pessoa, em outra casa. Seu pedido foi enviado normalmente.",
  limite: "Os descontos deste mês acabaram. Seu pedido foi enviado normalmente.",
  desligada: "Esta promoção terminou. Seu pedido foi enviado normalmente.",
};

/** Depois que o pedido saiu: reserva o desconto da amiga. Nunca atrapalha o pedido. */
export async function claimFriendCode(id: string, token: string): Promise<void> {
  const code = pendingFriendCode();
  if (!code || !supabase) return;
  const { data, error } = await supabase.rpc("client_promo_use", { p_id: id, p_token: token, p_code: code });
  if (error) return console.warn("[promoção]", error.message);
  window.localStorage.removeItem(KEY);
  const result = data as { ok: boolean; reason?: string };
  if (!result.ok && result.reason && REFUSED[result.reason]) toast(REFUSED[result.reason]);
}

export interface RequestPromo {
  on: boolean;
  amount: number;
  /** Crédito que entra quando ela escolher a diarista. */
  credit: number;
  /** Desconto já aplicado nesta faxina. */
  discount: number;
  invited: number;
  ready: number;
}

export async function requestPromo(id: string, token: string): Promise<RequestPromo | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("request_promo", { p_id: id, p_token: token });
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  const number = (key: string) => Number(row[key] ?? 0) || 0;
  return { on: row.on === true, amount: number("amount"), credit: number("credit"), discount: number("discount"), invited: number("invited"), ready: number("ready") };
}

export async function friendCode(id: string, token: string): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("client_promo_code", { p_id: id, p_token: token });
  return error || typeof data !== "string" ? null : data;
}

export const friendLink = (code: string): string => `${publicOrigin()}/pedir?amiga=${code}`;

export const friendInviteText = (name: string, value: string, code: string): string =>
  `Oi! Aqui é ${name}. Pedi faxina pelo Lustrei e gostei. Pelo meu link você ganha ${value} de desconto na primeira: ${friendLink(code)}`;

export interface Repasse {
  on: boolean;
  need: number;
  count: number;
  waiting: number;
  given: number;
}

/** Quantas clientes a diarista já passou e os meses que ganhou. */
export async function myRepasse(): Promise<Repasse | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("my_repasse");
  return error || !data ? null : (data as Repasse);
}
