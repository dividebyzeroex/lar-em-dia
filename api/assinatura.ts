// Assinatura do plano mensal pelo Stripe: Checkout para assinar, portal para trocar cartão,
// lista de faturas para o histórico.
import { businessAction, checkFee, startFee } from "./_empresas.js";
import { cancelPayment, checkExpressPayment, checkPayment, checkReserve, financeOverview, startExpressPayment, startPayment, startReserve } from "./_repasse.js";
import { testAction } from "./_teste.js";
import { env, fail, findProfile, getUser, isAdmin, json, siteUrl, stripe, StripeError, supabaseRest, updateProfile, type AuthUser, type ProfileRow } from "./_lib.js";

interface Subscription {
  id: string;
  status: "trialing" | "active" | "past_due" | "unpaid" | "canceled" | "incomplete" | "incomplete_expired" | "paused";
  cancel_at_period_end: boolean;
  current_period_end: number;
  latest_invoice: string | { id: string; status: string; hosted_invoice_url: string | null } | null;
  default_payment_method: { card?: { brand: string; last4: string }; type: string } | null;
}

interface Invoice {
  id: string;
  number: string | null;
  created: number;
  status: "draft" | "open" | "paid" | "void" | "uncollectible";
  total: number;
  amount_paid: number;
  amount_due: number;
  hosted_invoice_url: string | null;
  invoice_pdf: string | null;
  attempt_count: number;
  next_payment_attempt: number | null;
  billing_reason: string | null;
  lines: { data: { period: { start: number; end: number } }[] };
}

const LIVE = new Set(["trialing", "active", "past_due", "unpaid", "incomplete"]);

function notConfigured(): Response | null {
  if (!env.stripeKey || !env.serviceKey) return fail("Pagamento ainda não configurado. Fale com o suporte.", 503);
  return null;
}

async function ensureCustomer(profile: ProfileRow, user: AuthUser): Promise<string> {
  if (profile.stripe_customer_id) return profile.stripe_customer_id;
  const customer = await stripe<{ id: string }>("/customers", {
    name: profile.name,
    // Quem entra com o celular tem um e-mail interno que não existe.
    email: user.email?.endsWith("@lustrei.local") ? undefined : user.email,
    phone: profile.phone || undefined,
    preferred_locales: ["pt-BR"],
    metadata: { profile_id: profile.id },
  });
  await updateProfile(profile.id, { stripe_customer_id: customer.id });
  return customer.id;
}

async function currentSubscription(profile: ProfileRow): Promise<Subscription | null> {
  if (!profile.stripe_subscription_id) return null;
  try {
    return await stripe<Subscription>(`/subscriptions/${profile.stripe_subscription_id}`, { expand: ["latest_invoice", "default_payment_method"] }, "GET");
  } catch (error) {
    if (error instanceof StripeError && error.status === 404) return null;
    throw error;
  }
}

/** Fim do período que ela já tem (teste grátis ou mês pago), em segundos. */
function coveredUntil(profile: ProfileRow): number {
  const dates: number[] = [];
  if (profile.plan_status === "trial" && profile.trial_ends_at) dates.push(new Date(profile.trial_ends_at).getTime());
  if (profile.paid_until) dates.push(new Date(`${profile.paid_until}T23:59:00-03:00`).getTime());
  return Math.floor(Math.max(0, ...dates) / 1000);
}

async function portalUrl(customer: string, base: string, flow?: "payment_method_update"): Promise<string> {
  const session = await stripe<{ url: string }>("/billing_portal/sessions", {
    customer,
    return_url: `${base}/diarista/plano`,
    locale: "pt-BR",
    configuration: env.stripePortalConfig || undefined,
    flow_data: flow ? { type: flow } : undefined,
  });
  return session.url;
}

/**
 * POST { action }:
 * - "assinar" (padrão): abre o Checkout; se já assina, leva para a fatura em aberto ou para o portal.
 * - "cartao": portal direto na troca do cartão (correção de falha na renovação).
 * - "portal": portal completo (faturas, cartão, cancelar).
 * - "retomar": desfaz um cancelamento marcado para o fim do período.
 * - "pix": paga um mês avulso por Pix (sem renovação automática).
 * - "taxa" e "taxa_conferir": taxa do pedido, sem conta (vale o código do pedido).
 * - "empresa_…": plano das empresas.
 * - "faxina_pagar", "faxina_desistir": faxina paga pelo app (só com pay_in_app ligado).
 * - "express_pagar", "express_conferir": o mesmo na faxina express.
 * - "reserva_pagar", "reserva_conferir": preço fechado na express, pago antes de ter diarista.
 * - "teste_pagar", "teste_lista", "teste_devolver": pagamento de R$ 1 do painel (só administradores).
 */
export async function POST(request: Request): Promise<Response> {
  const missing = notConfigured();
  if (missing) return missing;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = typeof body.action === "string" ? body.action : "assinar";
  try {
    if (action === "taxa") return await startFee(body, siteUrl(request));
    if (action === "taxa_conferir") return await checkFee(body);
    if (action === "faxina_pagar") return await startPayment(body, siteUrl(request));
    if (action === "faxina_desistir") return await cancelPayment(body);
    if (action === "faxina_conferir") return await checkPayment(body);
    if (action === "express_pagar") return await startExpressPayment(body, siteUrl(request));
    if (action === "express_conferir") return await checkExpressPayment(body);
    if (action === "reserva_pagar") return await startReserve(body, siteUrl(request));
    if (action === "reserva_conferir") return await checkReserve(body);
  } catch (error) {
    console.error("[assinatura:taxa]", error);
    return fail("Não conseguimos abrir o pagamento. Tente de novo em instantes.", 502);
  }
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);

  try {
    // Painel: liga e desliga o pagamento pelo app. O que já foi pago segue até o fim.
    if (action === "pagamento_app") {
      if (!(await isAdmin(user.id))) return fail("Sem acesso.", 403);
      const on = body.on === true;
      await supabaseRest("app_settings?key=eq.pay_in_app", { method: "PATCH", body: JSON.stringify({ value: on ? 1 : 0, updated_at: new Date().toISOString() }) });
      return json({ on });
    }
    if (action === "financeiro") {
      if (!(await isAdmin(user.id))) return fail("Sem acesso.", 403);
      return await financeOverview();
    }
    if (action.startsWith("teste_")) {
      if (!(await isAdmin(user.id))) return fail("Sem acesso.", 403);
      return await testAction(request, action, body);
    }
    if (action.startsWith("empresa_")) return await businessAction(user, action, siteUrl(request));
    const profile = await findProfile(`id=eq.${user.id}`);
    if (!profile || !profile.name) return fail("Complete seu cadastro antes de assinar.");
    if (profile.launch_info && (action === "assinar" || action === "pix")) {
      return fail("Você ainda não precisa pagar. Seus dias grátis só começam quando você responder ao primeiro pedido ou fechar a primeira faxina.");
    }
    const base = siteUrl(request);
    const customer = await ensureCustomer(profile, user);
    const subscription = await currentSubscription(profile);

    if (action === "cartao") return json({ url: await portalUrl(customer, base, subscription ? "payment_method_update" : undefined) });
    if (action === "portal") return json({ url: await portalUrl(customer, base) });
    if (action === "retomar") {
      if (!subscription) return fail("Você não tem plano no cartão para continuar.");
      await stripe(`/subscriptions/${subscription.id}`, { cancel_at_period_end: false });
      await updateProfile(profile.id, { cancel_at: null });
      return json({ ok: true });
    }

    if (action === "pix") {
      if (subscription && LIVE.has(subscription.status) && !subscription.cancel_at_period_end) {
        return fail("Você já paga no cartão todo mês. Para trocar para Pix, cancele o plano no cartão primeiro.");
      }
      const metadata = { profile_id: profile.id, kind: "pix_mes" };
      const session = await stripe<{ url: string }>("/checkout/sessions", {
        mode: "payment",
        customer,
        client_reference_id: profile.id,
        locale: "pt-BR",
        payment_method_types: ["pix"],
        payment_method_options: { pix: { expires_after_seconds: 3600 } },
        line_items: [
          {
            quantity: 1,
            price_data: { currency: "brl", unit_amount: Math.round(env.planPrice * 100), product_data: { name: "Lustrei: 1 mês do plano (Pix)" } },
          },
        ],
        metadata,
        payment_intent_data: { metadata, description: "Lustrei: 1 mês do plano" },
        invoice_creation: { enabled: true, invoice_data: { description: "1 mês do plano Lustrei, pago com Pix", metadata } },
        success_url: `${base}/diarista/plano?assinatura=pix`,
        cancel_url: `${base}/diarista/plano`,
      });
      return json({ url: session.url });
    }

    if (subscription && LIVE.has(subscription.status)) {
      const invoice = typeof subscription.latest_invoice === "object" ? subscription.latest_invoice : null;
      if (invoice && invoice.status === "open" && invoice.hosted_invoice_url) return json({ url: invoice.hosted_invoice_url, alreadySubscribed: true });
      return json({ url: await portalUrl(customer, base), alreadySubscribed: true });
    }

    // Primeira cobrança só quando acabar o teste grátis ou o mês já pago.
    // O Stripe pede pelo menos 48 h de teste; abaixo disso cobra na hora.
    const covered = coveredUntil(profile);
    const trialEnd = covered > Date.now() / 1000 + 48 * 3600 ? covered : undefined;
    const session = await stripe<{ url: string }>("/checkout/sessions", {
      mode: "subscription",
      customer,
      client_reference_id: profile.id,
      locale: "pt-BR",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "brl",
            unit_amount: Math.round(env.planPrice * 100),
            recurring: { interval: "month" },
            product_data: { name: "Plano mensal Lustrei" },
          },
        },
      ],
      subscription_data: { metadata: { profile_id: profile.id }, trial_end: trialEnd },
      payment_method_collection: "always",
      success_url: `${base}/diarista/plano?assinatura=ok`,
      cancel_url: `${base}/diarista/plano`,
    });
    return json({ url: session.url, trialEnd: trialEnd ?? null });
  } catch (error) {
    console.error("[assinatura]", error);
    if (error instanceof StripeError && error.status < 500) return fail("Não conseguimos abrir o pagamento. Tente de novo em instantes.", 502);
    return fail("Não conseguimos falar com o sistema de pagamento agora. Tente de novo em instantes.", 502);
  }
}

/** Histórico: faturas, situação da assinatura, cartão e crédito de indicação. */
export async function GET(request: Request): Promise<Response> {
  const missing = notConfigured();
  if (missing) return missing;
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);
  try {
    const profile = await findProfile(`id=eq.${user.id}`);
    if (!profile?.stripe_customer_id) return json({ invoices: [], subscription: null, credit: 0 });
    const [list, customer, subscription] = await Promise.all([
      stripe<{ data: Invoice[] }>("/invoices", { customer: profile.stripe_customer_id, limit: 24 }, "GET"),
      stripe<{ balance: number }>(`/customers/${profile.stripe_customer_id}`, undefined, "GET"),
      currentSubscription(profile),
    ]);
    const invoices = list.data
      .filter((invoice) => invoice.status !== "draft" && !(invoice.total === 0 && invoice.status === "paid" && invoice.billing_reason === "subscription_create"))
      .map((invoice) => ({
        id: invoice.id,
        number: invoice.number,
        createdAt: new Date(invoice.created * 1000).toISOString(),
        periodEnd: invoice.lines.data[0] ? new Date(invoice.lines.data[0].period.end * 1000).toISOString() : null,
        amount: invoice.total / 100,
        status: invoice.status,
        url: invoice.hosted_invoice_url,
        pdf: invoice.invoice_pdf,
        attempts: invoice.attempt_count,
        nextAttempt: invoice.next_payment_attempt ? new Date(invoice.next_payment_attempt * 1000).toISOString() : null,
      }));
    const card = subscription?.default_payment_method?.card;
    return json({
      invoices,
      credit: customer.balance < 0 ? -customer.balance / 100 : 0,
      subscription: subscription
        ? {
            status: subscription.status,
            renewsAt: new Date(subscription.current_period_end * 1000).toISOString(),
            cancelAtPeriodEnd: subscription.cancel_at_period_end,
            card: card ? `${card.brand.toUpperCase()} final ${card.last4}` : null,
          }
        : null,
    });
  } catch (error) {
    console.error("[assinatura:historico]", error);
    return fail("Não conseguimos carregar o histórico agora.", 502);
  }
}

/** Cancela no fim do período já pago: ela continua recebendo solicitações até lá. */
export async function DELETE(request: Request): Promise<Response> {
  const missing = notConfigured();
  if (missing) return missing;
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);
  try {
    const profile = await findProfile(`id=eq.${user.id}`);
    const subscription = profile ? await currentSubscription(profile) : null;
    if (!profile || !subscription || !LIVE.has(subscription.status)) return fail("Você não tem plano no cartão para cancelar.");
    const updated = await stripe<Subscription>(`/subscriptions/${subscription.id}`, { cancel_at_period_end: true });
    const cancelAt = new Date(updated.current_period_end * 1000).toISOString().slice(0, 10);
    await updateProfile(profile.id, { cancel_at: cancelAt });
    return json({ ok: true, cancelAt });
  } catch (error) {
    console.error("[assinatura:cancelar]", error);
    return fail("Não conseguimos cancelar agora. Tente de novo em instantes.", 502);
  }
}
