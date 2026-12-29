// Service worker e avisos no celular.
import { useCallback, useEffect, useState } from "react";
import { callApi, isDemoMode, liveEnabled } from "./supabase";
import { isStandalone } from "./install";

/** Liga o service worker (app guardado no celular). Só em produção, para não atrapalhar o desenvolvimento. */
export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        const urls = performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((url) => url.startsWith(`${location.origin}/assets/`));
        registration.active?.postMessage({ type: "guardar", urls });
      })
      .catch(() => undefined);
  });
}

/** O que a cliente quer acompanhar neste celular: um pedido ou uma busca da Faxina express. */
export type Watch = { requestId: string; searchId?: undefined; token: string } | { searchId: string; requestId?: undefined; token: string };

export type PushState =
  | "carregando"
  | "sem-suporte" // navegador não tem avisos
  | "instalar-primeiro" // iPhone: só com o Lustrei na tela de início
  | "bloqueado" // a pessoa negou a permissão
  | "desligado"
  | "ligado";

export function isIphone(): boolean {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function readState(): Promise<PushState> {
  if (!liveEnabled || isDemoMode()) return "sem-suporte";
  if (!pushSupported()) return isIphone() && !isStandalone() ? "instalar-primeiro" : "sem-suporte";
  if (Notification.permission === "denied") return "bloqueado";
  const sub = await currentSubscription();
  return sub && Notification.permission === "granted" ? "ligado" : "desligado";
}

/**
 * Liga os avisos neste celular. Para a diarista, ligados à conta dela;
 * para a cliente, ao pedido (requestId + token) ou à busca da express (searchId + token).
 */
async function subscribe(watch?: Watch): Promise<{ ok: boolean; error?: string }> {
  try {
    return await subscribeNow(watch);
  } catch {
    return { ok: false, error: "Não conseguimos ligar os avisos neste celular. Tente de novo mais tarde." };
  }
}

/** Pede a permissão e devolve a inscrição deste aparelho. */
export async function deviceSubscription(): Promise<{ ok: true; sub: PushSubscription } | { ok: false; error: string }> {
  if (!pushSupported()) return { ok: false, error: "Este celular não aceita avisos pelo navegador." };
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { ok: false, error: "Sem a permissão, não conseguimos avisar. Você pode ligar depois nos ajustes do celular." };
  const registration = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  let sub = await registration.pushManager.getSubscription();
  if (!sub) {
    const key = await callApi<{ publicKey: string }>("/api/push", { method: "GET" });
    if (!key.ok) return { ok: false, error: key.error };
    sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(key.data.publicKey) });
  }
  return { ok: true, sub };
}

async function subscribeNow(watch?: Watch): Promise<{ ok: boolean; error?: string }> {
  const device = await deviceSubscription();
  if (!device.ok) return device;
  const saved = await callApi("/api/push", {
    method: "POST",
    body: JSON.stringify({ action: "subscribe", subscription: device.sub.toJSON(), ...(watch ?? {}) }),
  });
  return saved.ok ? { ok: true } : { ok: false, error: saved.error };
}

async function unsubscribe(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  const result = await callApi<{ keep?: boolean }>("/api/push", { method: "POST", body: JSON.stringify({ action: "unsubscribe", endpoint: sub.endpoint }) });
  // O painel usa a mesma inscrição neste aparelho: ela continua.
  if (result.ok && result.data.keep) return;
  await sub.unsubscribe().catch(() => undefined);
}

export function usePush(watch?: Watch) {
  const [state, setState] = useState<PushState>("carregando");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void readState().then((value) => alive && setState(value));
    return () => {
      alive = false;
    };
  }, []);

  const turnOn = useCallback(async () => {
    setBusy(true);
    const result = await subscribe(watch);
    setState(await readState().catch((): PushState => "desligado"));
    setBusy(false);
    return result;
  }, [watch?.requestId, watch?.searchId, watch?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const turnOff = useCallback(async () => {
    setBusy(true);
    await unsubscribe();
    setState(await readState());
    setBusy(false);
  }, []);

  return { state, busy, turnOn, turnOff };
}

/** Celular da cliente que já ligou avisos: passa a acompanhar mais este pedido, sem pedir de novo. */
export const watchRequestIfSubscribed = (requestId: string, token: string): Promise<void> => watchIfSubscribed({ requestId, token });

export async function watchIfSubscribed(watch: Watch): Promise<void> {
  if (!liveEnabled || !pushSupported() || Notification.permission !== "granted") return;
  const sub = await currentSubscription();
  if (!sub) return;
  await callApi("/api/push", { method: "POST", body: JSON.stringify({ action: "subscribe", subscription: sub.toJSON(), ...watch }) });
}

/** Conta ao servidor que algo aconteceu; ele confere e avisa quem precisa saber. Nunca atrapalha o fluxo. */
export function pushNotify(kind: "novo_pedido" | "escolhida" | "resposta" | "indicacao" | "passar_faxina" | "aberto_todas" | "direto_recusado", data: Record<string, string>): void {
  if (!liveEnabled || isDemoMode()) return;
  void callApi("/api/push", { method: "POST", body: JSON.stringify({ action: "notify", kind, ...data }) }).catch(() => undefined);
}
