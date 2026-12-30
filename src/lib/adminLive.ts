// Painel ao vivo: as telas abertas buscam os dados de novo sozinhas, sem sair e entrar.
// Cada tela registra a própria busca com useAdminLive; o painel chama todas juntas
// quando volta para a frente, quando a internet volta, quando chega um aviso no
// celular e, na hora, quando o banco avisa de
// cliente nova, diarista nova, pedido novo ou proposta nova (tempo real).
// A busca troca os dados no lugar: o que está
// aberto, o filtro, a busca e a rolagem continuam como estavam.
import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";

/** Repete a busca no intervalo dado, só com o painel na frente. Só para o pedido de ajuda de diarista. */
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

/** Alguém deu um passo no site. Vários juntos viram uma busca só. */
const visitLoads = new Set<{ current: Load; gestures: boolean }>();
// Um gesto só interessa a quem está vendo o caminho de uma visita.
let visitScreen = false;
let visitTimer = 0;
function visitNews(message?: { payload?: { tipo?: string } }) {
  if (message?.payload?.tipo !== "gesto") visitScreen = true;
  if (visitTimer || visitLoads.size === 0) return;
  visitTimer = window.setTimeout(() => {
    visitTimer = 0;
    if (document.visibilityState === "visible") visitLoads.forEach((ref) => (visitScreen || ref.gestures) && void ref.current());
    visitScreen = false;
  }, 1_000);
}

/** Só a tela Ao vivo ouve os passos: o resto do painel não recarrega a cada clique. */
export function useVisitNews(load: Load, gestures = false) {
  const ref = useRef(load);
  ref.current = load;
  useEffect(() => {
    const entry = { current: () => ref.current(), gestures };
    visitLoads.add(entry);
    return () => {
      visitLoads.delete(entry);
    };
  }, [gestures]);
}

let running = false;
let again = false;

/** Busca agora os dados de todas as telas abertas. Devolve false se precisou esperar. */
export async function refreshAdmin(): Promise<boolean> {
  if (typeof document === "undefined") return true;
  if (running) {
    again = true;
    return true;
  }
  if (document.visibilityState !== "visible") return true; // ao voltar para a frente, busca
  if (navigator.onLine === false || typing()) return false;
  running = true;
  try {
    await Promise.allSettled([...loads].map((ref) => Promise.resolve().then(() => ref.current())));
  } finally {
    running = false;
  }
  if (again) {
    again = false;
    return refreshAdmin();
  }
  return true;
}

/** Novidade que não pode se perder: se a pessoa estava digitando, tenta de novo em seguida. */
function refreshSoon(tries = 0) {
  void refreshAdmin().then((done) => {
    if (!done && tries < 40) window.setTimeout(() => refreshSoon(tries + 1), QUIET_MS);
  });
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
      if ((event.data as { type?: string } | null)?.type === "painel-novidade") refreshSoon();
    };
    // Tempo real: o banco avisa cliente nova, diarista nova, pedido novo e proposta nova.
    // O aviso não traz dados; o painel busca pelas funções de sempre. Só administrador ouve.
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let closed = false;
    void (async () => {
      if (!supabase) return;
      await supabase.realtime.setAuth().catch(() => undefined);
      if (closed) return;
      channel = supabase
        .channel("painel", { config: { private: true } })
        .on("broadcast", { event: "novidade" }, () => refreshSoon())
        .on("broadcast", { event: "visita" }, visitNews)
        .subscribe();
    })();
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("focus", tick);
    window.addEventListener("online", tick);
    navigator.serviceWorker?.addEventListener("message", news);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("focus", tick);
      window.removeEventListener("online", tick);
      navigator.serviceWorker?.removeEventListener("message", news);
      closed = true;
      if (channel) void supabase?.removeChannel(channel);
    };
  }, []);
}
