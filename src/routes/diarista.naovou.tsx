import { createFileRoute } from "@tanstack/react-router";
import { Check, HeartHandshake } from "lucide-react";
import { useState } from "react";
import { Avatar, Badge, Button } from "@/components/lar/ui";
import { COLLEAGUES } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/naovou")({
  validateSearch: (search: Record<string, unknown>): { id?: string } => {
    const id = search["id"];
    return typeof id === "string" ? { id } : {};
  },
  component: NaoVou,
});

function NaoVou() {
  useTitle("Avisar uma falta · Lustrei");
  const { state, notifyAbsence } = useDemo();
  const [selected, setSelected] = useState("Joana Lima");
  const { id } = Route.useSearch();
  const paulo = state.jobs.find((job) => job.id === (id ?? "paulo-amanha"));
  if (!paulo) return null;
  const notified = paulo.status === "falta";

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div>
        <h1 className="font-display text-[32px] font-extrabold leading-tight">Não vai conseguir ir? Tudo bem.</h1>
        <p className="mt-2 text-[18px] text-stone">Escolha alguém de confiança.</p>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-3xl bg-night p-4 text-primary-foreground">
        <div>
          <h2 className="text-[20px] font-extrabold">Casa de {paulo.clientName}</h2>
          <p className="text-[17px] font-semibold text-brand-soft">{paulo.dayKey === "2026-12-22" ? "Amanhã, terça" : paulo.dayLabel}, {paulo.time}</p>
        </div>
        <Badge tone={notified ? "absence" : "waiting"}>{notified ? "Falta avisada" : "Vou faltar"}</Badge>
      </div>
      <div className="flex items-center gap-2">
        <HeartHandshake className="size-6 text-primary" aria-hidden="true" />
        <h2 className="font-display text-[26px] font-bold">Quem vai no seu lugar?</h2>
      </div>
      <div className="flex flex-col gap-3">
        {COLLEAGUES.map((colleague) => {
          const active = selected === colleague.name;
          return (
            <button
              key={colleague.name}
              type="button"
              aria-pressed={active}
              disabled={notified}
              onClick={() => setSelected(colleague.name)}
              className={cn(
                "flex min-h-[82px] items-center gap-3 rounded-[22px] border-2 bg-card p-3 text-left transition active:scale-[0.97] disabled:opacity-70",
                active ? "border-primary bg-brand-pale" : "border-mist",
              )}
            >
              <Avatar initial={colleague.initial} name={colleague.name} size="sm" recommended tone="goiaba" />
              <span className="min-w-0 flex-1">
                <span className="block text-[19px] font-extrabold">{colleague.name}</span>
                <span className="block text-[17px] font-semibold text-stone">{colleague.line}</span>
              </span>
              <span className="shrink-0 text-[17px] font-extrabold text-warning">★ {colleague.rating}</span>
            </button>
          );
        })}
      </div>
      {notified ? (
        <div className="screen-enter rounded-3xl bg-success-bg p-5 text-[18px] font-bold text-success-deep">
          {paulo.clientName} recebeu o aviso e pode aceitar {(paulo.colleague ?? selected).split(" ")[0]} ou remarcar com você.
        </div>
      ) : (
        <Button icon={<Check className="size-5" aria-hidden="true" />} onClick={() => notifyAbsence(paulo.id, selected)}>
          Avisar {paulo.clientName}
        </Button>
      )}
    </div>
  );
}
