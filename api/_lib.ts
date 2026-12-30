// Funções compartilhadas pelas rotas /api (rodam na Vercel, nunca no navegador).
import { createHmac } from "node:crypto";

export const env = {
  supabaseUrl: process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "",
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? "",
  stripeKey: process.env.STRIPE_SECRET_KEY ?? "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
  stripePortalConfig: process.env.STRIPE_PORTAL_CONFIG ?? "",
  siteUrl: process.env.SITE_URL ?? "",
  planPrice: Number(process.env.VITE_PLAN_PRICE ?? 59) || 59,
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function fail(error: string, status = 400): Response {
  return json({ error }, status);
}

function adminHeaders(): Record<string, string> {
  const headers: Record<string, string> = { apikey: env.serviceKey, "Content-Type": "application/json" };
  if (env.serviceKey.startsWith("eyJ")) headers.Authorization = `Bearer ${env.serviceKey}`;
  return headers;
}

export interface AuthUser {
  id: string;
  email?: string;
}

/** Confere quem está chamando pelo token de sessão do Supabase. */
export async function getUser(request: Request): Promise<AuthUser | null> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token || !env.supabaseUrl || !env.serviceKey) return null;
  const response = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
    headers: { apikey: env.serviceKey, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  const user = (await response.json()) as AuthUser;
  return user?.id ? user : null;
}

export interface ProfileRow {
  id: string;
  name: string;
  phone: string;
  plan_status: string;
  trial_ends_at: string | null;
  paid_until: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  payment_issue: string | null;
  payment_issue_at: string | null;
  cancel_at: string | null;
  referred_by: string | null;
  guarantee_invoice: string | null;
  guarantee_start: string | null;
  guarantee_end: string | null;
  guarantee_status: string | null;
  guarantee_done_at: string | null;
  /** Calculado pelo banco: cidade em pré-lançamento (só leitura). */
  launch_info?: { city: string } | null;
}

const PROFILE_COLUMNS =
  "id,name,phone,plan_status,trial_ends_at,paid_until,stripe_customer_id,stripe_subscription_id,payment_issue,payment_issue_at,cancel_at,referred_by,guarantee_invoice,guarantee_start,guarantee_end,guarantee_status,guarantee_done_at,launch_info";

export async function findProfile(filter: string): Promise<ProfileRow | null> {
  const response = await fetch(`${env.supabaseUrl}/rest/v1/profiles?${filter}&select=${PROFILE_COLUMNS}&limit=1`, {
    headers: adminHeaders(),
  });
  if (!response.ok) throw new Error(`supabase ${response.status}: ${await response.text()}`);
  const rows = (await response.json()) as ProfileRow[];
  return rows[0] ?? null;
}

export async function updateProfile(id: string, patch: Partial<ProfileRow>): Promise<void> {
  const response = await fetch(`${env.supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { ...adminHeaders(), Prefer: "return=minimal" },
    body: JSON.stringify(patch),
  });
  if (!response.ok) throw new Error(`supabase ${response.status}: ${await response.text()}`);
}

/** Chamada genérica à API REST do Supabase com a chave de serviço. */
export async function supabaseRest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${env.supabaseUrl}/rest/v1/${path}`, { ...init, headers: { ...adminHeaders(), ...init.headers } });
  if (!response.ok) throw new Error(`supabase ${response.status}: ${await response.text()}`);
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Armazenamento de arquivos, com a chave do servidor. */
export async function storage(path: string, init: RequestInit): Promise<Response> {
  return fetch(`${env.supabaseUrl}/storage/v1/${path}`, {
    ...init,
    headers: { apikey: env.serviceKey, ...(env.serviceKey.startsWith("eyJ") ? { Authorization: `Bearer ${env.serviceKey}` } : {}), ...init.headers },
  });
}

/** Assinatura do link "não quero mais receber". */
export function optoutToken(email: string): string {
  return createHmac("sha256", `optout:${env.serviceKey}`).update(email.toLowerCase()).digest("base64url").slice(0, 32);
}

export async function isAdmin(userId: string): Promise<boolean> {
  const rows = await supabaseRest<{ email: string }[]>(`admins?select=email&user_id=eq.${userId}`);
  return rows.length > 0;
}

export class AuthAdminError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

/** API de contas do Supabase (criar, achar e mudar login) com a chave de serviço. */
export async function authAdmin<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${env.supabaseUrl}/auth/v1/admin/${path}`, { ...init, headers: adminHeaders() });
  const body = (await response.json().catch(() => ({}))) as T & { error_code?: string; code?: string | number; msg?: string };
  if (!response.ok) throw new AuthAdminError(`supabase auth ${response.status}: ${body.msg ?? ""}`, String(body.error_code ?? body.code ?? ""));
  return body;
}

export async function deleteAuthUser(id: string): Promise<void> {
  const response = await fetch(`${env.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: adminHeaders(),
  });
  if (!response.ok) throw new Error(`supabase ${response.status}: ${await response.text()}`);
}

/** Chama a API do Stripe (corpo em form-urlencoded, como o Stripe pede). */
/** account: faz o pedido em nome de uma conta conectada (a conta Stripe da diarista). */
export async function stripe<T>(path: string, params?: Record<string, unknown>, method?: "GET" | "POST" | "DELETE", idempotencyKey?: string): Promise<T> {
  const body = params ? encodeForm(params) : "";
  const verb = method ?? (params ? "POST" : "GET");
  const url = verb === "GET" && body ? `${STRIPE_API}${path}?${body}` : `${STRIPE_API}${path}`;
  const response = await fetch(url, {
    method: verb,
    headers: {
      Authorization: `Bearer ${env.stripeKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": "2024-06-20",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: verb === "GET" ? undefined : body,
  });
  const json = (await response.json().catch(() => ({}))) as T & { error?: { message?: string; code?: string } };
  if (!response.ok) throw new StripeError(json.error?.message ?? `Stripe ${response.status}`, response.status, json.error?.code);
  return json;
}

const STRIPE_API = "https://api.stripe.com/v1";

/** {a: {b: [1]}} vira a[b][0]=1, o formato que o Stripe entende. */
export function encodeForm(params: Record<string, unknown>, prefix = ""): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (item !== null && typeof item === "object") parts.push(encodeForm(item as Record<string, unknown>, `${name}[${index}]`));
        else parts.push(`${encodeURIComponent(`${name}[${index}]`)}=${encodeURIComponent(String(item))}`);
      });
    } else if (typeof value === "object") {
      const nested = encodeForm(value as Record<string, unknown>, name);
      if (nested) parts.push(nested);
    } else {
      parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`);
    }
  }
  return parts.filter(Boolean).join("&");
}

export class StripeError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

/** Confere a assinatura do webhook (cabeçalho Stripe-Signature, HMAC-SHA256). */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSeconds = 300): Promise<boolean> {
  if (!header || !secret) return false;
  const fields = header.split(",").map((part) => part.split("=") as [string, string]);
  const timestamp = fields.find(([key]) => key === "t")?.[1];
  const signatures = fields.filter(([key]) => key === "v1").map(([, value]) => value);
  if (!timestamp || signatures.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > toleranceSeconds) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`));
  const expected = [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return signatures.some((signature) => timingSafeEqual(signature, expected));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Endereço público do site, para os links de volta do Stripe. */
export function siteUrl(request: Request): string {
  if (env.siteUrl) return env.siteUrl.replace(/\/$/, "");
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

/** Data de hoje em São Paulo, no formato AAAA-MM-DD. */
export function todaySaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

export function addMonths(date: string, months: number, extraDays = 0): string {
  const [y, m, d] = date.split("-").map(Number);
  const result = new Date(Date.UTC(y!, m! - 1 + months, d! + extraDays));
  return result.toISOString().slice(0, 10);
}

export function maxDate(...dates: (string | null | undefined)[]): string {
  return dates.filter((value): value is string => Boolean(value)).map((value) => value.slice(0, 10)).sort().at(-1) ?? todaySaoPaulo();
}

export function onlyDigits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

/** Chamada do próprio banco (pg_net) com o segredo guardado em app_secrets. */
let hookToken: string | null = null;

export async function validHook(request: Request): Promise<boolean> {
  const given = request.headers.get("x-lustrei-hook") ?? "";
  if (!given) return false;
  if (!hookToken) {
    const rows = await supabaseRest<{ value: { token?: string } }[]>("app_secrets?name=eq.email_hook&select=value");
    hookToken = rows[0]?.value?.token ?? null;
  }
  if (!hookToken) return false;
  return timingSafeEqual(hookToken, given);
}
