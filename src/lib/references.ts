// Referência de clientes antigas: a diarista manda um link e a pessoa responde três perguntas.
import { errorMessage, type Result } from "./market";
import { getPublicLink } from "./model";
import { isDemoMode, supabase } from "./supabase";

type Row = Record<string, unknown>;
const str = (value: unknown): string => (typeof value === "string" ? value : "");

export const WORKED = [
  { id: "ate6m", label: "Menos de 6 meses", past: "menos de 6 meses" },
  { id: "ate1a", label: "6 meses a 1 ano", past: "de 6 meses a 1 ano" },
  { id: "ate3a", label: "1 a 3 anos", past: "de 1 a 3 anos" },
  { id: "mais3a", label: "Mais de 3 anos", past: "mais de 3 anos" },
] as const;
export type Worked = (typeof WORKED)[number]["id"];

export const REFERENCE_TAGS = ["De confiança", "Caprichosa", "Pontual", "Organizada", "Cuidadosa com as coisas", "Boa com crianças e bichos"];

export interface MyReference {
  id: string;
  code: string;
  label: string;
  published: boolean;
  name: string;
  quote: string;
}

export interface ReferenceInfo {
  pro: string;
  fullName: string;
  slug: string;
  open: boolean;
  mine: boolean;
}

export const referenceLink = (code: string): string => getPublicLink(`referencia/${code}`);

export async function getMyReferences(): Promise<MyReference[]> {
  if (isDemoMode() || !supabase) return [];
  const { data } = await supabase.rpc("my_references");
  const items = (data as { items?: Row[] } | null)?.items ?? [];
  return items.map((row) => ({ id: str(row.id), code: str(row.code), label: str(row.label), published: row.status === "publicada", name: str(row.name), quote: str(row.quote) }));
}

export async function newReference(label: string): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: "Sem conexão agora." };
  const { data, error } = await supabase.rpc("reference_new", { p_label: label });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true, code: str((data as Row | null)?.code) };
}

/** null: link inválido. "erro": sem internet, dá para tentar de novo. */
export async function getReferenceInfo(code: string): Promise<ReferenceInfo | null | "erro"> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("reference_info", { p_code: code });
  if (error) return "erro";
  if (!data) return null;
  const row = data as Row;
  return { pro: str(row.pro), fullName: str(row.full_name), slug: str(row.slug), open: row.open === true, mine: row.mine === true };
}

export async function answerReference(
  code: string,
  answer: { name: string; neighborhood: string; phone: string; worked: Worked; tags: string[]; recommends: boolean; quote: string },
): Promise<Result> {
  if (!supabase) return { ok: false, error: "Sem conexão agora." };
  const { error } = await supabase.rpc("reference_answer", {
    p_code: code, p_name: answer.name, p_neighborhood: answer.neighborhood, p_phone: answer.phone, p_worked: answer.worked,
    p_tags: answer.tags, p_recommends: answer.recommends, p_quote: answer.quote,
  });
  if (error) return { ok: false, error: errorMessage(error.message) };
  return { ok: true };
}
