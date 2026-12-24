// Conta de quem pede faxina (e-mail + PIN): dados, histórico e a nota dada pelas diaristas.
import { errorMessage, getClientMemory, isDemoMarket, mergeSavedRequests } from "./market";
import { clientReviewFromRow as reviewItem, houseFromRow, houseToRow, type ClientReviewItem, type HouseDetails } from "./model";
export { CLIENT_REVIEW_TAGS } from "./model";
export type { ClientRep, ClientReviewItem } from "./model";
import { supabase } from "./supabase";

export interface ClientAccount {
  id: string;
  /** E-mail do login. Vazio para quem entra com o celular. */
  email: string;
  name: string;
  phone: string;
  city: string;
  neighborhood: string;
  address: string;
  house: HouseDetails | null;
}

export interface MyRequest {
  id: string;
  date: string;
  start: string;
  service: string;
  neighborhood: string;
  status: string;
  value: number | null;
  proName: string;
  jobStatus: string | null;
  reviewed: boolean;
  createdAt: string;
  /** Faz parte das faxinas com a diarista fixa. */
  planId: string | null;
}

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");

const accountEmail = (value: string | undefined): string => (value && !value.endsWith("@lustrei.local") ? value : "");

export async function getClientAccount(): Promise<ClientAccount | null> {
  if (isDemoMarket() || !supabase) return null;
  const { data: session } = await supabase.auth.getSession();
  const uid = session.session?.user.id;
  if (!uid) return null;
  const { data } = await supabase.from("client_accounts").select("*").eq("id", uid).maybeSingle();
  if (!data) return null;
  const row = data as Row;
  return {
    id: uid,
    email: accountEmail(session.session?.user.email),
    name: text(row.name),
    phone: text(row.phone),
    city: text(row.city),
    neighborhood: text(row.neighborhood),
    address: text(row.address),
    house: houseFromRow(row.house),
  };
}

export async function saveClientAccount(input: Omit<ClientAccount, "id" | "email">): Promise<string | null> {
  const { data: session } = await supabase!.auth.getSession();
  const uid = session.session?.user.id;
  if (!uid) return "Entre na sua conta de novo.";
  const { error } = await supabase!.from("client_accounts").upsert({
    id: uid,
    name: input.name.trim(),
    phone: input.phone,
    city: input.city.trim(),
    neighborhood: input.neighborhood.trim(),
    address: input.address.trim(),
    house: input.house ? houseToRow(input.house) : {},
  });
  if (error) return /check/i.test(error.message) ? "Confira o nome e o celular com DDD." : "Não conseguimos salvar. Tente de novo.";
  mergeSavedRequests([], { name: input.name.trim(), phone: input.phone, city: input.city.trim(), neighborhood: input.neighborhood.trim(), address: input.address.trim(), ...(input.house ? { house: input.house } : {}) });
  return null;
}

/** Leva para a conta os pedidos feitos neste aparelho antes de entrar. */
export async function claimLocalRequests(): Promise<number> {
  const items = (getClientMemory()?.requests ?? []).map((item) => ({ id: item.id, token: item.token }));
  if (items.length === 0) return 0;
  const { data, error } = await supabase!.rpc("claim_requests", { p_items: items });
  return error ? 0 : Number(data ?? 0);
}

export async function myRequests(): Promise<MyRequest[]> {
  const { data, error } = await supabase!.rpc("my_requests");
  if (error || !Array.isArray(data)) return [];
  const rows = data as Row[];
  mergeSavedRequests(rows.map((row) => ({ id: text(row.id), token: text(row.token), createdAt: text(row.created_at) })));
  return rows.map((row) => ({
    id: text(row.id),
    date: text(row.date),
    start: text(row.start_time).slice(0, 5),
    service: text(row.service),
    neighborhood: text(row.neighborhood),
    status: text(row.status),
    value: row.value === null || row.value === undefined ? null : Number(row.value),
    proName: text(row.pro_name),
    jobStatus: (row.job_status as string | null) ?? null,
    reviewed: Boolean(row.reviewed),
    createdAt: text(row.created_at),
    planId: text(row.plan_id) || null,
  }));
}

export async function myReputation(): Promise<{ rating: number | null; reviewCount: number; reviews: ClientReviewItem[] }> {
  const { data } = await supabase!.rpc("my_client_reputation");
  const row = (data ?? {}) as Row;
  return {
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    reviewCount: Number(row.review_count ?? 0),
    reviews: Array.isArray(row.reviews) ? (row.reviews as Row[]).map(reviewItem) : [],
  };
}

// ---------- Diarista avalia a cliente ----------

const DEMO_REVIEWS_KEY = "lustrei-demo-avaliacoes-clientes";

export async function getMyClientReview(requestId: string): Promise<ClientReviewItem | null> {
  if (isDemoMarket()) {
    const all = JSON.parse(window.localStorage.getItem(DEMO_REVIEWS_KEY) ?? "{}") as Record<string, ClientReviewItem>;
    return all[requestId] ?? null;
  }
  const { data } = await supabase!.from("client_reviews").select("rating,tags,quote,created_at").eq("request_id", requestId).maybeSingle();
  return data ? reviewItem(data as Row) : null;
}

export async function reviewClient(requestId: string, rating: number, tags: string[], quote: string): Promise<string | null> {
  if (isDemoMarket()) {
    const all = JSON.parse(window.localStorage.getItem(DEMO_REVIEWS_KEY) ?? "{}") as Record<string, ClientReviewItem>;
    all[requestId] = { rating, tags, quote, createdAt: new Date().toISOString() };
    window.localStorage.setItem(DEMO_REVIEWS_KEY, JSON.stringify(all));
    return null;
  }
  const { error } = await supabase!.rpc("review_client", { p_request: requestId, p_rating: rating, p_tags: tags, p_quote: quote });
  return error ? errorMessage(error.message, "Não conseguimos salvar a avaliação. Tente de novo.") : null;
}
