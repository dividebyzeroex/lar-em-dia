// Assinatura do plano mensal pelo Asaas (Pix, boleto ou cartão, a diarista escolhe na fatura).
import { addMonths, asaas, AsaasError, env, fail, findProfile, getUser, json, maxDate, onlyDigits, todaySaoPaulo, updateProfile } from "./_lib.js";

interface Payment {
  id: string;
  status: string;
  invoiceUrl: string;
  dueDate: string;
}

interface Subscription {
  id: string;
  status: string;
}

function validCpfCnpj(value: string): boolean {
  if (value.length === 14) return !/^(\d)\1{13}$/.test(value);
  if (value.length !== 11 || /^(\d)\1{10}$/.test(value)) return false;
  const calc = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(value[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(value[9]) && calc(10) === Number(value[10]);
}

async function openInvoice(subscriptionId: string): Promise<string | null> {
  const list = await asaas<{ data: Payment[] }>(`/subscriptions/${subscriptionId}/payments?limit=10`);
  const open = list.data
    .filter((payment) => ["PENDING", "OVERDUE"].includes(payment.status))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  return open?.invoiceUrl ?? null;
}

export async function POST(request: Request): Promise<Response> {
  if (!env.asaasKey || !env.serviceKey) return fail("Pagamento ainda não configurado. Fale com o suporte.", 503);
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);

  try {
    const profile = await findProfile(`id=eq.${user.id}`);
    if (!profile || !profile.name) return fail("Complete seu cadastro antes de assinar.");

    // Já tem assinatura ativa: devolve a fatura em aberto, se houver.
    if (profile.asaas_subscription_id) {
      const current = await asaas<Subscription>(`/subscriptions/${profile.asaas_subscription_id}`).catch(() => null);
      if (current && current.status === "ACTIVE") {
        const invoiceUrl = await openInvoice(current.id);
        return json({ invoiceUrl, alreadySubscribed: true });
      }
    }

    const body = (await request.json().catch(() => ({}))) as { cpfCnpj?: string };
    const cpfCnpj = onlyDigits(body.cpfCnpj);
    let customerId = profile.asaas_customer_id;
    if (!customerId) {
      if (!validCpfCnpj(cpfCnpj)) return fail("Confira o CPF. Ele é pedido para emitir a cobrança.");
      const customer = await asaas<{ id: string }>("/customers", {
        method: "POST",
        body: JSON.stringify({
          name: profile.name,
          cpfCnpj,
          email: user.email,
          mobilePhone: onlyDigits(profile.phone) || undefined,
          externalReference: profile.id,
        }),
      });
      customerId = customer.id;
      await updateProfile(profile.id, { asaas_customer_id: customerId });
    }

    // Primeira cobrança no fim do teste grátis (ou hoje, se já acabou).
    const today = todaySaoPaulo();
    const trialEnd = profile.plan_status === "trial" ? profile.trial_ends_at?.slice(0, 10) : null;
    const paidEnd = profile.paid_until ? addMonths(profile.paid_until, 0, 1) : null;
    const nextDueDate = maxDate(today, trialEnd, paidEnd);

    const subscription = await asaas<Subscription>("/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        customer: customerId,
        billingType: "UNDEFINED",
        value: env.planPrice,
        nextDueDate,
        cycle: "MONTHLY",
        description: "Plano mensal Lustrei",
        externalReference: profile.id,
      }),
    });
    await updateProfile(profile.id, { asaas_subscription_id: subscription.id });
    const invoiceUrl = await openInvoice(subscription.id);
    return json({ invoiceUrl, nextDueDate });
  } catch (error) {
    console.error("[assinatura]", error);
    if (error instanceof AsaasError && error.status < 500) return fail(error.message);
    return fail("Não conseguimos gerar a cobrança agora. Tente de novo em instantes.", 502);
  }
}

/** Cancela a assinatura. O link continua funcionando até o fim do período já pago. */
export async function DELETE(request: Request): Promise<Response> {
  const user = await getUser(request);
  if (!user) return fail("Entre na sua conta de novo.", 401);
  try {
    const profile = await findProfile(`id=eq.${user.id}`);
    if (!profile?.asaas_subscription_id) return fail("Você não tem assinatura ativa.");
    await asaas(`/subscriptions/${profile.asaas_subscription_id}`, { method: "DELETE" }).catch((error) => {
      if (!(error instanceof AsaasError && error.status === 404)) throw error;
    });
    await updateProfile(profile.id, { plan_status: "canceled", asaas_subscription_id: null });
    return json({ ok: true });
  } catch (error) {
    console.error("[assinatura:cancelar]", error);
    return fail("Não conseguimos cancelar agora. Tente de novo em instantes.", 502);
  }
}
