// Prepara a conta do Stripe para o Lustrei: webhook e portal da assinatura.
// Uso: STRIPE_SECRET_KEY=sk_... node scripts/stripe-setup.mjs https://seu-site
// Imprime o STRIPE_WEBHOOK_SECRET e o STRIPE_PORTAL_CONFIG para colocar na Vercel.
const key = process.env.STRIPE_SECRET_KEY;
const site = (process.argv[2] ?? "").replace(/\/$/, "");
if (!key || !site) {
  console.error("uso: STRIPE_SECRET_KEY=sk_... node scripts/stripe-setup.mjs https://seu-site");
  process.exit(1);
}

function form(params, prefix = "") {
  return Object.entries(params)
    .flatMap(([k, v]) => {
      const name = prefix ? `${prefix}[${k}]` : k;
      if (v === undefined) return [];
      if (Array.isArray(v)) return v.map((item, i) => (typeof item === "object" ? form(item, `${name}[${i}]`) : `${encodeURIComponent(`${name}[${i}]`)}=${encodeURIComponent(item)}`));
      if (typeof v === "object") return [form(v, name)];
      return [`${encodeURIComponent(name)}=${encodeURIComponent(v)}`];
    })
    .join("&");
}

async function call(path, params, method = "POST") {
  const res = await fetch(`https://api.stripe.com/v1${path}${method === "GET" && params ? `?${form(params)}` : ""}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Stripe-Version": "2024-06-20" },
    body: method === "GET" ? undefined : form(params ?? {}),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${path}: ${body.error?.message ?? res.status}`);
  return body;
}

const url = `${site}/api/stripe-webhook`;
const events = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
];

const existing = await call("/webhook_endpoints", { limit: 100 }, "GET");
const old = existing.data.find((item) => item.url === url);
if (old) {
  await call(`/webhook_endpoints/${old.id}`, { enabled_events: events });
  console.log(`Webhook já existia (${old.id}); eventos atualizados. O segredo continua o mesmo de antes.`);
} else {
  const hook = await call("/webhook_endpoints", { url, enabled_events: events, api_version: "2024-06-20", description: "Lustrei: plano da diarista" });
  console.log(`STRIPE_WEBHOOK_SECRET=${hook.secret}`);
}

const portal = await call("/billing_portal/configurations", {
  business_profile: { headline: "Lustrei: seu plano mensal", privacy_policy_url: `${site}/privacidade`, terms_of_service_url: `${site}/termos` },
  default_return_url: `${site}/diarista/eu#plano`,
  features: {
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    customer_update: { enabled: true, allowed_updates: ["email", "name", "phone"] },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
  },
});
console.log(`STRIPE_PORTAL_CONFIG=${portal.id}`);
