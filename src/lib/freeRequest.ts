// "Peça do seu jeito": texto livre (ou conversa do WhatsApp) vira um pedido preenchido, para a pessoa conferir.
// Telefone, e-mail, endereço e nomes são tirados aqui no aparelho, antes de enviar, e colocados direto no formulário.
import { cleanText } from "../../api/_redact";
import { cleanEmail } from "@/lib/email";
import { SERVED_CITY } from "@/lib/coverage";
import { CLEANING_EXTRAS, maskPhone, onlyDigits, type HouseDetails } from "@/lib/model";
import { findHood, lookupCep, neighborhoodsOf } from "@/lib/places";
import type { Answers } from "@/lib/serviceDetails";
import { callApi, isDemoMode } from "@/lib/supabase";

export const FREE_TEXT_MAX = 1000;
export const CHAT_MAX = 8000;

/** O que o texto contou. Só vem o que deu para entender; o resto o formulário pergunta. */
export interface FilledRequest {
  service: string | null;
  house: Partial<HouseDetails>;
  answers: Answers;
  date?: string;
  start?: string;
  frequency?: string;
  message?: string;
  city?: string;
  neighborhood?: string;
  address?: string;
  name?: string;
  phone?: string;
  email?: string;
  /** Cadastro da cliente, quando o pedido é feito pelo painel: o pedido entra na conta dela. */
  clientId?: string;
}

interface AiAnswer {
  service: string | null;
  date: string | null;
  start: string | null;
  frequency: string | null;
  bedrooms: number | null;
  livingRooms: number | null;
  bathrooms: number | null;
  extras: string[];
  answers: Answers;
  neighborhood: string | null;
  message: string;
}

const ERRORS: Record<string, string> = {
  texto_curto: "Conte um pouco mais: o que limpar, o dia e o bairro.",
  nao_entendi: "Não conseguimos entender. Escolha abaixo, é rapidinho.",
  limite: "Muitas leituras por hoje. Escolha abaixo, é rapidinho.",
  sem_acesso: "Entre de novo no painel para ler a conversa.",
};

let ready: Promise<boolean> | null = null;

/** O recurso só aparece quando está ligado no servidor. */
export function freeRequestReady(): Promise<boolean> {
  if (isDemoMode()) return Promise.resolve(false);
  ready ??= callApi<{ ready?: boolean }>("/api/pedido-ia").then((result) => {
    if (!result.ok) ready = null;
    return result.ok && result.data.ready === true;
  });
  return ready;
}

export async function readFreeRequest(source: string, options: { team?: boolean; known?: string[] } = {}): Promise<{ ok: true; filled: FilledRequest } | { ok: false; error: string }> {
  const clean = cleanText(source.slice(0, options.team ? CHAT_MAX : FREE_TEXT_MAX), options.known);
  if (clean.text.length < 8) return { ok: false, error: ERRORS.texto_curto! };
  const result = await callApi<AiAnswer>("/api/pedido-ia", { method: "POST", body: JSON.stringify({ text: clean.text, ...(options.team ? { team: true } : {}) }) });
  if (!result.ok) return { ok: false, error: ERRORS[result.error] ?? "Não conseguimos ler agora. Escolha abaixo, é rapidinho." };
  const got = result.data;

  const place = clean.cep ? await lookupCep(clean.cep) : null;
  const area = place?.neighborhood || got.neighborhood || "";
  const city = place?.city || (area ? SERVED_CITY : "");
  const hood = area ? findHood(await neighborhoodsOf(city), area) : null;
  const known = new Set<string>(CLEANING_EXTRAS.map((item) => item.id));
  const street = clean.street || place?.street || "";
  return {
    ok: true,
    filled: {
      service: got.service,
      house: {
        ...(got.bedrooms !== null ? { bedrooms: got.bedrooms } : {}),
        ...(got.livingRooms !== null ? { livingRooms: got.livingRooms } : {}),
        ...(got.bathrooms !== null ? { bathrooms: got.bathrooms } : {}),
        ...(got.extras.length > 0 ? { extras: got.extras.filter((item) => known.has(item)) } : {}),
      },
      answers: got.answers,
      ...(got.date ? { date: got.date } : {}),
      ...(got.start ? { start: got.start } : {}),
      ...(got.frequency ? { frequency: got.frequency } : {}),
      ...(got.message ? { message: got.message } : {}),
      ...(city ? { city } : {}),
      ...(area ? { neighborhood: hood?.name ?? area } : {}),
      ...(street ? { address: street } : {}),
      ...(clean.names[0] ? { name: clean.names[0] } : {}),
      ...(onlyDigits(clean.phone).length === 11 ? { phone: maskPhone(clean.phone) } : {}),
      ...(clean.email ? { email: cleanEmail(clean.email) } : {}),
    },
  };
}

/** Conversa lida no painel: fica nesta aba até a tela do pedido abrir. */
const TEAM_KEY = "lustrei-pedido-equipe";

/** PIN provisório da cliente recém-cadastrada: só na memória, para entrar na mensagem do fim. */
export interface ClientAccess {
  id: string;
  email: string;
  pin: string;
}
let access: ClientAccess | null = null;
export const clientAccess = (id: string | undefined): ClientAccess | null => (id && access?.id === id ? access : null);

export function saveTeamDraft(filled: FilledRequest | null, fresh: ClientAccess | null = null): void {
  access = fresh;
  try {
    if (filled) window.sessionStorage.setItem(TEAM_KEY, JSON.stringify(filled));
    else window.sessionStorage.removeItem(TEAM_KEY);
  } catch {
    // Sem armazenamento: o formulário abre em branco.
  }
}

export function teamDraft(): FilledRequest | null {
  try {
    return JSON.parse(window.sessionStorage.getItem(TEAM_KEY) ?? "null") as FilledRequest | null;
  } catch {
    return null;
  }
}
