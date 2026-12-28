// Leads de prospecção: a porta por onde o agente Muse registra quem abordou. Endereço: https://lustrei.com.br/api/leads
// Em /api/leads/recados fica a caixa de recados do Muse: ele escreve o que encontrou e busca as respostas.
// Autorização: "Authorization: Bearer <chave>", criada no painel em Crescer → Leads de prospecção. Só alcança os leads e os recados.
// Chega aqui por api/mcp.ts (vercel.json): a Vercel limita a 12 rotas.
import { createHash } from "node:crypto";
import { env, json, supabaseRest } from "./_lib.js";

const TIPOS = ["cliente", "diarista"];
const SERVICOS = ["faxina_padrao", "faxina_rapida", "faxina_pesada", "passar_roupa", "cozinhar_semana", "pos_obra", "mudanca", "organizacao", "pos_festa", "airbnb", "comercial", "outro"];
const CANAIS = ["facebook", "instagram", "threads", "whatsapp", "grupo_post"];
const STATUS = ["abordado", "respondeu", "interessado", "pediu", "sem_resposta", "recusou", "fora_de_area", "invalido"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_LOTE = 200;

class Invalid extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Row = Record<string, string | null>;
type Rule = { required?: true; read: (value: unknown, field: string) => string };

const text = (max: number) => (value: unknown, field: string): string => {
  if (typeof value !== "string") throw new Invalid(`campo ${field} precisa ser texto`);
  const clean = value.replace(/\u0000/g, "").trim();
  if (clean.length > max) throw new Invalid(`campo ${field} passa de ${max} letras`);
  return clean;
};
const oneOf = (options: string[]) => (value: unknown, field: string): string => {
  if (typeof value !== "string" || !options.includes(value)) throw new Invalid(`campo ${field} inválido. Use: ${options.join(", ")}`);
  return value;
};
const link = (value: unknown, field: string): string => {
  const clean = text(600)(value, field);
  if (clean && !(/^https:\/\/\S+$/i.test(clean) && URL.canParse(clean))) throw new Invalid(`campo ${field} precisa ser um link que começa com https://`);
  return clean;
};
/** ISO 8601 com fuso. Sem fuso, 11h40 poderia ser de qualquer lugar. */
const moment = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(value)) throw new Invalid(`campo ${field} precisa ser data ISO 8601 com fuso, como 2026-12-27T17:55:53-03:00`);
  const at = new Date(value.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  if (Number.isNaN(at.getTime()) || at.getUTCFullYear() < 2020 || at.getTime() > Date.now() + 864e5) throw new Invalid(`campo ${field} com data inválida ou no futuro`);
  return at.toISOString();
};
const uuid = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !UUID.test(value)) throw new Invalid(`campo ${field} inválido`);
  return value.toLowerCase();
};

const FIELDS: Record<string, Rule> = {
  nome: { required: true, read: text(120) },
  tipo: { required: true, read: oneOf(TIPOS) },
  servico: { required: true, read: oneOf(SERVICOS) },
  cidade: { required: true, read: text(80) },
  bairro: { read: text(80) },
  canal: { required: true, read: oneOf(CANAIS) },
  post_url: { read: link },
  comentario_url: { read: link },
  texto_abordagem: { read: text(3000) },
  status: { read: oneOf(STATUS) },
  data_post: { read: moment },
  abordado_em: { required: true, read: moment },
  respondeu_em: { read: moment },
  pedido_id: { read: uuid },
  observacao: { read: text(3000) },
  dedupe_key: { required: true, read: text(200) },
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const empty = (value: unknown) => value === undefined || value === null || (typeof value === "string" && value.trim() === "");

function readLead(input: unknown): Row {
  if (!isObject(input)) throw new Invalid("cada lead precisa ser um objeto");
  const row: Row = {};
  for (const [field, rule] of Object.entries(FIELDS)) {
    if (empty(input[field])) {
      if (rule.required) throw new Invalid(`campo ${field} obrigatório`);
      continue;
    }
    row[field] = rule.read(input[field], field);
  }
  return row;
}

function readPatch(input: unknown): Row {
  if (!isObject(input)) throw new Invalid("corpo precisa ser um objeto JSON");
  const row: Row = {};
  for (const [field, value] of Object.entries(input)) {
    const rule = FIELDS[field];
    if (!rule || field === "dedupe_key") throw new Invalid(`campo ${field} não pode ser mudado`);
    // Vazio apaga o campo, quando ele é opcional.
    if (empty(value)) {
      if (rule.required || field === "status") throw new Invalid(`campo ${field} obrigatório`);
      row[field] = null;
    } else row[field] = rule.read(value, field);
  }
  if (Object.keys(row).length === 0) throw new Invalid("nada para mudar");
  return row;
}

const rpc = <T>(name: string, args: Record<string, unknown> = {}) => supabaseRest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(args) });

async function readBody(request: Request, max: number): Promise<unknown> {
  const raw = await request.text();
  if (raw.length > max) throw new Invalid("corpo grande demais", 413);
  try {
    return JSON.parse(raw);
  } catch {
    throw new Invalid("corpo não é JSON válido");
  }
}

interface Saved {
  dedupe_key: string;
  id?: string;
  duplicado?: boolean;
  status?: string;
  erro?: string;
}

async function create(request: Request): Promise<Response> {
  const row = readLead(await readBody(request, 30_000));
  const saved = (await rpc<Saved[]>("leads_insert", { p_leads: [row] }))[0]!;
  if (saved.erro) throw new Invalid(saved.erro);
  console.log("[leads]", saved.duplicado ? "duplicado" : "criado", saved.id, saved.dedupe_key);
  return json(saved.duplicado ? { id: saved.id, duplicado: true, status: saved.status } : { id: saved.id, duplicado: false }, saved.duplicado ? 200 : 201);
}

async function createMany(request: Request): Promise<Response> {
  const body = await readBody(request, 3_000_000);
  const leads = isObject(body) ? body.leads : null;
  if (!Array.isArray(leads) || leads.length === 0) throw new Invalid("campo leads obrigatório: uma lista com pelo menos um lead");
  if (leads.length > MAX_LOTE) throw new Invalid(`máximo de ${MAX_LOTE} leads por chamada`);
  const rows: Row[] = [];
  const erros: { dedupe_key: string | null; erro: string }[] = [];
  leads.forEach((lead: unknown, index) => {
    try {
      rows.push(readLead(lead));
    } catch (error) {
      if (!(error instanceof Invalid)) throw error;
      const key = isObject(lead) && typeof lead.dedupe_key === "string" ? lead.dedupe_key.slice(0, 200) : null;
      erros.push({ dedupe_key: key, erro: key ? error.message : `lead ${index + 1}: ${error.message}` });
    }
  });
  const saved = rows.length ? await rpc<Saved[]>("leads_insert", { p_leads: rows }) : [];
  for (const item of saved) if (item.erro) erros.push({ dedupe_key: item.dedupe_key, erro: item.erro });
  const criados = saved.filter((item) => item.duplicado === false);
  for (const item of criados) console.log("[leads] criado", item.id, item.dedupe_key);
  return json({ criados: criados.length, duplicados: saved.filter((item) => item.duplicado).length, erros });
}

async function change(request: Request, id: string): Promise<Response> {
  if (!UUID.test(id)) throw new Invalid("lead não encontrado", 404);
  const patch = readPatch(await readBody(request, 30_000));
  const lead = await rpc<Record<string, unknown> | null>("leads_change", { p_id: id, p_patch: patch }).catch((error: Error) => {
    if (error.message.includes("pedido_nao_encontrado")) throw new Invalid("pedido_id não encontrado");
    throw error;
  });
  if (!lead) throw new Invalid("lead não encontrado", 404);
  console.log("[leads] atualizado", lead.id, lead.dedupe_key);
  return json(lead);
}

async function list(url: URL): Promise<Response> {
  const get = (name: string) => url.searchParams.get(name)?.trim() ?? "";
  const filter: Record<string, string> = {};
  for (const [name, options] of [["status", STATUS], ["tipo", TIPOS], ["servico", SERVICOS]] as const) if (get(name)) filter[name] = oneOf(options)(get(name), name);
  for (const name of ["de", "ate"]) {
    const value = get(name);
    if (!value) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new Invalid(`${name} precisa ser AAAA-MM-DD`);
    filter[name] = value;
  }
  for (const name of ["cidade", "busca"]) if (get(name)) filter[name] = get(name).slice(0, 80);
  const page = Number(get("pagina") || 1);
  const size = Number(get("por_pagina") || 50);
  if (!Number.isInteger(page) || page < 1 || page > 10_000) throw new Invalid("pagina inválida");
  if (!Number.isInteger(size) || size < 1 || size > 200) throw new Invalid("por_pagina precisa ser de 1 a 200");
  return json(await rpc("leads_find", { p_filter: filter, p_page: page, p_size: size }));
}

/** Recado do Muse. É só texto para uma pessoa ler: nada do que vem aqui é executado. */
async function note(request: Request): Promise<Response> {
  const body = await readBody(request, 30_000);
  if (!isObject(body)) throw new Invalid("corpo precisa ser um objeto JSON");
  if (empty(body.texto)) throw new Invalid("campo texto obrigatório");
  const answer = empty(body.resposta_de) ? null : uuid(body.resposta_de, "resposta_de");
  if (!answer && empty(body.assunto)) throw new Invalid("campo assunto obrigatório");
  const saved = await rpc<{ id: string }>("recado_add", { p_de: "muse", p_assunto: empty(body.assunto) ? "" : text(120)(body.assunto, "assunto"), p_texto: text(4000)(body.texto, "texto"), p_resposta_de: answer }).catch((error: Error) => {
    if (error.message.includes("nao_encontrado")) throw new Invalid("resposta_de não encontrado");
    if (error.message.includes("limite")) throw new Invalid("limite de 40 recados por dia atingido", 429);
    throw error;
  });
  console.log("[recados] criado", saved.id);
  return json({ id: saved.id }, 201);
}

const refuse = () => new Response(JSON.stringify({ erro: "chave ausente, errada ou desligada" }), { status: 401, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "WWW-Authenticate": 'Bearer realm="Lustrei leads"' } });

async function allowed(request: Request): Promise<boolean> {
  const key = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization")?.trim() ?? "")?.[1] ?? "";
  if (!/^lead_[A-Za-z0-9_-]{40,60}$/.test(key)) return false;
  return (await rpc<string>("lead_key_check", { p_hash: createHash("sha256").update(key).digest("hex") })) === "ok";
}

/** O que vem depois de /api/leads: "", "lote", "resumo" ou o id. null = a chamada não é daqui. */
export function leadsPath(request: Request): string | null {
  const url = new URL(request.url);
  const found = /^\/api\/leads(?:\/(.*?))?\/?$/.exec(url.pathname)?.[1];
  if (/^\/api\/leads(\/|$)/.test(url.pathname)) return found ?? "";
  // A Vercel pode entregar o endereço de destino: o de origem vem na pergunta (vercel.json).
  return url.searchParams.has("leads") ? (url.searchParams.get("leads") ?? "").replace(/^\/|\/$/g, "") : null;
}

export async function handleLeads(request: Request, path: string): Promise<Response> {
  try {
    if (path.includes("/")) throw new Invalid("endereço não encontrado", 404);
    if (!env.serviceKey) throw new Invalid("sem configuração", 503);
    if (!(await allowed(request))) return refuse();
    const method = request.method;
    if (path === "" && method === "POST") return await create(request);
    if (path === "" && method === "GET") return await list(new URL(request.url));
    if (path === "lote" && method === "POST") return await createMany(request);
    if (path === "resumo" && method === "GET") return json(await rpc("leads_summary"));
    if (path === "recados" && method === "POST") return await note(request);
    if (path === "recados" && method === "GET") return json({ recados: await rpc("recados_para_muse") });
    if (path !== "" && path !== "lote" && path !== "resumo" && path !== "recados" && method === "PATCH") return await change(request, path);
    throw new Invalid("método não aceito neste endereço", 405);
  } catch (error) {
    if (error instanceof Invalid) return json({ erro: error.message }, error.status);
    if (error instanceof Error && error.message.includes("limite")) return json({ erro: "limite de leads por dia atingido" }, 429);
    console.error("[leads]", error instanceof Error ? error.message.slice(0, 200) : "erro");
    return json({ erro: "fora do ar agora, tente de novo em instantes" }, 503);
  }
}
