// Painel como app no celular: avisos deste aparelho, assuntos escolhidos e o número no ícone.
import { useCallback, useEffect, useState } from "react";
import { forgetInstallPrompt, isStandalone } from "./install";
import { currentSubscription, deviceSubscription, isIphone, pushSupported } from "./push";
import { callApi, liveEnabled } from "./supabase";

export type AdminTopic = "clientes" | "pendencias" | "diaristas" | "parceiros" | "resumo" | "visita_parada" | "express_sozinha" | "express_aceite" | "reserva";

/** Os mesmos assuntos de api/push.ts. Pedido de ajuda e denúncia chegam sempre. */
export const ADMIN_TOPICS: { id: AdminTopic; label: string; about: string }[] = [
  { id: "clientes", label: "Clientes e pedidos novos", about: "Cadastro de cliente e cada pedido de faxina" },
  { id: "pendencias", label: "Pendências", about: "O que parou, desistências, recados do WhatsApp, selos e referências" },
  { id: "diaristas", label: "Diaristas novas", about: "Cada cadastro de diarista" },
  { id: "parceiros", label: "Empresas", about: "Empresas novas, assinaturas e parcerias para aprovar" },
  { id: "resumo", label: "Resumo do dia", about: "Todo dia às 8h: o que depende de você e as faxinas" },
  { id: "visita_parada", label: "Parou nos dados do pedido", about: "Alguém chegou aos dados de contato e ficou 5 minutos sem enviar" },
  { id: "express_sozinha", label: "Express sem resposta", about: "Ninguém aceitou em 10 minutos, ou em 2 horas se for para outro dia" },
  { id: "express_aceite", label: "Cliente não voltou", about: "Uma diarista aceitou há 5 minutos e a cliente saiu da tela" },
  { id: "reserva", label: "Reservas pagas", about: "Reserva nova, 15 minutos sem diarista, fim do prazo e devoluções" },
];

export type AdminPushState = "carregando" | "sem-suporte" | "instalar-primeiro" | "bloqueado" | "desligado" | "ligado" | "erro";

interface Reply {
  on: boolean;
  topics: AdminTopic[];
}

const ask = <T>(body: Record<string, unknown>) => callApi<T>("/api/push", { method: "POST", body: JSON.stringify(body) });

export function useAdminPush() {
  const [state, setState] = useState<AdminPushState>("carregando");
  const [topics, setTopics] = useState<AdminTopic[]>(ADMIN_TOPICS.map((topic) => topic.id));
  const [busy, setBusy] = useState(false);

  const read = useCallback(async () => {
    if (!liveEnabled) return setState("sem-suporte");
    if (!pushSupported()) return setState(isIphone() && !isStandalone() ? "instalar-primeiro" : "sem-suporte");
    if (Notification.permission === "denied") return setState("bloqueado");
    const sub = await currentSubscription().catch(() => null);
    if (!sub || Notification.permission !== "granted") return setState("desligado");
    // Quem sabe se este aparelho está ligado ao painel é o servidor.
    const reply = await ask<Reply>({ action: "admin_estado", endpoint: sub.endpoint });
    if (!reply.ok) return setState("erro");
    setTopics(reply.data.topics);
    setState(reply.data.on ? "ligado" : "desligado");
  }, []);

  useEffect(() => {
    void read();
    // Outra parte da tela ligou ou desligou, ou a pessoa voltou dos ajustes do celular.
    const refresh = () => {
      if (document.visibilityState === "visible") void read();
    };
    window.addEventListener(CHANGED, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener(CHANGED, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [read]);

  const run = useCallback(async (job: () => Promise<string | null>): Promise<string | null> => {
    setBusy(true);
    const error = await job().catch(() => "Não deu certo neste aparelho. Tente de novo.");
    setBusy(false);
    window.dispatchEvent(new Event(CHANGED));
    return error;
  }, []);

  /** Cada ação devolve a mensagem de erro, ou null se deu certo. */
  const turnOn = () =>
    run(async () => {
      const device = await deviceSubscription();
      if (!device.ok) return device.error;
      const reply = await ask<Reply>({ action: "admin_ligar", subscription: device.sub.toJSON() });
      return reply.ok ? null : reply.error;
    });
  const withDevice = (body: Record<string, unknown>) =>
    run(async () => {
      const sub = await currentSubscription();
      if (!sub) return "Os avisos não estão ligados neste aparelho.";
      const reply = await ask(Object.assign({ endpoint: sub.endpoint }, body));
      return reply.ok ? null : reply.error;
    });

  return {
    state,
    topics,
    busy,
    retry: read,
    turnOn,
    turnOff: () => withDevice({ action: "admin_desligar" }),
    test: () => withDevice({ action: "admin_teste" }),
    choose: (id: AdminTopic, on: boolean) => {
      const next = on ? [...topics, id] : topics.filter((topic) => topic !== id);
      setTopics(next);
      return withDevice({ action: "admin_assuntos", topics: next });
    },
  };
}

const CHANGED = "lustrei-painel-avisos";

/** Ao sair da conta, este aparelho para de receber: os avisos trazem nome de cliente. */
export async function forgetAdminDevice(): Promise<void> {
  const sub = await currentSubscription().catch(() => null);
  if (sub) await ask({ action: "admin_desligar", endpoint: sub.endpoint });
  setPanelBadge(0);
}

/** Número de pendências no ícone do app. Só no painel instalado, para não marcar o app do Lustrei. */
export function setPanelBadge(total: number): void {
  const nav = navigator as Navigator & { setAppBadge?: (value: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (!isStandalone() || !nav.setAppBadge || !nav.clearAppBadge) return;
  void (total > 0 ? nav.setAppBadge(total) : nav.clearAppBadge()).catch(() => undefined);
}

/** O HTML de /admin já vem com o app do painel. Quem chegou por dentro do site ainda está com o do Lustrei: troca. */
export function usePanelManifest(): void {
  useEffect(() => {
    const changes = (
      [
        ['link[rel="manifest"]', "href", "/painel.webmanifest"],
        ['link[rel="apple-touch-icon"]', "href", "/painel-apple.png"],
        ['meta[name="apple-mobile-web-app-title"]', "content", "Painel"],
      ] as const
    ).flatMap(([selector, attribute, value]) => {
      const node = document.head.querySelector(selector);
      const before = node?.getAttribute(attribute);
      if (!node || !before || before === value) return [];
      node.setAttribute(attribute, value);
      return [() => node.setAttribute(attribute, before)];
    });
    if (changes.length === 0) return;
    forgetInstallPrompt();
    return () => changes.forEach((undo) => undo());
  }, []);
}
