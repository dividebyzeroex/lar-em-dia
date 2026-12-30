// Faxina paga pelo app: o dinheiro cai na conta Stripe do Lustrei, e o João faz o Pix para a diarista depois da faxina.
// (No Brasil o Stripe manda o saldo para o banco todo dia e não deixa segurar, então o repasse não sai pelo Stripe.)
// Desligado enquanto o banco disser pay_in_app = 0.
import { env, fail, json, stripe, supabaseRest } from "./_lib.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const rpc = <T>(name: string, body: Record<string, unknown>) => supabaseRest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(body) });
const toCents = (value: number) => Math.round(value * 100);

const START_ERRORS: Record<string, string> = {
  nao_encontrado: "Pedido não encontrado.",
  pedido_encerrado: "Este pedido já foi encerrado.",
  lance_indisponivel: "Esta diarista não pode mais ir. Escolha outra.",
  endereco_incompleto: "Falta o endereço. Escreva a rua e o número.",
  devolvendo: "Estamos devolvendo o pagamento anterior. Tente de novo em alguns minutos.",
  express_acabou: "Esta busca já acabou. Comece outra.",
  express_rever: "Falta a diarista confirmar o valor para o tamanho da sua casa.",
  nome_invalido: "Escreva seu nome.",
  telefone_invalido: "Confira o seu WhatsApp.",
  email_invalido: "Confira o seu e-mail.",
  reserva_fechada: "O preço fechado está sem vaga agora. Você ainda pode chamar as diaristas e comparar os preços.",
  reserva_dia: "Esse dia já não dá para reservar. Escolha outro.",
  reserva_tamanho: "O preço fechado vale para até 2 quartos e 1 banheiro.",
  reserva_sem_diarista: "Poucas diaristas livres nesse dia, nesse bairro. Escolha outro dia ou compare os preços.",
  express_hora: "Escolha o horário de novo.",
  express_bairro: "Escolha o bairro na lista.",
  express_muitas: "Já houve muitas tentativas agora há pouco. Tente mais tarde.",
  pedido_encerrado_reserva: "Esta reserva já foi paga ou encerrada.",
};

// ---------- Pagamento da cliente ----------

type Start = { off: boolean; amount: number; session: string | null; email: string };

/** Pede ao banco para começar. Se a diarista de antes desistiu, devolve primeiro e tenta mais uma vez. */
async function begin(name: string, params: Record<string, unknown>, retry = true): Promise<Start | Response> {
  try {
    return await rpc<Start>(name, params);
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (retry && text.includes("devolvendo")) {
      await settlePayments().catch(() => undefined);
      return begin(name, params, false);
    }
    const known = Object.keys(START_ERRORS).find((code) => text.includes(code));
    if (!known) console.error("[faxina] começo", text);
    return fail(known ? START_ERRORS[known]! : "Não deu para abrir o pagamento agora. Tente de novo.", 409);
  }
}

const FAXINA = { name: "Lustrei: faxina", description: "A diarista só recebe depois da faxina. Se ela faltar, devolvemos tudo." };

async function openCheckout(start: Start, method: "pix" | "card", metadata: Record<string, string>, success: string, cancel: string, product = FAXINA): Promise<{ id: string; url: string }> {
  if (start.session) {
    const old = await stripe<{ id: string; status: string }>(`/checkout/sessions/${start.session}`, undefined, "GET").catch(() => null);
    if (old?.status === "open") await stripe(`/checkout/sessions/${old.id}/expire`, undefined, "POST");
  }
  return stripe<{ id: string; url: string }>("/checkout/sessions", {
    mode: "payment",
    locale: "pt-BR",
    customer_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(start.email) && !start.email.endsWith("@lustrei.local") ? start.email : undefined,
    // O preço do cartão é outro (tem o acréscimo), então cada pagamento aceita só a forma escolhida.
    payment_method_types: [method],
    ...(method === "pix" ? { payment_method_options: { pix: { expires_after_seconds: 1500 } } } : {}),
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "brl",
          unit_amount: toCents(start.amount),
          product_data: product,
        },
      },
    ],
    metadata,
    payment_intent_data: { metadata, description: "Lustrei: faxina", ...(method === "card" ? { statement_descriptor_suffix: "LUSTREI" } : {}) },
    success_url: success,
    cancel_url: cancel,
  });
}

const methodOf = (body: Record<string, unknown>) => (body.method === "card" ? "card" : "pix");

/** A cliente escolheu a diarista: abre o pagamento da faxina inteira. */
export async function startPayment(body: Record<string, unknown>, base: string, withToken = false): Promise<Response> {
  const { id, token, bid } = body;
  const method = methodOf(body);
  if (typeof id !== "string" || typeof token !== "string" || typeof bid !== "string" || ![id, token, bid].every((value) => uuid.test(value))) return fail("Pedido não encontrado.", 404);
  const start = await begin("pay_start", { p_id: id, p_token: token, p_bid: bid, p_method: method });
  if (start instanceof Response) return start;
  if (start.off) return json({ off: true });
  const link = withToken ? `t=${token}` : "";
  const session = await openCheckout(start, method, { kind: "faxina", request_id: id, bid_id: bid }, `${base}/pedido/${id}?pago=ok${link ? `&${link}` : ""}`, `${base}/pedido/${id}${link ? `?${link}` : ""}`);
  await rpc("pay_session", { p_request: id, p_session: session.id });
  return json({ url: session.url });
}

/** Faxina express: ela confirma com quem aceitou e paga. A faxina só é marcada quando o pagamento cai. */
export async function startExpressPayment(body: Record<string, unknown>, base: string): Promise<Response> {
  const { id, token, offer } = body;
  const method = methodOf(body);
  const contact = (body.contact ?? {}) as Record<string, unknown>;
  const field = (key: string) => (typeof contact[key] === "string" ? (contact[key] as string).slice(0, 200) : "");
  if (typeof id !== "string" || typeof token !== "string" || typeof offer !== "string" || ![id, token, offer].every((value) => uuid.test(value))) return fail("Busca não encontrada.", 404);
  const start = await begin("express_pay_start", { p_id: id, p_token: token, p_offer: offer, p_name: field("name"), p_phone: field("phone"), p_email: field("email"), p_address: field("address"), p_method: method });
  if (start instanceof Response) return start;
  if (start.off) return json({ off: true });
  const back = `${base}/faxina-express?busca=${id}&t=${token}`;
  const session = await openCheckout(start, method, { kind: "express", search_id: id }, `${back}&pago=ok`, back);
  await rpc("express_pay_session", { p_search: id, p_session: session.id });
  return json({ url: session.url });
}

const RESERVA = { name: "Lustrei: reserva de faxina", description: "Confirmamos o nome da diarista em até 2 horas. Se não der, devolvemos tudo em até 3 dias úteis." };

/** Reserva da express: a cliente paga um preço fechado, só no Pix, e depois disso as diaristas são chamadas. */
export async function startReserve(body: Record<string, unknown>, base: string): Promise<Response> {
  const field = (key: string) => (typeof body[key] === "string" ? (body[key] as string).slice(0, 200) : "");
  const { id, token } = body;
  const again = typeof id === "string" && typeof token === "string";
  if (again && (!uuid.test(id) || !uuid.test(token))) return fail("Reserva não encontrada.", 404);
  if (!again && !/^\d{4}-\d{2}-\d{2}$/.test(field("date"))) return fail(START_ERRORS.reserva_dia!, 409);
  const count = (key: string) => (Number.isInteger(body[key]) ? body[key] : null);
  let made: { id: string; token: string; price: number; email: string; session?: string | null };
  try {
    made = again
      ? await rpc("reserve_again", { p_id: id, p_token: token })
      : await rpc("reserve_start", {
          p_neighborhood: field("neighborhood"),
          p_date: field("date"),
          p_arrive: field("arrive"),
          p_bedrooms: count("bedrooms"),
          p_bathrooms: count("bathrooms"),
          p_name: field("name"),
          p_phone: field("phone"),
          p_email: field("email"),
          p_address: field("address"),
        });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (again && text.includes("pedido_encerrado")) return fail(START_ERRORS.pedido_encerrado_reserva!, 409);
    const known = Object.keys(START_ERRORS).find((code) => text.includes(code));
    if (!known) console.error("[reserva] começo", text);
    return fail(known ? START_ERRORS[known]! : "Não deu para abrir o pagamento agora. Tente de novo.", 409);
  }
  const back = `${base}/faxina-express?reserva=${made.id}&t=${made.token}`;
  const start: Start = { off: false, amount: Number(made.price), session: made.session ?? null, email: made.email };
  const session = await openCheckout(start, "pix", { kind: "reserva", reservation_id: made.id }, `${back}&pago=ok`, back, RESERVA);
  await rpc("reserve_session", { p_id: made.id, p_session: session.id });
  return json({ url: session.url, id: made.id, token: made.token });
}

/** Voltou do Pix: confere sem esperar o aviso do Stripe. */
export async function checkReserve(body: Record<string, unknown>): Promise<Response> {
  const { id, token } = body;
  if (typeof id !== "string" || typeof token !== "string" || !uuid.test(id) || !uuid.test(token)) return fail("Reserva não encontrada.", 404);
  const row = (await supabaseRest<{ status: string; session_id: string | null }[]>(`express_reservations?id=eq.${id}&token=eq.${token}&select=status,session_id`))[0];
  if (!row) return json({ status: null });
  if (row.status !== "pendente" || !row.session_id) return json({ status: row.status });
  const session = await stripe<PaidSession>(`/checkout/sessions/${row.session_id}`, undefined, "GET");
  if (session.payment_status !== "paid") return json({ status: "pendente" });
  await paymentEvent("checkout.session.completed", session as unknown as Record<string, unknown>);
  return json({ status: "paga" });
}

interface PaidSession {
  id: string;
  payment_status: string;
  payment_intent: string | null;
  metadata?: Record<string, string>;
}

/** Aviso do Stripe: pagamento da faxina confirmado (cartão na hora, Pix quando cai). */
export async function paymentEvent(type: string, object: Record<string, unknown>): Promise<boolean> {
  if (!type.startsWith("checkout.session.")) return false;
  const session = object as unknown as PaidSession;
  if (session.metadata?.kind === "express") {
    const search = session.metadata.search_id;
    if (!search || session.payment_status !== "paid" || !session.payment_intent) return true;
    const done = await rpc<{ result: string }>("express_pay_paid", { p_search: search, p_session: session.id, p_intent: session.payment_intent });
    if (done.result === "duplicada") await refund(session.payment_intent, null, `express_${session.payment_intent}`, { search_id: search });
    if (done.result === "devolver") await settlePayments();
    return true;
  }
  if (session.metadata?.kind === "reserva") {
    const id = session.metadata.reservation_id;
    if (!id || session.payment_status !== "paid" || !session.payment_intent) return true;
    const done = await rpc<{ result: string }>("reserve_paid", { p_id: id, p_session: session.id, p_intent: session.payment_intent });
    // Pagou um Pix antigo depois de abrir outro: devolve este inteiro.
    if (done.result === "duplicada") await refund(session.payment_intent, null, `reserva_${session.payment_intent}`, { reservation_id: id });
    if (done.result === "devolver") await settlePayments();
    return true;
  }
  if (session.metadata?.kind !== "faxina") return false;
  const request = session.metadata.request_id;
  if (!request || session.payment_status !== "paid" || !session.payment_intent) return true;
  const done = await rpc<{ result: string }>("pay_paid", { p_request: request, p_session: session.id, p_intent: session.payment_intent, p_bid: session.metadata.bid_id ?? null });
  // Pagou duas vezes: devolve este pagamento inteiro.
  if (done.result === "duplicada") await refund(session.payment_intent, null, `duplicada_${session.payment_intent}`, { request_id: request });
  if (done.result === "devolver") await settlePayments();
  return true;
}

/** Voltou do pagamento: confere sem esperar o aviso do Stripe. */
export async function checkPayment(body: Record<string, unknown>): Promise<Response> {
  const { id, token } = body;
  if (typeof id !== "string" || typeof token !== "string" || !uuid.test(id) || !uuid.test(token)) return fail("Pedido não encontrado.", 404);
  type Row = { status: string; session_id: string | null };
  const rows = await supabaseRest<{ faxina_payments: Row | Row[] | null }[]>(`booking_requests?id=eq.${id}&client_token=eq.${token}&select=faxina_payments(status,session_id)`);
  const found = rows[0]?.faxina_payments;
  const payment = Array.isArray(found) ? found[0] : found;
  if (!payment) return json({ status: null });
  if (payment.status !== "pendente" || !payment.session_id) return json({ status: payment.status });
  const session = await stripe<PaidSession & { id: string }>(`/checkout/sessions/${payment.session_id}`, undefined, "GET");
  if (session.payment_status !== "paid") return json({ status: "pendente" });
  await paymentEvent("checkout.session.completed", session as unknown as Record<string, unknown>);
  return json({ status: "paga" });
}

/** Voltou do pagamento da express: confere e devolve a faxina marcada. */
export async function checkExpressPayment(body: Record<string, unknown>): Promise<Response> {
  const { id, token } = body;
  if (typeof id !== "string" || typeof token !== "string" || !uuid.test(id) || !uuid.test(token)) return fail("Busca não encontrada.", 404);
  const read = async () => {
    const rows = await supabaseRest<{ status: string }[]>(`express_searches?id=eq.${id}&token=eq.${token}&select=status`);
    if (!rows[0]) return null;
    return (await supabaseRest<{ status: string; session_id: string | null; request_id: string | null }[]>(`express_payments?search_id=eq.${id}&select=status,session_id,request_id`))[0] ?? null;
  };
  let payment = await read();
  if (payment?.status === "pendente" && payment.session_id) {
    const session = await stripe<PaidSession>(`/checkout/sessions/${payment.session_id}`, undefined, "GET");
    if (session.payment_status === "paid") {
      await paymentEvent("checkout.session.completed", session as unknown as Record<string, unknown>);
      payment = await read();
    }
  }
  if (payment?.status !== "paga" || !payment.request_id) return json({ status: payment?.status ?? null });
  const rows = await supabaseRest<{ id: string; client_token: string }[]>(`booking_requests?id=eq.${payment.request_id}&select=id,client_token`);
  return json({ status: "paga", request: rows[0] ? { id: rows[0].id, token: rows[0].client_token } : null });
}

/** A cliente desiste de uma faxina paga. */
export async function cancelPayment(body: Record<string, unknown>): Promise<Response> {
  const { id, token } = body;
  if (typeof id !== "string" || typeof token !== "string" || !uuid.test(id) || !uuid.test(token)) return fail("Pedido não encontrado.", 404);
  const result = await rpc<{ paid: boolean; charge?: number; refund?: number }>("pay_cancel_client", { p_id: id, p_token: token });
  if (result.paid) await settlePayments();
  return json(result);
}

// ---------- Devolução ----------

interface Due {
  id: string;
  price: number;
  penalty: number;
  payment_intent: string | null;
}

/** Devolve no Stripe. A chave evita devolver duas vezes; quem já foi devolvido não é devolvido de novo. */
export async function refund(intentId: string, amount: number | null, key: string, metadata: Record<string, string>): Promise<string> {
  const intent = await stripe<{ amount_received: number; latest_charge: { amount_refunded: number } | null }>(`/payment_intents/${intentId}`, { expand: ["latest_charge"] }, "GET");
  const cents = amount === null ? intent.amount_received : toCents(amount);
  if (cents <= 0 || (intent.latest_charge?.amount_refunded ?? 0) >= cents) return "";
  const done = await stripe<{ id: string; status: string }>("/refunds", { payment_intent: intentId, amount: cents, reason: "requested_by_customer", metadata }, "POST", `${key}_${cents}_${new Date().toISOString().slice(0, 13)}`);
  if (done.status === "failed" || done.status === "canceled") throw new Error("O Stripe não conseguiu devolver.");
  return done.id;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200) || "erro";

/**
 * Roda a cada 10 minutos e depois de cada desistência: devolve à cliente o que é dela.
 * A parte da diarista não passa por aqui: o João faz o Pix e marca no painel (admin_app_paid).
 * Sem saldo no Stripe, a devolução aparece no painel para ele fazer por fora.
 */
export async function settlePayments(): Promise<{ devolvidas: number; erros: number }> {
  const result = { devolvidas: 0, erros: 0 };
  if (!env.stripeKey) return result;
  await rpc("pay_tick", {});
  for (const item of await rpc<Due[]>("pay_due", {})) {
    try {
      if (!item.payment_intent) throw new Error("sem pagamento");
      const back = Math.round((Number(item.price) - Number(item.penalty)) * 100) / 100;
      const id = back > 0 ? await refund(item.payment_intent, back, `faxina_${item.id}`, { payment_id: item.id }) : "";
      await rpc("pay_done", { p_id: item.id, p_transfer: "", p_refund: id, p_error: "" });
      result.devolvidas += 1;
    } catch (error) {
      console.error("[faxina] devolução", item.id, messageOf(error));
      await rpc("pay_done", { p_id: item.id, p_transfer: "", p_refund: "", p_error: messageOf(error) }).catch(() => undefined);
      result.erros += 1;
    }
  }
  for (const item of await rpc<{ search_id: string; payment_intent: string }[]>("express_pay_due", {})) {
    try {
      await refund(item.payment_intent, null, `express_${item.payment_intent}`, { search_id: item.search_id });
      await rpc("express_pay_refunded", { p_search: item.search_id, p_error: "" });
      result.devolvidas += 1;
    } catch (error) {
      console.error("[express] devolução", item.search_id, messageOf(error));
      await rpc("express_pay_refunded", { p_search: item.search_id, p_error: messageOf(error) }).catch(() => undefined);
      result.erros += 1;
    }
  }
  for (const item of await rpc<{ id: string; payment_intent: string }[]>("reserve_due", {})) {
    try {
      // No Pix, a devolução sem saldo liberado falha, às vezes só depois de o pedido ser aceito: confere antes.
      const intent = await stripe<{ amount_received: number }>(`/payment_intents/${item.payment_intent}`, undefined, "GET");
      if (brl((await stripe<StripeBalance>("/balance", undefined, "GET")).available) * 100 < intent.amount_received) throw new Error("Ainda sem saldo liberado no Stripe.");
      await refund(item.payment_intent, null, `reserva_${item.payment_intent}`, { reservation_id: item.id });
      await rpc("reserve_refunded", { p_id: item.id, p_error: "" });
      result.devolvidas += 1;
    } catch (error) {
      console.error("[reserva] devolução", item.id, messageOf(error));
      await rpc("reserve_refunded", { p_id: item.id, p_error: messageOf(error) }).catch(() => undefined);
      result.erros += 1;
    }
  }
  return result;
}

interface Money {
  amount: number;
  currency: string;
}
interface StripeBalance {
  available: Money[];
  pending: Money[];
}
const brl = (list: Money[] | undefined) => (list ?? []).filter((item) => item.currency === "brl").reduce((sum, item) => sum + item.amount, 0) / 100;

// ---------- Visão financeira do Lustrei (painel admin) ----------

interface Intent {
  id: string;
  amount_received: number;
  created: number;
  description: string | null;
  invoice?: string | null;
  metadata: Record<string, string>;
  latest_charge?: { amount_refunded: number; balance_transaction?: { fee: number } | null } | null;
}
interface Invoice {
  payment_intent: string | null;
  subscription_details?: { metadata?: Record<string, string> } | null;
  metadata?: Record<string, string> | null;
}

const KIND_LABEL: Record<string, string> = {
  faxina: "Faxinas pagas pelo app",
  express: "Faxinas pagas pelo app",
  reserva: "Faxinas pagas pelo app",
  taxa_pedido: "Taxas de pedido",
  teste_painel: "Testes do painel",
  empresa_pix: "Planos de empresas",
  pix_mes: "Planos das diaristas",
  plano: "Planos das diaristas",
  empresa_plano: "Planos de empresas",
};

/**
 * Busca direto no Stripe os últimos 30 dias. A conta Stripe também recebe de outro negócio, então só entra
 * o que tem a marca do Lustrei (metadata kind, ou assinatura com profile_id ou business_id).
 */
export async function financeOverview(): Promise<Response> {
  const since = Math.floor(Date.now() / 1000) - 30 * 86400;
  const intents: Intent[] = [];
  let page: string | undefined;
  for (let i = 0; i < 5; i++) {
    const result = await stripe<{ data: Intent[]; has_more: boolean; next_page?: string }>(
      "/payment_intents/search",
      { query: `status:'succeeded' AND created>${since}`, limit: 100, page, expand: ["data.latest_charge.balance_transaction"] },
      "GET",
    );
    intents.push(...result.data);
    if (!result.has_more || !result.next_page) break;
    page = result.next_page;
  }
  const invoices = await stripe<{ data: Invoice[] }>("/invoices", { status: "paid", "created[gte]": since, limit: 100 }, "GET");
  const invoiceKind = new Map<string, string>();
  for (const invoice of invoices.data) {
    const meta = { ...(invoice.subscription_details?.metadata ?? {}), ...(invoice.metadata ?? {}) };
    if (!invoice.payment_intent) continue;
    if (meta.kind) invoiceKind.set(invoice.payment_intent, meta.kind);
    else if (meta.business_id) invoiceKind.set(invoice.payment_intent, "empresa_plano");
    else if (meta.profile_id) invoiceKind.set(invoice.payment_intent, "plano");
  }

  const groups = new Map<string, { label: string; count: number; gross: number; fees: number; refunded: number }>();
  for (const intent of intents) {
    const kind = intent.metadata?.kind ?? invoiceKind.get(intent.id) ?? (intent.description?.startsWith("Lustrei") ? "outro" : null);
    if (!kind) continue;
    const label = KIND_LABEL[kind] ?? "Outros recebimentos do Lustrei";
    const group = groups.get(label) ?? { label, count: 0, gross: 0, fees: 0, refunded: 0 };
    group.count += 1;
    group.gross += intent.amount_received / 100;
    group.fees += (intent.latest_charge?.balance_transaction?.fee ?? 0) / 100;
    group.refunded += (intent.latest_charge?.amount_refunded ?? 0) / 100;
    groups.set(label, group);
  }

  const [sent, balance, payouts, owed] = await Promise.all([
    supabaseRest<{ pro_due: number }[]>(`faxina_payments?pro_paid_at=gte.${new Date(since * 1000).toISOString()}&select=pro_due`),
    stripe<StripeBalance>("/balance", undefined, "GET"),
    stripe<{ data: { amount: number; arrival_date: number; status: string }[] }>("/payouts", { limit: 8 }, "GET"),
    supabaseRest<{ price: number; pro_amount: number; status: string }[]>(`faxina_payments?status=in.(paga,liberar)&select=price,pro_amount,status`),
  ]);
  const toPros = sent.reduce((sum, row) => sum + Number(row.pro_due), 0);
  const list = [...groups.values()];
  const gross = list.reduce((sum, item) => sum + item.gross, 0);
  const fees = list.reduce((sum, item) => sum + item.fees, 0);
  const refunded = list.reduce((sum, item) => sum + item.refunded, 0);

  return json({
    since: new Date(since * 1000).toISOString(),
    groups: list,
    gross,
    fees,
    refunded,
    toPros,
    net: gross - fees - refunded - toPros,
    owedToPros: owed.reduce((sum, row) => sum + Number(row.pro_amount), 0),
    heldForFaxinas: owed.reduce((sum, row) => sum + Number(row.price), 0),
    balance: { available: brl(balance.available), pending: brl(balance.pending) },
    payouts: payouts.data.map((item) => ({ amount: item.amount / 100, arrival: new Date(item.arrival_date * 1000).toISOString(), status: item.status })),
  });
}
