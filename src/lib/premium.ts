// Faxina premium: a diarista pede para entrar, a equipe confere e aprova. Nada de documento fica guardado.
import { supabase } from "./supabase";

/** Experiência que a diarista marca no pedido. */
export const PREMIUM_EXPERIENCE = ["Mármore e granito", "Madeira e piso de taco", "Inox e eletrodomésticos de alto padrão", "Prata, cristais e louça fina", "Roupas delicadas", "Casa com funcionários ou governanta"];
export const PREMIUM_YEARS = ["Menos de 2 anos", "De 2 a 5 anos", "Mais de 5 anos"];
/** Referências publicadas que a equipe espera ver. */
export const PREMIUM_REFERENCES = 2;

export interface MyPremium {
  requestedAt: string | null;
  experience: string[];
  years: string;
  certificateAt: string | null;
  feePaidAt: string | null;
  approvedAt: string | null;
  refusedAt: string | null;
  refusedReason: string;
  identityAt: string | null;
  references: number;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const when = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

export async function myPremium(): Promise<MyPremium | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("my_premium");
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    requestedAt: when(row.requested_at),
    experience: Array.isArray(row.experience) ? (row.experience as string[]) : [],
    years: text(row.years),
    certificateAt: when(row.certificate_at),
    feePaidAt: when(row.fee_paid_at),
    approvedAt: when(row.approved_at),
    refusedAt: when(row.refused_at),
    refusedReason: text(row.refused_reason),
    identityAt: when(row.identity_at),
    references: Number(row.references ?? 0),
  };
}

export async function requestPremium(experience: string[], years: string, note: string): Promise<string | null> {
  if (!supabase) return "Sem conexão. Tente de novo.";
  const { error } = await supabase.rpc("request_premium", { p_experience: experience, p_years: years, p_note: note });
  if (!error) return null;
  return error.message.includes("premium_experiencia") ? "Marque a sua experiência e há quanto tempo trabalha em casas assim." : "Não deu para enviar agora. Tente de novo.";
}
