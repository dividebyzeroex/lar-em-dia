// Amiga da faxina: colegas de confiança para indicar uma solicitação ou passar uma faxina confirmada.
import { readDemo, writeDemo } from "./demo";
import { errorMessage, isDemoMarket, type Result } from "./market";
import { addDays, houseFromRow, todayKey, type HouseDetails, type Job } from "./model";
import { proPhotoUrl } from "./photo";
import { pushNotify } from "./push";
import { supabase } from "./supabase";

export interface Friend {
  id: string;
  proId: string;
  status: "pendente" | "aceita";
  direction: "enviado" | "recebido";
  name: string;
  slug: string;
  photo?: string | null;
  city: string;
  neighborhoods: string[];
  rating: number | null;
  jobsDone: number;
  active: boolean;
}

export interface JobOffer {
  id: string;
  direction: "enviado" | "recebido";
  note: string;
  jobId: string;
  otherName: string;
  clientName: string;
  date: string;
  start: string;
  end: string;
  neighborhood: string;
  service: string;
  value: number;
  frequency: string;
  size: string;
  rooms: number;
  house: HouseDetails | null;
}

export interface FriendsData {
  friends: Friend[];
  offers: JobOffer[];
}

type Row = Record<string, unknown>;
const text = (value: unknown, fallback = "") => (typeof value === "string" ? value : fallback);

function friendFromRow(row: Row): Friend {
  return {
    id: text(row.id),
    proId: text(row.pro_id),
    status: text(row.status) === "aceita" ? "aceita" : "pendente",
    direction: text(row.direction) === "recebido" ? "recebido" : "enviado",
    name: text(row.name),
    slug: text(row.slug),
    photo: proPhotoUrl(row.photo),
    city: text(row.city),
    neighborhoods: Array.isArray(row.neighborhoods) ? (row.neighborhoods as string[]) : [],
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    jobsDone: Number(row.jobs_done ?? 0),
    active: row.active !== false,
  };
}

function offerFromRow(row: Row): JobOffer {
  return {
    id: text(row.id),
    direction: text(row.direction) === "recebido" ? "recebido" : "enviado",
    note: text(row.note),
    jobId: text(row.job_id),
    otherName: text(row.other_name),
    clientName: text(row.client_name),
    date: text(row.date),
    start: text(row.start_time).slice(0, 5),
    end: text(row.end_time).slice(0, 5),
    neighborhood: text(row.neighborhood),
    service: text(row.service, "Faxina"),
    value: Number(row.value ?? 0),
    frequency: text(row.frequency),
    size: text(row.size, "Média"),
    rooms: Number(row.rooms ?? 3),
    house: houseFromRow(row.details),
  };
}

const FRIEND_ERRORS: Record<string, string> = {
  amiga_nao_encontrada: "Não achamos essa diarista. Confira o link que ela mandou.",
  amiga_voce_mesma: "Esse é o seu próprio link.",
  muitos_convites: "Você tem muitos convites sem resposta. Espere algumas amigas aceitarem.",
  nao_e_amiga: "Vocês ainda não são amigas no Lustrei.",
  amiga_indisponivel: "A conta dela está pausada agora.",
  amiga_outra_cidade: "Ela atende em outra cidade.",
  amiga_nao_faz: "Ela não faz esse tipo de faxina.",
  amiga_ocupada: "Ela já está com a agenda cheia nesse dia ou já tem 2 faxinas com essa cliente na semana.",
  amiga_ja_respondeu: "Ela já respondeu a esse pedido.",
  faxina_nao_passa: "Essa faxina não pode mais ser passada.",
};

function friendError(raw: string | undefined): string {
  const code = Object.keys(FRIEND_ERRORS).find((key) => raw?.includes(key));
  return code ? FRIEND_ERRORS[code]! : errorMessage(raw);
}

async function rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: string | null }> {
  const { data, error } = await supabase!.rpc(name, args);
  return { data, error: error ? friendError(error.message) : null };
}

/** Tira o apelido do link que a amiga mandou (aceita o link inteiro ou só o nome). */
export function slugFromLink(value: string): string {
  return value.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop()!.toLowerCase();
}

// ---------- Demonstração ----------

const DEMO_KEY = "lustrei-demo-amigas-v1";

interface DemoFriends extends FriendsData {
  shares: Record<string, string>;
}

function demoSeed(): DemoFriends {
  const day = addDays(todayKey(), 2);
  return {
    friends: [
      { id: "amz-joana", proId: "pro-joana", status: "aceita", direction: "enviado", name: "Joana Ribeiro", slug: "joana", city: "São Paulo", neighborhoods: ["Mooca", "Tatuapé"], rating: 4.9, jobsDone: 87, active: true },
      { id: "amz-rita", proId: "pro-rita", status: "pendente", direction: "recebido", name: "Rita Souza", slug: "rita", city: "São Paulo", neighborhoods: ["Pinheiros"], rating: 4.7, jobsDone: 31, active: true },
    ],
    offers: [
      {
        id: "of-joana",
        direction: "recebido",
        note: "Minha filha ficou doente, consegue ir no meu lugar?",
        jobId: "job-da-joana",
        otherName: "Joana",
        clientName: "Sônia",
        date: day,
        start: "08:00",
        end: "14:00",
        neighborhood: "Mooca",
        service: "Faxina padrão",
        value: 200,
        frequency: "Só uma vez",
        size: "Média",
        rooms: 4,
        house: { bedrooms: 2, livingRooms: 1, bathrooms: 2, extras: ["louca"] },
      },
    ],
    shares: {},
  };
}

function readDemoFriends(): DemoFriends {
  try {
    const raw = JSON.parse(window.localStorage.getItem(DEMO_KEY) ?? "null") as DemoFriends | null;
    if (raw && Array.isArray(raw.friends)) return raw;
  } catch {
    // dados velhos: recomeça
  }
  return demoSeed();
}

function writeDemoFriends(value: DemoFriends): void {
  window.localStorage.setItem(DEMO_KEY, JSON.stringify(value));
  window.dispatchEvent(new Event("lustrei-amigas"));
}

// ---------- API ----------

export async function getFriends(): Promise<FriendsData> {
  if (isDemoMarket()) {
    const data = readDemoFriends();
    return { friends: data.friends, offers: data.offers };
  }
  const { data, error } = await rpc("my_friends");
  if (error || !data) return { friends: [], offers: [] };
  const row = data as Row;
  return {
    friends: Array.isArray(row.friends) ? (row.friends as Row[]).map(friendFromRow) : [],
    offers: Array.isArray(row.offers) ? (row.offers as Row[]).map(offerFromRow) : [],
  };
}

export async function addFriend(link: string): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  const slug = slugFromLink(link);
  if (!slug) return { ok: false, error: "Cole o link da página dela no Lustrei." };
  if (isDemoMarket()) {
    const data = readDemoFriends();
    const existing = data.friends.find((friend) => friend.slug === slug);
    if (existing) return { ok: true, status: existing.status === "aceita" ? "ja_amigas" : "pendente" };
    const name = slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-.*/, "");
    data.friends.push({ id: `amz-${Date.now()}`, proId: `pro-${slug}`, status: "pendente", direction: "enviado", name, slug, city: "São Paulo", neighborhoods: [], rating: null, jobsDone: 0, active: true });
    writeDemoFriends(data);
    return { ok: true, status: "pendente" };
  }
  const { data, error } = await rpc("add_friend", { p_slug: slug });
  return error ? { ok: false, error } : { ok: true, status: String(data) };
}

export async function answerFriend(id: string, accept: boolean): Promise<Result> {
  if (isDemoMarket()) {
    const data = readDemoFriends();
    data.friends = accept ? data.friends.map((friend) => (friend.id === id ? { ...friend, status: "aceita" } : friend)) : data.friends.filter((friend) => friend.id !== id);
    writeDemoFriends(data);
    return { ok: true };
  }
  const { error } = await rpc("answer_friend", { p_id: id, p_accept: accept });
  return error ? { ok: false, error } : { ok: true };
}

export async function removeFriend(id: string): Promise<Result> {
  if (isDemoMarket()) {
    const data = readDemoFriends();
    const gone = data.friends.find((friend) => friend.id === id);
    data.friends = data.friends.filter((friend) => friend.id !== id);
    data.offers = data.offers.filter((offer) => !gone || !gone.name.startsWith(offer.otherName));
    writeDemoFriends(data);
    return { ok: true };
  }
  const { error } = await rpc("remove_friend", { p_id: id });
  return error ? { ok: false, error } : { ok: true };
}

/** Indica uma solicitação aberta para uma amiga: ela vê destacada e manda o preço dela. */
export async function shareRequest(requestId: string, friend: Friend): Promise<Result> {
  if (isDemoMarket()) {
    const data = readDemoFriends();
    data.shares[requestId] = friend.name;
    writeDemoFriends(data);
    return { ok: true };
  }
  const { error } = await rpc("share_request", { p_request: requestId, p_friend: friend.proId });
  if (error) return { ok: false, error };
  pushNotify("indicacao", { requestId, friendId: friend.proId });
  return { ok: true };
}

/** Oferece uma faxina confirmada para uma amiga. Só muda de mãos quando ela aceitar. */
export async function offerJob(job: Job, friend: Friend, note: string): Promise<Result> {
  if (isDemoMarket()) {
    const data = readDemoFriends();
    data.offers = data.offers.filter((offer) => offer.jobId !== job.id);
    data.offers.push({
      id: `of-${Date.now()}`,
      direction: "enviado",
      note: note.trim(),
      jobId: job.id,
      otherName: friend.name.split(" ")[0] ?? friend.name,
      clientName: job.clientName.split(" ")[0] ?? job.clientName,
      date: job.date,
      start: job.start,
      end: job.end,
      neighborhood: job.neighborhood,
      service: job.service ?? "Faxina",
      value: job.value,
      frequency: job.frequency,
      size: job.size,
      rooms: job.rooms,
      house: job.house ?? null,
    });
    writeDemoFriends(data);
    return { ok: true };
  }
  const { data, error } = await rpc("offer_job", { p_job: job.id, p_friend: friend.proId, p_note: note.trim() });
  if (error) return { ok: false, error };
  if (typeof data === "string") pushNotify("passar_faxina", { offerId: data });
  return { ok: true };
}

export async function cancelOffer(id: string): Promise<Result> {
  if (isDemoMarket()) {
    const data = readDemoFriends();
    data.offers = data.offers.filter((offer) => offer.id !== id);
    writeDemoFriends(data);
    return { ok: true };
  }
  const { error } = await rpc("cancel_job_offer", { p_offer: id });
  return error ? { ok: false, error } : { ok: true };
}

export async function answerOffer(offer: JobOffer, accept: boolean): Promise<Result> {
  if (isDemoMarket()) {
    const data = readDemoFriends();
    data.offers = data.offers.filter((item) => item.id !== offer.id);
    writeDemoFriends(data);
    if (accept) {
      const app = readDemo();
      const job: Job = {
        id: `job-amiga-${Date.now()}`,
        clientId: null,
        requestId: null,
        clientName: offer.clientName,
        clientPhone: "11977776666",
        date: offer.date,
        start: offer.start,
        end: offer.end,
        address: "Rua das Flores, 120",
        neighborhood: offer.neighborhood,
        value: offer.value,
        status: "confirmada",
        size: offer.size,
        rooms: offer.rooms,
        frequency: offer.frequency,
        arrivedAt: null,
        paidAt: null,
        colleague: null,
        service: offer.service,
        notes: `Passada pela ${offer.otherName}.`,
        house: offer.house,
      };
      writeDemo({ ...app, jobs: [...app.jobs, job] });
    }
    return { ok: true };
  }
  const { error } = await rpc("answer_job_offer", { p_offer: offer.id, p_accept: accept });
  return error ? { ok: false, error } : { ok: true };
}

/** Na demonstração, a solicitação que a diarista indicou para a amiga. */
export function demoSharedWith(requestId: string): string | null {
  return isDemoMarket() ? (readDemoFriends().shares[requestId] ?? null) : null;
}
