// Expresso só com nome e WhatsApp: hoje ou amanhã, nome e WhatsApp, e ela pode sair. As diaristas dizem se podem ir
// e a que horas; bairro, tamanho e preço a cliente combina no WhatsApp com quem escolher. Não passa pelo pagamento do app.
import { errorMessage, proFromRow } from "./market";
import { shownName, type ProCard } from "./model";
import { proPhotoUrl } from "./photo";
import { watchIfSubscribed } from "./push";
import { liveEnabled, supabase } from "./supabase";
import type { ExpressName, ExpressRef, ExpressService } from "./express";

type Row = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);
type Failure = { ok: false; error: string };
const fail = (raw?: string): Failure => ({ ok: false, error: raw?.includes("express_ninguem") ? "Nenhuma diarista livre nesse dia. Tente o outro dia." : errorMessage(raw) });

const KEY = "lustrei-express-whats";

export interface ContatoOffer {
  id: string;
  arrive: string;
  pro: ProCard;
}

export interface ContatoView {
  status: "buscando" | "acabou" | "fechada" | "cancelada";
  date: string;
  name: string;
  phone: string;
  called: number;
  pros: ExpressName[];
  offers: ContatoOffer[];
  /** Depois da escolha: com quem ela fala. */
  chosen: { name: string; phone: string; arrive: string; slug: string } | null;
}

export function savedContato(): ExpressRef | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as ExpressRef | null;
    return parsed?.id && parsed.token ? parsed : null;
  } catch {
    return null;
  }
}

export function saveContato(ref: ExpressRef | null): void {
  try {
    if (ref) window.localStorage.setItem(KEY, JSON.stringify(ref));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Sem armazenamento: a busca continua só enquanto a página estiver aberta.
  }
}

export async function startContato(service: ExpressService, date: string, name: string, phone: string): Promise<{ ok: true; ref: ExpressRef } | Failure> {
  if (!supabase) return fail();
  const { data, error } = await supabase.rpc("express_contato_start", { p_service: service, p_date: date, p_name: name.trim(), p_phone: phone });
  if (error || !data) return fail(error?.message);
  const row = data as Row;
  const ref = { id: text(row.id), token: text(row.token) };
  saveContato(ref);
  void watchIfSubscribed({ searchId: ref.id, token: ref.token }).catch(() => undefined);
  return { ok: true, ref };
}

const viewFromRow = (row: Row): ContatoView => {
  const chosen = row.chosen as Row | null | undefined;
  return {
    status: text(row.status) as ContatoView["status"],
    date: text(row.date),
    name: text(row.name),
    phone: text(row.phone),
    called: Number(row.called ?? 0),
    pros: rows(row.pros).map((item) => ({ name: shownName(text(item.name)), slug: text(item.slug), photo: proPhotoUrl(item.photo) })).filter((item) => item.name),
    offers: rows(row.offers).flatMap((offer): ContatoOffer[] => {
      const pro = proFromRow(offer.pro as Row | null);
      return pro ? [{ id: text(offer.id), arrive: text(offer.arrive), pro }] : [];
    }),
    chosen: chosen ? { name: shownName(text(chosen.name)), phone: text(chosen.phone), arrive: text(chosen.arrive), slug: text(chosen.slug) } : null,
  };
};

/** null: não é uma busca deste tipo (ou não existe). undefined: sem internet agora. */
export async function contatoStatus(ref: ExpressRef): Promise<ContatoView | null | undefined> {
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("express_contato_status", { p_id: ref.id, p_token: ref.token });
  if (error) return undefined;
  return data ? viewFromRow(data as Row) : null;
}

export async function pickContato(ref: ExpressRef, offerId: string): Promise<{ ok: true; view: ContatoView } | Failure> {
  if (!supabase) return fail();
  const { data, error } = await supabase.rpc("express_contato_pick", { p_id: ref.id, p_token: ref.token, p_offer: offerId });
  return error || !data ? fail(error?.message) : { ok: true, view: viewFromRow(data as Row) };
}

// ---------- Diarista ----------

export interface ContatoCall {
  id: string;
  service: string;
  date: string;
  slots: string[];
  open: boolean;
  plan: boolean;
  mine: { arrive: string; status: "ativa" | "recusada" | "perdeu" | "aceita" } | null;
  client: { name: string; phone: string } | null;
}

const callFromRow = (row: Row): ContatoCall => {
  const mine = row.mine as Row | null;
  const client = row.client as Row | null;
  return {
    id: text(row.id),
    service: text(row.service),
    date: text(row.date),
    slots: Array.isArray(row.slots) ? (row.slots as string[]) : [],
    open: row.open === true,
    plan: row.plan === true,
    mine: mine ? { arrive: text(mine.arrive), status: text(mine.status) as NonNullable<ContatoCall["mine"]>["status"] } : null,
    client: client ? { name: text(client.name), phone: text(client.phone) } : null,
  };
};

/** null: não é uma busca deste tipo. undefined: sem internet agora. */
export async function contatoCall(id: string): Promise<ContatoCall | null | undefined> {
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("express_contato_card", { p_id: id });
  if (error) return error.message.includes("express_contato_card") ? null : undefined;
  return data ? callFromRow(data as Row) : null;
}

export async function acceptContato(id: string, arrive: string): Promise<{ ok: true; call: ContatoCall } | Failure> {
  if (!supabase) return fail();
  const { data, error } = await supabase.rpc("express_contato_accept", { p_id: id, p_arrive: arrive });
  return error || !data ? fail(error?.message) : { ok: true, call: callFromRow(data as Row) };
}
