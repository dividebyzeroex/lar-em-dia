// "Minha diarista fixa": convite da cliente, resposta da diarista e as datas que o sistema marca.
import { errorMessage, mergeSavedRequests, tokenFor, type Result } from "./market";
import { pushNotify } from "./push";
import { isDemoMode, supabase } from "./supabase";

type Row = Record<string, unknown>;
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

export type FixedStatus = "convite" | "ativa" | "recusada" | "vencida" | "encerrada";
export type FixedDateState = "marcada" | "pulada" | "sem_vaga" | "procurando" | "outra" | "cancelada";

export interface FixedDate {
  key: string;
  date: string;
  requestId: string | null;
  state: FixedDateState;
  pro: string;
  canSkip: boolean;
}

export interface FixedPlan {
  id: string;
  status: FixedStatus;
  pro: string;
  slug: string;
  every: 7 | 14;
  date: string;
  start: string;
  end: string;
  value: number;
  endedBy: string;
  dates: FixedDate[];
}

export interface FixedOffer {
  pro: string;
  value: number;
  start: string;
  /** Dia da faxina que acabou de acontecer. */
  date: string;
  /** Dias livres dela nas próximas três semanas. */
  days: string[];
}

export interface FixedInvite {
  id: string;
  status: "convite" | "ativa";
  client: string;
  every: 7 | 14;
  date: string;
  start: string;
  end: string;
  value: number;
  service: string;
  neighborhood: string;
  busy: string[];
  next: string | null;
}

export const everyText = (days: number): string => (days === 7 ? "toda semana" : "a cada 15 dias");

/** Para o começo da frase. */
export const everyTextStart = (days: number): string => (days === 7 ? "Toda semana" : "A cada 15 dias");

const done = (error: { message: string } | null): Result => (error ? { ok: false, error: errorMessage(error.message) } : { ok: true });
const noToken: Result = { ok: false, error: "Pedido não encontrado." };

/** Situação para a cliente: pode chamar para ser fixa, convite esperando ou datas marcadas. */
export async function getFixed(requestId: string): Promise<{ offer: FixedOffer | null; plan: FixedPlan | null }> {
  const token = tokenFor(requestId);
  if (!token || isDemoMode()) return { offer: null, plan: null };
  const { data } = await supabase!.rpc("fixed_client", { p_id: requestId, p_token: token });
  const invite = (data as Row | null)?.invite as Row | null | undefined;
  const plan = (data as Row | null)?.plan as Row | null | undefined;
  const dates = ((plan?.dates as Row[] | undefined) ?? []).map((row) => ({
    key: str(row.key),
    date: str(row.date),
    requestId: str(row.request_id) || null,
    state: str(row.state) as FixedDateState,
    pro: str(row.pro),
    canSkip: row.can_skip === true,
  }));
  // As datas são pedidos da mesma cliente: a chave é a mesma, e a tela de cada uma abre neste aparelho.
  mergeSavedRequests(dates.filter((item) => item.requestId).map((item) => ({ id: item.requestId!, token, createdAt: new Date().toISOString() })));
  return {
    offer: invite ? { pro: str(invite.pro), value: Number(invite.value), start: str(invite.start).slice(0, 5), date: str(invite.date), days: list(invite.days) } : null,
    plan: plan
      ? {
          id: str(plan.id),
          status: str(plan.status) as FixedStatus,
          pro: str(plan.pro),
          slug: str(plan.slug),
          every: plan.every === 14 ? 14 : 7,
          date: str(plan.date),
          start: str(plan.start).slice(0, 5),
          end: str(plan.end).slice(0, 5),
          value: Number(plan.value),
          endedBy: str(plan.ended_by),
          dates,
        }
      : null,
  };
}

export async function inviteFixed(requestId: string, every: 7 | 14, date: string, start: string): Promise<Result> {
  const token = tokenFor(requestId);
  if (!token) return noToken;
  const { error } = await supabase!.rpc("fixed_invite", { p_id: requestId, p_token: token, p_every: every, p_date: date, p_start: start });
  return done(error);
}

export async function endFixed(requestId: string): Promise<Result> {
  const token = tokenFor(requestId);
  if (!token) return noToken;
  const { error } = await supabase!.rpc("fixed_client_end", { p_id: requestId, p_token: token });
  return done(error);
}

export async function skipFixed(requestId: string, date: string, skip: boolean): Promise<Result> {
  const token = tokenFor(requestId);
  if (!token) return noToken;
  const { error } = await supabase!.rpc("fixed_skip", { p_id: requestId, p_token: token, p_date: date, p_skip: skip });
  return done(error);
}

/** A fixa não pode nesse dia: pede outra só para ele, e as diaristas da região são avisadas. */
export async function otherForDay(requestId: string, date: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const token = tokenFor(requestId);
  if (!token) return { ok: false, error: "Pedido não encontrado." };
  const { data, error } = await supabase!.rpc("fixed_other", { p_id: requestId, p_token: token, p_date: date });
  if (error || typeof data !== "string") return { ok: false, error: errorMessage(error?.message) };
  mergeSavedRequests([{ id: data, token, createdAt: new Date().toISOString() }]);
  pushNotify("novo_pedido", { id: data, token });
  return { ok: true, id: data };
}

/** Diarista: convites para responder e clientes fixas. */
export async function getFixedPro(): Promise<FixedInvite[]> {
  if (isDemoMode() || !supabase) return [];
  const { data } = await supabase.rpc("fixed_pro");
  return (Array.isArray(data) ? (data as Row[]) : []).map((row) => ({
    id: str(row.id),
    status: row.status === "ativa" ? "ativa" : "convite",
    client: str(row.client),
    every: row.every === 14 ? 14 : 7,
    date: str(row.date),
    start: str(row.start).slice(0, 5),
    end: str(row.end).slice(0, 5),
    value: Number(row.value),
    service: str(row.service),
    neighborhood: str(row.neighborhood),
    busy: list(row.busy),
    next: str(row.next) || null,
  }));
}

export async function answerFixed(planId: string, accept: boolean): Promise<{ ok: true; dates: number } | { ok: false; error: string }> {
  const { data, error } = await supabase!.rpc("fixed_answer", { p_plan: planId, p_accept: accept });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true, dates: Number(data ?? 0) };
}

export async function endFixedPro(planId: string): Promise<Result> {
  const { error } = await supabase!.rpc("fixed_pro_end", { p_plan: planId });
  return done(error);
}
