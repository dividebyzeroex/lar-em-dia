// Painel: o administrador fecha o pedido com a diarista que confirmou por fora (WhatsApp, telefone).
// GET  ?id=<pedido> → quem pode ir, ou os contatos das duas se o pedido já foi fechado.
// POST { request_id, profile_id, price, address? } → registra o preço dela e fecha o pedido, como se a cliente tivesse escolhido no app.
// GET  ?id=<pedido>&cliente=1 → propostas que esperam o cliente e o link dele.
// POST { action: "avisar_cliente", request_id } → manda o e-mail das propostas para o cliente.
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
  neighborhood: string | null;
  address: string;
  service_id: string;
  date: string;
  expires_at: string;
  direct_to: string | null;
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
  phone: string;
  city: string;
  extra_cities: string[] | null;
  neighborhoods: string[] | null;
  work_days: number[] | null;
  max_per_day: number;
  services: { id: string; enabled?: boolean }[] | null;
  plan_active: boolean;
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

const phoneKey = (value: string) => value.replace(/\D/g, "").slice(-9);
const placeKey = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

async function requireAdmin(request: Request): Promise<void> {
  if (!env.serviceKey) throw new Refused("sem_configuracao", 503);
  const user = await getUser(request);
  if (!user) throw new Refused("sessao_expirada", 401);
  if (!(await isAdmin(user.id))) throw new Refused("sem_acesso", 403);
}

async function findRequest(id: unknown): Promise<RequestRow> {
  if (typeof id !== "string" || !UUID.test(id)) throw new Refused("nao_encontrado", 404);
  const [row] = await supabaseRest<RequestRow[]>(`booking_requests?id=eq.${id}&select=id,client_token,status,name,phone,city,neighborhood,address,service_id,date,expires_at,direct_to`);
  if (!row) throw new Refused("nao_encontrado", 404);
  return row;
}

async function serviceType(serviceId: string): Promise<{ name: string; min_price: number }> {
  const [type] = await supabaseRest<{ name: string; min_price: number }[]>(`service_types?id=eq.${encodeURIComponent(serviceId)}&select=name,min_price`);
  return { name: type?.name ?? "Faxina", min_price: Number(type?.min_price ?? 1) };
}

const DAYS_OFF = ["aos domingos", "às segundas", "às terças", "às quartas", "às quintas", "às sextas", "aos sábados"];

/** Segunda e domingo da semana desta data. */
function weekOf(date: string): [string, string] {
  const day = new Date(`${date}T12:00:00Z`);
  const shift = (days: number) => new Date(day.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  const fromMonday = (day.getUTCDay() + 6) % 7;
  return [shift(-fromMonday), shift(6 - fromMonday)];
}

/**
 * Todas as diaristas ativas. Quem não aparece como livre vem com o motivo:
 * o painel avisa, mas não impede o administrador de chamar.
 */
async function candidates(row: RequestRow) {
  const [monday, sunday] = weekOf(row.date);
  const [ready, bids, pros, type, off, jobs, nudges] = await Promise.all([
    supabaseRest<string[] | null>("rpc/push_targets_for_request", { method: "POST", body: JSON.stringify({ p_request: row.id, p_wave: 0 }) }),
    supabaseRest<BidRow[]>(`bids?request_id=eq.${row.id}&status=eq.ativo&select=id,owner,price,message,status`),
    supabaseRest<ProRow[]>("profiles?name=neq.&blocked_at=is.null&select=id,name,phone,city,extra_cities,neighborhoods,work_days,max_per_day,services,plan_active&order=name"),
    serviceType(row.service_id),
    supabaseRest<{ owner: string }[]>(`blocked_days?date=eq.${row.date}&select=owner`),
    supabaseRest<{ owner: string; date: string; client_phone: string | null }[]>(
      `jobs?date=gte.${monday}&date=lte.${sunday}&status=not.in.(cancelada,falta)&select=owner,date,client_phone`,
    ),
    supabaseRest<{ profile_id: string; created_at: string }[]>(`request_nudges?request_id=eq.${row.id}&select=profile_id,created_at`),
  ]);
  const readyIds = new Set(ready ?? []);
  const city = placeKey(row.city);
  const weekday = new Date(`${row.date}T12:00:00Z`).getUTCDay();
  const phone = phoneKey(row.phone);
  const weekFull = (pro: ProRow) => jobs.filter((job) => job.owner === pro.id && phoneKey(job.client_phone ?? "") === phone).length >= 2;
  const reasons = (pro: ProRow): string[] => {
    const mine = jobs.filter((job) => job.owner === pro.id);
    return [
      (pro.work_days ?? []).includes(weekday) ? "" : `não marcou que trabalha ${DAYS_OFF[weekday]}`,
      off.some((day) => day.owner === pro.id) ? "marcou folga neste dia" : "",
      mine.filter((job) => job.date === row.date).length >= pro.max_per_day ? "já tem faxina neste dia" : "",
      (pro.services ?? []).some((item) => item.id === row.service_id && item.enabled !== false) ? "" : "não marcou este tipo de faxina",
      [pro.city, ...(pro.extra_cities ?? [])].some((item) => placeKey(item ?? "") === city) ? "" : `é de ${pro.city || "outra cidade"}`,
      pro.plan_active ? "" : "plano parado",
      weekFull(pro) ? "já tem 2 faxinas com esta cliente na semana" : "",
    ].filter(Boolean);
  };
  return {
    service: type.name,
    min_price: type.min_price,
    pros: pros.map((pro) => {
      const bid = bids.find((item) => item.owner === pro.id);
      const ready = readyIds.has(pro.id);
      const hoods = (pro.neighborhoods ?? []).map(placeKey);
      return {
        id: pro.id,
        name: pro.name.trim(),
        phone: pro.phone,
        ready,
        near: hoods.includes("cidade toda") || hoods.includes(placeKey(row.neighborhood ?? "")),
        // Chamada pelo painel, ela responde no app fora dos dias dela. Só estes casos o banco recusa.
        can_answer: pro.plan_active && !weekFull(pro) && (!row.direct_to || row.direct_to === pro.id),
        reasons: ready ? [] : reasons(pro),
        nudged_at: nudges.find((item) => item.profile_id === pro.id)?.created_at ?? null,
        price: bid ? Number(bid.price) : null,
      };
    }),
  };
}

/** Os dados para as duas combinarem: contato, endereço, valor e o link de cada uma. */
async function deal(request: Request, row: RequestRow) {
  const [job] = await supabaseRest<JobRow[]>(`jobs?request_id=eq.${row.id}&select=id,owner,date,start_time,value,address,neighborhood,status&limit=1`);
  if (!job) return null;
  const [pro] = await supabaseRest<{ name: string; phone: string }[]>(`profiles?id=eq.${job.owner}&select=name,phone`);
  if (!pro) return null;
  const paid = await supabaseRest<{ id: string }[]>(`faxina_payments?request_id=eq.${row.id}&status=in.(paga,liberar,liberada)&select=id`);
  const site = siteUrl(request);
  return {
    /** Paga pela aplicação: nenhuma das duas trata de dinheiro com a outra. */
    in_app: paid.length > 0,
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

/** Propostas esperando a escolha do cliente. */
async function clientNotice(request: Request, row: RequestRow) {
  const [view, email, mails] = await Promise.all([
    // O valor que a cliente vê e paga, e não o preço da diarista.
    supabaseRest<{ bids: { price: number; app: { pix: number } | null }[] } | null>("rpc/request_status", { method: "POST", body: JSON.stringify({ p_id: row.id, p_token: row.client_token }) }),
    supabaseRest<string | null>("rpc/request_client_email", { method: "POST", body: JSON.stringify({ p_request: row.id }) }),
    supabaseRest<{ created_at: string }[]>(
      `email_outbox?kind=in.(primeira_resposta,lembrete_escolha)&ref=like.${row.id}*&status=neq.erro&select=created_at&order=created_at.desc&limit=1`,
    ),
  ]);
  const bids = (view?.bids ?? []).map((bid) => Number(bid.app?.pix ?? bid.price)).sort((a, b) => a - b);
  return {
    email,
    notice: {
      client: clientContact(request, row),
      answers: bids.length,
      lowest: bids[0] ?? null,
      expires_at: row.expires_at,
      has_email: Boolean(email),
      mailed_at: mails[0]?.created_at ?? null,
    },
  };
}

async function mailClient(request: Request, row: RequestRow): Promise<Response> {
  if (row.status !== "aberto" || Date.parse(row.expires_at) <= Date.now()) throw new Refused("pedido_fechado", 409);
  const { email, notice } = await clientNotice(request, row);
  if (notice.answers === 0) throw new Refused("sem_propostas", 409);
  if (!email) throw new Refused("cliente_sem_email", 409);
  const data = await supabaseRest<Record<string, unknown>>("rpc/email_request_data", { method: "POST", body: JSON.stringify({ p_request: row.id }) });
  // O minuto no fim evita dois e-mails iguais com dois toques no botão.
  const now = new Date().toISOString();
  await supabaseRest("rpc/enqueue_email", {
    method: "POST",
    body: JSON.stringify({
      p_kind: "lembrete_escolha",
      p_ref: `${row.id}:equipe:${now.slice(0, 16)}`,
      p_email: email,
      p_data: { ...data, propostas: notice.answers, menor: notice.lowest, prazo: row.expires_at },
    }),
  });
  return json({ mailed_at: now });
}

function refuse(error: unknown, where: string): Response {
  if (error instanceof Refused) return json({ error: error.code }, error.status);
  console.error(where, error);
  return json({ error: "falhou" }, 500);
}

export async function GET(request: Request): Promise<Response> {
  try {
    await requireAdmin(request);
    const params = new URL(request.url).searchParams;
    const row = await findRequest(params.get("id"));
    if (params.has("cliente")) return json({ notice: (await clientNotice(request, row)).notice });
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
    if (body.action === "avisar_cliente") return await mailClient(request, row);
    if (row.status !== "aberto") throw new Refused("pedido_fechado", 409);
    const proId = body.profile_id;
    if (typeof proId !== "string" || !UUID.test(proId)) throw new Refused("atribuir_sem_diarista");
    const [pro] = await supabaseRest<{ name: string }[]>(`profiles?id=eq.${proId}&name=neq.&blocked_at=is.null&select=name`);
    if (!pro) throw new Refused("atribuir_sem_diarista");
    const price = Math.round(Number(body.price) * 100) / 100;
    if (!(price >= (await serviceType(row.service_id)).min_price && price < 10_000)) throw new Refused("atribuir_valor");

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
    }).catch((error) => {
      if (error instanceof Error && error.message.includes("pessoas_bloqueadas")) throw new Refused("pessoas_bloqueadas", 409);
      throw error;
    });
    // Já tinha respondido antes do bloqueio: o banco guarda a resposta como retirada.
    if (bid && bid.status !== "ativo") throw new Refused("pessoas_bloqueadas", 409);
    if (!bid) throw new Error("resposta não gravada");
    // Pagamento pela aplicação: a faxina só fecha quando a cliente paga. O painel manda o link para ela.
    const [setting] = await supabaseRest<{ value: number }[]>("app_settings?key=eq.pay_in_app&select=value");
    if (Number(setting?.value) === 1) return json({ to_pay: { client: clientContact(request, row), pro: pro.name.trim() } });
    try {
      // Pelo painel vale a palavra do administrador: folga, dia cheio e plano parado não impedem. O limite da semana continua.
      const accept = { method: "POST", body: JSON.stringify({ p_id: row.id, p_token: row.client_token, p_bid: bid.id }) };
      await supabaseRest("rpc/admin_accept_bid", accept).catch((error) => {
        // A função ainda não existe no banco: usa a do app, que confere a agenda.
        if (error instanceof Error && error.message.includes("PGRST202")) return supabaseRest("rpc/accept_bid", accept);
        throw error;
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      // Nada foi fechado: a resposta dela volta a ser o que era. Só mexe se ela continua em aberto.
      const mine = `bids?id=eq.${bid.id}&status=eq.ativo`;
      const undo = before
        ? { method: "PATCH", body: JSON.stringify({ price: before.price, message: before.message, status: before.status }) }
        : { method: "DELETE" };
      await supabaseRest(mine, undo).catch((failure) => console.error("atribuir: não desfez a resposta", bid.id, failure));
      if (message.includes("limite_semana")) throw new Refused("limite_semana", 409);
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
