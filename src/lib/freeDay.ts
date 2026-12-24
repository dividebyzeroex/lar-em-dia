// "Tenho um dia livre": a diarista avisa quem aceitou receber; a cliente liga e desliga os avisos.
import { errorMessage, tokenFor, type Result } from "./market";
import { getPublicLink } from "./model";
import { isDemoMode, supabase } from "./supabase";

export const freeDayLink = (slug: string, date: string): string => getPublicLink(`pedir?diarista=${slug}&dia=${date}`);

/** Dias já avisados e quantas pessoas receberam. */
export async function getFreeDays(): Promise<Record<string, number>> {
  if (isDemoMode() || !supabase) return {};
  const { data } = await supabase.rpc("my_free_days");
  return data && typeof data === "object" ? (data as Record<string, number>) : {};
}

export async function tellFreeDay(date: string): Promise<{ ok: true; told: number } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: "Sem conexão agora." };
  const { data, error } = await supabase.rpc("free_day_tell", { p_date: date });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true, told: Number(data ?? 0) };
}

/** null: não dá para ligar por aqui (sem e-mail ou sem conta). */
export async function getFreeWatch(requestId?: string): Promise<boolean | null> {
  if (isDemoMode() || !supabase) return null;
  const token = requestId ? tokenFor(requestId) : null;
  if (requestId && !token) return null;
  const { data, error } = requestId ? await supabase.rpc("free_watch_state", { p_id: requestId, p_token: token }) : await supabase.rpc("my_free_watch");
  return error || typeof data !== "boolean" ? null : data;
}

export async function setFreeWatch(on: boolean, requestId?: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Sem conexão agora." };
  const { error } = requestId ? await supabase.rpc("free_watch_set", { p_id: requestId, p_token: tokenFor(requestId), p_on: on }) : await supabase.rpc("my_free_watch", { p_on: on });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

export interface WatchLink {
  on: boolean;
  neighborhood: string;
}

export async function freeWatchLink(code: string, on: boolean | null = null): Promise<WatchLink | null | "erro"> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("free_watch_link", { p_code: code, p_on: on });
  if (error) return "erro";
  return data ? { on: (data as WatchLink).on === true, neighborhood: (data as WatchLink).neighborhood ?? "" } : null;
}
