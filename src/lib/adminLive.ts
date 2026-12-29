// Painel ao vivo: as telas abertas buscam os dados de novo sozinhas, sem sair e entrar.
// Cada tela registra a própria busca com useAdminLive; o painel chama todas juntas
// a cada 10 minutos, quando volta para a frente, quando a internet volta e
// quando chega um aviso no celular. A busca troca os dados no lugar: o que está
// aberto, o filtro, a busca e a rolagem continuam como estavam.
import { useEffect, useRef } from "react";

/** De quanto em quanto tempo o painel aberto busca dados novos. */
export const LIVE_MS = 10 * 60_000;

/** Repete a busca no intervalo dado, só com o painel na frente. Para o que não pode esperar 10 minutos. */
export function useAdminEvery(load: Load, ms: number) {
  const ref = useRef(load);
  ref.current = load;
  useEffect(() => {
    if (!ms) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void ref.current();
    }, ms);
    return () => window.clearInterval(timer);
  }, [ms]);
}

type Load = () => unknown;
const loads = new Set<{ current: Load }>();

/** Registra a busca desta tela. Ela roda de novo a cada atualização do painel. */
export function useAdminLive(load: Load, enabled = true) {
  const ref = useRef(load);
  ref.current = load;
  useEffect(() => {
    if (!enabled) return;
    loads.add(ref);
    return () => {
      loads.delete(ref);
    };
  }, [enabled]);
}

/** Alguém acabou de digitar: espera alguns segundos, para a lista não mexer embaixo do dedo. */
let lastKey = 0;
const QUIET_MS = 3_000;
if (typeof window !== "undefined") window.addEventListener("input", () => (lastKey = Date.now()), true);
const typing = () => Date.now() - lastKey < QUIET_MS;

let running = false;

/** Busca agora os dados de todas as telas abertas. */
export async function refreshAdmin() {
  if (running || typeof document === "undefined") return;
  if (document.visibilityState !== "visible" || navigator.onLine === false || typing()) return;
  running = true;
  try {
    await Promise.allSettled([...loads].map((ref) => Promise.resolve().then(() => ref.current())));
  } finally {
    running = false;
  }
}

/** Liga a atualização automática. Fica no painel, uma vez só. */
export function useAdminLiveDriver() {
  useEffect(() => {
    const tick = () => void refreshAdmin();
    const visible = () => {
      if (document.visibilityState === "visible") tick();
    };
    // Chegou um aviso com o painel aberto: busca na hora.
    const news = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === "painel-novidade") tick();
    };
    const timer = window.setInterval(tick, LIVE_MS);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", tick);
    window.addEventListener("online", tick);
    navigator.serviceWorker?.addEventListener("message", news);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", tick);
      window.removeEventListener("online", tick);
      navigator.serviceWorker?.removeEventListener("message", news);
    };
  }, []);
}
