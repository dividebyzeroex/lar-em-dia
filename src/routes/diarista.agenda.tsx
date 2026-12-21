import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Clock3, MessageCircle } from "lucide-react";
import { EmptyAgendaIllustration } from "@/components/lar/illustrations";
import { Badge, Button } from "@/components/lar/ui";
import { formatBRLShort, getPublicLink, type DemoDay } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/agenda")({
  validateSearch: (search: Record<string, unknown>): { dia?: string } => {
    const dia = search["dia"];
    return typeof dia === "string" ? { dia } : {};
  },
  component: Agenda,
});

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAYS_LONG = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const AGENDA_DAYS: DemoDay[] = Array.from({ length: 15 }, (_, index) => {
  const date = new Date(Date.UTC(2026, 11, 21 + index));
  const key = date.toISOString().slice(0, 10);
  const weekday = date.getUTCDay();
  return {
    key,
    weekday: index === 0 ? "Hoje" : WEEKDAYS[weekday] ?? "",
    day: String(date.getUTCDate()),
    month: MONTHS[date.getUTCMonth()]?.slice(0, 3) ?? "",
    label: `${WEEKDAYS_LONG[weekday]}, ${date.getUTCDate()} de ${MONTHS[date.getUTCMonth()]}`,
    available: true,
  };
});

function Agenda() {
  useTitle("Minha semana · Lar em Dia");
  const { state, confirmJob } = useDemo();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const selectedDay = AGENDA_DAYS.find((day) => day.key === search.dia) ?? AGENDA_DAYS[0]!;
  const jobs = state.jobs.filter((job) => job.dayKey === selectedDay.key);
  const message = `Oi! Agora você pode marcar uma faxina comigo por este link: ${getPublicLink(state.profile.slug)}`;

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div>
        <p className="text-[17px] font-bold text-stone">Confirme na véspera</p>
        <h1 className="font-display text-[34px] font-extrabold leading-tight">Minha semana</h1>
      </div>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-2" aria-label="Escolha um dia">
        {AGENDA_DAYS.map((day) => {
          const count = state.jobs.filter((job) => job.dayKey === day.key).length;
          const active = day.key === selectedDay.key;
          return (
            <button
              key={day.key}
              type="button"
              aria-pressed={active}
              onClick={() => navigate({ to: "/diarista/agenda", search: { dia: day.key }, replace: true })}
              className={cn(
                "flex min-h-[92px] min-w-[68px] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 transition active:scale-[0.97]",
                active ? "border-primary bg-primary text-primary-foreground shadow-[0_4px_0_var(--turquesa-escura)]" : "border-mist bg-card text-foreground",
              )}
            >
              <span className="text-[15px] font-extrabold">{day.weekday}</span>
              <span className="font-display text-[26px] font-extrabold leading-none">{day.day}</span>
              <span className={cn("text-[14px] font-extrabold", active ? "text-sol" : count > 0 ? "text-primary" : "text-stone")}>
                {count === 0 ? "livre" : `${count} ${count === 1 ? "faxina" : "faxinas"}`}
              </span>
            </button>
          );
        })}
      </div>

      <section aria-live="polite" aria-label={`Faxinas de ${selectedDay.label}`}>
        <h2 className="mb-3 text-[18px] font-extrabold text-stone">{selectedDay.label}</h2>
        {jobs.length === 0 ? (
          <div className="card-lar flex flex-col items-center gap-4 p-5 text-center">
            <EmptyAgendaIllustration className="w-full max-w-[280px]" />
            <h3 className="font-display text-[26px] font-bold">Dia livre</h3>
            <p className="text-[18px] font-semibold text-stone">Mande seu link para os clientes.</p>
            <Button
              variant="secondary"
              icon={<MessageCircle className="size-5" aria-hidden="true" />}
              onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer")}
            >
              Mandar meu link
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {jobs.map((job) => {
              const dark = job.status === "confirmada" || job.status === "paga";
              return (
                <article
                  key={job.id}
                  className={cn(
                    "screen-enter rounded-3xl border-2 p-5 shadow-card",
                    job.status === "falta" ? "border-error bg-error-bg" : job.status === "esperando" ? "border-mist bg-card" : "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className={cn("flex items-center gap-2 text-[17px] font-bold", dark ? "text-brand-soft" : "text-stone")}>
                        <Clock3 className="size-5" aria-hidden="true" />
                        {job.time} até {job.endTime}
                      </p>
                      <h3 className="mt-1 font-display text-[26px] font-bold">{job.clientName}</h3>
                    </div>
                    <Badge tone={job.status === "falta" ? "absence" : job.status === "esperando" ? "waiting" : job.status === "paga" ? "paid" : "confirmed"}>
                      {job.status === "falta" ? "Falta avisada" : job.status === "esperando" ? "Esperando resposta" : job.status === "paga" ? "Paga" : "Confirmada"}
                    </Badge>
                  </div>
                  <p className={cn("mt-2 text-[17px] font-semibold", dark ? "text-brand-soft" : "text-stone")}>
                    {job.neighborhood} · {formatBRLShort(job.value)}
                  </p>
                  {job.status === "esperando" ? (
                    <Button variant="success" className="mt-4" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => confirmJob(job.id)}>
                      Confirmo na véspera
                    </Button>
                  ) : null}
                  {job.status === "falta" ? <p className="mt-3 text-[17px] font-bold text-error-deep">{job.colleague ?? "Uma colega"} pode ir no seu lugar.</p> : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
