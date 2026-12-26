// Denunciar e bloquear pessoas. As regras ficam no banco (20261226300000_denunciar_bloquear.sql).
import { errorMessage, isDemoMarket, tokenFor } from "./market";
import { supabase } from "./supabase";

export type FlagReason = "ofensa" | "assedio" | "discriminacao" | "golpe" | "conteudo" | "outro";

export const FLAG_REASONS: { id: FlagReason; label: string }[] = [
  { id: "ofensa", label: "Ofensa ou ameaça" },
  { id: "assedio", label: "Assédio ou conteúdo sexual" },
  { id: "discriminacao", label: "Preconceito ou discriminação" },
  { id: "golpe", label: "Golpe ou informação falsa" },
  { id: "conteudo", label: "Texto ou foto que não pode" },
  { id: "outro", label: "Outro problema" },
];

export const reasonLabel = (id: string) => FLAG_REASONS.find((item) => item.id === id)?.label ?? "Outro problema";

/** Sobre quem é: a diarista de um pedido da cliente, a diarista da página pública, ou alguém que a diarista conhece. */
export type FlagTarget =
  | { from: "cliente"; requestId: string; slug: string }
  | { from: "pagina"; slug: string }
  | { from: "diarista"; kind: "pedido" | "faxina" | "cliente" | "amiga"; ref: string };

export interface FlagInput {
  reason: FlagReason | null;
  note: string;
  block: boolean;
}

/** Manda a denúncia, o bloqueio, ou os dois. Devolve o erro, ou null se deu certo. */
export async function flagPerson(target: FlagTarget, input: FlagInput): Promise<string | null> {
  if (isDemoMarket() || !supabase) return null;
  const common = { p_reason: input.reason, p_note: input.note.trim(), p_block: input.block };
  const call =
    target.from === "cliente"
      ? supabase.rpc("client_flag_pro", { p_id: target.requestId, p_token: tokenFor(target.requestId), p_slug: target.slug, ...common })
      : target.from === "pagina"
        ? supabase.rpc("page_flag_pro", { p_slug: target.slug, ...common })
        : supabase.rpc("pro_flag", { p_kind: target.kind, p_ref: target.ref, ...common });
  const { error } = await call;
  return error ? errorMessage(error.message) : null;
}

export interface BlockedPerson {
  id: string;
  name: string;
  kind: "diarista" | "cliente";
  created_at: string;
}

/** Sem pedido: os bloqueios da conta aberta. Com pedido: os que a cliente fez naquele pedido. */
export async function myBlocks(requestId?: string): Promise<BlockedPerson[]> {
  if (isDemoMarket() || !supabase) return [];
  const token = requestId ? tokenFor(requestId) : null;
  if (requestId && !token) return [];
  const { data } = await supabase.rpc("my_blocks", requestId ? { p_id: requestId, p_token: token } : {});
  return (data as BlockedPerson[] | null) ?? [];
}

export async function unblockPerson(blockId: string, requestId?: string): Promise<string | null> {
  const { error } = await supabase!.rpc("unblock_person", { p_block: blockId, ...(requestId ? { p_id: requestId, p_token: tokenFor(requestId) } : {}) });
  return error ? errorMessage(error.message) : null;
}
