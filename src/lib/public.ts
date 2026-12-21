// O lado do cliente: página pública da diarista, pedido de faxina, acompanhamento e avaliação.
import { reviewFromRow } from "./backend";
import { DEMO_SLUG, readDemo, writeDemo } from "./demo";
import { addDays, DEFAULT_SLOTS, DEFAULT_WORK_DAYS, enabledServices, newId, normalizeServices, ratingSummary, todayKey, weekdayOf, type BookingRequest, type JobStatus, type PixKeyType, type Review, type Service, type Slot } from "./model";
import { demoChosen, liveEnabled, supabase } from "./supabase";

export interface PublicProfile {
  slug: string;
  name: string;
  neighborhoods: string[];
  dailyRate: number;
  workDays: number[];
  slots: Slot[];
  services: Service[];
  busy: string[];
  accepting: boolean;
  rating: { average: string; count: number };
  reviews: Review[];
}

export interface BookingInput {
  name: string;
  phone: string;
  date: string;
  start: string;
  end: string;
  size: string;
  rooms: number;
  frequency: string;
  address: string;
  neighborhood: string;
  notes: string;
  serviceId: string | null;
}

export interface BookingView {
  id: string;
  status: BookingRequest["status"];
  date: string;
  start: string;
  end: string;
  value: number;
  size: string;
  rooms: number;
  frequency: string;
  address: string;
  neighborhood: string;
  name: string;
  phone: string;
  proName: string;
  proPhone: string;
  pixKey: string;
  pixKeyType: PixKeyType;
  pixCity: string;
  jobStatus: JobStatus | null;
  colleague: string | null;
  service: string | null;
  reviewed: boolean;
}

export const BOOKING_WINDOW_DAYS = 28;

export function bookableDays(profile: PublicProfile): { key: string; free: boolean }[] {
  const today = todayKey();
  const busy = new Set(profile.busy);
  return Array.from({ length: BOOKING_WINDOW_DAYS }, (_, index) => addDays(today, index + 1)).map((key) => ({
    key,
    free: profile.workDays.includes(weekdayOf(key)) && !busy.has(key),
  }));
}

function useDemoFor(slug: string): boolean {
  return !liveEnabled || (demoChosen() && slug === DEMO_SLUG);
}

// ---------- Pedidos lembrados neste aparelho ----------

const MINE_KEY = "lustrei-meus-pedidos";

export interface SavedBooking {
  id: string;
  token: string;
  createdAt: string;
}

export interface ClientMemory {
  name: string;
  phone: string;
  address: string;
  neighborhood: string;
  bookings: SavedBooking[];
}

function readMine(): Record<string, ClientMemory> {
  try {
    return JSON.parse(window.localStorage.getItem(MINE_KEY) ?? "{}") as Record<string, ClientMemory>;
  } catch {
    return {};
  }
}

export function getClientMemory(slug: string): ClientMemory | null {
  return readMine()[slug] ?? null;
}

export function rememberBooking(slug: string, input: BookingInput, saved: SavedBooking): void {
  const all = readMine();
  const previous = all[slug];
  all[slug] = {
    name: input.name,
    phone: input.phone,
    address: input.address,
    neighborhood: input.neighborhood,
    bookings: [saved, ...(previous?.bookings ?? []).filter((item) => item.id !== saved.id)].slice(0, 20),
  };
  window.localStorage.setItem(MINE_KEY, JSON.stringify(all));
}

// ---------- Perfil público ----------

export async function getPublicProfile(slug: string): Promise<PublicProfile | null> {
  if (useDemoFor(slug)) {
    const data = readDemo();
    const profile = data.profile;
    if (!profile || profile.slug !== slug) return null;
    const counts = new Map<string, number>();
    for (const job of data.jobs) {
      if (job.status === "cancelada" || job.status === "falta") continue;
      counts.set(job.date, (counts.get(job.date) ?? 0) + 1);
    }
    const busy = [...data.blockedDays, ...[...counts].filter(([, count]) => count >= profile.maxPerDay).map(([date]) => date)];
    return {
      slug,
      name: profile.name,
      neighborhoods: profile.neighborhoods,
      dailyRate: profile.dailyRate,
      workDays: profile.workDays,
      slots: profile.slots,
      services: enabledServices(normalizeServices(profile.services, profile.dailyRate)),
      busy,
      accepting: true,
      rating: ratingSummary(data.reviews),
      reviews: data.reviews.slice(0, 3),
    };
  }
  const { data, error } = await supabase!.rpc("public_profile", { p_slug: slug });
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  const reviews = Array.isArray(row.reviews) ? (row.reviews as Record<string, unknown>[]).map(reviewFromRow) : [];
  return {
    slug,
    name: String(row.name ?? ""),
    neighborhoods: (row.neighborhoods as string[]) ?? [],
    dailyRate: Number(row.daily_rate ?? 0),
    workDays: (row.work_days as number[]) ?? DEFAULT_WORK_DAYS,
    slots: Array.isArray(row.slots) && row.slots.length ? (row.slots as Slot[]) : DEFAULT_SLOTS,
    services: enabledServices(normalizeServices(row.services, Number(row.daily_rate ?? 0) || undefined)),
    busy: (row.busy as string[]) ?? [],
    accepting: Boolean(row.accepting),
    rating: { average: row.review_count ? Number(row.rating).toFixed(1).replace(".", ",") : "Novo", count: Number(row.review_count ?? 0) },
    reviews,
  };
}

// ---------- Pedir faxina ----------

export async function createBooking(slug: string, input: BookingInput): Promise<{ ok: true; saved: SavedBooking } | { ok: false; error: string }> {
  if (useDemoFor(slug)) {
    const data = readDemo();
    const profile = data.profile!;
    const id = newId();
    const { serviceId, ...fields } = input;
    const service = enabledServices(normalizeServices(profile.services, profile.dailyRate)).find((item) => item.id === serviceId);
    const request: BookingRequest = { ...fields, id, value: service?.price ?? profile.dailyRate, service: service?.name ?? null, status: "novo", createdAt: new Date().toISOString() };
    writeDemo({ ...data, requests: [request, ...data.requests] });
    // Avisa a aba do app da diarista na hora.
    window.dispatchEvent(new StorageEvent("storage", { key: "lustrei-demo-v2" }));
    const saved = { id, token: id, createdAt: request.createdAt };
    rememberBooking(slug, input, saved);
    return { ok: true, saved };
  }
  const { data, error } = await supabase!.rpc("create_booking_request", {
    p_slug: slug,
    p_name: input.name,
    p_phone: input.phone,
    p_date: input.date,
    p_start: input.start,
    p_end: input.end,
    p_size: input.size,
    p_rooms: input.rooms,
    p_frequency: input.frequency,
    p_address: input.address,
    p_neighborhood: input.neighborhood,
    p_notes: input.notes,
    p_service: input.serviceId,
  });
  if (error || !data) {
    const message = error?.message ?? "";
    if (message.includes("dia_indisponivel")) return { ok: false, error: "Esse dia acabou de ser ocupado. Escolha outro." };
    if (message.includes("pausado")) return { ok: false, error: "A agenda está fechada no momento. Fale direto com a diarista." };
    if (message.includes("servico_indisponivel")) return { ok: false, error: "Esse tipo de faxina não está mais disponível. Escolha outro." };
    if (message.includes("limite")) return { ok: false, error: "Você já tem pedidos esperando resposta. Aguarde a diarista responder." };
    return { ok: false, error: "Não conseguimos enviar. Confira a internet e tente de novo." };
  }
  const row = data as { id: string; token: string };
  const saved = { id: row.id, token: row.token, createdAt: new Date().toISOString() };
  rememberBooking(slug, input, saved);
  return { ok: true, saved };
}

// ---------- Acompanhar ----------

export async function getBooking(slug: string, id: string, token: string): Promise<BookingView | null> {
  if (useDemoFor(slug)) {
    const data = readDemo();
    const request = data.requests.find((item) => item.id === id);
    const profile = data.profile;
    if (!request || !profile) return null;
    const job = data.jobs.find((item) => item.requestId === id);
    return {
      ...request,
      proName: profile.name,
      proPhone: profile.phone,
      pixKey: profile.pixKey,
      pixKeyType: profile.pixKeyType,
      pixCity: profile.pixCity,
      jobStatus: job?.status ?? null,
      colleague: job?.colleague ?? null,
      service: job?.service ?? request.service,
      date: job?.date ?? request.date,
      start: job?.start ?? request.start,
      end: job?.end ?? request.end,
      value: job?.value ?? request.value,
      reviewed: data.reviews.some((review) => review.id === `rv-${id}`),
    };
  }
  const { data, error } = await supabase!.rpc("booking_status", { p_id: id, p_token: token });
  if (error || !data) return null;
  const row = data as Record<string, unknown>;
  return {
    id,
    status: row.status as BookingView["status"],
    date: String(row.date),
    start: String(row.start_time).slice(0, 5),
    end: String(row.end_time).slice(0, 5),
    value: Number(row.value),
    size: String(row.size ?? ""),
    rooms: Number(row.rooms ?? 0),
    frequency: String(row.frequency ?? ""),
    address: String(row.address ?? ""),
    neighborhood: String(row.neighborhood ?? ""),
    name: String(row.name ?? ""),
    phone: String(row.phone ?? ""),
    proName: String(row.pro_name ?? ""),
    proPhone: String(row.pro_phone ?? ""),
    pixKey: String(row.pix_key ?? ""),
    pixKeyType: (row.pix_key_type as PixKeyType) ?? "celular",
    pixCity: String(row.pix_city ?? ""),
    jobStatus: (row.job_status as JobStatus | null) ?? null,
    colleague: (row.colleague as string | null) ?? null,
    service: (row.service as string | null) ?? null,
    reviewed: Boolean(row.reviewed),
  };
}

export async function submitReview(slug: string, id: string, token: string, rating: number, tags: string[], quote: string): Promise<boolean> {
  if (useDemoFor(slug)) {
    const data = readDemo();
    const request = data.requests.find((item) => item.id === id);
    const review: Review = { id: `rv-${id}`, name: request?.name ?? "Cliente", rating, tags, quote, createdAt: new Date().toISOString() };
    writeDemo({ ...data, reviews: [review, ...data.reviews.filter((item) => item.id !== review.id)] });
    return true;
  }
  const { error } = await supabase!.rpc("submit_review", { p_id: id, p_token: token, p_rating: rating, p_tags: tags, p_quote: quote });
  return !error;
}
