// Faxina express: tipo, dia e pronto. A busca sai na hora para as diaristas livres nesse dia, e a primeira que aceita aparece.
// O WhatsApp é pedido enquanto ela espera, para chamar quem saiu da tela. E-mail e endereço, só quando ela fecha com quem aceitou.
import { demoExpress, demoReach, demoStart, demoStatus, DEMO_STOP } from "./expressDemo";
import { claimFriendCode } from "./promo";
import { appPriceFromRow, errorMessage, getClientMemory, proFromRow, rememberExpress, type AppPrice } from "./market";
import { relativeDay, shownName, type ProCard } from "./model";
import { tagRequest } from "./origin";
import { proPhotoUrl } from "./photo";
import { watchIfSubscribed, watchRequestIfSubscribed } from "./push";
import { callApi, liveEnabled, supabase } from "./supabase";
import { acceptTermsForRequest } from "./terms";

type Row = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);

export type ExpressService = "padrao" | "pesada";

export interface ExpressName {
  name: string;
  slug: string;
  /** Foto de perfil. Sem ela, a tela mostra a primeira letra do nome. */
  photo: string | null;
}

export interface ExpressInfo {
  on: boolean;
  /** As buscas começam entre 7h e 21h30. */
  open: boolean;
  /** Ainda dá tempo hoje? */
  padrao: boolean;
  pesada: boolean;
  pros: ExpressName[];
}

export interface ExpressOffer {
  id: string;
  price: number;
  arrive: string;
  /** "rever": a casa é maior, e a diarista ainda vai confirmar o valor. */
  status: "ativa" | "rever";
  bedrooms: number;
  bathrooms: number;
  pro: ProCard;
  /** O que ela paga pelo app. Nulo: paga direto à diarista, no Pix. */
  app: AppPrice | null;
}

export interface ExpressView {
  status: "buscando" | "acabou" | "fechada" | "cancelada";
  service: ExpressService;
  neighborhood: string;
  /** Dia da faxina (AAAA-MM-DD). */
  date: string;
  /** E-mail para avisar quando alguém aceitar. */
  email: string;
  phone: string;
  bedrooms: number;
  bathrooms: number;
  createdAt: string;
  called: number;
  pros: ExpressName[];
  offers: ExpressOffer[];
  /** Aceitaram, mas a proposta venceu antes de ela responder. */
  lapsed: { name: string; price: number }[];
  /** Dá para perguntar de novo a quem aceitou. */
  renew: boolean;
}

export interface ExpressRef {
  id: string;
  token: string;
}

type Failure = { ok: false; error: string };
const fail = (raw?: string): Failure => ({ ok: false, error: errorMessage(raw) });
const names = (value: unknown): ExpressName[] => rows(value).map((row) => ({ name: shownName(text(row.name)), slug: text(row.slug), photo: proPhotoUrl(row.photo) })).filter((row) => row.name);

const KEY = "lustrei-express";

/** A busca aberta neste celular: fechar e abrir a página não perde quem aceitou. */
export function savedExpress(): ExpressRef | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as ExpressRef | null;
    return parsed?.id && parsed.token ? parsed : null;
  } catch {
    return null;
  }
}

export function saveExpress(ref: ExpressRef | null): void {
  try {
    if (ref) window.localStorage.setItem(KEY, JSON.stringify(ref));
    else window.localStorage.removeItem(KEY);
  } catch {
    // Sem armazenamento: a busca continua só enquanto a página estiver aberta.
  }
}

export async function expressInfo(neighborhood = ""): Promise<ExpressInfo | null> {
  if (demoExpress) return { on: true, open: true, padrao: true, pesada: true, pros: [] };
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("express_info", { p_neighborhood: neighborhood });
  if (error || !data) return null;
  const row = data as Row;
  return { on: row.on === true, open: row.open === true, padrao: row.padrao === true, pesada: row.pesada === true, pros: names(row.pros) };
}

const CONTACT_KEY = "lustrei-express-contato";

export interface ExpressReach {
  phone: string;
  email: string;
}

/** O contato já usado neste celular, no pedido ou em outra busca. */
export function savedReach(): ExpressReach {
  const memory = getClientMemory();
  try {
    const saved = JSON.parse(window.localStorage.getItem(CONTACT_KEY) ?? "null") as Partial<ExpressReach> | null;
    return { phone: text(saved?.phone) || memory?.phone || "", email: text(saved?.email) || memory?.email || "" };
  } catch {
    return { phone: memory?.phone ?? "", email: memory?.email ?? "" };
  }
}

export async function startExpress(service: ExpressService, neighborhood: string, date: string, house: { bedrooms: number; bathrooms: number }): Promise<{ ok: true; ref: ExpressRef } | Failure> {
  if (demoExpress) return { ok: true, ref: demoStart(service, neighborhood, date, house) };
  if (!supabase) return fail();
  const { data, error } = await supabase.rpc("express_begin", { p_service: service, p_neighborhood: neighborhood, p_date: date, p_bedrooms: house.bedrooms, p_bathrooms: house.bathrooms });
  if (error || !data) return fail(error?.message);
  const row = data as Row;
  const ref = { id: text(row.id), token: text(row.token) };
  saveExpress(ref);
  void watchIfSubscribed({ searchId: ref.id, token: ref.token }).catch(() => undefined);
  return { ok: true, ref };
}

/** null: a busca não existe mais. undefined: sem internet agora, tenta de novo. */
export async function expressStatus(ref: ExpressRef): Promise<ExpressView | null | undefined> {
  if (demoExpress) return demoStatus();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("express_status", { p_id: ref.id, p_token: ref.token });
  if (error) return undefined;
  if (!data) return null;
  const row = data as Row;
  return {
    status: text(row.status) as ExpressView["status"],
    service: text(row.service_id) === "pesada" ? "pesada" : "padrao",
    neighborhood: text(row.neighborhood),
    date: text(row.date),
    email: text(row.email),
    phone: text(row.phone),
    bedrooms: Number(row.bedrooms),
    bathrooms: Number(row.bathrooms),
    createdAt: text(row.created_at),
    called: Number(row.called ?? 0),
    pros: names(row.pros),
    lapsed: rows(row.lapsed).map((item) => ({ name: shownName(text(item.name)), price: Number(item.price) })),
    renew: row.renew === true,
    offers: rows(row.offers).flatMap((offer): ExpressOffer[] => {
      const pro = proFromRow(offer.pro as Row | null);
      if (!pro) return [];
      return [{ id: text(offer.id), price: Number(offer.price), arrive: text(offer.arrive), status: offer.status === "rever" ? "rever" : "ativa", bedrooms: Number(offer.bedrooms), bathrooms: Number(offer.bathrooms), pro, app: appPriceFromRow(offer.app) }];
    }),
  };
}

export async function cancelExpress(ref: ExpressRef): Promise<void> {
  if (demoExpress) return saveExpress(null);
  saveExpress(null);
  await supabase?.rpc("express_cancel", { p_id: ref.id, p_token: ref.token });
}

/** As propostas venceram: pergunta de novo a quem já tinha aceitado. */
export async function renewExpress(ref: ExpressRef): Promise<{ ok: true } | Failure> {
  if (demoExpress) return { ok: false, error: DEMO_STOP };
  if (!supabase) return fail();
  const { error } = await supabase.rpc("express_renew", { p_id: ref.id, p_token: ref.token });
  return error ? fail(error.message) : { ok: true };
}

/** Enquanto espera, ela deixa o WhatsApp: a equipe chama se alguém aceitar e ela não voltar. */
export async function reachExpress(ref: ExpressRef, phone: string): Promise<{ ok: true } | Failure> {
  if (demoExpress) return demoReach(phone), { ok: true };
  if (!supabase) return fail();
  const { error } = await supabase.rpc("express_reach", { p_id: ref.id, p_token: ref.token, p_phone: phone });
  if (error) return fail(error.message);
  try {
    window.localStorage.setItem(CONTACT_KEY, JSON.stringify({ ...savedReach(), phone }));
  } catch {
    // Sem armazenamento: da próxima vez ela escreve de novo.
  }
  return { ok: true };
}

/** Conta o tamanho da casa. "rever": a diarista precisa confirmar o valor. */
export async function sizeExpress(ref: ExpressRef, offerId: string, bedrooms: number, bathrooms: number): Promise<{ ok: true; state: "ativa" | "rever" } | Failure> {
  if (demoExpress) return { ok: false, error: DEMO_STOP };
  if (!supabase) return fail();
  const { data, error } = await supabase.rpc("express_size", { p_id: ref.id, p_token: ref.token, p_offer: offerId, p_bedrooms: bedrooms, p_bathrooms: bathrooms });
  if (error) return fail(error.message);
  return { ok: true, state: data === "ativa" ? "ativa" : "rever" };
}

export interface ExpressContact {
  name: string;
  phone: string;
  email: string;
  address: string;
}

export async function closeExpress(ref: ExpressRef, offerId: string, contact: ExpressContact, neighborhood: string): Promise<{ ok: true; requestId: string } | Failure> {
  if (demoExpress) return { ok: false, error: DEMO_STOP };
  if (!supabase) return fail();
  const { data, error } = await supabase.rpc("express_close", {
    p_id: ref.id,
    p_token: ref.token,
    p_offer: offerId,
    p_name: contact.name,
    p_phone: contact.phone,
    p_email: contact.email,
    p_address: contact.address,
  });
  if (error || !data) return fail(error?.message);
  const row = data as Row;
  return { ok: true, requestId: keepRequest({ id: text(row.id), token: text(row.token) }, contact, neighborhood) };
}

export function keepRequest(saved: ExpressRef, contact: ExpressContact, neighborhood: string): string {
  // A partir daqui é uma faxina como as outras: a tela do pedido abre neste celular.
  rememberExpress({ ...contact, neighborhood }, { ...saved, createdAt: new Date().toISOString() });
  saveExpress(null);
  void tagRequest(saved.id, saved.token);
  void claimFriendCode(saved.id, saved.token).catch(() => undefined);
  void acceptTermsForRequest(saved.id, saved.token).catch(() => undefined);
  void watchRequestIfSubscribed(saved.id, saved.token).catch(() => undefined);
  return saved.id;
}

const PAYING_KEY = "lustrei-express-pagando";

interface PayingExpress {
  ref: ExpressRef;
  contact: ExpressContact;
  neighborhood: string;
}

/** Fecha pagando pelo app: abre o Pix ou o cartão. url nula: o pagamento pelo app foi desligado, fecha direto. */
export async function payExpress(ref: ExpressRef, offerId: string, contact: ExpressContact, neighborhood: string, method: "pix" | "card"): Promise<{ ok: true; url: string | null } | Failure> {
  if (demoExpress) return { ok: false, error: DEMO_STOP };
  const result = await callApi<{ url?: string }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "express_pagar", id: ref.id, token: ref.token, offer: offerId, contact, method }) });
  if (!result.ok) return result;
  try {
    window.localStorage.setItem(PAYING_KEY, JSON.stringify({ ref, contact, neighborhood } satisfies PayingExpress));
  } catch {
    // Sem armazenamento: a faxina abre pelo link do e-mail.
  }
  return { ok: true, url: result.data.url ?? null };
}

/** Voltou do pagamento. requestId: já está marcada. */
export async function checkExpress(ref: ExpressRef): Promise<{ status: string | null; requestId?: string }> {
  const result = await callApi<{ status: string | null; request?: ExpressRef | null }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "express_conferir", id: ref.id, token: ref.token }) });
  if (!result.ok) return { status: "pendente" };
  const request = result.data.request;
  if (result.data.status !== "paga" || !request) return { status: result.data.status };
  let paying: PayingExpress | null = null;
  try {
    paying = JSON.parse(window.localStorage.getItem(PAYING_KEY) ?? "null") as PayingExpress | null;
    window.localStorage.removeItem(PAYING_KEY);
  } catch {
    // Sem armazenamento: usa o que o celular já sabe.
  }
  const memory = getClientMemory();
  const same = paying?.ref.id === ref.id ? paying : null;
  keepRequest(request, same?.contact ?? { name: memory?.name ?? "", phone: memory?.phone ?? "", email: memory?.email ?? "", address: memory?.address ?? "" }, same?.neighborhood ?? memory?.neighborhood ?? "");
  return { status: "paga", requestId: request.id };
}

// ---------- Diarista ----------

export interface ExpressCall {
  id: string;
  service: string;
  date: string;
  neighborhood: string;
  bedrooms: number;
  bathrooms: number;
  minPrice: number;
  /** Reserva já paga: valor e hora fixos, e a primeira que aceita fica. */
  fixed: { price: number; gets: number; arrive: string } | null;
  /** O preço que ela já deixou no perfil. */
  usual: number | null;
  slots: string[];
  open: boolean;
  plan: boolean;
  mine: { price: number; arrive: string; status: "ativa" | "rever" | "recusada" | "perdeu" | "aceita" | "venceu" } | null;
}

function callFromRow(row: Row): ExpressCall {
  const mine = row.mine as Row | null;
  const fixed = row.fixed as Row | null | undefined;
  return {
    id: text(row.id),
    service: text(row.service),
    date: text(row.date),
    neighborhood: text(row.neighborhood),
    bedrooms: Number(row.bedrooms),
    bathrooms: Number(row.bathrooms),
    minPrice: Number(row.min_price),
    fixed: fixed ? { price: Number(fixed.price), gets: Number(fixed.gets), arrive: text(fixed.arrive) } : null,
    usual: row.usual === null || row.usual === undefined ? null : Number(row.usual),
    slots: Array.isArray(row.slots) ? (row.slots as string[]) : [],
    open: row.open === true,
    plan: row.plan === true,
    mine: mine ? { price: Number(mine.price), arrive: text(mine.arrive), status: text(mine.status) as NonNullable<ExpressCall["mine"]>["status"] } : null,
  };
}

export async function expressCalls(): Promise<ExpressCall[]> {
  if (!liveEnabled || !supabase) return [];
  const { data, error } = await supabase.rpc("express_calls");
  return error ? [] : rows(data).map(callFromRow);
}

/** undefined: sem internet agora. */
export async function expressCall(id: string): Promise<ExpressCall | null | undefined> {
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("express_call", { p_id: id });
  if (error) return undefined;
  return data ? callFromRow(data as Row) : null;
}

export async function acceptExpress(id: string, price: number, arrive: string): Promise<{ ok: true; call: ExpressCall } | Failure> {
  if (!supabase) return fail();
  const { data, error } = await supabase.rpc("express_accept", { p_id: id, p_price: price, p_arrive: arrive });
  return error || !data ? fail(error?.message) : { ok: true, call: callFromRow(data as Row) };
}

export async function refuseExpress(id: string): Promise<void> {
  await supabase?.rpc("express_refuse", { p_id: id });
}

/** "hoje", "amanhã" ou "sexta, 2". */
export const whenText = (date: string): string => relativeDay(date).toLowerCase();

export const homeText = (bedrooms: number, bathrooms: number): string =>
  `${bedrooms} ${bedrooms === 1 ? "quarto" : "quartos"} e ${bathrooms} ${bathrooms === 1 ? "banheiro" : "banheiros"}`;
