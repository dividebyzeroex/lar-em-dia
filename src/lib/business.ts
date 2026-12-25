// Área das empresas que pedem faxina: imóvel de temporada, escritório ou loja, e imobiliária.
import { errorMessage, mergeSavedRequests } from "./market";
import type { HomeItem } from "./home";
import { houseFromRow, houseToRow, type HouseDetails } from "./model";
import { pushNotify, watchRequestIfSubscribed } from "./push";
import { callApi, supabase } from "./supabase";
import { acceptTermsForRequest } from "./terms";

export type BusinessKind = "temporada" | "negocio" | "imobiliaria";

export const BUSINESS_KINDS: { id: BusinessKind; title: string; text: string; place: string; places: string; example: string }[] = [
  { id: "temporada", title: "Imóvel de temporada", text: "Casa ou apartamento alugado por dias", place: "imóvel", places: "Meus imóveis", example: "Ex.: Apto da praça, 5º andar" },
  { id: "negocio", title: "Escritório, consultório ou loja", text: "Limpeza do lugar onde você trabalha", place: "local", places: "Meus locais", example: "Ex.: Consultório da Vila Mariana" },
  { id: "imobiliaria", title: "Imobiliária", text: "Limpeza de entrada e saída de inquilino", place: "imóvel", places: "Meus imóveis", example: "Ex.: Apto 52, Rua das Flores" },
];
export const kindInfo = (kind: BusinessKind) => BUSINESS_KINDS.find((item) => item.id === kind)!;

/** "A primeira faxina é sem taxa." Vazio quando não há faxina sem taxa. */
export const freeText = (count: number, word = "faxina") => (count <= 0 ? "" : count === 1 ? `A primeira ${word} é sem taxa` : `As ${count} primeiras ${word}s são sem taxa`);

export interface BusinessPlace {
  id: string;
  name: string;
  neighborhood: string;
  address: string;
  house: HouseDetails | null;
  /** O que toda diarista lê no pedido. */
  notes: string;
  /** Como entrar: só a escolhida vê. */
  access: string;
}

export interface BusinessRequest {
  id: string;
  token: string;
  date: string;
  start: string;
  service: string;
  place: string;
  status: string;
  answers: number;
  value: number | null;
  proName: string;
  jobStatus: string | null;
  createdAt: string;
  /** Taxa já paga ao Lustrei neste pedido (R$). */
  fee: number | null;
  feeStatus: string | null;
}

export interface Business {
  kind: BusinessKind;
  name: string;
  doc: string;
  contactName: string;
  phone: string;
  /** Tem plano pago ou dias grátis: não paga taxa por faxina. */
  active: boolean;
  /** Taxa por faxina, já contando o plano (R$). */
  rate: number;
  /** Quantas faxinas ainda pode pedir sem taxa. */
  freeLeft: number;
  blocked: boolean;
  trialEndsAt: string | null;
  paidUntil: string | null;
  cancelAt: string | null;
  paymentIssue: string;
  subscribed: boolean;
  places: BusinessPlace[];
  requests: BusinessRequest[];
}

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const orNull = (value: unknown) => (typeof value === "string" && value ? value : null);
const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);

/** undefined: sem internet. null: ainda não cadastrou a empresa. */
export async function myBusiness(): Promise<Business | null | undefined> {
  const { data, error } = await supabase!.rpc("my_business");
  if (error) return undefined;
  if (!data) return null;
  const row = data as Row;
  const business: Business = {
    kind: row.kind as BusinessKind,
    name: text(row.name),
    doc: text(row.doc),
    contactName: text(row.contact_name),
    phone: text(row.phone),
    active: row.active === true,
    rate: Number(row.rate ?? 0),
    freeLeft: Number(row.free_left ?? 0),
    blocked: row.blocked === true,
    trialEndsAt: orNull(row.trial_ends_at),
    paidUntil: orNull(row.paid_until),
    cancelAt: orNull(row.cancel_at),
    paymentIssue: text(row.payment_issue),
    subscribed: row.subscribed === true,
    places: rows(row.places).map((item) => ({ id: text(item.id), name: text(item.name), neighborhood: text(item.neighborhood), address: text(item.address), house: houseFromRow(item.details), notes: text(item.notes), access: text(item.access) })),
    requests: rows(row.requests).map((item) => ({
      id: text(item.id),
      token: text(item.token),
      date: text(item.date),
      start: text(item.start_time).slice(0, 5),
      service: text(item.service),
      place: text(item.place),
      status: text(item.status),
      answers: Number(item.answers ?? 0),
      value: item.value == null ? null : Number(item.value),
      proName: text(item.pro_name),
      jobStatus: orNull(item.job_status),
      createdAt: text(item.created_at),
      fee: item.fee == null ? null : Number(item.fee),
      feeStatus: orNull(item.fee_status),
    })),
  };
  // As telas de pedido abrem com a chave guardada neste aparelho.
  mergeSavedRequests(business.requests.map((item) => ({ id: item.id, token: item.token, createdAt: item.createdAt })));
  return business;
}

export async function saveBusiness(input: { kind: BusinessKind; name: string; doc: string; contactName: string; phone: string }): Promise<string | null> {
  const { error } = await supabase!.rpc("save_business", { p_kind: input.kind, p_name: input.name, p_doc: input.doc, p_contact: input.contactName, p_phone: input.phone });
  return error ? errorMessage(error.message) : null;
}

/** O valor da mensalidade acompanha a quantidade de imóveis a partir da próxima cobrança. */
const syncPlan = () => void callApi("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "empresa_sincronizar" }) });

export async function savePlace(input: Omit<BusinessPlace, "id" | "house"> & { id: string | null; house: HouseDetails }): Promise<string | null> {
  const { error } = await supabase!.rpc("save_business_place", {
    p_id: input.id,
    p_name: input.name,
    p_neighborhood: input.neighborhood,
    p_address: input.address,
    p_details: houseToRow(input.house),
    p_access: input.access,
    p_notes: input.notes,
  });
  if (error) return errorMessage(error.message);
  if (!input.id) syncPlan();
  return null;
}

export async function removePlace(id: string): Promise<string | null> {
  const { error } = await supabase!.rpc("remove_business_place", { p_id: id });
  if (error) return errorMessage(error.message);
  syncPlan();
  return null;
}

export async function requestForPlace(input: { placeId: string; date: string; start: string; serviceId: string; notes: string; fee: number; turn?: { end: string; items: HomeItem[] } }): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const { data, error } = await supabase!.rpc("business_request", {
    p_place: input.placeId,
    p_date: input.date,
    p_start: input.start,
    p_service: input.serviceId,
    p_notes: input.notes,
    p_fee: input.fee > 0 ? input.fee : null,
    ...(input.turn ? { p_end: input.turn.end, p_items: input.turn.items } : {}),
  });
  if (error || !data) return { ok: false, error: errorMessage(error?.message, "Não conseguimos enviar. Confira a internet e tente de novo.") };
  const made = data as { id: string; token: string };
  mergeSavedRequests([{ id: made.id, token: made.token, createdAt: new Date().toISOString() }]);
  pushNotify("novo_pedido", { id: made.id, token: made.token });
  void watchRequestIfSubscribed(made.id, made.token);
  void acceptTermsForRequest(made.id, made.token).catch(() => undefined);
  return { ok: true, id: made.id };
}

export const businessPlan = (action: "assinar" | "pix" | "portal" | "retomar" | "cancelar") =>
  callApi<{ url?: string; cancelAt?: string }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: `empresa_${action}` }) });
