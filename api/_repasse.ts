// Faxina paga pelo app, com Stripe Connect na conta Stripe atual (contas das diaristas com painel Express).
// A cliente paga ao Lustrei; depois da faxina o Lustrei transfere a parte da diarista.
// Tudo desligado enquanto o banco disser pay_in_app = 0 (ver a migração 20261230000000).
import { env, fail, json, stripe, StripeError, supabaseRest, type AuthUser, type ProfileRow } from "./_lib.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const rpc = <T>(name: string, body: Record<string, unknown>) => supabaseRest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(body) });
const toCents = (value: number) => Math.round(value * 100);

const START_ERRORS: Record<string, string> = {
  nao_encontrado: "Pedido não encontrado.",
  pedido_encerrado: "Este pedido já foi encerrado.",
  lance_indisponivel: "Esta diarista não pode mais ir. Escolha outra.",
  endereco_incompleto: "Falta o endereço. Escreva a rua e o número.",
  diarista_sem_conta: "Esta diarista ainda não pode receber pelo app. Escolha outra ou fale com o Lustrei.",
};

// ---------- Conta da diarista ----------

interface ConnectAccount {
  id: string;
  payouts_enabled: boolean;
  details_submitted: boolean;
  metadata?: Record<string, string>;
}

/** A diarista toca em "Receber pelo app": cria a conta Express (uma vez) e abre o cadastro do Stripe. */
export async function payoutOnboarding(user: AuthUser, profile: ProfileRow, base: string): Promise<Response> {
  const rows = await supabaseRest<{ stripe_account: string }[]>(`pro_payout_accounts?pro=eq.${profile.id}&select=stripe_account`);
  let account = rows[0]?.stripe_account;
  if (!account) {
    const created = await stripe<ConnectAccount>("/accounts", {
      // Mesmo jeito das contas que a sua conta Stripe já tem conectadas, com o painel simples (Express).
      // As perdas ficam com o Lustrei, porque a cobrança é feita na conta do Lustrei e depois transferida.
      controller: {
        fees: { payer: "application" },
        losses: { payments: "application" },
        requirement_collection: "stripe",
        stripe_dashboard: { type: "express" },
      },
      country: "BR",
      email: user.email?.endsWith("@lustrei.local") ? undefined : user.email,
      business_type: "individual",
      capabilities: { transfers: { requested: true } },
      business_profile: { mcc: "7349", product_description: "Faxina residencial feita pela diarista, contratada pelo Lustrei." },
      settings: { payouts: { schedule: { interval: "daily" } } },
      metadata: { profile_id: profile.id },
    });
    account = created.id;
    await rpc("pay_account_set", { p_pro: profile.id, p_account: account, p_payouts: false, p_details: false });
  }
  const link = await stripe<{ url: string }>("/account_links", {
    account,
    type: "account_onboarding",
    refresh_url: `${base}/diarista/eu?receber=refazer`,
    return_url: `${base}/diarista/eu?receber=voltou`,
  });
  return json({ url: link.url });
}

/** Confere no Stripe se a conta da diarista já pode receber (ao voltar do cadastro), sem depender de aviso. */
export async function payoutRefresh(profile: ProfileRow): Promise<Response> {
  const rows = await supabaseRest<{ stripe_account: string }[]>(`pro_payout_accounts?pro=eq.${profile.id}&select=stripe_account`);
  const account = rows[0]?.stripe_account;
  if (!account) return json({ ready: false });
  const current = await stripe<ConnectAccount>(`/accounts/${account}`, undefined, "GET");
  await rpc("pay_account_set", { p_pro: profile.id, p_account: current.id, p_payouts: current.payouts_enabled, p_details: current.details_submitted });
  return json({ ready: current.payouts_enabled });
}

/** Aviso do Stripe sobre a conta da diarista. */
export async function accountEvent(type: string, object: Record<string, unknown>): Promise<boolean> {
  if (type !== "account.updated") return false;
  const account = object as unknown as ConnectAccount;
  const profileId = account.metadata?.profile_id;
  if (!profileId || !uuid.test(profileId)) return true;
  await rpc("pay_account_set", { p_pro: profileId, p_account: account.id, p_payouts: account.payouts_enabled, p_details: account.details_submitted });
  return true;
}

// ---------- Pagamento da cliente ----------

/** A cliente escolheu a diarista: abre o pagamento da faxina inteira. */
export async function startPayment(body: Record<string, unknown>, base: string, withToken = false): Promise<Response> {
  const { id, token, bid } = body;
  const method = body.method === "card" ? "card" : "pix";
  if (typeof id !== "string" || typeof token !== "string" || typeof bid !== "string" || ![id, token, bid].every((value) => uuid.test(value))) return fail("Pedido não encontrado.", 404);
  let start: { off: boolean; amount: number; session: string | null; email: string };
  try {
    start = await rpc("pay_start", { p_id: id, p_token: token, p_bid: bid, p_method: method });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    const known = Object.keys(START_ERRORS).find((code) => text.includes(code));
    if (!known) console.error("[faxina] começo", text);
    return fail(known ? START_ERRORS[known]! : "Não deu para abrir o pagamento agora. Tente de novo.", 409);
  }
  if (start.off) return json({ off: true });
  if (start.session) {
    const old = await stripe<{ id: string; status: string; payment_status: string }>(`/checkout/sessions/${start.session}`, undefined, "GET").catch(() => null);
    if (old?.status === "open") await stripe(`/checkout/sessions/${old.id}/expire`, undefined, "POST");
  }
  const metadata = { kind: "faxina", request_id: id, bid_id: bid };
  const session = await stripe<{ id: string; url: string }>("/checkout/sessions", {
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
          product_data: { name: "Lustrei: faxina", description: "O dinheiro só vai para a diarista depois da faxina. Se ela faltar, devolvemos." },
        },
      },
    ],
    metadata,
    payment_intent_data: { metadata, transfer_group: `faxina_${id}`, description: "Lustrei: faxina" },
    success_url: `${base}/pedido/${id}?pago=ok${withToken ? `&t=${token}` : ""}`,
    cancel_url: `${base}/pedido/${id}${withToken ? `?t=${token}` : ""}`,
  });
  await rpc("pay_session", { p_request: id, p_session: session.id });
  return json({ url: session.url });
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
  if (session.metadata?.kind !== "faxina") return false;
  const request = session.metadata.request_id;
  if (!request || session.payment_status !== "paid" || !session.payment_intent) return true;
  const done = await rpc<{ result: string }>("pay_paid", { p_request: request, p_session: session.id, p_intent: session.payment_intent, p_bid: session.metadata.bid_id ?? null });
  // Pagou duas vezes: devolve este pagamento inteiro.
  if (done.result === "duplicada") await stripe("/refunds", { payment_intent: session.payment_intent, reason: "duplicate", metadata: { request_id: request } });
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

/** A cliente desiste de uma faxina paga. */
export async function cancelPayment(body: Record<string, unknown>): Promise<Response> {
  const { id, token } = body;
  if (typeof id !== "string" || typeof token !== "string" || !uuid.test(id) || !uuid.test(token)) return fail("Pedido não encontrado.", 404);
  const result = await rpc<{ paid: boolean; charge?: number; refund?: number }>("pay_cancel_client", { p_id: id, p_token: token });
  if (result.paid) await settlePayments();
  return json(result);
}

// ---------- Repasse e devolução ----------

interface Due {
  id: string;
  status: "liberar" | "devolver";
  price: number;
  pro_amount: number;
  penalty: number;
  payment_intent: string | null;
  transfer_id: string | null;
  account: string | null;
  request_id: string;
}

/** Na desistência, a diarista fica com a parte da multa na mesma proporção do que receberia. */
const penaltyShare = (item: Due) => Math.round(((item.penalty * item.pro_amount) / item.price) * 100) / 100;

/** Roda no cron e depois de cada desistência: transfere à diarista e devolve à cliente. */
export async function settlePayments(): Promise<{ liberadas: number; devolvidas: number; erros: number }> {
  const result = { liberadas: 0, devolvidas: 0, erros: 0 };
  if (!env.stripeKey) return result;
  await rpc("pay_tick", {});
  const due = await rpc<Due[]>("pay_due", {});
  for (const item of due) {
    try {
      if (!item.payment_intent) throw new Error("sem pagamento");
      const intent = await stripe<{ latest_charge: { id: string; amount_refunded: number } | null }>(`/payment_intents/${item.payment_intent}`, { expand: ["latest_charge"] }, "GET");
      const toPro = item.status === "liberar" ? Number(item.pro_amount) : penaltyShare(item);
      let transfer = item.transfer_id ?? "";
      if (toPro > 0 && !transfer) {
        if (!item.account) throw new Error("diarista sem conta");
        const sent = await stripe<{ id: string }>("/transfers", {
          amount: toCents(toPro),
          currency: "brl",
          destination: item.account,
          source_transaction: intent.latest_charge?.id,
          transfer_group: `faxina_${item.request_id}`,
          metadata: { payment_id: item.id, request_id: item.request_id },
        });
        transfer = sent.id;
        await rpc("pay_transfer_saved", { p_id: item.id, p_transfer: transfer });
      }
      let refund = "";
      const back = item.status === "devolver" ? Math.round((item.price - item.penalty) * 100) / 100 : 0;
      // Já devolvido numa tentativa anterior: não devolve de novo.
      if (back > 0 && (intent.latest_charge?.amount_refunded ?? 0) < toCents(back)) {
        const done = await stripe<{ id: string }>("/refunds", { payment_intent: item.payment_intent, amount: toCents(back), reason: "requested_by_customer", metadata: { payment_id: item.id } });
        refund = done.id;
      }
      await rpc("pay_done", { p_id: item.id, p_transfer: transfer, p_refund: refund, p_error: "" });
      if (item.status === "liberar") result.liberadas += 1;
      else result.devolvidas += 1;
    } catch (error) {
      const message = error instanceof StripeError || error instanceof Error ? error.message : String(error);
      console.error("[faxina] repasse", item.id, message);
      await rpc("pay_done", { p_id: item.id, p_transfer: "", p_refund: "", p_error: message.slice(0, 200) || "erro" }).catch(() => undefined);
      result.erros += 1;
    }
  }
  return result;
}
