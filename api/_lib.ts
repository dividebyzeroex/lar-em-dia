// Funções compartilhadas pelas rotas /api (rodam na Vercel, nunca no navegador).

export const env = {
  supabaseUrl: process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "",
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? "",
  asaasKey: process.env.ASAAS_API_KEY ?? "",
  asaasBase: process.env.ASAAS_ENV === "production" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3",
  asaasWebhookToken: process.env.ASAAS_WEBHOOK_TOKEN ?? "",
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
  asaas_customer_id: string | null;
  asaas_subscription_id: string | null;
}

export async function findProfile(filter: string): Promise<ProfileRow | null> {
  const response = await fetch(`${env.supabaseUrl}/rest/v1/profiles?${filter}&select=id,name,phone,plan_status,trial_ends_at,paid_until,asaas_customer_id,asaas_subscription_id&limit=1`, {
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

export async function deleteAuthUser(id: string): Promise<void> {
  const response = await fetch(`${env.supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: adminHeaders(),
  });
  if (!response.ok) throw new Error(`supabase ${response.status}: ${await response.text()}`);
}

export async function asaas<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${env.asaasBase}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", "User-Agent": "lustrei", access_token: env.asaasKey, ...init.headers },
  });
  const body = (await response.json().catch(() => ({}))) as T & { errors?: { description: string }[] };
  if (!response.ok) {
    const description = body.errors?.map((item) => item.description).join(" ") || `Asaas ${response.status}`;
    throw new AsaasError(description, response.status);
  }
  return body;
}

export class AsaasError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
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
