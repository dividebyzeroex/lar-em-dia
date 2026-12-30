// Reserva na express: preço fechado, pago no Pix antes de ter diarista. A confirmação sai em até 2 horas; sem ninguém, o dinheiro volta em até 3 dias úteis.
import type { ExpressName, ExpressRef } from "./express";
import { shownName } from "./model";
import { proPhotoUrl } from "./photo";
import { demoExpress, DEMO_STOP } from "./expressDemo";
import { callApi, liveEnabled, supabase } from "./supabase";

type Row = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value : "");

export interface ReserveInfo {
  open: boolean;
  price: number;
  /** Primeiro e último dia que dá para reservar (AAAA-MM-DD). */
  from: string;
  to: string;
  bedrooms: number;
  bathrooms: number;
  times: string[];
}

export async function reserveInfo(): Promise<ReserveInfo | null> {
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("reserve_info");
  if (error || !data) return null;
  const row = data as Row;
  return { open: row.open === true, price: Number(row.price), from: text(row.from), to: text(row.to), bedrooms: Number(row.bedrooms), bathrooms: Number(row.bathrooms), times: Array.isArray(row.times) ? (row.times as string[]) : [] };
}

/** O preço fechado vale para esta casa? */
export const reserveFits = (info: ReserveInfo | null, service: string, bedrooms: number, bathrooms: number): boolean =>
  Boolean(info?.open) && service === "padrao" && bedrooms <= info!.bedrooms && bathrooms <= info!.bathrooms;
export const reserveDay = (info: ReserveInfo | null, date: string): boolean => Boolean(info?.open) && date >= info!.from && date <= info!.to;

export interface ReserveView {
  status: "pendente" | "paga" | "confirmada" | "devolver" | "devolvida";
  reason: string;
  price: number;
  date: string;
  arrive: string;
  neighborhood: string;
  bedrooms: number;
  bathrooms: number;
  /** Até quando confirmamos o nome da diarista. */
  deadline: string;
  called: number;
  pros: ExpressName[];
  pro: string;
  request: ExpressRef | null;
}

/** null: não existe mais. undefined: sem internet agora. */
export async function reserveStatus(ref: ExpressRef): Promise<ReserveView | null | undefined> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("reserve_status", { p_id: ref.id, p_token: ref.token });
  if (error) return undefined;
  if (!data) return null;
  const row = data as Row;
  const request = row.request as Row | null;
  return {
    status: text(row.status) as ReserveView["status"],
    reason: text(row.reason),
    price: Number(row.price),
    date: text(row.date),
    arrive: text(row.arrive),
    neighborhood: text(row.neighborhood),
    bedrooms: Number(row.bedrooms),
    bathrooms: Number(row.bathrooms),
    deadline: text(row.deadline),
    called: Number(row.called ?? 0),
    pros: (Array.isArray(row.pros) ? (row.pros as Row[]) : []).map((item) => ({ name: shownName(text(item.name)), slug: text(item.slug), photo: proPhotoUrl(item.photo) })),
    pro: shownName(text(row.pro)),
    request: request ? { id: text(request.id), token: text(request.token) } : null,
  };
}

const KEY = "lustrei-reserva";
interface Saved {
  ref: ExpressRef;
  contact: ReserveContact | null;
}

/** A reserva deste celular: fechar a página não perde. */
export function savedReserve(): Saved | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Saved | null;
    return saved?.ref?.id && saved.ref.token ? saved : null;
  } catch {
    return null;
  }
}
export function saveReserve(saved: Saved | null): void {
  try {
    if (saved) window.localStorage.setItem(KEY, JSON.stringify(saved));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Sem armazenamento: o link do e-mail abre a reserva.
  }
}

export interface ReserveContact {
  name: string;
  phone: string;
  email: string;
  address: string;
}
export interface ReserveInput extends ReserveContact {
  neighborhood: string;
  date: string;
  arrive: string;
  bedrooms: number;
  bathrooms: number;
}

const pay = (body: Record<string, unknown>) => callApi<{ url: string; id: string; token: string }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "reserva_pagar", ...body }) });

/** Cria a reserva e devolve o endereço do Pix. */
export async function startReserve(input: ReserveInput): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (demoExpress) return { ok: false, error: DEMO_STOP };
  const result = await pay({ ...input });
  if (!result.ok) return result;
  const { name, phone, email, address } = input;
  saveReserve({ ref: { id: result.data.id, token: result.data.token }, contact: { name, phone, email, address } });
  return { ok: true, url: result.data.url };
}

export async function payReserveAgain(ref: ExpressRef): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (demoExpress) return { ok: false, error: DEMO_STOP };
  const result = await pay({ id: ref.id, token: ref.token });
  return result.ok ? { ok: true, url: result.data.url } : result;
}

export async function checkReserve(ref: ExpressRef): Promise<void> {
  await callApi("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "reserva_conferir", id: ref.id, token: ref.token }) });
}

export async function cancelReserve(ref: ExpressRef): Promise<boolean> {
  const result = await supabase?.rpc("reserve_cancel", { p_id: ref.id, p_token: ref.token });
  return result?.data === true;
}
