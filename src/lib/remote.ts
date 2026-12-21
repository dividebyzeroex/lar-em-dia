import type { BookingRequest } from "./demo";

// Liga os pedidos do link do cliente ao app da diarista entre aparelhos.
// Sem as variáveis abaixo, tudo fica só neste navegador (localStorage).
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const remoteEnabled = Boolean(url && key);

// Chave publicável nova (sb_publishable_...) vai só em "apikey";
// a chave anon antiga (JWT) também vai em Authorization.
const headers = (): Record<string, string> => {
  const base: Record<string, string> = { apikey: key ?? "", "Content-Type": "application/json" };
  if (key?.startsWith("eyJ")) base.Authorization = `Bearer ${key}`;
  return base;
};

interface Row {
  id: string;
  slug: string;
  payload: BookingRequest;
  created_at: string;
}

export async function sendRemoteRequest(slug: string, request: BookingRequest): Promise<boolean> {
  if (!remoteEnabled) return false;
  try {
    const response = await fetch(`${url}/rest/v1/pedidos_demo`, {
      method: "POST",
      headers: { ...headers(), Prefer: "return=minimal" },
      body: JSON.stringify({ id: request.id, slug, payload: request }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchRemoteRequests(slug: string): Promise<BookingRequest[]> {
  if (!remoteEnabled) return [];
  try {
    const response = await fetch(
      `${url}/rest/v1/pedidos_demo?slug=eq.${encodeURIComponent(slug)}&select=id,slug,payload,created_at&order=created_at.desc&limit=30`,
      { headers: headers() },
    );
    if (!response.ok) return [];
    const rows = (await response.json()) as Row[];
    return rows.map((row) => ({ ...row.payload, id: row.id, status: "novo" as const }));
  } catch {
    return [];
  }
}
