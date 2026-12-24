import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Ban, Check, ChevronRight, ClipboardList, Clock3, LockOpen, Plus } from "lucide-react";
import { FreeDayCard } from "@/components/lar/FreeDay";
import { EmptyAgendaIllustration } from "@/components/lar/illustrations";
import { confirmMessage, statusInfo } from "@/components/lar/jobs";
import { Badge, Button } from "@/components/lar/ui";
import { addDays, dayInfo, firstName, formatBRLShort, hour, openExternal, todayKey, weekdayOf, whatsappLink, type Job } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/agenda")({
  validateSearch: (search: Record<string, unknown>): { dia?: string } => {
    const dia = search["dia"];
    return typeof dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? { dia } : {};
  },
  component: Agenda,
});

const DAYS_AHEAD = 28;

function Agenda() {
  useTitle("Minha agenda · Lustrei");
  const { data, confirmJob, toggleBlockedDay } = useStore();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const profile = data.profile!;
  const today = todayKey();
  const days = Array.from({ length: DAYS_AHEAD }, (_, index) => addDays(today, index));
  const selected = search.dia && search.dia >= today ? search.dia : today;
  if (!days.includes(selected)) days.push(selected);
  const jobs = data.jobs.filter((job) => job.date === selected).sort((a, b) => a.start.localeCompare(b.start));
  const blocked = data.blockedDays.includes(selected);
  const offDay = !profile.workDays.includes(weekdayOf(selected));

  const confirm = async (job: Job) => {
    await confirmJob(job.id);
    if (job.clientPhone) openExternal(whatsappLink(job.clientPhone, confirmMessage(job, firstName(profile.name))));
  };

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[17px] font-bold text-stone">Confirme na véspera</p>
          <h1 className="font-display text-[34px] font-extrabold leading-tight">Minha agenda</h1>
        </div>
        <Link
          to="/diarista/nova"
          search={{ dia: selected }}
          className="flex min-h-12 items-center gap-1 rounded-full bg-primary px-4 text-[16px] font-extrabold text-primary-foreground shadow-[0_3px_0_var(--turquesa-escura)]"
        >
          <Plus className="size-5" aria-hidden="true" /> Anotar
        </Link>
      </div>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-2" aria-label="Escolha um dia">
        {days.map((key) => {
          const info = dayInfo(key);
          const count = data.jobs.filter((job) => job.date === key && job.status !== "cancelada").length;
          const active = key === selected;
          const closed = data.blockedDays.includes(key) || !profile.workDays.includes(weekdayOf(key));
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => navigate({ to: "/diarista/agenda", search: { dia: key }, replace: true })}
              className={cn(
                "flex min-h-[92px] min-w-[68px] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-2 transition active:scale-[0.97]",
                active ? "border-primary bg-primary text-primary-foreground shadow-[0_4px_0_var(--turquesa-escura)]" : "border-mist bg-card text-foreground",
              )}
            >
              <span className="text-[15px] font-extrabold">{key === today ? "Hoje" : info.weekdayShort}</span>
              <span className="font-display text-[26px] font-extrabold leading-none">{info.day}</span>
              <span className={cn("text-[14px] font-extrabold", active ? "text-sol" : count > 0 ? "text-primary" : closed ? "text-error" : "text-stone")}>
                {count > 0 ? `${count} ${count === 1 ? "faxina" : "faxinas"}` : closed ? "fechado" : "livre"}
              </span>
            </button>
          );
        })}
      </div>

      <section aria-live="polite" aria-label={`Faxinas de ${dayInfo(selected).long}`}>
        <h2 className="mb-3 text-[18px] font-extrabold text-stone">{dayInfo(selected).long}</h2>
        {jobs.length === 0 && (blocked || offDay) ? (
          <div key={`fechado-${selected}`} className="screen-enter card-lar flex flex-col items-center gap-4 border-2 border-error/30 p-5 text-center">
            <span className="flex size-16 items-center justify-center rounded-full bg-error-bg text-error">
              <Ban className="size-8" aria-hidden="true" />
            </span>
            <h3 className="font-display text-[26px] font-bold">Dia fechado</h3>
            <p className="text-[18px] font-semibold text-stone">
              {offDay && !blocked ? "Você não trabalha neste dia da semana. Mude em Eu → Meus dias e bairros." : "Você não recebe solicitações para este dia."}
            </p>
            {blocked ? (
              <Button variant="secondary" icon={<LockOpen className="size-5" aria-hidden="true" />} onClick={() => void toggleBlockedDay(selected)}>
                Abrir este dia de novo
              </Button>
            ) : null}
          </div>
        ) : jobs.length === 0 ? (
          <div key={`livre-${selected}`} className="flex flex-col gap-4">
          <FreeDayCard key={selected} date={selected} />
          <div className="screen-enter card-lar flex flex-col items-center gap-4 p-5 text-center">
            <EmptyAgendaIllustration className="w-full max-w-[280px]" />
            <h3 className="font-display text-[26px] font-bold">Dia livre</h3>
            <p className="text-[18px] font-semibold text-stone">Veja as solicitações abertas ou feche o dia se não for trabalhar.</p>
            <Button variant="secondary" icon={<ClipboardList className="size-5" aria-hidden="true" />} onClick={() => navigate({ to: "/diarista/pedidos" })}>
              Ver solicitações
            </Button>
            {selected !== today ? (
              <Button variant="ghost" icon={<Ban className="size-5" aria-hidden="true" />} onClick={() => void toggleBlockedDay(selected)}>
                Fechar este dia
              </Button>
            ) : null}
          </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {jobs.map((job) => {
              const info = statusInfo(job);
              const dark = job.status === "confirmada" || job.status === "paga";
              const muted = job.status === "falta" || job.status === "cancelada";
              return (
                <article
                  key={job.id}
                  className={cn(
                    "screen-enter rounded-3xl border-2 p-5 shadow-card",
                    muted ? "border-error bg-error-bg" : job.status === "esperando" ? "border-mist bg-card" : "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  <Link to="/diarista/faxina/$id" params={{ id: job.id }} className="flex items-start justify-between gap-3 rounded-2xl transition active:scale-[0.98]">
                    <div>
                      <p className={cn("flex items-center gap-2 text-[17px] font-bold", dark ? "text-brand-soft" : "text-stone")}>
                        <Clock3 className="size-5" aria-hidden="true" />
                        {hour(job.start)} até {hour(job.end)}
                      </p>
                      <h3 className="mt-1 font-display text-[26px] font-bold">{job.clientName}</h3>
                    </div>
                    <Badge tone={info.tone}>{info.label}</Badge>
                  </Link>
                  <Link to="/diarista/faxina/$id" params={{ id: job.id }} className={cn("mt-2 flex items-center justify-between gap-2 text-[17px] font-semibold", dark ? "text-brand-soft" : "text-stone")}>
                    <span>
                      {job.neighborhood || "Bairro a combinar"} · {formatBRLShort(job.value)}
                    </span>
                    <span className="flex items-center gap-1 font-extrabold">
                      Detalhes <ChevronRight className="size-5" aria-hidden="true" />
                    </span>
                  </Link>
                  {job.status === "esperando" ? (
                    <Button variant="success" className="mt-4" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void confirm(job)}>
                      Confirmo
                    </Button>
                  ) : null}
                  {job.status === "falta" && job.colleague ? <p className="mt-3 text-[17px] font-bold text-error-deep">{job.colleague} foi indicada no seu lugar.</p> : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
