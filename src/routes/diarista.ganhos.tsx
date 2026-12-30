import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarClock, ChevronRight, HandCoins } from "lucide-react";
import { MonthSummary } from "@/components/lar/MonthSummary";
import { SubPage } from "@/components/lar/SubPage";
import { Badge } from "@/components/lar/ui";
import { formatBRLShort, getEarnings, getToReceive } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/ganhos")({ component: Ganhos });

function Ganhos() {
  useTitle("Meus ganhos · Lustrei");
  const { data } = useStore();
  const earnings = getEarnings(data.jobs);
  const toReceive = getToReceive(data.jobs);
  const maxBar = Math.max(1, ...earnings.bars.map((bar) => bar.value));
  return (
    <SubPage title="Meus ganhos">
      <section className="card-lar p-5" aria-labelledby="ganhos-title">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p id="ganhos-title" className="text-[17px] font-semibold text-stone">Você recebeu nos últimos 7 dias</p>
            <p className="font-display text-[40px] font-extrabold leading-none text-primary">{formatBRLShort(earnings.total)}</p>
          </div>
          <Badge tone="paid">
            {earnings.count} {earnings.count === 1 ? "faxina" : "faxinas"}
          </Badge>
        </div>
        <div className="mt-5 flex h-20 items-end gap-2" role="img" aria-label="Recebido por dia nos últimos sete dias">
          {earnings.bars.map((bar, index) => {
            const height = bar.value === 0 ? 8 : Math.max(20, (bar.value / maxBar) * 56);
            return (
              <div key={bar.key} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className={bar.value === 0 ? "w-full rounded-lg bg-mist" : index === earnings.bars.length - 1 ? "w-full rounded-lg bg-primary" : "w-full rounded-lg bg-brand-light"}
                  style={{ height, transition: "height 500ms cubic-bezier(0.22,1,0.36,1)" }}
                />
                <span className="text-[15px] font-extrabold text-stone">{bar.label}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-5 border-t-2 border-mist pt-4" aria-labelledby="receber-title">
          <div className="flex items-center gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-mint text-primary">
              <CalendarClock className="size-7" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p id="receber-title" className="text-[17px] font-semibold text-stone">Para receber nas faxinas marcadas</p>
              <p className="font-display text-[32px] font-extrabold leading-none text-foreground">{formatBRLShort(toReceive.scheduled.total)}</p>
            </div>
            <Badge tone="confirmed">
              {toReceive.scheduled.count} {toReceive.scheduled.count === 1 ? "faxina" : "faxinas"}
            </Badge>
          </div>
          {toReceive.scheduled.count > 0 ? (
            <p className="mt-2 text-[17px] font-bold text-stone">
              {toReceive.nextWeek.count === toReceive.scheduled.count
                ? "Todas nos próximos 7 dias"
                : toReceive.nextWeek.count > 0
                ? `${formatBRLShort(toReceive.nextWeek.total)} nos próximos 7 dias (${toReceive.nextWeek.count} ${toReceive.nextWeek.count === 1 ? "faxina" : "faxinas"})`
                : "Nada nos próximos 7 dias"}
            </p>
          ) : (
            <p className="mt-2 text-[17px] font-bold text-stone">Nenhuma faxina marcada ainda. Responda aos pedidos para encher a agenda.</p>
          )}
          {toReceive.fromLustrei.count > 0 ? (
            <p className="mt-3 rounded-2xl bg-mint p-3 text-[17px] font-bold">
              O Lustrei vai fazer o Pix de {formatBRLShort(toReceive.fromLustrei.total)} para você: {toReceive.fromLustrei.count === 1 ? "1 faxina já feita e paga no app" : `${toReceive.fromLustrei.count} faxinas já feitas e pagas no app`}.
            </p>
          ) : null}
          {toReceive.overdue.count > 0 && toReceive.overdue.first ? (
            <Link
              to="/diarista/cobrar"
              search={{ id: toReceive.overdue.first.id }}
              className="mt-3 flex items-center gap-3 rounded-2xl bg-sol-tint p-3 text-brand-deep transition active:scale-[0.98]"
            >
              <HandCoins className="size-7 shrink-0" aria-hidden="true" />
              <span className="flex-1">
                <span className="block text-[18px] font-extrabold">Falta cobrar {formatBRLShort(toReceive.overdue.total)}</span>
                <span className="block text-[15px] font-bold">
                  {toReceive.overdue.count === 1 ? "1 faxina já feita e ainda não paga" : `${toReceive.overdue.count} faxinas já feitas e ainda não pagas`}. Toque para cobrar.
                </span>
              </span>
              <ChevronRight className="size-6 shrink-0" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </section>
      <MonthSummary jobs={data.jobs} />
    </SubPage>
  );
}
