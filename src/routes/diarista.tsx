import { createFileRoute, Link, Navigate, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Home, UserRound, Users } from "lucide-react";
import { BrandMark } from "@/components/lar/illustrations";
import { SampleBadge, SpeechButton } from "@/components/lar/ui";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useDemo } from "@/lib/demo-store";
import { fetchRemoteRequests, remoteEnabled } from "@/lib/remote";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista")({ component: DiaristaLayout });

const tabs = [
  { to: "/diarista", label: "Hoje", icon: Home },
  { to: "/diarista/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/diarista/clientes", label: "Clientes", icon: Users },
  { to: "/diarista/eu", label: "Eu", icon: UserRound },
] as const;

function DiaristaLayout() {
  useTitle("Lustrei · app da diarista");
  const location = useLocation();
  const { state, mergeRemoteRequests } = useDemo();
  const navigate = useNavigate();
  const slug = state.profile.slug;
  const knownRequests = useRef<Set<string> | null>(null);
  const openedAt = useRef(Date.now());

  // Quando chega pedido novo pelo link com o app aberto, avisa na hora, em qualquer tela.
  useEffect(() => {
    const fresh = state.requests.filter((request) => request.status === "novo");
    if (knownRequests.current === null) {
      knownRequests.current = new Set(state.requests.map((request) => request.id));
      return;
    }
    for (const request of fresh) {
      if (knownRequests.current.has(request.id)) continue;
      knownRequests.current.add(request.id);
      const createdAt = Date.parse(request.createdAt);
      if (Number.isFinite(createdAt) && createdAt < openedAt.current - 5000) continue;
      toast(`Pedido novo da ${request.name}`, {
        description: `${request.dayLabel}, ${request.time} · ${request.neighborhood}`,
        action: { label: "Ver", onClick: () => navigate({ to: "/diarista/pedido/$id", params: { id: request.id } }) },
        duration: 8000,
      });
    }
    for (const request of state.requests) knownRequests.current.add(request.id);
  }, [state.requests, navigate]);

  useEffect(() => {
    if (!remoteEnabled) return;
    let active = true;
    const load = () => fetchRemoteRequests(slug).then((items) => active && mergeRemoteRequests(items));
    load();
    const timer = window.setInterval(load, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [slug, mergeRemoteRequests]);

  const isCadastro = location.pathname === "/diarista/cadastro";

  if (!state.profile.registered && !isCadastro) return <Navigate to="/diarista/cadastro" />;

  return (
    <div className="min-h-screen bg-night sm:p-5">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-clip bg-foam shadow-float sm:min-h-[900px] sm:rounded-[32px]">
        <main className="vt-screen flex-1 bg-foam">
          <div key={location.pathname} className="route-enter" data-speech>
            <Outlet />
          </div>
        </main>
        <header className="vt-header pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-4 pt-4">
          <Link to="/" className="pointer-events-auto flex min-h-12 items-center gap-2 rounded-full bg-card/90 px-2 pr-3 text-primary shadow-sm" aria-label="Voltar para o início do Lustrei">
            <BrandMark className="size-9" />
            <span className="font-display text-[19px] font-extrabold">Lustrei</span>
          </Link>
          <div className="pointer-events-auto">
            <SpeechButton />
          </div>
        </header>
        <div className="vt-badge absolute left-4 top-[76px] z-20">
          <SampleBadge />
        </div>
        {!isCadastro ? (
          <nav className="vt-tabbar sticky bottom-0 z-30 flex border-t-2 border-mist bg-card px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2" aria-label="Seções do app">
            {tabs.map((tab) => {
              const active = tab.to === "/diarista" ? location.pathname === "/diarista" || location.pathname === "/diarista/" : location.pathname.startsWith(tab.to);
              const Icon = tab.icon;
              return (
                <Link
                  key={tab.to}
                  to={tab.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-[68px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl text-[17px] font-extrabold transition active:scale-[0.97]",
                    active ? "text-primary" : "text-stone",
                  )}
                >
                  <span className={cn("flex h-8 w-12 items-center justify-center rounded-full transition duration-200", active && "bg-brand-pale")}>
                    <Icon className="size-6" strokeWidth={2} aria-hidden="true" />
                  </span>
                  {tab.label}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
