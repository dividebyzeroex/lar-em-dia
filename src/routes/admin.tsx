import { createFileRoute } from "@tanstack/react-router";
import { BarChart3, Rocket, Settings, Sun, Users, Wrench } from "lucide-react";
import { PhoneBlocks, RequestsAdmin, ReviewsAdmin } from "@/components/lar/AdminOps";
import { ChatRequestAdmin } from "@/components/lar/AdminChatRequest";
import { NewClientPanel } from "@/components/lar/AdminNewClient";
import { ReferencesAdmin } from "@/components/lar/AdminReferences";
import { SafetyAdmin } from "@/components/lar/AdminSafety";
import { ReportsAdmin } from "@/components/lar/AdminReports";
import { FixedAdmin } from "@/components/lar/AdminFixed";
import { JobMailAdmin } from "@/components/lar/AdminJobMail";
import { StepsAdmin } from "@/components/lar/AdminSteps";
import { DayAdmin } from "@/components/lar/AdminDay";
import { PartnersAdmin } from "@/components/lar/AdminPartners";
import { BusinessAdmin, PricesAdmin } from "@/components/lar/AdminBusiness";
import { ReferralCashAdmin, RetentionAdmin } from "@/components/lar/AdminReferrals";
import { NeighborhoodsAdmin } from "@/components/lar/AdminPlaces";
import { AiAdmin } from "@/components/lar/AdminAi";
import { AdminsAdmin, EmailAdmin, EmailLogAdmin, NoticeAdmin, ServiceTypesAdmin, TrialAdmin } from "@/components/lar/AdminSettings";
import { Link2, LogOut, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PinAuth } from "@/components/lar/PinAuth";
import { ClientInvites, JobStats } from "@/components/lar/AdminJobs";
import { LaunchPanel } from "@/components/lar/AdminLaunch";
import { ClientsList, PinHelp, PlacesList, ProsList } from "@/components/lar/AdminLists";
import { Button, CopyButton, Field, inputClass } from "@/components/lar/ui";
import { formatBRL } from "@/lib/model";
import { cleanOrigin, originLink } from "@/lib/origin";
import { liveEnabled, supabase } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/admin")({ component: Admin });

interface Channel {
  channel: string;
  pros_new: number;
  pros_paying: number;
  requests: number;
  chosen: number;
}
interface City {
  city: string;
  requests: number;
  responded_4h: number;
  pros: number;
}
interface Week {
  week: string;
  requests: number;
  responded_4h: number;
  pros_new: number;
}
interface Metrics {
  days: number;
  requests: number;
  responded_4h: number;
  responded: number;
  chosen: number;
  median_minutes: number | null;
  avg_bids: number | null;
  pros_total: number;
  pros_new: number;
  pros_paying: number;
  pros_trial: number;
  pros_overdue: number;
  pros_canceled: number;
  pros_active: number;
  trial_ended: number;
  trial_converted: number;
  clients_60d: number;
  clients_repeat_60d: number;
  referrals: number;
  mrr: number;
  channels: Channel[];
  cities: City[];
  weekly: Week[];
}

type State = { kind: "carregando" } | { kind: "entrar" } | { kind: "sem_acesso"; email: string } | { kind: "erro" } | { kind: "ok"; data: Metrics; email: string };

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : null);
const pctText = (value: number | null) => (value === null ? "—" : `${value}%`);

function minutesText(value: number | null): string {
  if (value === null) return "—";
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const DESTINOS = [
  { path: "/", label: "Página inicial" },
  { path: "/pedir", label: "Pedir faxina (clientes)" },
  { path: "/sou-diarista", label: "Página para diaristas" },
  { path: "/comecar", label: "Criar conta (diaristas)" },
  { path: "/entrar", label: "Entrar (diaristas)" },
] as const;

const SUGESTOES = ["grupo-diaristas", "encontro-igreja", "instagram", "tiktok", "google", "meta-anuncio", "condominio", "imobiliaria", "grupo-bairro"];

const TABS = [
  { id: "dia", label: "Meu dia", icon: Sun },
  { id: "operar", label: "Operar", icon: Wrench },
  { id: "pessoas", label: "Pessoas", icon: Users },
  { id: "crescer", label: "Crescer", icon: Rocket },
  { id: "resumo", label: "Números", icon: BarChart3 },
  { id: "ajustes", label: "Ajustes", icon: Settings },
] as const;
type TabId = (typeof TABS)[number]["id"];

function Admin() {
  useTitle("Painel do Lustrei");
  const [state, setState] = useState<State>({ kind: "carregando" });
  const [days, setDays] = useState(7);
  const [tab, setTab] = useState<TabId>(() => {
    const hash = typeof window === "undefined" ? "" : window.location.hash.slice(1);
    return TABS.some((item) => item.id === hash) ? (hash as TabId) : "dia";
  });

  const load = useCallback(async () => {
    if (!supabase) return;
    setState({ kind: "carregando" });
    const { data: session } = await supabase.auth.getSession();
    const email = session.session?.user.email ?? "";
    if (!session.session) return setState({ kind: "entrar" });
    const { data, error } = await supabase.rpc("admin_metrics", { p_days: days });
    if (error) return setState(error.message.includes("sem_acesso") ? { kind: "sem_acesso", email } : { kind: "erro" });
    setState({ kind: "ok", data: data as Metrics, email });
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const logout = async () => {
    await supabase?.auth.signOut();
    setState({ kind: "entrar" });
  };

  if (!liveEnabled) {
    return (
      <Page>
        <p className="text-[18px]">O painel só funciona com o banco de dados ligado. Na demonstração não há números reais.</p>
      </Page>
    );
  }
  if (state.kind === "entrar") return <PinAuth audience="diarista" afterLogin="/admin" />;

  return (
    <Page
      actions={
        state.kind === "ok" || state.kind === "sem_acesso" ? (
          <button type="button" onClick={() => void logout()} className="flex min-h-12 items-center gap-2 rounded-full px-4 text-[16px] font-extrabold text-primary">
            <LogOut className="size-5" aria-hidden="true" /> Sair
          </button>
        ) : null
      }
    >
      {state.kind === "carregando" ? <p className="text-[18px] text-stone">Carregando os números…</p> : null}
      {state.kind === "erro" ? (
        <div className="flex flex-col gap-3">
          <p className="text-[18px]">Não conseguimos carregar os números. Confira a internet.</p>
          <Button full={false} onClick={() => void load()}>Tentar de novo</Button>
        </div>
      ) : null}
      {state.kind === "sem_acesso" ? (
        <div className="card-lar flex flex-col gap-3 p-5">
          <h2 className="font-display text-[24px] font-extrabold">Esta conta não é de administrador</h2>
          <p className="text-[17px]">
            Você entrou como <strong>{state.email}</strong>. Para liberar o painel, rode isto no editor SQL do Supabase:
          </p>
          <code className="block overflow-x-auto rounded-xl bg-night p-3 text-[14px] text-primary-foreground">
            insert into public.admins (email) values ('{state.email.toLowerCase()}');
          </code>
          <Button full={false} icon={<RefreshCw className="size-5" aria-hidden="true" />} onClick={() => void load()}>
            Já liberei, carregar de novo
          </Button>
        </div>
      ) : null}
      {state.kind === "ok" ? (
        <>
          <nav aria-label="Partes do painel" className="sticky top-0 z-10 -mx-5 flex gap-2 overflow-x-auto bg-background/95 px-5 py-3 backdrop-blur">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={tab === item.id}
                onClick={() => {
                  setTab(item.id);
                  window.history.replaceState(null, "", `#${item.id}`);
                }}
                className={`flex min-h-12 shrink-0 items-center gap-2 rounded-full border-2 px-4 text-[16px] font-extrabold ${tab === item.id ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card"}`}
              >
                <item.icon className="size-5" aria-hidden="true" /> {item.label}
              </button>
            ))}
          </nav>
          <SafetyAdmin />
          <ReportsAdmin />
          {tab === "dia" ? (
            <>
              <NewClientPanel />
              <DayAdmin />
            </>
          ) : null}
          {tab === "resumo" ? (
            <>
              <Dashboard data={state.data} days={days} onDays={setDays} onRefresh={() => void load()} />
              <StepsAdmin days={days} />
            </>
          ) : null}
          {tab === "operar" ? (
            <>
              <ChatRequestAdmin />
              <JobMailAdmin />
              <RequestsAdmin />
              <FixedAdmin />
              <PinHelp />
              <PhoneBlocks />
            </>
          ) : null}
          {tab === "pessoas" ? (
            <>
              <ProsList />
              <ClientsList />
              <ReviewsAdmin />
              <ReferencesAdmin />
              <ReportsAdmin solved />
            </>
          ) : null}
          {tab === "crescer" ? (
            <>
              <LaunchPanel />
              <RetentionAdmin />
              <ReferralCashAdmin />
              <BusinessAdmin />
              <PartnersAdmin />
              <PlacesList />
              <ClientInvites />
              <EmailAdmin />
              <LinkBuilder />
            </>
          ) : null}
          {tab === "ajustes" ? (
            <>
              <ServiceTypesAdmin />
              <NeighborhoodsAdmin />
              <TrialAdmin />
              <PricesAdmin />
              <NoticeAdmin />
              <AiAdmin />
              <EmailLogAdmin />
              <AdminsAdmin />
            </>
          ) : null}
        </>
      ) : null}
    </Page>
  );
}

function Page({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[960px] flex-col gap-6 bg-background px-5 pb-16 pt-8">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="font-display text-[22px] font-extrabold text-primary">Lustrei</p>
          <h1 className="font-display text-[32px] font-extrabold leading-tight">Painel</h1>
        </div>
        {actions}
      </header>
      {children}
    </main>
  );
}

function Stat({ label, value, goal, ok, note }: { label: string; value: string; goal?: string; ok?: boolean | null; note?: string }) {
  const tone = ok === undefined || ok === null ? "text-foreground" : ok ? "text-success" : "text-warning";
  return (
    <div className="card-lar flex flex-col gap-1 p-4">
      <span className="text-[15px] font-bold text-stone">{label}</span>
      <span className={`font-display text-[32px] font-extrabold leading-none ${tone}`}>{value}</span>
      {goal ? <span className="text-[14px] font-bold text-stone">Meta: {goal}</span> : null}
      {note ? <span className="text-[14px] text-stone">{note}</span> : null}
    </div>
  );
}

function Dashboard({ data, days, onDays, onRefresh }: { data: Metrics; days: number; onDays: (value: number) => void; onRefresh: () => void }) {
  const responded = pct(data.responded_4h, data.requests);
  const chosen = pct(data.chosen, data.requests);
  const active = pct(data.pros_active, data.pros_paying);
  const converted = pct(data.trial_converted, data.trial_ended);
  const repeat = pct(data.clients_repeat_60d, data.clients_60d);
  const maxWeek = Math.max(1, ...data.weekly.map((week) => week.requests));

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[17px] font-bold">Período:</span>
        {[7, 30, 90].map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onDays(value)}
            aria-pressed={days === value}
            className={`min-h-12 rounded-full border-2 px-4 text-[16px] font-extrabold ${days === value ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card"}`}
          >
            {value} dias
          </button>
        ))}
        <button type="button" onClick={onRefresh} className="ml-auto flex min-h-12 items-center gap-2 rounded-full px-3 text-[16px] font-extrabold text-primary">
          <RefreshCw className="size-5" aria-hidden="true" /> Atualizar
        </button>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-[24px] font-extrabold">Pedidos de faxina</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label={`Pedidos (${data.days} dias)`} value={String(data.requests)} />
          <Stat label="Respondidos em até 4 h" value={pctText(responded)} goal="70%" ok={responded === null ? null : responded >= 70} note={`${data.responded_4h} de ${data.requests}`} />
          <Stat label="Cliente escolheu diarista" value={pctText(chosen)} goal="50%" ok={chosen === null ? null : chosen >= 50} note={`${data.chosen} de ${data.requests}`} />
          <Stat label="Tempo até a 1ª resposta" value={minutesText(data.median_minutes)} note={data.avg_bids !== null ? `${data.avg_bids} respostas por pedido` : undefined} />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-[24px] font-extrabold">Diaristas</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Pagantes" value={String(data.pros_paying)} goal="60" ok={data.pros_paying >= 60} note={`Receita ≈ ${formatBRL(data.mrr)} por mês`} />
          <Stat label="Em teste grátis" value={String(data.pros_trial)} note={`${data.pros_new} novas no período`} />
          <Stat label="Pagantes que responderam" value={pctText(active)} goal="70%" ok={active === null ? null : active >= 70} note={`${data.pros_active} de ${data.pros_paying}`} />
          <Stat label="Teste que virou plano pago" value={pctText(converted)} goal="40%" ok={converted === null ? null : converted >= 40} note={`${data.trial_converted} de ${data.trial_ended} (90 dias)`} />
          <Stat label="Pagamento atrasado" value={String(data.pros_overdue)} />
          <Stat label="Cancelaram no período" value={String(data.pros_canceled)} />
          <Stat label="Indicadas por colegas" value={String(data.referrals)} note="no período" />
          <Stat label="Clientes que voltaram" value={pctText(repeat)} goal="30%" ok={repeat === null ? null : repeat >= 30} note={`${data.clients_repeat_60d} de ${data.clients_60d} (60 dias)`} />
        </div>
      </section>

      <JobStats />

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-[24px] font-extrabold">Últimas 8 semanas</h2>
        <div className="card-lar overflow-x-auto p-4">
          <table className="w-full min-w-[520px] text-left text-[16px]">
            <thead className="text-[14px] text-stone">
              <tr>
                <th className="pb-2 font-bold">Semana de</th>
                <th className="pb-2 font-bold">Pedidos</th>
                <th className="pb-2 font-bold">Resp. em 4 h</th>
                <th className="pb-2 font-bold">Novas diaristas</th>
              </tr>
            </thead>
            <tbody>
              {data.weekly.map((week) => (
                <tr key={week.week} className="border-t border-mist">
                  <td className="py-2 font-bold">{week.week.slice(8, 10)}/{week.week.slice(5, 7)}</td>
                  <td className="py-2">
                    <span className="flex items-center gap-2">
                      <span className="inline-block h-3 rounded-full bg-primary" style={{ width: `${Math.max(4, (week.requests / maxWeek) * 120)}px` }} aria-hidden="true" />
                      {week.requests}
                    </span>
                  </td>
                  <td className="py-2">{pctText(pct(week.responded_4h, week.requests))}</td>
                  <td className="py-2">{week.pros_new}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-[24px] font-extrabold">De onde vieram</h2>
        <p className="text-[16px] text-stone">"direto" = sem link de canal. "indicacao" = diarista que entrou pelo convite de uma colega.</p>
        <div className="card-lar overflow-x-auto p-4">
          {data.channels.length === 0 ? (
            <p className="text-[17px] text-stone">Ainda sem cadastros ou pedidos.</p>
          ) : (
            <table className="w-full min-w-[560px] text-left text-[16px]">
              <thead className="text-[14px] text-stone">
                <tr>
                  <th className="pb-2 font-bold">Canal</th>
                  <th className="pb-2 font-bold">Diaristas novas</th>
                  <th className="pb-2 font-bold">Pagantes (total)</th>
                  <th className="pb-2 font-bold">Pedidos</th>
                  <th className="pb-2 font-bold">Pedidos fechados</th>
                </tr>
              </thead>
              <tbody>
                {data.channels.map((row) => (
                  <tr key={row.channel} className="border-t border-mist">
                    <td className="py-2 font-bold">{row.channel}</td>
                    <td className="py-2">{row.pros_new}</td>
                    <td className="py-2">{row.pros_paying}</td>
                    <td className="py-2">{row.requests}</td>
                    <td className="py-2">{row.chosen}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

    </>
  );
}

function LinkBuilder() {
  const [path, setPath] = useState<string>("/entrar");
  const [name, setName] = useState("");
  const origin = cleanOrigin(name);
  const link = origin ? originLink(path, origin) : "";

  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 font-display text-[24px] font-extrabold">
        <Link2 className="size-6 text-primary" aria-hidden="true" /> Criar link de divulgação
      </h2>
      <p className="text-[16px] text-stone">
        Use um link diferente em cada lugar onde divulgar. Quem abrir o link fica marcado com aquele canal por 30 dias, e o cadastro ou o pedido aparece em "De onde vieram".
      </p>
      <div className="card-lar flex flex-col gap-4 p-5">
        <Field label="Para onde o link leva">
          <select className={inputClass} value={path} onChange={(event) => setPath(event.target.value)}>
            {DESTINOS.map((item) => (
              <option key={item.path} value={item.path}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Nome do canal" hint={name && !origin ? "Use letras e números." : undefined}>
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: grupo-diaristas-zona-sul" maxLength={60} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {SUGESTOES.map((item) => (
            <button key={item} type="button" onClick={() => setName(item)} className="min-h-11 rounded-full border-2 border-mist bg-card px-3 text-[15px] font-bold">
              {item}
            </button>
          ))}
        </div>
        {link ? (
          <div className="flex flex-col gap-2 rounded-2xl bg-sol-tint p-4">
            <span className="break-all text-[17px] font-bold">{link}</span>
            <CopyButton value={link} label="Copiar link" client={false} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
