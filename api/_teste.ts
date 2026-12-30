// Painel: pagamento de teste de R$ 1, de verdade, para conferir o Stripe de ponta a ponta.
// Nada vai para o banco: o próprio Stripe guarda o teste (metadata kind = teste_painel), sem criar pedido nem faxina.
import { refund } from "./_repasse.js";
import { fail, json, stripe, StripeError } from "./_lib.js";

const KIND = "teste_painel";
const CENTS = 100;
const DAYS = 30;
const PANEL = "https://admin.lustrei.com.br";

interface Charge {
  amount_refunded: number;
  balance_transaction: { fee: number; net: number; available_on: number } | null;
}
interface TestSession {
  id: string;
  url: string | null;
  created: number;
  livemode: boolean;
  status: "open" | "complete" | "expired";
  payment_status: string;
  payment_method_types: string[];
  metadata: Record<string, string> | null;
  payment_intent: { id: string; metadata: Record<string, string>; latest_charge: Charge | null } | null;
}

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

/** Volta para o painel de onde ele saiu (produção ou prévia), nunca para um endereço de fora. */
function panelBase(request: Request): string {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    if (origin && host && new URL(origin).host === host) return origin;
  } catch {
    // Origem estranha: usa o endereço do painel.
  }
  return PANEL;
}

/** Abre o Checkout com o valor fixo. A forma de pagamento é a mesma da faxina: só Pix ou só cartão. */
async function start(request: Request, body: Record<string, unknown>): Promise<Response> {
  const method = body.method === "card" ? "card" : "pix";
  const back = `${panelBase(request)}/admin#dia/testar`;
  const metadata = { kind: KIND };
  const session = await stripe<{ url: string }>("/checkout/sessions", {
    mode: "payment",
    locale: "pt-BR",
    payment_method_types: [method],
    ...(method === "pix" ? { payment_method_options: { pix: { expires_after_seconds: 1500 } } } : {}),
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    line_items: [{ quantity: 1, price_data: { currency: "brl", unit_amount: CENTS, product_data: { name: "Lustrei: teste de pagamento", description: "Teste feito pelo painel. Não é uma faxina." } } }],
    metadata,
    payment_intent_data: { metadata, description: "Lustrei: teste de pagamento", ...(method === "card" ? { statement_descriptor_suffix: "LUSTREI" } : {}) },
    success_url: back,
    cancel_url: back,
  });
  return json({ url: session.url });
}

async function list(): Promise<Response> {
  const since = Math.floor(Date.now() / 1000) - DAYS * 86400;
  const found: TestSession[] = [];
  let after: string | undefined;
  // A conta recebe também de outro negócio: procura só os testes do painel.
  for (let page = 0; page < 3; page++) {
    const result = await stripe<{ data: TestSession[]; has_more: boolean }>(
      "/checkout/sessions",
      { "created[gte]": since, limit: 100, starting_after: after, expand: ["data.payment_intent.latest_charge.balance_transaction"] },
      "GET",
    );
    found.push(...result.data.filter((item) => item.metadata?.kind === KIND));
    after = result.data.at(-1)?.id;
    if (!result.has_more || !after) break;
  }
  return json({
    tests: found.slice(0, 10).map((item) => {
      const charge = item.payment_intent?.latest_charge ?? null;
      const money = charge?.balance_transaction ?? null;
      const paid = item.payment_status === "paid";
      return {
        id: item.id,
        at: iso(item.created),
        method: item.payment_method_types[0] === "card" ? "card" : "pix",
        live: item.livemode,
        status: paid ? ((charge?.amount_refunded ?? 0) > 0 ? "devolvido" : "pago") : item.status === "open" ? "aberto" : item.status === "expired" ? "vencido" : "esperando",
        url: item.status === "open" ? item.url : null,
        intent: item.payment_intent?.id ?? null,
        noticeAt: item.payment_intent?.metadata.aviso_em ?? null,
        fee: money ? money.fee / 100 : null,
        net: money ? money.net / 100 : null,
        landsOn: money ? iso(money.available_on) : null,
      };
    }),
  });
}

/** Só devolve o que nasceu aqui: um código de outro pagamento é recusado. */
async function giveBack(body: Record<string, unknown>): Promise<Response> {
  if (typeof body.id !== "string" || !/^cs_[A-Za-z0-9_]+$/.test(body.id)) return fail("Teste não encontrado.", 404);
  const session = await stripe<{ payment_status: string; payment_intent: string | null; metadata: Record<string, string> | null }>(`/checkout/sessions/${body.id}`, undefined, "GET");
  if (session.metadata?.kind !== KIND) return fail("Teste não encontrado.", 404);
  if (session.payment_status !== "paid" || !session.payment_intent) return fail("Este teste ainda não foi pago.", 409);
  await refund(session.payment_intent, null, `teste_${session.payment_intent}`, { kind: KIND });
  return json({ ok: true });
}

/** Ações teste_pagar, teste_lista e teste_devolver. Quem chama já conferiu que é administrador. */
export async function testAction(request: Request, action: string, body: Record<string, unknown>): Promise<Response> {
  try {
    if (action === "teste_pagar") return await start(request, body);
    if (action === "teste_lista") return await list();
    if (action === "teste_devolver") return await giveBack(body);
    return fail("Ação desconhecida.", 404);
  } catch (error) {
    console.error("[teste]", action, error);
    // Aqui a resposta do Stripe aparece inteira: a tela existe para achar o defeito.
    return fail(error instanceof StripeError ? `O Stripe respondeu: ${error.message}` : "Não conseguimos falar com o Stripe agora. Tente de novo.", 502);
  }
}

/** Aviso do Stripe: anota no próprio pagamento que o aviso chegou ao Lustrei. */
export async function testEvent(type: string, object: Record<string, unknown>): Promise<boolean> {
  if (!type.startsWith("checkout.session.")) return false;
  const session = object as { payment_status?: string; payment_intent?: string | null; metadata?: Record<string, string> | null };
  if (session.metadata?.kind !== KIND) return false;
  if (session.payment_status === "paid" && session.payment_intent) {
    await stripe(`/payment_intents/${session.payment_intent}`, { metadata: { aviso_em: new Date().toISOString() } });
  }
  return true;
}
