// Onde os dados da diarista ficam guardados: no navegador (demonstração) ou no Supabase (de verdade).
import { readDemo, writeDemo } from "./demo";
import { addDays, DEFAULT_SLOTS, DEFAULT_WORK_DAYS, todayKey, type BookingRequest, type Client, type Job, type PixKeyType, normalizeServices, type PlanStatus, type Profile, type Review, type Slot } from "./model";
import { supabase } from "./supabase";

export interface AppData {
  profile: Profile | null;
  clients: Client[];
  jobs: Job[];
  requests: BookingRequest[];
  reviews: Review[];
  blockedDays: string[];
}

export const EMPTY_DATA: AppData = { profile: null, clients: [], jobs: [], requests: [], reviews: [], blockedDays: [] };

export interface Backend {
  load(): Promise<AppData>;
  saveProfile(profile: Profile): Promise<string | null>;
  saveJob(job: Job): Promise<boolean>;
  saveRequest(request: BookingRequest): Promise<boolean>;
  saveClient(client: Client): Promise<boolean>;
  setBlocked(date: string, blocked: boolean): Promise<boolean>;
}

// ---------- Demonstração ----------

function patchDemo(change: (data: AppData) => AppData): Promise<boolean> {
  writeDemo(change(readDemo()));
  return Promise.resolve(true);
}

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((entry) => entry.id === item.id) ? list.map((entry) => (entry.id === item.id ? item : entry)) : [...list, item];
}

export const demoBackend: Backend = {
  load: () => Promise.resolve(readDemo()),
  saveProfile: (profile) => patchDemo((data) => ({ ...data, profile })).then(() => null),
  saveJob: (job) => patchDemo((data) => ({ ...data, jobs: upsert(data.jobs, job) })),
  saveRequest: (request) => patchDemo((data) => ({ ...data, requests: upsert(data.requests, request) })),
  saveClient: (client) => patchDemo((data) => ({ ...data, clients: upsert(data.clients, client) })),
  setBlocked: (date, blocked) =>
    patchDemo((data) => ({
      ...data,
      blockedDays: blocked ? [...new Set([...data.blockedDays, date])] : data.blockedDays.filter((item) => item !== date),
    })),
};

// ---------- Supabase ----------

type Row = Record<string, unknown>;
const str = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);
const num = (value: unknown, fallback = 0): number => (value === null || value === undefined || value === "" ? fallback : Number(value));
const time = (value: unknown): string => str(value).slice(0, 5);

export function profileFromRow(row: Row): Profile {
  return {
    id: str(row.id),
    name: str(row.name),
    phone: str(row.phone),
    slug: str(row.slug),
    neighborhoods: Array.isArray(row.neighborhoods) ? (row.neighborhoods as string[]) : [],
    dailyRate: num(row.daily_rate, 180),
    pixKey: str(row.pix_key),
    pixKeyType: (str(row.pix_key_type, "celular") as PixKeyType),
    pixCity: str(row.pix_city, "São Paulo"),
    workDays: Array.isArray(row.work_days) ? (row.work_days as number[]) : DEFAULT_WORK_DAYS,
    slots: Array.isArray(row.slots) && row.slots.length > 0 ? (row.slots as Slot[]) : DEFAULT_SLOTS,
    maxPerDay: num(row.max_per_day, 1),
    colleagues: Array.isArray(row.colleagues) ? (row.colleagues as Profile["colleagues"]) : [],
    services: normalizeServices(row.services, num(row.daily_rate, 180)),
    planStatus: str(row.plan_status, "trial") as PlanStatus,
    trialEndsAt: (row.trial_ends_at as string | null) ?? null,
    paidUntil: (row.paid_until as string | null) ?? null,
    createdAt: str(row.created_at),
  };
}

function jobFromRow(row: Row): Job {
  return {
    id: str(row.id),
    clientId: (row.client_id as string | null) ?? null,
    requestId: (row.request_id as string | null) ?? null,
    clientName: str(row.client_name),
    clientPhone: str(row.client_phone),
    date: str(row.date),
    start: time(row.start_time),
    end: time(row.end_time),
    address: str(row.address),
    neighborhood: str(row.neighborhood),
    value: num(row.value),
    status: str(row.status, "confirmada") as Job["status"],
    size: str(row.size, "Média"),
    rooms: num(row.rooms, 3),
    frequency: str(row.frequency, "Só uma vez"),
    arrivedAt: (row.arrived_at as string | null) ?? null,
    paidAt: (row.paid_at as string | null) ?? null,
    colleague: (row.colleague as string | null) ?? null,
    service: (row.service as string | null) ?? null,
    notes: str(row.notes),
  };
}

export function requestFromRow(row: Row): BookingRequest {
  return {
    id: str(row.id),
    name: str(row.name),
    phone: str(row.phone),
    date: str(row.date),
    start: time(row.start_time),
    end: time(row.end_time),
    address: str(row.address),
    neighborhood: str(row.neighborhood),
    size: str(row.size, "Média"),
    rooms: num(row.rooms, 3),
    frequency: str(row.frequency, "Só uma vez"),
    value: num(row.value),
    notes: str(row.notes),
    service: (row.service as string | null) ?? null,
    status: str(row.status, "novo") as BookingRequest["status"],
    createdAt: str(row.created_at),
  };
}

function clientFromRow(row: Row): Client {
  return {
    id: str(row.id),
    name: str(row.name),
    phone: str(row.phone),
    address: str(row.address),
    neighborhood: str(row.neighborhood),
    notes: str(row.notes),
    createdAt: str(row.created_at),
  };
}

export function reviewFromRow(row: Row): Review {
  return {
    id: str(row.id),
    name: str(row.name),
    rating: num(row.rating, 5),
    quote: str(row.quote),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    createdAt: str(row.created_at),
  };
}

async function ownerId(): Promise<string | null> {
  const { data } = await supabase!.auth.getUser();
  return data.user?.id ?? null;
}

function report(error: { message: string } | null): boolean {
  if (error) console.error("[lustrei]", error.message);
  return !error;
}

export const liveBackend: Backend = {
  async load() {
    const db = supabase!;
    const uid = await ownerId();
    if (!uid) return EMPTY_DATA;
    const since = addDays(todayKey(), -120);
    const [profile, clients, jobs, requests, reviews, blocked] = await Promise.all([
      db.from("profiles").select("*").eq("id", uid).maybeSingle(),
      db.from("clients").select("*").order("name"),
      db.from("jobs").select("*").gte("date", since).order("date").order("start_time"),
      db.from("booking_requests").select("id,name,phone,date,start_time,end_time,address,neighborhood,size,rooms,frequency,value,notes,service,status,created_at").gte("created_at", addDays(todayKey(), -90)).order("created_at", { ascending: false }),
      db.from("reviews").select("*").order("created_at", { ascending: false }).limit(50),
      db.from("blocked_days").select("date").gte("date", todayKey()),
    ]);
    const firstError = [profile, clients, jobs, requests, reviews, blocked].find((result) => result.error)?.error;
    if (firstError) throw new Error(firstError.message);
    return {
      profile: profile.data ? profileFromRow(profile.data as Row) : null,
      clients: (clients.data ?? []).map((row) => clientFromRow(row as Row)),
      jobs: (jobs.data ?? []).map((row) => jobFromRow(row as Row)),
      requests: (requests.data ?? []).map((row) => requestFromRow(row as Row)),
      reviews: (reviews.data ?? []).map((row) => reviewFromRow(row as Row)),
      blockedDays: (blocked.data ?? []).map((row) => str((row as Row).date)),
    };
  },

  async saveProfile(profile) {
    const { error } = await supabase!.from("profiles").upsert({
      id: profile.id,
      name: profile.name.trim(),
      phone: profile.phone,
      slug: profile.slug,
      neighborhoods: profile.neighborhoods,
      daily_rate: profile.dailyRate,
      pix_key: profile.pixKey,
      pix_key_type: profile.pixKeyType,
      pix_city: profile.pixCity,
      work_days: profile.workDays,
      slots: profile.slots,
      max_per_day: profile.maxPerDay,
      colleagues: profile.colleagues,
      services: profile.services,
    });
    if (!error) return null;
    console.error("[lustrei]", error.message);
    if (error.code === "23505") return "Esse endereço de link já é de outra pessoa. Escolha outro.";
    return "Não conseguimos salvar. Tente de novo.";
  },

  async saveJob(job) {
    const uid = await ownerId();
    const { error } = await supabase!.from("jobs").upsert({
      id: job.id,
      owner: uid,
      client_id: job.clientId,
      request_id: job.requestId,
      client_name: job.clientName,
      client_phone: job.clientPhone,
      date: job.date,
      start_time: job.start,
      end_time: job.end,
      address: job.address,
      neighborhood: job.neighborhood,
      value: job.value,
      status: job.status,
      size: job.size,
      rooms: job.rooms,
      frequency: job.frequency,
      arrived_at: job.arrivedAt,
      paid_at: job.paidAt,
      colleague: job.colleague,
      service: job.service,
      notes: job.notes,
    });
    return report(error);
  },

  async saveRequest(request) {
    const { error } = await supabase!.from("booking_requests").update({ status: request.status }).eq("id", request.id);
    return report(error);
  },

  async saveClient(client) {
    const uid = await ownerId();
    const { error } = await supabase!.from("clients").upsert({
      id: client.id,
      owner: uid,
      name: client.name.trim(),
      phone: client.phone,
      address: client.address,
      neighborhood: client.neighborhood,
      notes: client.notes,
    });
    return report(error);
  },

  async setBlocked(date, blocked) {
    const uid = await ownerId();
    const { error } = blocked
      ? await supabase!.from("blocked_days").upsert({ owner: uid, date })
      : await supabase!.from("blocked_days").delete().eq("date", date);
    return report(error);
  },
};
