// Página inicial: diaristas com o dia livre e o preço delas, antes do pedido.
import { liveEnabled, supabase } from "./supabase";

export interface FreePro {
  name: string;
  slug: string;
  price: number;
  rating: number | null;
  reviewCount: number;
  jobsDone: number;
  founder: boolean;
  references: number;
}

export interface FreeDay {
  /** Dia mostrado (AAAA-MM-DD). Vazio quando ninguém está livre. */
  date: string;
  total: number;
  from: number;
  pros: FreePro[];
}

export async function freePros(service: string, date: string, neighborhood: string): Promise<FreeDay | null> {
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("free_pros", { p_service: service, p_date: date || null, p_neighborhood: neighborhood || null });
  if (error || !data) return null;
  const row = data as { date: string | null; total: number; from: number | null; pros: Record<string, unknown>[] };
  return {
    date: row.date ?? "",
    total: Number(row.total),
    from: Number(row.from ?? 0),
    pros: row.pros.map((pro) => ({
      name: String(pro.name),
      slug: String(pro.slug),
      price: Number(pro.price),
      rating: pro.rating === null || pro.rating === undefined ? null : Number(pro.rating),
      reviewCount: Number(pro.review_count ?? 0),
      jobsDone: Number(pro.jobs_done ?? 0),
      founder: pro.founder === true,
      references: Number(pro.references ?? 0),
    })),
  };
}
