import { inStoreApp } from "@/lib/storeApp";
import { Go } from "@/components/lar/Go";
import { TermsGate } from "@/components/lar/TermsGate";
import { createFileRoute, Link, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { CalendarDays, ClipboardList, Home, Loader2, UserRound, Users } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/lar/illustrations";
import { Button, SpeechButton } from "@/components/lar/ui";
import { formatBRLShort, hour, relativeDay } from "@/lib/model";
import { awaitingAnswer } from "@/lib/feedLabels";
import { leaveDemo, useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";
import { useDeclined } from "@/lib/useDeclined";
import { clearReturn, rememberReturn } from "@/lib/returnTo";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista")({ component: DiaristaLayout });

const tabs = [
  { to: "/diarista", label: "Hoje", icon: Home },
  { to: "/diarista/pedidos", label: "Pedidos", icon: ClipboardList },
  { to: "/diarista/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/diarista/clientes", label: "Clientes", icon: Users },
  { to: "/diarista/eu", label: "Eu", icon: UserRound },
] as const;

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-night sm:p-5">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-clip bg-foam shadow-float sm:min-h-[900px] sm:rounded-[32px]">{children}</div>
    </div>
  );
}

function DiaristaLayout() {
  useTitle("Lustrei · app da diarista");
  const location = useLocation();
  const navigate = useNavigate();
  const { status, mode, data, feed, plan, refresh } = useStore();
  const declined = useDeclined();
  const known = useRef<Map<string, string> | null>(null);

  // Pedido novo no leilão ou resposta da cliente com o app aberto: avisa na hora, em qualquer tela.
  useEffect(() => {
    if (status !== "ready") return;
    const stateOf = (item: (typeof feed)[number]) => `${item.status}:${item.mine?.status ?? ""}`;
    if (known.current === null) {
      known.current = new Map(feed.map((item) => [item.id, stateOf(item)]));
      return;
    }
    for (const item of feed) {
      const before = known.current.get(item.id);
      const now = stateOf(item);
      known.current.set(item.id, now);
      if (before === now) continue;
      const open = () => navigate({ to: "/diarista/pedido/$id", params: { id: item.id } });
      if (before === undefined && item.status === "aberto" && !item.mine) {
        toast(`Pedido novo: ${item.service}`, {
          description: `${relativeDay(item.date)}, ${hour(item.start)}${item.neighborhood ? ` · ${item.neighborhood}` : ""}`,
          action: { label: "Ver", onClick: open },
          duration: 10000,
        });
      } else if (item.mine?.status === "aceito") {
        toast.success(`${item.clientName} escolheu você!`, {
          description: `${relativeDay(item.date)}, ${hour(item.start)} por ${formatBRLShort(item.mine.price)}. Já está na sua agenda.`,
          action: { label: "Ver", onClick: open },
          duration: 12000,
        });
      } else if (item.mine?.status === "perdeu") {
        toast(`${item.clientName} escolheu outra diarista desta vez.`, { duration: 6000 });
      }
    }
  }, [status, feed, navigate]);

  const isCadastro = location.pathname.startsWith("/diarista/cadastro");

  // Chegou pelo link de um pedido sem estar logada: volta para ele depois do PIN.
  if (status === "signed-out") rememberReturn(location.pathname);
  const arrived = status === "ready" && location.pathname.startsWith("/diarista");
  useEffect(() => {
    if (arrived) clearReturn();
  }, [arrived]);

  if (status === "loading") {
    return (
      <Frame>
        <div className="flex flex-1 items-center justify-center text-primary" role="status">
          <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          <span className="sr-only">Carregando</span>
        </div>
      </Frame>
    );
  }
  if (status === "signed-out") return <Go to="/entrar" />;
  if (status === "error") {
    return (
      <Frame>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="font-display text-[30px] font-extrabold">Sem conexão</h1>
          <p className="text-[18px] text-stone">Não conseguimos carregar sua agenda. Confira a internet.</p>
          <Button onClick={() => void refresh()}>Tentar de novo</Button>
        </div>
      </Frame>
    );
  }

  const registered = Boolean(data.profile?.name && data.profile.slug && data.profile.pixKey);
  if (!registered && !isCadastro) return <Go to="/diarista/cadastro" />;

  return (
    <Frame>
      {mode === "live" ? <TermsGate kind="diarista" /> : null}
      <main className="vt-screen flex-1 bg-foam">
        <div key={location.pathname} className="route-enter" data-speech>
          <Outlet />
        </div>
      </main>
      <header className="vt-header pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4 pt-4">
        <Link to="/diarista" className="pointer-events-auto flex min-h-12 items-center gap-2 rounded-full bg-card/90 px-2 pr-3 text-primary shadow-sm" aria-label="Lustrei, ir para Hoje">
          <BrandMark className="size-9" />
          <span className="font-display text-[19px] font-extrabold">Lustrei</span>
        </Link>
        <div className="pointer-events-auto">
          <SpeechButton />
        </div>
      </header>
      {mode === "demo" ? (
        <button
          type="button"
          onClick={() => {
            // /comecar já sai da demonstração; sair aqui antes mandaria para /entrar.
            if (liveEnabled) void navigate({ to: "/comecar" });
            else {
              leaveDemo();
              void navigate({ to: "/" });
            }
          }}
          className="vt-badge absolute inset-x-4 top-[76px] z-20 rounded-2xl bg-sol px-4 py-2 text-left text-[15px] font-extrabold text-night shadow-float"
        >
          Isto é só uma demonstração: nada fica salvo. <span className="underline">Toque para criar sua conta de verdade.</span>
        </button>
      ) : registered && data.profile?.blockedAt && !isCadastro ? (
        <p className="vt-badge absolute inset-x-4 top-[76px] z-20 rounded-2xl bg-error px-4 py-2 text-[15px] font-extrabold text-primary-foreground shadow-float">{plan.label}</p>
      ) : registered && !plan.active && !isCadastro ? (
        <Link to="/diarista/plano" className="vt-badge absolute inset-x-4 top-[76px] z-20 rounded-2xl bg-sol px-4 py-2 text-[15px] font-extrabold text-night shadow-float">
          {inStoreApp ? "Sua agenda continua grátis. Os pedidos novos estão pausados." : "Sua agenda continua grátis. Toque para voltar a receber pedidos."}
        </Link>
      ) : registered && plan.status === "overdue" && !isCadastro ? (
        <Link to="/diarista/plano" className="vt-badge absolute inset-x-4 top-[76px] z-20 rounded-2xl bg-warning px-4 py-2 text-[15px] font-extrabold text-primary-foreground shadow-float">
          {inStoreApp ? "Seu plano está atrasado." : "O pagamento do plano não passou. Toque para resolver."}
        </Link>
      ) : registered && plan.status === "trial" && plan.daysLeft <= 3 && !isCadastro ? (
        <Link to="/diarista/plano" className="vt-badge absolute left-4 top-[76px] z-20 rounded-full bg-sol-tint px-3 py-1 text-[14px] font-extrabold text-warning">
          {plan.label}
        </Link>
      ) : null}
      {!isCadastro ? (
        <nav className="vt-tabbar sticky bottom-0 z-30 flex border-t-2 border-mist bg-card px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2" aria-label="Seções do app">
          {tabs.map((tab) => {
            const active = tab.to === "/diarista" ? location.pathname === "/diarista" || location.pathname === "/diarista/" : location.pathname.startsWith(tab.to);
            const Icon = tab.icon;
            const pending = tab.to === "/diarista/pedidos" ? feed.filter((item) => awaitingAnswer(item, declined)).length : 0;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[68px] min-w-[54px] flex-auto flex-col items-center justify-center gap-1 rounded-2xl text-[15px] font-extrabold transition active:scale-[0.97]",
                  active ? "text-primary" : "text-stone",
                )}
              >
                <span className={cn("relative flex h-8 w-12 items-center justify-center rounded-full transition duration-200", active && "bg-brand-pale")}>
                  <Icon className="size-6" strokeWidth={2} aria-hidden="true" />
                  {pending > 0 ? (
                    <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-manga text-[12px] font-extrabold text-night" aria-label={pending === 1 ? "1 pedido novo" : `${pending} pedidos novos`}>
                      {pending}
                    </span>
                  ) : null}
                </span>
                {tab.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </Frame>
  );
}
