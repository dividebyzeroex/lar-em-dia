// Segurança da diarista: pessoa de confiança, "Saí bem" e pedido de ajuda.
import { useEffect, useState } from "react";
import { errorMessage, type Result } from "./market";
import { getPublicLink } from "./model";
import { isDemoMode, supabase } from "./supabase";

type Row = Record<string, unknown>;
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const orNull = (value: unknown): string | null => str(value) || null;

export interface TrustedContact {
  name: string;
  phone: string;
  code: string;
  /** A pessoa escreveu o e-mail dela na página do link. */
  emailOn: boolean;
}

export interface Safety {
  loaded: boolean;
  contact: TrustedContact | null;
  jobs: Record<string, { leftAt: string | null; helpAt: string | null }>;
}

export const safetyLink = (code: string): string => getPublicLink(`acompanhar/${code}`);

const empty: Safety = { loaded: false, contact: null, jobs: {} };
let current = empty;
let loading = false;
const listeners = new Set<(value: Safety) => void>();

function publish(data: unknown): void {
  const row = (data ?? {}) as { contact?: Row | null; jobs?: Row[] };
  current = {
    loaded: true,
    contact: row.contact ? { name: str(row.contact.name), phone: str(row.contact.phone), code: str(row.contact.code), emailOn: row.contact.email_on === true } : null,
    jobs: Object.fromEntries((row.jobs ?? []).map((job) => [str(job.job_id), { leftAt: orNull(job.left_at), helpAt: orNull(job.help_at) }])),
  };
  listeners.forEach((listener) => listener(current));
}

async function load(): Promise<void> {
  if (isDemoMode() || !supabase || loading) return;
  loading = true;
  const { data, error } = await supabase.rpc("my_safety");
  loading = false;
  if (!error) publish(data);
}

/** Carrega de novo a cada tela aberta e divide o mesmo resultado entre os cartões. */
export function useSafety(): Safety {
  const [value, setValue] = useState(current);
  useEffect(() => {
    listeners.add(setValue);
    void load();
    return () => {
      listeners.delete(setValue);
    };
  }, []);
  return value;
}

async function call(name: string, args: Record<string, unknown>): Promise<Result> {
  if (!supabase) return { ok: false, error: "Sem conexão agora." };
  const { data, error } = await supabase.rpc(name, args);
  if (error) return { ok: false, error: errorMessage(error.message) };
  publish(data);
  return { ok: true };
}

export const setTrusted = (name: string, phone: string): Promise<Result> => call("safety_set_contact", { p_name: name, p_phone: phone });
export const leftWell = (jobId: string): Promise<Result> => call("safety_left", { p_job: jobId });
export const askHelp = (jobId: string): Promise<Result> => call("safety_help", { p_job: jobId });
export const helpOver = (jobId: string): Promise<Result> => call("safety_ok", { p_job: jobId });

export async function removeTrusted(): Promise<Result> {
  if (!supabase) return { ok: false, error: "Sem conexão agora." };
  const { error } = await supabase.rpc("safety_remove_contact");
  if (error) return { ok: false, error: errorMessage(error.message) };
  await load();
  return { ok: true };
}

export interface WatchedJob {
  neighborhood: string;
  start: string;
  end: string;
  arrivedAt: string | null;
  leftAt: string | null;
  helpAt: string | null;
  address: string;
  paid: boolean;
  late: boolean;
}

export interface WatchPage {
  pro: string;
  phone: string;
  name: string;
  emailOn: boolean;
  jobs: WatchedJob[];
}

/** null: link que não vale mais. "erro": sem internet. */
export async function getWatchPage(code: string): Promise<WatchPage | null | "erro"> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("safety_page", { p_code: code });
  if (error) return "erro";
  if (!data) return null;
  const row = data as Row;
  return {
    pro: str(row.pro),
    phone: str(row.phone),
    name: str(row.name),
    emailOn: row.email_on === true,
    jobs: (Array.isArray(row.jobs) ? (row.jobs as Row[]) : []).map((job) => ({
      neighborhood: str(job.neighborhood),
      start: str(job.start),
      end: str(job.end),
      arrivedAt: orNull(job.arrived_at),
      leftAt: orNull(job.left_at),
      helpAt: orNull(job.help_at),
      address: str(job.address),
      paid: job.paid === true,
      late: job.late === true,
    })),
  };
}

export async function setWatchEmail(code: string, email: string): Promise<Result> {
  if (!supabase) return { ok: false, error: "Sem conexão agora." };
  const { error } = await supabase.rpc("safety_email", { p_code: code, p_email: email });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}
