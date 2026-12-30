import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { inStoreApp } from "./storeApp";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

/** Com Supabase configurado o app funciona de verdade; sem ele, só a demonstração. */
export const liveEnabled = Boolean(url && key);

export const supabase: SupabaseClient | null = liveEnabled
  ? createClient(url!, key!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "lustrei-auth" },
    })
  : null;

const DEMO_FLAG = "lustrei-modo";

/** A pessoa escolheu ver a demonstração neste aparelho. */
export function demoChosen(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(DEMO_FLAG) === "demo";
}

export function setDemoChosen(on: boolean): void {
  if (on) window.localStorage.setItem(DEMO_FLAG, "demo");
  else window.localStorage.removeItem(DEMO_FLAG);
}

/**
 * Com o banco ligado, todo cadastro vai para a produção: a demonstração só existe
 * quando o app roda sem banco. Uma escolha antiga de "demonstração" no aparelho é apagada.
 */
export function isDemoMode(): boolean {
  if (liveEnabled && typeof window !== "undefined" && demoChosen()) setDemoChosen(false);
  return !liveEnabled;
}

/** Chama uma função do banco sem a sessão deste aparelho (a equipe pedindo no lugar da cliente). */
export async function anonRpc<T>(name: string, params: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  if (!url || !key) return { data: null, error: "sem_configuracao" };
  try {
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify(params),
    });
    const body = (await response.json().catch(() => null)) as (T & { message?: string }) | null;
    return response.ok ? { data: body, error: null } : { data: null, error: body?.message ?? "erro" };
  } catch {
    return { data: null, error: "sem_conexao" };
  }
}

/** Chama uma função do banco enquanto a página fecha: o navegador termina o envio sozinho. Sem resposta. */
export function leaveRpc(name: string, params: Record<string, unknown>): void {
  if (!url || !key) return;
  void fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "application/json", apikey: key, ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(params),
  }).catch(() => undefined);
}

/** Chama uma função do servidor (/api) com a sessão de quem está logada. */
export async function callApi<T>(path: string, init: RequestInit = {}): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  // Dentro do app da loja nada leva a um pagamento, mesmo que uma tela escape.
  if (inStoreApp && path === "/api/assinatura" && init.method === "POST" && !/"(taxa_conferir|empresa_sincronizar|faxina_pagar|faxina_conferir|faxina_desistir|express_pagar|express_conferir|reserva_pagar|reserva_conferir|financeiro|pagamento_app|teste_pagar|teste_lista|teste_devolver)"/.test(String(init.body))) {
    return { ok: false, error: "Isso não está disponível neste aplicativo." };
  }
  try {
    const session = supabase ? (await supabase.auth.getSession()).data.session : null;
    const response = await fetch(path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
        ...init.headers,
      },
    });
    const body = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) return { ok: false, error: body.error ?? "Não deu certo agora. Tente de novo em instantes." };
    return { ok: true, data: body };
  } catch {
    return { ok: false, error: "Sem conexão. Confira a internet e tente de novo." };
  }
}
