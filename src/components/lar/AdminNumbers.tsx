// Painel, "Números": primeiro as metas, depois os detalhes.
import { RefreshCw } from "lucide-react";
import { formatBRL } from "@/lib/model";
import { cn } from "@/lib/utils";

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
export interface Metrics {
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

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : null);
const pctText = (value: number | null) => (value === null ? "—" : `${value}%`);

function minutesText(value: number | null): string {
  if (value === null) return "—";
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** O que cada tela de números recebe: os últimos dados bons continuam à vista enquanto os novos chegam. */
export interface NumbersProps {
  data: Metrics | null;
  error: boolean;
  loading: boolean;
  days: number;
  onDays: (value: number) => void;
  onRefresh: () => void;
}

export function NumbersBar({ error, loading, days, onDays, onRefresh }: Omit<NumbersProps, "data">) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Período" className="flex gap-1 rounded-full bg-mist p-1">
          {[7, 30, 90].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onDays(value)}
              aria-pressed={days === value}
              className={cn("min-h-11 rounded-full px-3 text-[15px] sm:px-4 font-extrabold", days === value ? "bg-primary text-primary-foreground" : "text-foreground")}
            >
              {value} dias
            </button>
          ))}
        </div>
        <button type="button" onClick={onRefresh} disabled={loading} className="ml-auto flex min-h-11 items-center gap-2 rounded-[16px] px-3 text-[15px] font-extrabold text-primary disabled:text-stone">
          <RefreshCw className={cn("size-5", loading && "animate-spin")} aria-hidden="true" /> {loading ? "Atualizando…" : "Atualizar"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="rounded-2xl bg-warning-bg p-4 text-[16px] font-bold text-warning">
          Não conseguimos carregar os números. Confira a internet e toque em Atualizar. O resto do painel continua funcionando.
        </p>
      ) : null}
    </>
  );
}

interface Goal {
  label: string;
  /** Nulo: ainda não há o que medir. */
  value: number | null;
  goal: number;
  unit: "%" | "";
  note: string;
}

function GoalRow({ item }: { item: Goal }) {
  const { value, goal, unit } = item;
  // Porcentagem usa a escala inteira; quantidade enche até a meta.
  const scale = unit === "%" ? 100 : Math.max(goal, value ?? 0);
  const reached = value !== null && value >= goal;
  return (
    <li className="grid gap-x-6 gap-y-2 border-t border-mist py-4 first:border-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-center">
      <div>
        <p className="text-[17px] font-extrabold leading-snug">{item.label}</p>
        <p className="text-[15px] text-stone">{item.note}</p>
      </div>
      <div>
        <p className="flex items-baseline justify-between gap-3">
          <span className="font-display text-[26px] font-extrabold leading-none">{value === null ? "Sem dados" : `${value}${unit}`}</span>
          <span className={cn("text-[15px] font-bold", reached ? "text-success-deep" : "text-stone")}>
            {reached ? "Meta batida: " : "Meta: "}
            {goal}
            {unit}
          </span>
        </p>
        <div className="relative mt-2 h-3 rounded-full bg-mist" aria-hidden="true">
          <span className={cn("block h-full rounded-full", reached ? "bg-success" : "bg-primary")} style={{ width: `${Math.min(100, ((value ?? 0) / scale) * 100)}%` }} />
          <span className="absolute -inset-y-1 w-[3px] -translate-x-full rounded-full bg-night" style={{ left: `${(goal / scale) * 100}%` }} />
        </div>
      </div>
    </li>
  );
}

function Detail({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-mist py-3">
      <dt className="text-[16px] font-semibold">
        {label}
        {note ? <span className="block text-[14px] font-normal text-stone">{note}</span> : null}
      </dt>
      <dd className="shrink-0 font-display text-[20px] font-extrabold">{value}</dd>
    </div>
  );
}

export function GoalsAdmin(props: NumbersProps) {
  const { data } = props;
  const maxWeek = Math.max(1, ...(data?.weekly ?? []).map((week) => week.requests));
  return (
    <>
      <NumbersBar {...props} />
      {data ? (
        <>
          <section aria-label="Metas" className="card-lar px-5 py-2">
            <ul>
              <GoalRow item={{ label: "Diaristas pagantes", value: data.pros_paying, goal: 60, unit: "", note: `Receita de cerca de ${formatBRL(data.mrr)} por mês` }} />
              <GoalRow item={{ label: "Pedidos respondidos em até 4 h", value: pct(data.responded_4h, data.requests), goal: 70, unit: "%", note: `${data.responded_4h} de ${data.requests} pedidos` }} />
              <GoalRow item={{ label: "Cliente escolheu a diarista", value: pct(data.chosen, data.requests), goal: 50, unit: "%", note: `${data.chosen} de ${data.requests} pedidos` }} />
              <GoalRow item={{ label: "Pagantes que responderam", value: pct(data.pros_active, data.pros_paying), goal: 70, unit: "%", note: `${data.pros_active} de ${data.pros_paying} pagantes` }} />
              <GoalRow item={{ label: "Teste que virou plano pago", value: pct(data.trial_converted, data.trial_ended), goal: 40, unit: "%", note: `${data.trial_converted} de ${data.trial_ended} em 90 dias` }} />
              <GoalRow item={{ label: "Clientes que voltaram", value: pct(data.clients_repeat_60d, data.clients_60d), goal: 30, unit: "%", note: `${data.clients_repeat_60d} de ${data.clients_60d} em 60 dias` }} />
            </ul>
          </section>

          <div className="grid gap-6 md:grid-cols-2">
            <section>
              <h2 className="mb-2 font-display text-[22px] font-extrabold">Pedidos em {data.days} dias</h2>
              <dl>
                <Detail label="Pedidos" value={String(data.requests)} />
                <Detail label="Tempo até a primeira resposta" value={minutesText(data.median_minutes)} />
                <Detail label="Respostas por pedido" value={data.avg_bids === null ? "—" : String(data.avg_bids)} />
              </dl>
            </section>
            <section>
              <h2 className="mb-2 font-display text-[22px] font-extrabold">Diaristas</h2>
              <dl>
                <Detail label="Em teste grátis" value={String(data.pros_trial)} note={`${data.pros_new} novas no período`} />
                <Detail label="Pagamento atrasado" value={String(data.pros_overdue)} />
                <Detail label="Cancelaram no período" value={String(data.pros_canceled)} />
                <Detail label="Indicadas por colegas no período" value={String(data.referrals)} />
              </dl>
            </section>
          </div>

          <section className="flex flex-col gap-3">
            <h2 className="font-display text-[22px] font-extrabold">Últimas 8 semanas</h2>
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
        </>
      ) : props.loading ? (
        <p className="text-[17px] text-stone">Carregando os números…</p>
      ) : null}
    </>
  );
}

export function ChannelsAdmin(props: NumbersProps) {
  const { data } = props;
  return (
    <>
      <NumbersBar {...props} />
      <p className="text-[16px] text-stone">“direto” é quem chegou sem link de canal. “indicacao” é a diarista que entrou pelo convite de uma colega.</p>
      {data ? (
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
      ) : props.loading ? (
        <p className="text-[17px] text-stone">Carregando os números…</p>
      ) : null}
    </>
  );
}
