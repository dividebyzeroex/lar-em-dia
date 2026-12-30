// Painel, "Visão geral": o Lustrei inteiro em gráficos, do mais importante para o detalhe.
import { ArrowDown, ArrowUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { NumbersBar } from "@/components/lar/AdminNumbers";
import { CHART, ChartCard, ColumnChart, Donut, Funnel, Gauge, GoalBars, LineChart, RangeBars, useReveal } from "@/components/lar/Charts";
import { adminCall } from "@/lib/admin";
import { formatBRL } from "@/lib/model";
import { useAdminLive } from "@/lib/adminLive";

interface Day {
  d: string;
  pros: number;
  pros_new: number;
  requests: number;
  offers: number;
  clients: number;
}

interface Overview {
  days: number;
  from: string;
  today: string;
  compare: boolean;
  totals: { pros: number; pros_new: number; pros_prev: number; requests: number; requests_prev: number; offers: number; offers_prev: number; clients: number; clients_prev: number; upcoming: number; paying: number };
  daily: Day[];
  gauges: { fast: number; requests: number; chosen: number; answered: number; alerts: number; pros: number };
  situation: Partial<Record<"pagante" | "gratis" | "esperando" | "acabou" | "atrasada" | "outras", number>>;
  funnel: number[];
  ahead: { d: string; free: number; jobs: number }[];
  cities: { city: string; goal: number; open: boolean; pros: number }[];
  prices: { name: string; n: number; low: number; avg: number; high: number; floor: number }[];
}

const date = (value: string) => new Date(`${value}T12:00:00`);
const short = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}`;
const weekday = (value: string) => date(value).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : null);
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

/** Período longo vira semanas: 90 colunas fininhas não se leem. */
function byWeek(days: Day[]): { label: string; requests: number; offers: number }[] {
  if (days.length <= 31) return days.map((day) => ({ label: short(day.d), requests: day.requests, offers: day.offers }));
  const weeks: { label: string; requests: number; offers: number }[] = [];
  for (let end = days.length; end > 0; end -= 7) {
    const part = days.slice(Math.max(0, end - 7), end);
    weeks.unshift({ label: short(part[0]!.d), requests: part.reduce((sum, day) => sum + day.requests, 0), offers: part.reduce((sum, day) => sum + day.offers, 0) });
  }
  return weeks;
}

function Figure({ label, value, before, compare }: { label: string; value: number; before?: number; compare: boolean }) {
  const [ref, t] = useReveal(900);
  const change = compare && before !== undefined ? value - before : null;
  const Arrow = (change ?? 0) >= 0 ? ArrowUp : ArrowDown;
  return (
    <div ref={ref} className="min-w-0">
      <dt className="text-[14px] font-bold leading-snug text-[#b9d3cf]">{label}</dt>
      <dd className="font-display text-[32px] font-extrabold leading-tight text-white tabular-nums">{Math.round(value * t)}</dd>
      {change ? (
        <dd className="flex items-center gap-1 text-[14px] font-bold text-white">
          <Arrow className="size-4" aria-hidden="true" /> {Math.abs(change)} {change > 0 ? "a mais" : "a menos"}
        </dd>
      ) : null}
    </div>
  );
}

export function OverviewAdmin({ days, onDays }: { days: number; onDays: (value: number) => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const round = useRef(0);

  // silent: a atualização automática não gira o botão nem mostra erro por uma falha de rede passageira.
  const load = useCallback(async (silent = false) => {
    const mine = ++round.current;
    if (!silent) setLoading(true);
    const result = await adminCall<Overview>("admin_overview", { p_days: days });
    if (mine !== round.current) return;
    setLoading(false);
    if (!silent || !result.error) setError(Boolean(result.error));
    if (result.data) setData(result.data);
  }, [days]);
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(() => load(true));

  return (
    <>
      <NumbersBar error={error} loading={loading} days={days} onDays={onDays} onRefresh={() => void load()} />
      {data ? <Charts data={data} /> : loading ? <p className="text-[17px] text-stone">Desenhando os gráficos…</p> : null}
    </>
  );
}

function Charts({ data }: { data: Overview }) {
  const { totals, gauges, situation, compare } = data;
  const [hero, t] = useReveal(1100);
  const flow = byWeek(data.daily);
  const weekly = data.daily.length > 31;
  const slices = [
    { label: "Pagantes", value: situation.pagante ?? 0, color: CHART.teal },
    { label: "Usando os dias grátis", value: situation.gratis ?? 0, color: CHART.orange },
    { label: "Ainda sem 1º pedido respondido", value: situation.esperando ?? 0, color: CHART.violet },
    { label: "Dias grátis acabaram", value: situation.acabou ?? 0, color: CHART.gold },
    { label: "Pagamento atrasado", value: situation.atrasada ?? 0, color: CHART.rose },
    { label: "Canceladas ou suspensas", value: situation.outras ?? 0, color: CHART.rest },
  ];
  const steps = ["Pediram faxina", "Receberam preço", "Escolheram a diarista", "Faxina feita"].map((label, i) => ({ label, value: data.funnel[i] ?? 0 }));
  const period = `${data.days} dias`;

  return (
    <>
      <section aria-label="Diaristas no Lustrei" className="grid gap-x-10 gap-y-5 rounded-[28px] bg-night p-5 text-white sm:p-7 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.6fr)] lg:items-center">
        <div ref={hero}>
          <p className="font-display text-[76px] font-extrabold leading-[0.95] tabular-nums sm:text-[96px]">{Math.round(totals.pros * t)}</p>
          <p className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] leading-tight">diaristas no Lustrei</p>
          <p className="mt-1 text-[16px] font-bold text-sol">{totals.pros_new === 0 ? `Nenhuma nova em ${period}` : `${many(totals.pros_new, "nova", "novas")} em ${period}`}</p>
        </div>
        <LineChart dark name={`Diaristas cadastradas por dia, de ${short(data.daily[0]!.d)} a ${short(data.today)}: de ${data.daily[0]!.pros} para ${totals.pros}`} labels={data.daily.map((day) => short(day.d))} series={{ label: "diaristas", color: "#3cc8b4", values: data.daily.map((day) => day.pros) }} />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-white/15 pt-5 sm:grid-cols-4 lg:col-span-2">
          <Figure label="Pedidos" value={totals.requests} before={totals.requests_prev} compare={compare} />
          <Figure label="Propostas de preço" value={totals.offers} before={totals.offers_prev} compare={compare} />
          <Figure label="Clientes que pediram" value={totals.clients} before={totals.clients_prev} compare={compare} />
          <Figure label="Faxinas marcadas" value={totals.upcoming} compare={false} />
        </dl>
      </section>

      <section aria-label="Metas" className="card-lar grid grid-cols-1 gap-x-4 gap-y-5 p-5 sm:grid-cols-3">
        <Gauge label="Resposta em até 4 horas" value={pct(gauges.fast, gauges.requests)} goal={70} note={`${gauges.fast} de ${many(gauges.requests, "pedido", "pedidos")}`} />
        <Gauge label="Cliente escolheu a diarista" value={pct(gauges.chosen, gauges.requests)} goal={50} note={`${gauges.chosen} de ${many(gauges.requests, "pedido", "pedidos")}`} />
        <Gauge label="Diaristas com avisos ligados" value={pct(gauges.alerts, gauges.pros)} goal={60} note={`${gauges.alerts} de ${many(gauges.pros, "diarista", "diaristas")}`} />
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Pedidos e propostas"
          note={weekly ? "Por semana" : "Por dia"}
          legend={[
            { color: CHART.orange, label: "Pedidos" },
            { color: CHART.teal, label: "Propostas" },
          ]}
          table={{ head: [weekly ? "Semana de" : "Dia", "Pedidos", "Propostas"], rows: flow.map((row) => [row.label, row.requests, row.offers]) }}
        >
          <ColumnChart
            name={`Pedidos e propostas em ${period}`}
            labels={flow.map((row) => row.label)}
            series={[
              { label: "pedidos", color: CHART.orange, values: flow.map((row) => row.requests) },
              { label: "propostas", color: CHART.teal, values: flow.map((row) => row.offers) },
            ]}
          />
        </ChartCard>

        <ChartCard title="Caminho do pedido" note={`Pedidos feitos em ${period}`}>
          <Funnel steps={steps} />
        </ChartCard>

        <ChartCard title="Em que ponto estão as diaristas" note="Todas as cadastradas, hoje">
          <Donut unit="diaristas" slices={slices} name={slices.filter((slice) => slice.value > 0).map((slice) => `${slice.label}: ${slice.value}`).join(", ")} />
        </ChartCard>

        <ChartCard
          title="Diaristas livres nos próximos 7 dias"
          note="Em São Paulo. Toque no dia para ver as faxinas marcadas."
          table={{ head: ["Dia", "Livres", "Faxinas marcadas"], rows: data.ahead.map((day) => [`${weekday(day.d)}, ${short(day.d)}`, day.free, day.jobs]) }}
        >
          <ColumnChart
            name={`Diaristas livres: ${data.ahead.map((day) => `${weekday(day.d)} ${day.free}`).join(", ")}`}
            labels={data.ahead.map((day, i) => (i === 0 ? "hoje" : weekday(day.d)))}
            series={[{ label: "livres", color: CHART.teal, values: data.ahead.map((day) => day.free) }]}
            extra={(i) => (data.ahead[i]!.jobs === 0 ? "Nenhuma faxina marcada" : many(data.ahead[i]!.jobs, "faxina marcada", "faxinas marcadas"))}
          />
        </ChartCard>

        <ChartCard title="Diaristas por cidade" note="Quanto falta para a meta">
          <GoalBars rows={data.cities.map((city) => ({ label: city.city, note: city.open ? "Recebendo pedidos" : "Só cadastro de diaristas", value: city.pros, goal: city.goal }))} />
        </ChartCard>

        <ChartCard title="Quanto as diaristas cobram" note="Propostas dos últimos 90 dias. O risco pontilhado é o preço mínimo de hoje.">
          {data.prices.length ? (
            <RangeBars money={(value) => formatBRL(value).replace(/,00$/, "")} rows={data.prices.map((row) => ({ label: row.name, count: row.n, low: Number(row.low), avg: Number(row.avg), high: Number(row.high), floor: Number(row.floor) }))} />
          ) : (
            <p className="text-[16px] text-stone">Aparece quando chegar a primeira proposta.</p>
          )}
        </ChartCard>
      </div>
    </>
  );
}
