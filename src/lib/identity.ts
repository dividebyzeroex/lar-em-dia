// Selo "Identidade conferida". A equipe confere por vídeo ou pessoalmente; nenhuma imagem ou número de documento é guardado.
import { supabase } from "./supabase";

export interface MyIdentity {
  checkedAt: string | null;
  requested: boolean;
  nameChanged: boolean;
}

export async function myIdentity(): Promise<MyIdentity | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("my_identity");
  if (error || !data) return null;
  const row = data as { checked_at: string | null; requested: boolean; name_changed: boolean };
  return { checkedAt: row.checked_at, requested: row.requested === true, nameChanged: row.name_changed === true };
}

export async function requestIdentity(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("request_identity_check");
  return !error && data === true;
}
