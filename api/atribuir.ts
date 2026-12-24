// Painel: o administrador fecha o pedido com a diarista que confirmou por fora (WhatsApp, telefone).
// GET  ?id=<pedido> → quem pode ir, ou os contatos das duas se o pedido já foi fechado.
// POST { request_id, profile_id, price, address? } → registra o preço dela e fecha o pedido, como se a cliente tivesse escolhido no app.
// POST { action: "liberar", request_id } → a diarista desistiu: o pedido volta a receber respostas.
import { env, getUser, isAdmin, json, siteUrl, supabaseRest, todaySaoPaulo } from "./_lib.js";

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
  date: string;
  expires_at: string;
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
  const [row] = await supabaseRest<RequestRow[]>(`booking_requests?id=eq.${id}&select=id,client_token,status,name,phone,city,address,service_id,date,expires_at`);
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
    client: clientContact(request, row),
    pro: { name: pro.name.trim(), phone: pro.phone, link: `${site}/diarista/faxina/${job.id}` },
  };
}

const clientContact = (request: Request, row: RequestRow) => ({
  name: row.name.trim(),
  phone: row.phone,
  link: `${siteUrl(request)}/pedido/${row.id}?t=${row.client_token}`,
});

/** Aviso no celular. Se falhar, o que já foi gravado continua valendo. */
async function notify(request: Request, kind: "escolhida" | "aberto_todas", row: RequestRow): Promise<void> {
  await fetch(`${siteUrl(request)}/api/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "notify", kind, id: row.id, token: row.client_token }),
    signal: AbortSignal.timeout(8000),
  }).catch((error) => console.warn(`atribuir: aviso ${kind}`, error));
}

/**
 * A diarista desistiu: reabre o mesmo pedido.
 * O pedido só muda no último passo. Se algo falhar antes, é só tocar no botão de novo.
 */
async function release(request: Request, row: RequestRow): Promise<Response> {
  if (row.status !== "aceito") throw new Refused("liberar_nao_fechado", 409);
  if (row.date <= todaySaoPaulo()) throw new Refused("liberar_passou", 409);
  const patch = <T>(path: string, body: unknown) =>
    supabaseRest<T[]>(path, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(body) });

  const [job] = await supabaseRest<{ id: string; status: string; arrived_at: string | null; paid_at: string | null; client_report: string | null }[]>(
    `jobs?request_id=eq.${row.id}&select=id,status,arrived_at,paid_at,client_report`,
  );
  if (job) {
    if (job.status === "paga" || job.arrived_at || job.paid_at || job.client_report) throw new Refused("liberar_ja_feita", 409);
    // Sai da agenda dela como falta avisada, e o pedido fica livre para outra faxina.
    const status = job.status === "cancelada" ? "cancelada" : "falta";
    const moved = await patch(`jobs?id=eq.${job.id}&status=eq.${job.status}&arrived_at=is.null&paid_at=is.null&select=id`, { request_id: null, status });
    if (moved.length === 0) throw new Refused("liberar_mudou", 409);
  }
  const now = new Date().toISOString();
  // Quem desistiu sai do pedido. As outras respostas voltam a valer para a cliente escolher.
  await patch(`bids?request_id=eq.${row.id}&status=eq.aceito&select=id`, { status: "retirado", updated_at: now });
  await patch(`bids?request_id=eq.${row.id}&status=eq.perdeu&select=id`, { status: "ativo", updated_at: now });
  // Mesmo prazo de um pedido novo: 24 horas, sem passar da véspera.
  const deadline = Math.min(Date.now() + 24 * 3_600_000, Date.parse(`${row.date}T00:00:00-03:00`));
  const opened = await patch(`booking_requests?id=eq.${row.id}&status=eq.aceito&select=id`, {
    status: "aberto",
    accepted_bid: null,
    owner: null,
    value: null,
    direct_to: null,
    direct_opened_at: now,
    expires_at: new Date(Math.max(deadline, Date.parse(row.expires_at))).toISOString(),
  });
  if (opened.length === 0) throw new Refused("liberar_mudou", 409);

  await notify(request, "aberto_todas", row);
  const answers = await supabaseRest<{ id: string }[]>(`bids?request_id=eq.${row.id}&status=eq.ativo&select=id`).catch(() => []);
  return json({ answers: answers.length, client: clientContact(request, row) });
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
    if (body.action === "liberar") return await release(request, row);
    if (row.status !== "aberto") throw new Refused("pedido_fechado", 409);
    const proId = body.profile_id;
    if (typeof proId !== "string" || !UUID.test(proId)) throw new Refused("atribuir_sem_diarista");
    const [pro] = await supabaseRest<{ name: string }[]>(`profiles?id=eq.${proId}&name=neq.&blocked_at=is.null&select=name`);
    if (!pro) throw new Refused("atribuir_sem_diarista");
    const price = Math.round(Number(body.price) * 100) / 100;
    if (!(price >= (await minPrice(row.service_id)) && price < 10_000)) throw new Refused("atribuir_valor");

    // Sem rua e número a faxina não fecha. O painel manda o endereço quando a cliente passou por fora.
    const address = typeof body.address === "string" ? body.address.trim() : "";
    if (address && address !== row.address) {
      await supabaseRest("rpc/set_request_address", { method: "POST", body: JSON.stringify({ p_id: row.id, p_token: row.client_token, p_address: address }) }).catch((error) => {
        if (error instanceof Error && error.message.includes("endereco_incompleto")) throw new Refused("endereco_incompleto");
        throw error;
      });
    }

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
      if (message.includes("endereco_incompleto")) throw new Refused("endereco_incompleto");
      if (message.includes("pedido_fechado")) throw new Refused("pedido_fechado", 409);
      throw error;
    }

    await notify(request, "escolhida", row);
    return json({ deal: await deal(request, row).catch(() => null) });
  } catch (error) {
    return refuse(error, "atribuir pelo painel");
  }
}
