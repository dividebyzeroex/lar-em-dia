// Recebe os avisos do Stripe e libera, pausa ou corrige o plano da diarista.
// Também paga a indicação: quando a indicada paga a primeira mensalidade (ou a segunda,
// na regra nova das promoções), quem indicou ganha o prêmio.
import { businessEvent } from "./_empresas.js";
import { paymentEvent } from "./_repasse.js";
import { testEvent } from "./_teste.js";
import {
  addMonths,
  env,
  fail,
  findProfile,
  json,
  maxDate,
  stripe,
  supabaseRest,
  todaySaoPaulo,
  updateProfile,
  verifyStripeSignature,
  type ProfileRow,
} from "./_lib.js";

const GRACE_DAYS = 3;

interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

interface InvoiceObject {
  id: string;
  customer: string;
  subscription: string | null;
  amount_paid: number;
  total: number;
  billing_reason: string | null;
  attempt_count: number;
  next_payment_attempt: number | null;
  lines: { data: { period: { start: number; end: number } }[] };
  subscription_details?: { metadata?: Record<string, string> };
}

interface SubscriptionObject {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: number;
  metadata?: Record<string, string>;
}

const brDate = (seconds: number) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(seconds * 1000));
const isoDate = (seconds: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(seconds * 1000));

async function profileFor(ids: { profileId?: string | null; customer?: string | null; subscription?: string | null }): Promise<ProfileRow | null> {
  if (ids.profileId && /^[0-9a-f-]{36}$/i.test(ids.profileId)) {
    const byId = await findProfile(`id=eq.${ids.profileId}`);
    if (byId) return byId;
  }
  if (ids.subscription) {
    const bySubscription = await findProfile(`stripe_subscription_id=eq.${encodeURIComponent(ids.subscription)}`);
    if (bySubscription) return bySubscription;
  }
  if (ids.customer) return findProfile(`stripe_customer_id=eq.${encodeURIComponent(ids.customer)}`);
  return null;
}

/** Mensalidade paga por uma indicada: prêmio para quem indicou, uma vez só. `ref` é a fatura ou o Pix. */
async function rewardReferrer(referred: ProfileRow, ref: string): Promise<void> {
  if (!referred.referred_by) return;
  // O banco conta as mensalidades: na regra antiga vale na 1ª; na nova, na 2ª.
  const due = await supabaseRest<boolean>("rpc/referral_payment", { method: "POST", body: JSON.stringify({ p_referred: referred.id, p_ref: ref }) });
  if (due !== true) return;
  // Marca como paga só uma vez, mesmo que o Stripe mande o aviso de novo.
  const rows = await supabaseRest<{ referrer: string }[]>(
    `referrals?referred=eq.${referred.id}&rewarded_at=is.null`,
    { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ rewarded_at: new Date().toISOString() }) },
  );
  const referrerId = rows[0]?.referrer;
  if (!referrerId) return;
  // Quem escolheu o prêmio em Pix: fica em espera até o fim da garantia da amiga (o banco cuida).
  const cash = await supabaseRest<boolean>("rpc/referral_take_cash", { method: "POST", body: JSON.stringify({ p_referred: referred.id }) });
  if (cash === true) return;
  const referrer = await findProfile(`id=eq.${referrerId}`);
  if (!referrer) return;
  try {
    let customer = referrer.stripe_customer_id;
    if (!customer) {
      const created = await stripe<{ id: string }>("/customers", {
        name: referrer.name,
        phone: referrer.phone || undefined,
        preferred_locales: ["pt-BR"],
        metadata: { profile_id: referrer.id },
      });
      customer = created.id;
      await updateProfile(referrer.id, { stripe_customer_id: customer });
    }
    // Saldo negativo no Stripe é crédito: desconta sozinho da próxima fatura.
    await stripe(`/customers/${customer}/balance_transactions`, {
      amount: -Math.round(env.planPrice * 100),
      currency: "brl",
      description: `Indicação: ${referred.name.split(" ")[0] ?? "colega"} assinou o Lustrei`,
      metadata: { referred: referred.id },
    });
  } catch (error) {
    // Desfaz a marca para o próximo aviso tentar de novo.
    await supabaseRest(`referrals?referred=eq.${referred.id}`, { method: "PATCH", body: JSON.stringify({ rewarded_at: null }) });
    throw error;
  }
}

interface CheckoutSession {
  id: string;
  mode: string;
  customer: string | null;
  client_reference_id?: string | null;
  subscription?: string | null;
  payment_status: string;
  payment_intent: string | null;
  amount_total: number | null;
  metadata?: Record<string, string>;
}

/** Pix pago: um mês a mais, contado do fim do que ela já tem (teste grátis ou mês pago). */
async function creditPix(session: CheckoutSession): Promise<void> {
  if (session.metadata?.kind !== "pix_mes" || session.payment_status !== "paid") return;
  const profile = await profileFor({ profileId: session.metadata.profile_id ?? session.client_reference_id, customer: session.customer });
  if (!profile) return;
  const trialEnd = profile.plan_status === "trial" && profile.trial_ends_at ? isoDate(Date.parse(profile.trial_ends_at) / 1000) : null;
  const start = maxDate(todaySaoPaulo(), profile.paid_until, trialEnd);
  const until = addMonths(start, 1);
  // Grava o Pix uma vez só: o mesmo aviso repetido não dá outro mês.
  const rows = await supabaseRest<{ session_id: string }[]>("pix_payments?on_conflict=session_id", {
    method: "POST",
    headers: { Prefer: "return=representation,resolution=ignore-duplicates" },
    body: JSON.stringify({ session_id: session.id, profile_id: profile.id, payment_intent: session.payment_intent, amount: session.amount_total ?? 0, paid_until: until }),
  });
  if (!rows?.length) return;
  try {
    const patch: Partial<ProfileRow> = { plan_status: "active", paid_until: until, payment_issue: null, payment_issue_at: null };
    // Garantia do primeiro mês também vale para o primeiro Pix.
    if (!profile.guarantee_status && session.payment_intent) {
      patch.guarantee_invoice = session.payment_intent;
      patch.guarantee_start = new Date(`${start}T00:00:00-03:00`).toISOString();
      patch.guarantee_end = new Date(`${until}T23:59:59-03:00`).toISOString();
      patch.guarantee_status = "aguardando";
    }
    await updateProfile(profile.id, patch);
  } catch (error) {
    await supabaseRest(`pix_payments?session_id=eq.${encodeURIComponent(session.id)}`, { method: "DELETE" });
    throw error;
  }
  await rewardReferrer(profile, session.id);
}

export async function POST(request: Request): Promise<Response> {
  const payload = await request.text();
  const valid = await verifyStripeSignature(payload, request.headers.get("stripe-signature"), env.stripeWebhookSecret);
  if (!valid) return fail("assinatura inválida", 400);

  const event = JSON.parse(payload) as StripeEvent;
  const object = event.data.object;

  try {
    // Taxa do pedido e plano das empresas: não mexem no plano da diarista.
    if (await businessEvent(event.type, object)) return json({ received: true });
    // Teste de R$ 1 do painel.
    if (await testEvent(event.type, object)) return json({ received: true });
    // Faxina paga pelo app.
    if (await paymentEvent(event.type, object)) return json({ received: true });
    switch (event.type) {
      case "checkout.session.completed": {
        const session = object as unknown as CheckoutSession;
        if (session.mode === "payment") {
          await creditPix(session);
          break;
        }
        if (session.mode !== "subscription") break;
        const profile = await profileFor({ profileId: session.client_reference_id, customer: session.customer });
        if (profile) await updateProfile(profile.id, { stripe_customer_id: session.customer ?? null, stripe_subscription_id: session.subscription ?? null, cancel_at: null });
        break;
      }

      case "checkout.session.async_payment_succeeded":
        await creditPix(object as unknown as CheckoutSession);
        break;

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = object as unknown as SubscriptionObject;
        const profile = await profileFor({ profileId: sub.metadata?.profile_id, customer: sub.customer, subscription: sub.id });
        if (!profile) break;
        const patch: Partial<ProfileRow> = {
          stripe_subscription_id: sub.id,
          cancel_at: sub.cancel_at_period_end ? isoDate(sub.current_period_end) : null,
        };
        if (sub.status === "past_due" || sub.status === "unpaid") patch.plan_status = "overdue";
        if (sub.status === "active" && profile.plan_status === "canceled") patch.plan_status = "active";
        await updateProfile(profile.id, patch);
        break;
      }

      case "customer.subscription.deleted": {
        const sub = object as unknown as SubscriptionObject;
        const profile = await profileFor({ profileId: sub.metadata?.profile_id, customer: sub.customer, subscription: sub.id });
        // Só desliga se for a assinatura atual dela (não uma antiga).
        if (profile && (!profile.stripe_subscription_id || profile.stripe_subscription_id === sub.id)) {
          await updateProfile(profile.id, { plan_status: "canceled", stripe_subscription_id: null, cancel_at: null });
        }
        break;
      }

      case "invoice.paid": {
        const invoice = object as unknown as InvoiceObject;
        if (!invoice.subscription) break;
        const profile = await profileFor({ profileId: invoice.subscription_details?.metadata?.profile_id, customer: invoice.customer, subscription: invoice.subscription });
        if (!profile) break;
        // Fatura de R$ 0 no começo do teste grátis não conta como pagamento.
        if (invoice.total <= 0 && invoice.billing_reason === "subscription_create") break;
        const periodEnd = invoice.lines.data[0]?.period.end;
        const until = periodEnd ? isoDate(periodEnd) : addMonths(isoDate(Date.now() / 1000), 1);
        await updateProfile(profile.id, {
          plan_status: "active",
          paid_until: maxDate(profile.paid_until, addMonths(until, 0, GRACE_DAYS)),
          payment_issue: null,
          payment_issue_at: null,
        });
        // Garantia do primeiro mês: a primeira mensalidade paga em dinheiro fica em observação.
        const period = invoice.lines.data[0]?.period;
        if (invoice.amount_paid > 0 && !profile.guarantee_status && period) {
          await updateProfile(profile.id, {
            guarantee_invoice: invoice.id,
            guarantee_start: new Date(period.start * 1000).toISOString(),
            guarantee_end: new Date(period.end * 1000).toISOString(),
            guarantee_status: "aguardando",
          });
        }
        // Conta a mensalidade de verdade (com crédito ou dinheiro) para a indicação.
        if (invoice.total > 0) await rewardReferrer(profile, invoice.id);
        break;
      }

      case "invoice.payment_failed":
      case "invoice.payment_action_required": {
        const invoice = object as unknown as InvoiceObject;
        if (!invoice.subscription) break;
        const profile = await profileFor({ profileId: invoice.subscription_details?.metadata?.profile_id, customer: invoice.customer, subscription: invoice.subscription });
        if (!profile) break;
        const retry = invoice.next_payment_attempt ? ` Vamos tentar de novo em ${brDate(invoice.next_payment_attempt)}.` : "";
        const issue =
          event.type === "invoice.payment_action_required"
            ? "Seu banco pediu para confirmar o pagamento da mensalidade."
            : `Não conseguimos cobrar a mensalidade no seu cartão.${retry}`;
        await updateProfile(profile.id, { plan_status: profile.plan_status === "canceled" ? "canceled" : "overdue", payment_issue: issue, payment_issue_at: new Date().toISOString() });
        break;
      }

      default:
        break;
    }
    return json({ received: true });
  } catch (error) {
    console.error("[stripe-webhook]", event.type, event.id, error);
    // 500 faz o Stripe tentar de novo mais tarde.
    return fail("erro temporário", 500);
  }
}
