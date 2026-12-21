// Recebe os avisos de pagamento do Asaas e libera (ou pausa) o link da diarista.
import { addMonths, env, fail, findProfile, json, maxDate, todaySaoPaulo, updateProfile, type ProfileRow } from "./_lib.js";

interface WebhookBody {
  event?: string;
  payment?: { id: string; customer?: string; subscription?: string; dueDate?: string; externalReference?: string };
  subscription?: { id: string; customer?: string; externalReference?: string };
}

const GRACE_DAYS = 3;

async function profileFor(body: WebhookBody): Promise<ProfileRow | null> {
  const subscriptionId = body.payment?.subscription ?? body.subscription?.id;
  if (subscriptionId) {
    const bySubscription = await findProfile(`asaas_subscription_id=eq.${encodeURIComponent(subscriptionId)}`);
    if (bySubscription) return bySubscription;
  }
  const customerId = body.payment?.customer ?? body.subscription?.customer;
  if (customerId) {
    const byCustomer = await findProfile(`asaas_customer_id=eq.${encodeURIComponent(customerId)}`);
    if (byCustomer) return byCustomer;
  }
  const reference = body.payment?.externalReference ?? body.subscription?.externalReference;
  if (reference && /^[0-9a-f-]{36}$/i.test(reference)) return findProfile(`id=eq.${reference}`);
  return null;
}

export async function POST(request: Request): Promise<Response> {
  if (!env.asaasWebhookToken || request.headers.get("asaas-access-token") !== env.asaasWebhookToken) {
    return fail("unauthorized", 401);
  }
  const body = (await request.json().catch(() => ({}))) as WebhookBody;
  const event = body.event ?? "";

  try {
    const profile = await profileFor(body);
    if (!profile) {
      // Responde 200 para o Asaas não travar a fila com eventos que não são nossos.
      console.warn("[webhook] perfil não encontrado", event, body.payment?.id ?? body.subscription?.id);
      return json({ ok: true, ignored: true });
    }

    switch (event) {
      case "PAYMENT_CONFIRMED":
      case "PAYMENT_RECEIVED": {
        // Idempotente: o mesmo pagamento avisado duas vezes não soma dois meses.
        const due = body.payment?.dueDate ?? todaySaoPaulo();
        const paidUntil = maxDate(profile.paid_until, addMonths(due, 1, GRACE_DAYS));
        await updateProfile(profile.id, { plan_status: "active", paid_until: paidUntil });
        break;
      }
      case "PAYMENT_OVERDUE":
        if (profile.plan_status !== "canceled") await updateProfile(profile.id, { plan_status: "overdue" });
        break;
      case "PAYMENT_REFUNDED":
      case "PAYMENT_CHARGEBACK_REQUESTED":
        await updateProfile(profile.id, { plan_status: "overdue", paid_until: addMonths(todaySaoPaulo(), 0, -1) });
        break;
      case "SUBSCRIPTION_DELETED":
      case "SUBSCRIPTION_INACTIVATED":
        await updateProfile(profile.id, { plan_status: "canceled" });
        break;
      default:
        break;
    }
    return json({ ok: true });
  } catch (error) {
    console.error("[webhook]", event, error);
    // 500 faz o Asaas tentar de novo mais tarde.
    return fail("erro temporário", 500);
  }
}
