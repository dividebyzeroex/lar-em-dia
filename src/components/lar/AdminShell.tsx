// Painel: o menu. Ao lado no computador, embaixo no celular. Cada área e cada assunto tem o seu endereço (#area/assunto).
import { ChevronLeft, ChevronRight, LogOut, type LucideIcon } from "lucide-react";
import { Component, useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Topic {
  id: string;
  label: string;
  /** O que dá para fazer ali, na lista de assuntos. */
  about?: string;
  /** Título do grupo, na lista de assuntos. */
  group?: string;
  render: () => ReactNode;
}

export interface Area {
  id: string;
  label: string;
  icon: LucideIcon;
  count?: number;
  /** Abre primeiro a lista de assuntos. Sem isso, abre direto no primeiro. */
  index?: boolean;
  topics: Topic[];
}

const readHash = () => (typeof window === "undefined" ? "" : window.location.hash.slice(1));

/** Endereço atual do painel. Voltar do navegador volta de assunto. */
export function useAdminPlace(areas: Area[]): { area: Area; topic: Topic | null } {
  const [hash, setHash] = useState(readHash);
  useEffect(() => {
    const sync = () => {
      setHash(readHash());
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [areaId, topicId] = hash.split("/");
  const area = areas.find((item) => item.id === areaId) ?? areas[0]!;
  const topic = area.topics.find((item) => item.id === topicId) ?? (area.index ? null : area.topics[0]!);
  return { area, topic };
}

function Count({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-manga px-1.5 text-[14px] font-extrabold leading-none text-night">
      <span aria-hidden="true">{value > 99 ? "99+" : value}</span>
      <span className="sr-only">
        , {value} em {label}
      </span>
    </span>
  );
}

/** Se uma tela quebrar, o menu e os avisos de segurança continuam no ar. */
class TopicGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  override componentDidCatch(error: unknown) {
    console.error("[lustrei] painel", error);
  }
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div role="alert" className="card-lar flex flex-col items-start gap-2 p-5">
        <p className="text-[18px] font-extrabold">Esta tela não abriu</p>
        <p className="text-[16px] text-stone">O resto do painel continua funcionando. Tente de novo ou escolha outra parte no menu.</p>
        <button type="button" onClick={() => this.setState({ broken: false })} className="min-h-12 rounded-full bg-primary px-5 text-[16px] font-extrabold text-primary-foreground">
          Tentar de novo
        </button>
      </div>
    );
  }
}

const current = (on: boolean) => (on ? ("page" as const) : undefined);

export function AdminShell({ areas, area, topic, alerts, onLogout }: { areas: Area[]; area: Area; topic: Topic | null; alerts: ReactNode; onLogout: () => void }) {
  const many = area.topics.length > 1;
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col gap-6 overflow-y-auto bg-night px-4 py-6 text-white lg:flex">
        <p className="px-3 font-display text-[30px] font-bold leading-none tracking-[-0.03em]">lustrei</p>
        <nav aria-label="Partes do painel">
          <ul className="flex flex-col gap-1">
            {areas.map((item) => {
              const on = item.id === area.id;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    aria-current={current(on && (!many || topic === null))}
                    className={cn("flex min-h-12 items-center gap-3 rounded-2xl px-3 text-[17px] font-extrabold", on ? "bg-sol text-night" : "hover:bg-card/10")}
                  >
                    <item.icon className="size-5 shrink-0" aria-hidden="true" />
                    <span className="flex-1">{item.label}</span>
                    {item.count ? <Count value={item.count} label={item.label} /> : null}
                  </a>
                  {on && many ? (
                    <ul className="my-1 ml-5 flex flex-col border-l-2 border-card/25 pl-3">
                      {item.topics.map((entry) => (
                        <li key={entry.id}>
                          <a
                            href={`#${item.id}/${entry.id}`}
                            aria-current={current(entry.id === topic?.id)}
                            className={cn("flex min-h-10 items-center rounded-xl px-3 py-1.5 text-[15px] leading-tight", entry.id === topic?.id ? "bg-card/15 font-extrabold" : "font-semibold hover:bg-card/10")}
                          >
                            {entry.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </nav>
        <button type="button" onClick={onLogout} className="mt-auto flex min-h-12 items-center gap-3 rounded-2xl px-3 text-[16px] font-extrabold hover:bg-card/10">
          <LogOut className="size-5" aria-hidden="true" /> Sair
        </button>
      </aside>

      <main className="mx-auto flex w-full min-w-0 max-w-[1120px] flex-col gap-5 px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-16 lg:pt-8">
        <header className="flex min-h-12 items-center justify-between gap-3">
          <h1 className="font-display text-[clamp(32px,9vw,42px)] font-bold leading-none tracking-[-0.03em]">{area.label}</h1>
          {area.id === "ajustes" ? (
            <button type="button" onClick={onLogout} className="flex min-h-12 items-center gap-2 rounded-full px-3 text-[16px] font-extrabold text-primary lg:hidden">
              <LogOut className="size-5" aria-hidden="true" /> Sair
            </button>
          ) : null}
        </header>

        {alerts}

        {many && !area.index ? (
          <nav aria-label={`Assuntos de ${area.label}`} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6 lg:hidden">
            {area.topics.map((entry) => (
              <a
                key={entry.id}
                href={`#${area.id}/${entry.id}`}
                aria-current={current(entry.id === topic?.id)}
                className={cn("flex min-h-11 shrink-0 items-center rounded-full px-4 text-[15px] font-extrabold", entry.id === topic?.id ? "bg-night text-white" : "border-2 border-mist bg-card text-foreground")}
              >
                {entry.label}
              </a>
            ))}
          </nav>
        ) : null}
        {area.index && topic ? (
          <a href={`#${area.id}`} className="-ml-1 flex min-h-11 items-center gap-1 self-start pr-3 text-[16px] font-extrabold text-primary lg:hidden">
            <ChevronLeft className="size-5" aria-hidden="true" /> Todos os assuntos
          </a>
        ) : null}

        {topic ? (
          <div key={`${area.id}/${topic.id}`} className={cn("flex min-w-0 flex-col gap-6", area.index && "max-w-[820px]")}>
            <TopicGuard>{topic.render()}</TopicGuard>
          </div>
        ) : (
          <div className="flex max-w-[820px] flex-col gap-7">
            {[...new Set(area.topics.map((entry) => entry.group ?? ""))].map((group) => (
              <section key={group} aria-label={group || area.label}>
                {group ? <h2 className="mb-1 text-[22px] font-bold tracking-[-0.02em]">{group}</h2> : null}
                <ul>
                  {area.topics
                    .filter((entry) => (entry.group ?? "") === group)
                    .map((entry) => (
                      <li key={entry.id} className="border-t-2 border-mist last:border-b-2">
                        <a href={`#${area.id}/${entry.id}`} className="flex min-h-16 items-center gap-3 py-3 hover:bg-card">
                          <span className="min-w-0 flex-1">
                            <span className="block text-[19px] font-bold leading-snug">{entry.label}</span>
                            {entry.about ? <span className="block text-[16px] leading-snug text-stone">{entry.about}</span> : null}
                          </span>
                          <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
                        </a>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>

      <nav aria-label="Partes do painel" className="fixed inset-x-0 bottom-0 z-20 border-t border-mist bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="mx-auto grid max-w-[640px] grid-cols-6">
          {areas.map((item) => {
            const on = item.id === area.id;
            return (
              <li key={item.id} className="min-w-0">
                <a href={`#${item.id}`} aria-current={current(on)} className={cn("relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-[12px] font-extrabold", on ? "text-foreground" : "text-stone")}>
                  <span className={cn("flex h-8 w-12 items-center justify-center rounded-full", on && "bg-sol")}>
                    <item.icon className="size-6" aria-hidden="true" />
                  </span>
                  {item.label}
                  {item.count ? (
                    <span className="absolute right-0.5 top-0.5">
                      <Count value={item.count} label={item.label} />
                    </span>
                  ) : null}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
