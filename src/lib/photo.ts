// Foto de perfil: endereço, envio e o corte quadrado feito no próprio celular.
import { callApi, liveEnabled, supabase } from "./supabase";

export type PhotoSide = "diarista" | "cliente";

/** Do nome do arquivo para o endereço público. Só a foto da diarista é pública. */
export function proPhotoUrl(path: unknown): string | null {
  return typeof path === "string" && /^[0-9a-f-]{36}\.jpg$/.test(path) ? `${import.meta.env.VITE_SUPABASE_URL as string}/storage/v1/object/public/fotos-diarista/${path}` : null;
}

const call = <T,>(body: Record<string, unknown>) => callApi<T>("/api/fotos", { method: "POST", body: JSON.stringify(body) });

/** null: sem foto. undefined: não deu para saber agora. */
export async function myPhoto(side: PhotoSide): Promise<string | null | undefined> {
  if (!liveEnabled || !supabase) return null;
  if (side === "diarista") {
    const { data, error } = await supabase.rpc("my_pro_photo");
    return error ? undefined : proPhotoUrl(data);
  }
  const result = await call<{ url: string | null }>({ action: "perfil-ver", side });
  return result.ok ? result.data.url : undefined;
}

/** Foto da cliente de uma faxina. O servidor só entrega à diarista escolhida, até o dia seguinte. */
export async function clientPhotoOf(job: string): Promise<string | null> {
  const result = await call<{ url: string | null }>({ action: "perfil-ver", side: "cliente", job });
  return result.ok ? result.data.url : null;
}

/** Painel: foto de outra pessoa. */
export async function photoOf(side: PhotoSide, user: string): Promise<string | null> {
  const result = await call<{ url: string | null }>({ action: "perfil-ver", side, user });
  return result.ok ? result.data.url : null;
}

export async function removeProfilePhoto(side: PhotoSide, user?: string): Promise<string | null> {
  const result = await call({ action: "perfil-tirar", side, ...(user ? { user } : {}) });
  return result.ok ? null : result.error;
}

export async function saveProfilePhoto(side: PhotoSide, image: string): Promise<string | null> {
  const result = await call({ action: "perfil-enviar", side, image });
  return result.ok ? null : result.error;
}

// ---------- Corte ----------

export interface Frame {
  /** 1 = a foto cobre o quadro inteiro. */
  zoom: number;
  /** Quanto a foto andou, em larguras do quadro. Sempre zero ou menos. */
  x: number;
  y: number;
}

export const MAX_ZOOM = 3;
const OUT = 512;

/** Tamanho da foto, em larguras do quadro. */
export function frameSize(width: number, height: number, zoom: number): { w: number; h: number } {
  const short = Math.min(width, height);
  return { w: (width / short) * zoom, h: (height / short) * zoom };
}

/** Não deixa sobrar espaço vazio no quadro. */
export function clampFrame(width: number, height: number, frame: Frame): Frame {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, frame.zoom));
  const { w, h } = frameSize(width, height, zoom);
  return { zoom, x: Math.min(0, Math.max(1 - w, frame.x)), y: Math.min(0, Math.max(1 - h, frame.y)) };
}

/** Começa no meio. Em foto em pé, um pouco para cima, onde costuma estar o rosto. */
export function firstFrame(width: number, height: number): Frame {
  const { w, h } = frameSize(width, height, 1);
  return clampFrame(width, height, { zoom: 1, x: (1 - w) / 2, y: (1 - h) * 0.3 });
}

/** Aproxima sem sair do meio do quadro. */
export function zoomFrame(width: number, height: number, frame: Frame, zoom: number): Frame {
  const ratio = zoom / frame.zoom;
  return clampFrame(width, height, { zoom, x: 0.5 - (0.5 - frame.x) * ratio, y: 0.5 - (0.5 - frame.y) * ratio });
}

/** Desenhar de novo também tira a localização e os outros dados da câmera. */
export function cutPhoto(image: HTMLImageElement, frame: Frame): string {
  const canvas = document.createElement("canvas");
  canvas.width = OUT;
  canvas.height = OUT;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, OUT, OUT);
  context.imageSmoothingQuality = "high";
  const { w, h } = frameSize(image.naturalWidth, image.naturalHeight, frame.zoom);
  context.drawImage(image, frame.x * OUT, frame.y * OUT, w * OUT, h * OUT);
  return canvas.toDataURL("image/jpeg", 0.82).split(",")[1] ?? "";
}
