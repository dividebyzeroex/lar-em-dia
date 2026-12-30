// Ao vivo: manda ao painel cada passo da visita. O número nasce aqui e some ao fechar a aba; nada diz quem é a pessoa.
// Dos campos vai só "preencheu", nunca o que foi escrito.
import { landingOrigin } from "@/lib/origin";
import { supabase } from "@/lib/supabase";

const KEY = "lustrei-visita";
let last = "";

// randomUUID não existe em iPhone antigo.
function newId(): string {
  const bytes = window.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

interface Visit {
  id: string;
  origin: string;
}
function visit(): Visit {
  const saved = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as Visit | null;
  if (saved?.id) return saved;
  const made = { id: newId(), origin: landingOrigin() };
  window.sessionStorage.setItem(KEY, JSON.stringify(made));
  return made;
}

// Um de cada vez, para os passos chegarem na ordem.
let queue: Promise<unknown> = Promise.resolve();

/** Quem chama já conferiu que não é a equipe nem uma versão de teste. Se falhar, o site segue normal. */
export function sendVisit(step: string): void {
  const db = supabase;
  if (!db || step === last) return;
  last = step;
  try {
    const { id, origin } = visit();
    const device = window.matchMedia("(pointer: coarse)").matches ? "celular" : "computador";
    queue = queue.then(() => db.rpc("track_visit", { p_visit: id, p_step: step, p_origin: origin, p_device: device })).catch(() => undefined);
  } catch {
    // Sem armazenamento não dá para juntar os passos.
  }
}

const FIELDS: Record<string, [string, (value: string) => boolean]> = {
  name: ["campo_nome", (value) => value.trim().length >= 2],
  tel: ["campo_whatsapp", (value) => value.replace(/\D/g, "").length >= 10],
  email: ["campo_email", (value) => /^\S+@\S+\.\S+$/.test(value.trim())],
  "address-line1": ["campo_endereco", (value) => value.trim().length >= 4],
  "postal-code": ["campo_cep", (value) => value.replace(/\D/g, "").length === 8],
};

/** Qual campo do pedido ou da express acabou de ser preenchido. Só o nome do campo sai daqui. */
export function filledField(target: EventTarget | null, pathname: string): string | null {
  if (!/^\/(pedir|faxina-express)\/?$/.test(pathname) || !(target instanceof HTMLInputElement)) return null;
  const field = FIELDS[target.getAttribute("autocomplete") ?? ""];
  return field && field[1](target.value) ? field[0] : null;
}
