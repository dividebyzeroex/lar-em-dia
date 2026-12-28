// Página inicial: diaristas com o dia livre e o preço delas, antes do pedido.
import { shownName } from "./model";
import { proPhotoUrl } from "./photo";
import { liveEnabled, supabase } from "./supabase";

export interface FreePro {
  name: string;
  slug: string;
  photo: string | null;
  /** Nulo enquanto a diarista não confirma o preço dela. */
  price: number | null;
  rating: number | null;
  reviewCount: number;
  jobsDone: number;
  founder: boolean;
  /** A equipe conferiu o documento dela. */
  identity: boolean;
  references: number;
}

export interface FreeDay {
  /** Dia mostrado (AAAA-MM-DD). Vazio quando ninguém está livre. */
  date: string;
  total: number;
  /** Menor preço confirmado, se houver. */
  from: number | null;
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
    from: row.from === null ? null : Number(row.from),
    pros: row.pros.map((pro) => ({
      name: shownName(String(pro.name)),
      slug: String(pro.slug),
      photo: proPhotoUrl(pro.photo),
      price: pro.price === null || pro.price === undefined ? null : Number(pro.price),
      rating: pro.rating === null || pro.rating === undefined ? null : Number(pro.rating),
      reviewCount: Number(pro.review_count ?? 0),
      jobsDone: Number(pro.jobs_done ?? 0),
      founder: pro.founder === true,
      identity: pro.identity === true,
      references: Number(pro.references ?? 0),
    })),
  };
}

// ---------- Diarista: confirmar os preços ----------

export interface PriceCheck {
  id: string;
  name: string;
  price: number;
}

export async function priceCheck(): Promise<PriceCheck[]> {
  if (!liveEnabled || !supabase) return [];
  const { data, error } = await supabase.rpc("my_price_check");
  if (error || !Array.isArray(data)) return [];
  return (data as PriceCheck[]).map((item) => ({ id: String(item.id), name: String(item.name), price: Number(item.price) }));
}

export async function confirmPrices(items: PriceCheck[]): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("confirm_my_prices", { p_prices: Object.fromEntries(items.map((item) => [item.id, item.price])) });
  return !error && data === true;
}
