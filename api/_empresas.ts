// Dinheiro que entra fora do plano da diarista: a taxa por pedido (faxina urgente, da empresa e
// da imobiliária) e o plano mensal das empresas, que liga e desliga em Ajustes. Usado por assinatura, stripe-webhook, garantia e conta.
import { addMonths, env, fail, json, stripe, StripeError, supabaseRest, type AuthUser } from "./_lib.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIVE = new Set(["trialing", "active", "past_due", "unpaid", "incomplete"]);
/** O cartão ganha uns dias de folga quando a cobrança falha. */
const GRACE_DAYS = 3;

const rpc = <T>(name: string, body: Record<string, unknown>) => supabaseRest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(body) });
const isoDate = (seconds: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(seconds * 1000));

export interface PaidSession {
  id: string;
  status?: string;
  mode: string;
  customer?: string | null;
  subscription?: string | null;
  payment_status: string;
  payment_intent: string | null;
  amount_total: number | null;
  metadata?: Record<string, string>;
}

// ---------- Taxa por pedido ----------

const FEE_NAME: Record<string, string> = {
  urgente: "Lustrei: faxina urgente",
  empresa: "Lustrei: faxina para a empresa",
  imobiliaria: "Lustrei: limpeza de entrada ou saída de imóvel",
};

const START_ERRORS: Record<string, string> = {
  nao_encontrado: "Pedido não encontrado.",
  pedido_encerrado: "Este pedido já foi encerrado.",
  lance_indisponivel: "Esta diarista não pode mais ir. Escolha outra.",
  endereco_incompleto: "Falta o endereço. Escreva a rua e o número.",
};

async function refund(paymentIntent: string, metadata: Record<string, string>): Promise<string> {
  try {
    const done = await stripe<{ id: string }>("/refunds", { payment_intent: paymentIntent, reason: "requested_by_customer", metadata });
    return done.id;
  } catch (error) {
    if (error instanceof Error && /already been refunded/i.test(error.message)) return "ja_devolvido";
    throw error;
  }
}

/** Pagamento da taxa confirmado: fecha com a diarista escolhida. Pode ser chamado mais de uma vez. */
export async function settleFee(session: PaidSession): Promise<string | null> {
  const request = session.metadata?.request_id;
  if (session.metadata?.kind !== "taxa_pedido" || !request || session.payment_status !== "paid" || !session.payment_intent) return null;
  const done = await rpc<{ result: string; token?: string }>("fee_paid", {
    p_request: request,
    p_session: session.id,
    p_intent: session.payment_intent,
    p_bid: session.metadata.bid_id ?? null,
  });
  if (done.result === "duplicada") await refund(session.payment_intent, { motivo: "taxa_repetida", request_id: request });
  if (done.result === "devolver") await refundFees();
  if (done.result === "aceita" && done.token) {
    // A diarista sabe na hora, mesmo que a cliente não volte para o site.
    await fetch(`${env.siteUrl || "https://lustrei.com.br"}/api/push`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "escolhida", id: request, token: done.token }),
      signal: AbortSignal.timeout(8000),
    }).catch((error) => console.warn("[taxa] aviso", error));
  }
  return done.result;
}

/** Devolve no Stripe as taxas marcadas pelo banco. */
export async function refundFees(): Promise<{ devolvidas: number; erros: number }> {
  const rows = await supabaseRest<{ id: string; request_id: string | null; payment_intent: string | null }[]>(
    "request_fees?status=eq.devolver&attempts=lt.6&select=id,request_id,payment_intent&order=created_at&limit=20",
  );
  const result = { devolvidas: 0, erros: 0 };
  for (const row of rows) {
    try {
      if (!row.payment_intent) throw new Error("taxa sem pagamento");
      const id = await refund(row.payment_intent, { motivo: "faxina_nao_aconteceu", request_id: row.request_id ?? "" });
      await rpc("fee_refunded", { p_id: row.id, p_refund: id, p_error: "" });
      result.devolvidas += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[taxa] devolução", row.id, message);
      await rpc("fee_refunded", { p_id: row.id, p_refund: "", p_error: message.slice(0, 200) || "erro" }).catch((failure) => console.error("[taxa] erro", failure));
      result.erros += 1;
    }
  }
  return result;
}

/** A cliente escolheu a diarista: abre o pagamento da taxa. O pedido só fecha depois de pago. withToken: ela ainda não abriu o pedido neste celular. */
export async function startFee(body: Record<string, unknown>, base: string, withToken = false): Promise<Response> {
  const { id, token, bid } = body;
  if (typeof id !== "string" || typeof token !== "string" || typeof bid !== "string" || ![id, token, bid].every((value) => uuid.test(value))) return fail("Pedido não encontrado.", 404);
  let start: { free: boolean; amount: number; kind: string; session: string | null; date: string; email: string };
  try {
    start = await rpc("fee_start", { p_id: id, p_token: token, p_bid: bid });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    const known = Object.keys(START_ERRORS).find((code) => text.includes(code));
    if (!known) console.error("[taxa] começo", text);
    return fail(known ? START_ERRORS[known]! : "Não deu para escolher agora. Atualize a página e tente de novo.", 409);
  }
  if (start.free) return json({ free: true });
  // Um pagamento aberto por vez: fecha o anterior antes de abrir outro.
  if (start.session) {
    const old = await stripe<PaidSession>(`/checkout/sessions/${start.session}`, undefined, "GET").catch(() => null);
    if (old?.payment_status === "paid") {
      await settleFee(old);
      return json({ paid: true });
    }
    if (old?.status === "open") await stripe(`/checkout/sessions/${old.id}/expire`, undefined, "POST");
  }
  const metadata = { kind: "taxa_pedido", request_id: id, bid_id: bid };
  const session = await stripe<{ id: string; url: string }>("/checkout/sessions", {
    mode: "payment",
    locale: "pt-BR",
    customer_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(start.email) && !start.email.endsWith("@lustrei.local") ? start.email : undefined,
    payment_method_types: ["card", "pix"],
    payment_method_options: { pix: { expires_after_seconds: 1500 } },
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "brl",
          unit_amount: start.amount * 100,
          product_data: { name: FEE_NAME[start.kind] ?? "Lustrei", description: "Pago uma vez ao Lustrei. A faxina é paga à parte, direto para a diarista." },
        },
      },
    ],
    metadata,
    payment_intent_data: { metadata, description: FEE_NAME[start.kind] },
    success_url: `${base}/pedido/${id}?taxa=ok${withToken ? `&t=${token}` : ""}`,
    cancel_url: `${base}/pedido/${id}${withToken ? `?t=${token}` : ""}`,
  });
  await supabaseRest(`request_fees?request_id=eq.${id}&status=eq.pendente`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ session_id: session.id }) });
  return json({ url: session.url });
}

/** A cliente voltou do pagamento antes do aviso do Stripe: confere na hora. */
export async function checkFee(body: Record<string, unknown>): Promise<Response> {
  const { id, token } = body;
  if (typeof id !== "string" || typeof token !== "string" || !uuid.test(id) || !uuid.test(token)) return fail("Pedido não encontrado.", 404);
  const rows = await supabaseRest<{ request_fees: { status: string; session_id: string | null } | { status: string; session_id: string | null }[] | null }[]>(
    `booking_requests?id=eq.${id}&client_token=eq.${token}&select=request_fees(status,session_id)`,
  );
  const found = rows[0]?.request_fees;
  const fee = Array.isArray(found) ? found[0] : found;
  if (!fee) return json({ status: null });
  if (fee.status !== "pendente" || !fee.session_id) return json({ status: fee.status });
  const session = await stripe<PaidSession>(`/checkout/sessions/${fee.session_id}`, undefined, "GET");
  if (session.payment_status !== "paid") return json({ status: "pendente" });
  const result = await settleFee(session);
  return json({ status: "paga", result });
}

// ---------- Plano das empresas ----------

interface Business {
  id: string;
  kind: "temporada" | "negocio" | "imobiliaria";
  name: string;
  contact_name: string;
  phone: string;
  trial_ends_at: string | null;
  paid_until: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  quantity: number;
}

interface BusinessSubscription {
  id: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: number;
  latest_invoice: string | { status: string; hosted_invoice_url: string | null } | null;
  items: { data: { id: string; quantity: number }[] };
}

const updateBusiness = (id: string, patch: Record<string, unknown>) =>
  supabaseRest(`business_accounts?id=eq.${id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(patch) });

const findBusiness = async (id: string) => (await supabaseRest<Business[]>(`business_accounts?id=eq.${id}&select=*`))[0] ?? null;

const setting = async (key: string) => Number((await supabaseRest<{ value: number }[]>(`app_settings?key=eq.${key}&select=value`))[0]?.value);

async function placeCount(id: string): Promise<number> {
  return (await supabaseRest<{ id: string }[]>(`business_places?business_id=eq.${id}&removed_at=is.null&select=id`)).length;
}

async function subscriptionOf(business: Business): Promise<BusinessSubscription | null> {
  if (!business.stripe_subscription_id) return null;
  try {
    return await stripe<BusinessSubscription>(`/subscriptions/${business.stripe_subscription_id}`, { expand: ["latest_invoice"] }, "GET");
  } catch (error) {
    if (error instanceof StripeError && error.status === 404) return null;
    throw error;
  }
}

/** Imóvel novo ou retirado muda o valor a partir da próxima cobrança. */
async function syncQuantity(business: Business): Promise<void> {
  if (business.kind !== "temporada" || !business.stripe_subscription_id) return;
  const count = Math.max(1, await placeCount(business.id));
  if (count === business.quantity) return;
  const item = (await subscriptionOf(business))?.items.data[0];
  if (!item) return;
  if (item.quantity !== count) await stripe(`/subscription_items/${item.id}`, { quantity: count, proration_behavior: "none" });
  await updateBusiness(business.id, { quantity: count });
}

/** Todo dia: acerta as que o celular não avisou. */
export async function syncBusinesses(): Promise<void> {
  const rows = await supabaseRest<Business[]>("business_accounts?kind=eq.temporada&stripe_subscription_id=not.is.null&select=*&limit=200");
  for (const row of rows) await syncQuantity(row).catch((error) => console.error("[empresa] imóveis", row.id, error));
}

const LABEL = { temporada: "Lustrei para imóveis de temporada", negocio: "Lustrei para escritório, consultório ou loja" } as const;

export async function businessAction(user: AuthUser, action: string, base: string): Promise<Response> {
  const business = await findBusiness(user.id);
  if (!business) return fail("Cadastre a empresa primeiro.");
  if (action === "empresa_sincronizar") {
    await syncQuantity(business);
    return json({ ok: true });
  }
  if (business.kind === "imobiliaria") return fail("A imobiliária não paga mensalidade. A taxa é por limpeza.");
  const subscription = await subscriptionOf(business);
  const live = subscription && LIVE.has(subscription.status) ? subscription : null;

  if (action === "empresa_cancelar") {
    if (!live) return fail("Você não tem plano no cartão.");
    const updated = await stripe<BusinessSubscription>(`/subscriptions/${live.id}`, { cancel_at_period_end: true });
    const cancelAt = isoDate(updated.current_period_end);
    await updateBusiness(business.id, { cancel_at: cancelAt });
    return json({ ok: true, cancelAt });
  }
  if (action === "empresa_retomar") {
    if (!live) return fail("Você não tem plano no cartão para continuar.");
    await stripe(`/subscriptions/${live.id}`, { cancel_at_period_end: false });
    await updateBusiness(business.id, { cancel_at: null });
    return json({ ok: true });
  }

  let customer = business.stripe_customer_id;
  if (!customer) {
    const created = await stripe<{ id: string }>("/customers", {
      name: business.name,
      email: user.email?.endsWith("@lustrei.local") ? undefined : user.email,
      phone: business.phone || undefined,
      preferred_locales: ["pt-BR"],
      metadata: { business_id: business.id },
    });
    customer = created.id;
    await updateBusiness(business.id, { stripe_customer_id: customer });
  }
  const portal = async (flow?: string) =>
    (
      await stripe<{ url: string }>("/billing_portal/sessions", {
        customer,
        return_url: `${base}/meu-negocio`,
        locale: "pt-BR",
        configuration: env.stripePortalConfig || undefined,
        flow_data: flow ? { type: flow } : undefined,
      })
    ).url;
  if (action === "empresa_portal") return json({ url: await portal() });
  if (action !== "empresa_assinar" && action !== "empresa_pix") return fail("Pedido inválido.");
  // Quem já tem plano continua podendo acertar o pagamento, mesmo com a venda desligada.
  if (!live && !(business.paid_until && business.paid_until >= isoDate(Date.now() / 1000)) && (await setting("biz_plano")) !== 1) return fail("Por enquanto não há plano por mês. Você paga só por faxina.");

  const places = await placeCount(business.id);
  if (business.kind === "temporada" && places === 0) return fail("Cadastre o primeiro imóvel antes de pagar o plano.");
  const quantity = business.kind === "temporada" ? places : 1;
  const key = business.kind === "temporada" ? "biz_temporada" : "biz_negocio";
  const price = await setting(key);
  if (!(price > 0)) return fail("Não conseguimos carregar o preço. Tente de novo em instantes.", 502);
  const product_data = { name: LABEL[business.kind], description: business.kind === "temporada" ? "Por imóvel, por mês. A faxina é paga à parte, direto para a diarista." : "Por mês. A faxina é paga à parte, direto para a diarista." };

  if (live && !(action === "empresa_pix" && live.cancel_at_period_end)) {
    if (action === "empresa_pix") return fail("Você já paga no cartão todo mês. Para trocar para Pix, cancele o plano no cartão primeiro.");
    const invoice = typeof live.latest_invoice === "object" ? live.latest_invoice : null;
    return json({ url: invoice?.status === "open" && invoice.hosted_invoice_url ? invoice.hosted_invoice_url : await portal() });
  }

  const common = { customer, client_reference_id: business.id, locale: "pt-BR", cancel_url: `${base}/meu-negocio` };
  if (action === "empresa_pix") {
    const metadata = { kind: "empresa_pix", business_id: business.id, quantity: String(quantity) };
    const session = await stripe<{ url: string }>("/checkout/sessions", {
      ...common,
      mode: "payment",
      payment_method_types: ["pix"],
      payment_method_options: { pix: { expires_after_seconds: 3600 } },
      line_items: [{ quantity, price_data: { currency: "brl", unit_amount: price * 100, product_data } }],
      metadata,
      payment_intent_data: { metadata, description: `${LABEL[business.kind]}: 1 mês` },
      invoice_creation: { enabled: true, invoice_data: { description: "1 mês do plano, pago com Pix", metadata } },
      success_url: `${base}/meu-negocio?plano=pix`,
    });
    return json({ url: session.url });
  }

  // Quem ainda tem dias livres ou mês pago só é cobrado quando eles acabam (o Stripe pede 48 h ou mais).
  const covered = Math.max(business.trial_ends_at ? Date.parse(business.trial_ends_at) : 0, business.paid_until ? Date.parse(`${business.paid_until}T23:59:00-03:00`) : 0) / 1000;
  const session = await stripe<{ url: string }>("/checkout/sessions", {
    ...common,
    mode: "subscription",
    line_items: [{ quantity, price_data: { currency: "brl", unit_amount: price * 100, recurring: { interval: "month" }, product_data } }],
    metadata: { business_id: business.id },
    subscription_data: { metadata: { business_id: business.id }, trial_end: covered > Date.now() / 1000 + 48 * 3600 ? Math.floor(covered) : undefined },
    payment_method_collection: "always",
    success_url: `${base}/meu-negocio?plano=ok`,
  });
  return json({ url: session.url });
}

/** Conta apagada: para a cobrança da empresa também. */
export async function stopBusiness(userId: string): Promise<void> {
  const business = await findBusiness(userId);
  if (business?.stripe_subscription_id) await stripe(`/subscriptions/${business.stripe_subscription_id}`, undefined, "DELETE").catch((error) => console.warn("[empresa] assinatura", error));
}

interface BusinessInvoice {
  id: string;
  amount_paid: number;
  total: number;
  billing_reason: string | null;
  attempt_count: number;
  next_payment_attempt: number | null;
  lines: { data: { period: { end: number } }[] };
  subscription_details?: { metadata?: Record<string, string> };
}

/** Avisos do Stripe que são da empresa ou da taxa. Devolve true quando já resolveu. */
export async function businessEvent(type: string, object: Record<string, unknown>): Promise<boolean> {
  const metadata = object.metadata as Record<string, string> | undefined;
  if (type.startsWith("checkout.session.")) {
    const session = object as unknown as PaidSession;
    if (metadata?.kind === "taxa_pedido") {
      await settleFee(session);
      return true;
    }
    if (metadata?.kind === "empresa_pix") {
      if (session.payment_status === "paid" && metadata.business_id) {
        const counted = await rpc<boolean>("business_paid", { p_business: metadata.business_id, p_ref: session.id, p_amount: session.amount_total ?? 0, p_method: "pix", p_until: null });
        if (counted) await updateBusiness(metadata.business_id, { quantity: Number(metadata.quantity) || 1 });
      }
      return true;
    }
    if (!metadata?.business_id) return false;
    if (session.mode === "subscription" && session.subscription) {
      const business = await findBusiness(metadata.business_id);
      if (business) {
        await updateBusiness(business.id, { stripe_subscription_id: session.subscription, stripe_customer_id: session.customer ?? business.stripe_customer_id, cancel_at: null });
        await syncQuantity({ ...business, stripe_subscription_id: session.subscription, quantity: -1 });
      }
    }
    return true;
  }
  if (type.startsWith("customer.subscription.")) {
    if (!metadata?.business_id) return false;
    const sub = object as unknown as BusinessSubscription;
    const business = await findBusiness(metadata.business_id);
    if (!business) return true;
    if (type.endsWith(".deleted")) {
      if (business.stripe_subscription_id === sub.id) await updateBusiness(business.id, { stripe_subscription_id: null, cancel_at: null });
    } else if (!business.stripe_subscription_id || business.stripe_subscription_id === sub.id) {
      await updateBusiness(business.id, { stripe_subscription_id: sub.id, cancel_at: sub.cancel_at_period_end ? isoDate(sub.current_period_end) : null });
    }
    return true;
  }
  if (type.startsWith("invoice.")) {
    const invoice = object as unknown as BusinessInvoice;
    const id = invoice.subscription_details?.metadata?.business_id;
    // A fatura do Pix avulso já foi contada pelo Checkout.
    if (!id) return Boolean(metadata?.business_id);
    if (type === "invoice.paid") {
      if (invoice.total <= 0 && invoice.billing_reason === "subscription_create") return true;
      const end = Math.max(0, ...invoice.lines.data.map((line) => line.period.end));
      const until = addMonths(end ? isoDate(end) : addMonths(isoDate(Date.now() / 1000), 1), 0, GRACE_DAYS);
      await rpc("business_paid", { p_business: id, p_ref: invoice.id, p_amount: invoice.amount_paid, p_method: "cartao", p_until: until });
      return true;
    }
    if (type === "invoice.payment_failed" || type === "invoice.payment_action_required") {
      const text = type.endsWith("action_required") ? "Seu banco pediu para confirmar o pagamento da mensalidade." : "Não conseguimos cobrar a mensalidade no seu cartão.";
      await rpc("business_issue", { p_business: id, p_ref: `${invoice.id}:${invoice.attempt_count}`, p_text: text });
    }
    return true;
  }
  return false;
}
