// "Combinado da casa": o que fazer em cada cômodo, guardado de uma faxina para a outra, e as fotos do antes e depois.
import { errorMessage, getClientMemory, tokenFor, type Result } from "./market";
import type { HouseDetails } from "./model";
import { callApi, isDemoMode, supabase } from "./supabase";

type Row = Record<string, unknown>;
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

export interface HomeItem {
  id: string;
  room: string;
  text: string;
}

export interface HomeAgreement {
  items: HomeItem[];
  care: string[];
  access: string;
  photosOk: boolean;
}

export interface ClientHome extends HomeAgreement {
  saved: boolean;
  /** Lista como estava no dia da faxina. Vazia: a diarista ainda não começou a marcar. */
  dayItems: HomeItem[] | null;
  done: string[];
  note: string;
  photos: number;
  /** Troca de hóspede: a diarista avisa quando o imóvel fica pronto. */
  turn: boolean;
  readyAt: string | null;
}

export interface ProHome extends HomeAgreement {
  accessLater: boolean;
  done: string[];
  note: string;
  photos: number;
  canMark: boolean;
  turn: boolean;
  readyAt: string | null;
}

export interface JobPhoto {
  id: string;
  moment: "antes" | "depois";
  url: string;
}

const itemsFrom = (value: unknown): HomeItem[] => (Array.isArray(value) ? (value as Row[]).map((row) => ({ id: str(row.id), room: str(row.room), text: str(row.text) })) : []);

/** O que costuma entrar em cada cômodo. A cliente toca para pôr na lista. */
export const ROOM_IDEAS: { room: string; ideas: string[] }[] = [
  { room: "Cozinha", ideas: ["Limpar o fogão", "Limpar pia e bancada", "Limpar por fora os armários", "Tirar o lixo", "Lavar o chão"] },
  { room: "Banheiros", ideas: ["Lavar o box", "Lavar o vaso e a pia", "Limpar o espelho", "Trocar as toalhas", "Lavar o chão"] },
  { room: "Quartos", ideas: ["Trocar a roupa de cama", "Tirar o pó dos móveis", "Passar pano no chão", "Limpar embaixo da cama"] },
  { room: "Sala", ideas: ["Tirar o pó dos móveis", "Aspirar o sofá", "Passar pano no chão", "Limpar o vidro da janela"] },
  { room: "Área de serviço", ideas: ["Limpar o tanque", "Limpar a máquina por fora", "Lavar o chão"] },
  { room: "Outro lugar", ideas: [] },
];

export const CARE_IDEAS = ["Não usar cloro no piso", "Pano úmido nos móveis de madeira", "Não mexer na mesa de trabalho", "Fechar o portão por causa do pet"];

/** Cômodos sugeridos conforme a casa do pedido. */
export function roomsFor(house: HouseDetails | null | undefined): { room: string; ideas: string[] }[] {
  return ROOM_IDEAS.filter((item) => !house || (item.room !== "Quartos" || house.bedrooms > 0) && (item.room !== "Sala" || house.livingRooms > 0));
}

/** Lista pronta da troca de hóspede, conforme o imóvel. O dono pode mudar depois. */
export function turnList(house: HouseDetails | null | undefined): HomeItem[] {
  const rooms: [string, string[]][] = [
    [house && house.bedrooms === 0 ? "Cama" : "Quartos", ["Trocar a roupa de cama", "Tirar o pó e passar pano", "Ver se esqueceram algo nas gavetas"]],
    ["Banheiros", ["Lavar box, vaso e pia", "Trocar as toalhas", "Repor papel e sabonete"]],
    ["Cozinha", ["Lavar e guardar a louça", "Limpar fogão, pia e bancada", "Tirar o que sobrou na geladeira"]],
    ...(house && house.livingRooms === 0 ? [] : ([["Sala", ["Tirar o pó e passar pano"]]] as [string, string[]][])),
    ["Antes de sair", ["Conferir se algo quebrou", "Tirar o lixo", "Fechar as janelas e apagar as luzes"]],
  ];
  return rooms.flatMap(([room, texts], r) => texts.map((text, t) => ({ id: `troca-${r}-${t}`, room, text })));
}

export async function getClientHome(requestId: string): Promise<ClientHome | null> {
  const token = tokenFor(requestId);
  if (!token || isDemoMode()) return null;
  const { data } = await supabase!.rpc("home_client", { p_id: requestId, p_token: token });
  if (!data) return null;
  const row = data as Row;
  return {
    items: itemsFrom(row.items),
    care: strings(row.care),
    access: str(row.access),
    photosOk: row.photos_ok === true,
    saved: row.saved === true,
    dayItems: Array.isArray(row.day_items) ? itemsFrom(row.day_items) : null,
    done: strings(row.done),
    note: str(row.note),
    photos: Number(row.photos ?? 0),
    turn: row.turn === true,
    readyAt: str(row.ready_at) || null,
  };
}

export async function saveHome(requestId: string, home: HomeAgreement): Promise<Result> {
  const token = tokenFor(requestId);
  if (!token) return { ok: false, error: "Pedido não encontrado." };
  const { error } = await supabase!.rpc("home_save", { p_id: requestId, p_token: token, p_items: home.items, p_care: home.care, p_access: home.access, p_photos: home.photosOk });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** Pedido novo no mesmo celular: leva o combinado que já existe para esta casa. */
export async function carryHome(id: string, token: string): Promise<void> {
  const from = (getClientMemory()?.requests ?? []).filter((item) => item.id !== id).slice(0, 10).map((item) => ({ id: item.id, token: item.token }));
  if (from.length > 0) await supabase!.rpc("home_carry", { p_id: id, p_token: token, p_from: from });
}

export async function getProHome(jobId: string): Promise<ProHome | null> {
  if (isDemoMode() || !supabase) return null;
  const { data } = await supabase.rpc("home_pro", { p_job: jobId });
  if (!data) return null;
  const row = data as Row;
  return {
    items: itemsFrom(row.items),
    care: strings(row.care),
    access: str(row.access),
    accessLater: row.access_later === true,
    photosOk: row.photos_ok === true,
    done: strings(row.done),
    note: str(row.note),
    photos: Number(row.photos ?? 0),
    canMark: row.can_mark === true,
    turn: row.turn === true,
    readyAt: str(row.ready_at) || null,
  };
}

export async function markHome(jobId: string, doneIds: string[], note: string): Promise<Result> {
  const { error } = await supabase!.rpc("home_mark", { p_job: jobId, p_done: doneIds, p_note: note });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** Avisa quem pediu que o imóvel está pronto. Repetir não manda de novo. */
export async function sendReady(jobId: string): Promise<Result> {
  const { error } = await supabase!.rpc("home_ready", { p_job: jobId });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

// ---------- Fotos ----------

export type PhotoOwner = { job: string } | { request: string };
const who = (owner: PhotoOwner) => ("job" in owner ? { job: owner.job } : { request: owner.request, token: tokenFor(owner.request) });
const call = <T,>(body: Record<string, unknown>) => callApi<T>("/api/fotos", { method: "POST", body: JSON.stringify(body) });

export async function listPhotos(owner: PhotoOwner): Promise<JobPhoto[]> {
  const result = await call<{ photos: JobPhoto[] }>({ action: "ver", ...who(owner) });
  return result.ok ? result.data.photos : [];
}

export async function removePhoto(owner: PhotoOwner, photo: string): Promise<Result> {
  const result = await call({ action: "apagar", photo, ...who(owner) });
  return result.ok ? { ok: true } : result;
}

/** Diminui a foto no próprio celular. Desenhar de novo também tira a localização e os outros dados da câmera. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("foto"));
      image.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.72).split(",")[1] ?? "";
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function sendPhoto(jobId: string, moment: "antes" | "depois", file: File): Promise<Result> {
  let image = "";
  try {
    image = await shrink(file);
  } catch {
    return { ok: false, error: "Não conseguimos abrir essa foto. Tente tirar outra." };
  }
  const result = await call({ action: "enviar", job: jobId, moment, image });
  return result.ok ? { ok: true } : result;
}
