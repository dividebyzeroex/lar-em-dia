// Registro do aceite dos termos de uso (com data, versão e de onde).
import { TERMS_VERSION } from "./config";
import { supabase } from "./supabase";

export type TermsKind = "diarista" | "cliente" | "parceiro" | "empresa";

export async function acceptTerms(kind: TermsKind): Promise<boolean> {
  if (!supabase) return true;
  const { error } = await supabase.rpc("accept_terms", { p_kind: kind, p_version: TERMS_VERSION });
  return !error;
}

export async function acceptTermsForRequest(id: string, token: string): Promise<void> {
  if (!supabase) return;
  await supabase.rpc("accept_terms_request", { p_request: id, p_token: token, p_version: TERMS_VERSION });
}

/** null quando não deu para conferir (sem internet): não bloqueia. */
export async function termsAccepted(kind: TermsKind): Promise<boolean | null> {
  if (!supabase) return true;
  const { data, error } = await supabase.rpc("terms_accepted", { p_kind: kind, p_version: TERMS_VERSION });
  if (error) return null;
  return data === true;
}
