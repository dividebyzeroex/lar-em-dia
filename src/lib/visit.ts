// Ao vivo: manda ao painel cada passo da visita. O número nasce aqui e some ao fechar a aba; nada diz quem é a pessoa.
// Os gestos dentro da tela vêm de micro.ts, sempre como códigos fixos: nunca o que foi escrito.
import { landingOrigin } from "@/lib/origin";
import { leaveRpc, supabase } from "@/lib/supabase";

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
let screens = 0;
/** Muda a cada tela nova: a rolagem recomeça a conta. */
export const onScreen = (): number => screens;

/** Quem chama já conferiu que não é a equipe nem uma versão de teste. Se falhar, o site segue normal. */
export function sendVisit(step: string): void {
  const db = supabase;
  if (!db || step === last) return;
  flush();
  last = step;
  screens += 1;
  try {
    const { id, origin } = visit();
    const device = window.matchMedia("(pointer: coarse)").matches ? "celular" : "computador";
    queue = queue.then(() => db.rpc("track_visit", { p_visit: id, p_step: step, p_origin: origin, p_device: device })).catch(() => undefined);
  } catch {
    // Sem armazenamento não dá para juntar os passos.
  }
}

// Os gestos vão juntos, a cada 1,5 segundo, com a idade de cada um. Ao sair da tela, vão na hora.
let batch: { s: string; t: number }[] = [];
let timer = 0;

export function sendMicro(code: string): void {
  if (!supabase || !last) return;
  if (batch.length < 40) batch.push({ s: code, t: Date.now() });
  // Ao sair e ao voltar vai direto: a fila pode ter parado enquanto a página estava escondida.
  if (code === "m:saiu_aba" || code === "m:voltou_aba") return flush(true);
  if (!timer) timer = window.setTimeout(() => flush(), 1_500);
}

function flush(leaving = false): void {
  window.clearTimeout(timer);
  timer = 0;
  const db = supabase;
  if (!db || batch.length === 0) return;
  const now = Date.now();
  const items = batch.map((item) => ({ s: item.s, ago: now - item.t }));
  batch = [];
  try {
    const params = { p_visit: visit().id, p_items: items };
    // A página pode estar fechando: este pedido continua mesmo assim.
    if (leaving) return leaveRpc("track_micro", params);
    queue = queue.then(() => db.rpc("track_micro", params)).catch(() => undefined);
  } catch {
    // Sem armazenamento não dá para juntar os gestos.
  }
}
