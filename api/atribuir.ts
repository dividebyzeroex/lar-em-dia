// Painel: o administrador fecha o pedido com a diarista que confirmou por fora (WhatsApp, telefone).
// GET  ?id=<pedido> → quem pode ir, ou os contatos das duas se o pedido já foi fechado.
// POST { request_id, profile_id, price } → registra o preço dela e fecha o pedido, como se a cliente tivesse escolhido no app.
import { env, getUser, isAdmin, json, siteUrl, supabaseRest } from "./_lib.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Erro com código: o painel traduz para a mensagem (src/lib/admin.ts). */
class Refused extends Error {
  constructor(readonly code: string, readonly status = 400) {
    super(code);
  }
}

interface RequestRow {
  id: string;
  client_token: string;
  status: string;
  name: string;
  phone: string;
  city: string;
  address: string;
  service_id: string;
}

interface BidRow {
  id: string;
  owner: string;
  price: number;
  message: string;
  status: string;
}

interface ProRow {
  id: string;
  name: string;
  city: string;
  extra_cities: string[] | null;
}

interface JobRow {
  id: string;
  owner: string;
  date: string;
  start_time: string;
  value: number;
  address: string | null;
  neighborhood: string | null;
  status: string;
}

const placeKey = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

async function requireAdmin(request: Request): Promise<void> {
  if (!env.serviceKey) throw new Refused("sem_configuracao", 503);
  const user = await getUser(request);
  if (!user) throw new Refused("sessao_expirada", 401);
  if (!(await isAdmin(user.id))) throw new Refused("sem_acesso", 403);
}

async function findRequest(id: unknown): Promise<RequestRow> {
  if (typeof id !== "string" || !UUID.test(id)) throw new Refused("nao_encontrado", 404);
  const [row] = await supabaseRest<RequestRow[]>(`booking_requests?id=eq.${id}&select=id,client_token,status,name,phone,city,address,service_id`);
  if (!row) throw new Refused("nao_encontrado", 404);
  return row;
}

async function minPrice(serviceId: string): Promise<number> {
  const [type] = await supabaseRest<{ min_price: number }[]>(`service_types?id=eq.${encodeURIComponent(serviceId)}&select=min_price`);
  return Number(type?.min_price ?? 1);
}

/** Quem pode ir: primeiro quem está livre e faz o serviço, depois as outras da cidade. */
async function candidates(row: RequestRow) {
  const [ready, bids, pros, min] = await Promise.all([
    supabaseRest<string[] | null>("rpc/push_targets_for_request", { method: "POST", body: JSON.stringify({ p_request: row.id, p_wave: 0 }) }),
    supabaseRest<BidRow[]>(`bids?request_id=eq.${row.id}&status=eq.ativo&select=id,owner,price,message,status`),
    supabaseRest<ProRow[]>("profiles?name=neq.&blocked_at=is.null&select=id,name,city,extra_cities&order=name"),
    minPrice(row.service_id),
  ]);
  const readyIds = new Set(ready ?? []);
  const city = placeKey(row.city);
  return {
    min_price: min,
    pros: pros
      .filter((pro) => readyIds.has(pro.id) || [pro.city, ...(pro.extra_cities ?? [])].some((item) => placeKey(item ?? "") === city))
      .map((pro) => {
        const bid = bids.find((item) => item.owner === pro.id);
        return { id: pro.id, name: pro.name.trim(), ready: readyIds.has(pro.id), price: bid ? Number(bid.price) : null };
      }),
  };
}

/** Os dados para as duas combinarem: contato, endereço, valor e o link de cada uma. */
async function deal(request: Request, row: RequestRow) {
  const [job] = await supabaseRest<JobRow[]>(`jobs?request_id=eq.${row.id}&select=id,owner,date,start_time,value,address,neighborhood,status&limit=1`);
  if (!job) return null;
  const [pro] = await supabaseRest<{ name: string; phone: string }[]>(`profiles?id=eq.${job.owner}&select=name,phone`);
  if (!pro) return null;
  const site = siteUrl(request);
  return {
    date: job.date,
    start_time: job.start_time,
    value: Number(job.value),
    status: job.status,
    address: [job.address, job.neighborhood].filter(Boolean).join(", "),
    client: { name: row.name.trim(), phone: row.phone, link: `${site}/pedido/${row.id}?t=${row.client_token}` },
    pro: { name: pro.name.trim(), phone: pro.phone, link: `${site}/diarista/faxina/${job.id}` },
  };
}

function refuse(error: unknown, where: string): Response {
  if (error instanceof Refused) return json({ error: error.code }, error.status);
  console.error(where, error);
  return json({ error: "falhou" }, 500);
}

export async function GET(request: Request): Promise<Response> {
  try {
    await requireAdmin(request);
    const row = await findRequest(new URL(request.url).searchParams.get("id"));
    if (row.status === "aceito") return json({ deal: await deal(request, row) });
    if (row.status !== "aberto") throw new Refused("pedido_fechado", 409);
    return json(await candidates(row));
  } catch (error) {
    return refuse(error, "atribuir: consulta");
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    await requireAdmin(request);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const row = await findRequest(body.request_id);
    if (row.status !== "aberto") throw new Refused("pedido_fechado", 409);
    const proId = body.profile_id;
    if (typeof proId !== "string" || !UUID.test(proId)) throw new Refused("atribuir_sem_diarista");
    const [pro] = await supabaseRest<{ name: string }[]>(`profiles?id=eq.${proId}&name=neq.&blocked_at=is.null&select=name`);
    if (!pro) throw new Refused("atribuir_sem_diarista");
    const price = Math.round(Number(body.price) * 100) / 100;
    if (!(price >= (await minPrice(row.service_id)) && price < 10_000)) throw new Refused("atribuir_valor");

    const [before] = await supabaseRest<BidRow[]>(`bids?request_id=eq.${row.id}&owner=eq.${proId}&select=id,owner,price,message,status`);
    const [bid] = await supabaseRest<BidRow[]>("bids?on_conflict=request_id,owner", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({ request_id: row.id, owner: proId, price, message: before?.message ?? "", status: "ativo", updated_at: new Date().toISOString() }),
    });
    if (!bid) throw new Error("resposta não gravada");
    try {
      // A mesma função do app: confere agenda, limite da semana e plano, cria a faxina e fecha o pedido.
      await supabaseRest("rpc/accept_bid", { method: "POST", body: JSON.stringify({ p_id: row.id, p_token: row.client_token, p_bid: bid.id }) });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      // Nada foi fechado: a resposta dela volta a ser o que era. Só mexe se ela continua em aberto.
      const mine = `bids?id=eq.${bid.id}&status=eq.ativo`;
      const undo = before
        ? { method: "PATCH", body: JSON.stringify({ price: before.price, message: before.message, status: before.status }) }
        : { method: "DELETE" };
      await supabaseRest(mine, undo).catch((failure) => console.error("atribuir: não desfez a resposta", bid.id, failure));
      if (message.includes("lance_indisponivel")) throw new Refused("atribuir_ocupada", 409);
      if (message.includes("pedido_fechado")) throw new Refused("pedido_fechado", 409);
      throw error;
    }

    // Aviso "você foi escolhida" no celular dela. Se falhar, a faxina continua fechada.
    await fetch(`${siteUrl(request)}/api/push`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "notify", kind: "escolhida", id: row.id, token: row.client_token }),
      signal: AbortSignal.timeout(8000),
    }).catch((error) => console.warn("atribuir: aviso no celular", error));
    return json({ deal: await deal(request, row).catch(() => null) });
  } catch (error) {
    return refuse(error, "atribuir pelo painel");
  }
}
