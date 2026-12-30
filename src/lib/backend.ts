// Onde os dados da diarista ficam guardados: no navegador (demonstração) ou no Supabase (de verdade).
import { readDemo, writeDemo } from "./demo";
import { getServiceTypes } from "./market";
import { addDays, houseFromRow, DEFAULT_SLOTS, DEFAULT_WORK_DAYS, todayKey, type BookingRequest, type Client, type Job, type LaunchInfo, type PixKeyType, normalizeServices, type PlanStatus, type Profile, MAX_PER_CLIENT_WEEK, newId, weekKey, type Review, type Slot } from "./model";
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
  /** Devolve a mensagem de erro, ou null quando salvou. */
  saveJob(job: Job): Promise<string | null>;
  /** Anota a cliente fixa e devolve quantas faxinas entraram na agenda, ou o que deu errado. */
  createRepeat(job: Job, every: number): Promise<number | string>;
  /** Tira da agenda as próximas faxinas da cliente fixa. */
  stopRepeat(repeatId: string): Promise<string | null>;
  saveClient(client: Client): Promise<boolean>;
  setBlocked(date: string, blocked: boolean): Promise<boolean>;
}

export const LIMIT_MESSAGE = `Essa cliente já tem ${MAX_PER_CLIENT_WEEK} faxinas com você nesta semana. O limite protege você e ela.`;

/** Quantas faxinas a diarista já tem com a mesma cliente na semana da faxina (sem contar ela mesma). */
export function clientWeekCount(jobs: Job[], job: Pick<Job, "id" | "date" | "clientPhone" | "clientId">): number {
  const digits = job.clientPhone.replace(/\D/g, "").slice(-9);
  const week = weekKey(job.date);
  return jobs.filter(
    (other) =>
      other.id !== job.id &&
      other.status !== "cancelada" &&
      other.status !== "falta" &&
      weekKey(other.date) === week &&
      ((digits.length >= 9 && other.clientPhone.replace(/\D/g, "").slice(-9) === digits) || (job.clientId !== null && other.clientId === job.clientId)),
  ).length;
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
  saveJob: (job) => {
    const data = readDemo();
    if (job.status !== "cancelada" && job.status !== "falta" && clientWeekCount(data.jobs, job) >= MAX_PER_CLIENT_WEEK) return Promise.resolve(LIMIT_MESSAGE);
    writeDemo({ ...data, jobs: upsert(data.jobs, job) });
    return Promise.resolve(null);
  },
  createRepeat: (job, every) => {
    const data = readDemo();
    const today = todayKey();
    const repeatId = newId();
    const jobs = [...data.jobs];
    let count = 0;
    for (let date = job.date; date <= addDays(today, 56); date = addDays(date, every)) {
      const next: Job = { ...job, id: newId(), repeatId, date, status: date > today ? "esperando" : "confirmada" };
      if (data.blockedDays.includes(date) || clientWeekCount(jobs, next) >= MAX_PER_CLIENT_WEEK) continue;
      jobs.push(next);
      count += 1;
    }
    if (count === 0) return Promise.resolve(LIMIT_MESSAGE);
    writeDemo({ ...data, jobs });
    return Promise.resolve(count);
  },
  stopRepeat: (repeatId) => {
    const data = readDemo();
    const today = todayKey();
    writeDemo({ ...data, jobs: data.jobs.filter((job) => job.repeatId !== repeatId || job.date <= today || (job.status !== "esperando" && job.status !== "confirmada")) });
    return Promise.resolve(null);
  },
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

function launchFromRow(value: unknown): LaunchInfo | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Row;
  return {
    city: str(row.city),
    pilot: Array.isArray(row.pilot) ? row.pilot.map((name) => str(name)) : [],
    goal: num(row.goal, 50),
    count: num(row.count),
    position: row.position === null || row.position === undefined ? null : num(row.position),
    founderDays: num(row.founder_days, 30),
  };
}

export function profileFromRow(row: Row): Profile {
  return {
    id: str(row.id),
    name: str(row.name),
    phone: str(row.phone),
    slug: str(row.slug),
    neighborhoods: Array.isArray(row.neighborhoods) ? (row.neighborhoods as string[]) : [],
    extraCities: Array.isArray(row.extra_cities) ? (row.extra_cities as string[]) : [],
    dailyRate: num(row.daily_rate, 180),
    pixKey: str(row.pix_key),
    pixKeyType: (str(row.pix_key_type, "celular") as PixKeyType),
    pixCity: str(row.pix_city, "São Paulo"),
    workDays: Array.isArray(row.work_days) ? (row.work_days as number[]) : DEFAULT_WORK_DAYS,
    slots: Array.isArray(row.slots) && row.slots.length > 0 ? (row.slots as Slot[]) : DEFAULT_SLOTS,
    maxPerDay: num(row.max_per_day, 1),
    colleagues: Array.isArray(row.colleagues) ? (row.colleagues as Profile["colleagues"]) : [],
    services: normalizeServices(row.services, num(row.daily_rate, 180)),
    city: str(row.city),
    planStatus: str(row.plan_status, "trial") as PlanStatus,
    blockedAt: (row.blocked_at as string | null) ?? null,
    trialEndsAt: (row.trial_ends_at as string | null) ?? null,
    trialPausedAt: (row.trial_paused_at as string | null) ?? null,
    paidUntil: (row.paid_until as string | null) ?? null,
    paymentIssue: (row.payment_issue as string | null) ?? null,
    cancelAt: (row.cancel_at as string | null) ?? null,
    referredBy: (row.referred_by as string | null) ?? null,
    createdAt: str(row.created_at),
    founder: row.founder === true,
    launch: launchFromRow(row.launch_info),
  };
}

function jobFromRow(row: Row, pays: Record<string, Row> = {}): Job {
  const pay = pays[str(row.id)];
  return {
    appPay: pay ? { amount: num(pay.amount), price: num(pay.price), method: pay.method === "card" ? "card" : "pix", by: str(pay.by), paidAt: (pay.paid_at as string | null) ?? null } : null,
    id: str(row.id),
    clientId: (row.client_id as string | null) ?? null,
    requestId: (row.request_id as string | null) ?? null,
    repeatId: (row.repeat_id as string | null) ?? null,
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
    house: houseFromRow(row.details),
    clientConfirmedAt: (row.client_confirmed_at as string | null) ?? null,
    clientReport: (row.client_report as Job["clientReport"]) ?? null,
    contactUntil: (row.contact_until as string | null) ?? null,
    contactOkAt: (row.contact_ok_at as string | null) ?? null,
    clientWaitingAt: (row.client_waiting_at as string | null) ?? null,
    etaAt: (row.eta_at as string | null) ?? null,
    receiverName: str(row.receiver_name),
    receiverPhone: str(row.receiver_phone),
    clientDiscount: num(row.client_discount),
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
    status: str(row.status, "aberto") as BookingRequest["status"],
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
    // O catálogo de tipos precisa estar carregado para montar Meus serviços.
    await getServiceTypes();
    const [profile, clients, jobs, requests, reviews, blocked, pays] = await Promise.all([
      db.from("profiles").select("*,launch_info").eq("id", uid).maybeSingle(),
      db.from("clients").select("*").order("name"),
      db.from("jobs").select("*").gte("date", since).order("date").order("start_time"),
      db.from("booking_requests").select("id,name,phone,date,start_time,end_time,address,neighborhood,size,rooms,frequency,value,notes,service,status,created_at").eq("status", "aceito").gte("created_at", addDays(todayKey(), -90)).order("created_at", { ascending: false }),
      db.from("reviews").select("*").order("created_at", { ascending: false }).limit(50),
      db.from("blocked_days").select("date").gte("date", todayKey()),
      db.rpc("my_job_payments"),
    ]);
    // Sem isto a tela diria para cobrar uma faxina já paga: melhor avisar do erro.
    if (pays.error) throw new Error(pays.error.message);
    const firstError = [profile, clients, jobs, requests, reviews, blocked].find((result) => result.error)?.error;
    if (firstError) throw new Error(firstError.message);
    return {
      profile: profile.data ? profileFromRow(profile.data as Row) : null,
      clients: (clients.data ?? []).map((row) => clientFromRow(row as Row)),
      jobs: (jobs.data ?? []).map((row) => jobFromRow(row as Row, (pays.data ?? {}) as Record<string, Row>)),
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
      extra_cities: profile.extraCities,
      daily_rate: profile.dailyRate,
      pix_key: profile.pixKey,
      pix_key_type: profile.pixKeyType,
      pix_city: profile.pixCity,
      work_days: profile.workDays,
      slots: profile.slots,
      max_per_day: profile.maxPerDay,
      colleagues: profile.colleagues,
      services: profile.services,
      city: profile.city.trim(),
    });
    if (!error) return null;
    console.error("[lustrei]", error.message);
    if (error.message.includes("cidade_fechada")) return "O cadastro ainda não está aberto nessa cidade.";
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
    if (!error) return null;
    console.error("[lustrei]", error.message);
    if (error.message.includes("faxina_passada")) return "Esta faxina já foi passada para outra diarista. Se foi engano, fale com o suporte.";
    return error.message.includes("limite_semana") ? LIMIT_MESSAGE : "Não conseguimos salvar. Confira a internet e tente de novo.";
  },

  async createRepeat(job, every) {
    const { data, error } = await supabase!.rpc("repeat_create", {
      p: { client_id: job.clientId, client_name: job.clientName, client_phone: job.clientPhone, address: job.address, neighborhood: job.neighborhood, value: job.value, size: job.size, rooms: job.rooms, start: job.start, end: job.end, date: job.date, every },
    });
    if (!error) return Number((data as Row).count) || 0;
    console.error("[lustrei]", error.message);
    if (error.message.includes("dia_invalido")) return "Escolha um dia de hoje até 8 semanas à frente.";
    if (error.message.includes("sem_vaga")) return "Nenhum dia entrou na agenda: os dias estão fechados ou essa cliente já tem 2 faxinas na semana.";
    if (error.message.includes("muitas_fixas")) return "Você já tem 60 clientes fixas anotadas. Pare uma antes de anotar outra.";
    return "Não conseguimos salvar. Confira o nome, o valor e a internet.";
  },

  async stopRepeat(repeatId) {
    const { error } = await supabase!.rpc("repeat_stop", { p_id: repeatId });
    if (!error) return null;
    console.error("[lustrei]", error.message);
    return "Não conseguimos parar agora. Tente de novo.";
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
