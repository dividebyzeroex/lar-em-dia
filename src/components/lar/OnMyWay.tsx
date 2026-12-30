// Dia da faxina: a diarista avisa a que horas chega, e a cliente fica sabendo na hora.
import { Clock3 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { proOnMyWay } from "@/lib/market";
import { firstName, hour, todayKey, type Job } from "@/lib/model";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const clock = (iso: string) => hour(new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));

/** Ela ainda pode avisar que saiu: é hoje, a cliente é do Lustrei e ela não chegou. */
export function canTell(job: Job, mode: string): boolean {
  const late = Math.floor((Date.now() - new Date(`${job.date}T${job.start}:00`).getTime()) / 60000);
  return mode !== "demo" && Boolean(job.requestId) && job.date === todayKey() && !job.arrivedAt && late >= -60 && (job.status === "esperando" || job.status === "confirmada");
}

export function OnMyWay({ job }: { job: Job }) {
  const { refresh, mode } = useStore();
  const [sending, setSending] = useState(false);
  const client = firstName(job.clientName);
  const late = Math.floor((Date.now() - new Date(`${job.date}T${job.start}:00`).getTime()) / 60000);
  if (!canTell(job, mode)) return null;

  const tell = async (minutes: number) => {
    setSending(true);
    const result = await proOnMyWay(job.id, minutes);
    if (result.ok) await refresh();
    setSending(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Pronto! ${client} fica sabendo.`);
  };

  return (
    <section className="flex flex-col gap-3" aria-label="Avisar a que horas você chega">
      {job.clientWaitingAt ? (
        <p className="rounded-2xl bg-error-bg p-3 text-[17px] font-extrabold text-error-deep">
          {client} avisou que você ainda não chegou. Com 30 minutos de atraso, {client} pode chamar outra diarista, e conta como falta.
        </p>
      ) : late >= 5 ? (
        <p className="text-[17px] font-extrabold">Já chegou? Toque em "Cheguei". Vai atrasar? Avise aqui.</p>
      ) : null}
      {job.etaAt ? (
        <p className="flex items-center gap-2 text-[17px] font-bold">
          <Clock3 className="size-5 shrink-0 text-primary" aria-hidden="true" /> Você avisou que chega às {clock(job.etaAt)}.
        </p>
      ) : null}
      <p className="text-[17px] font-extrabold">{job.etaAt ? "Mudou? Chego em:" : "Estou indo. Chego em:"}</p>
      <div className="grid grid-cols-4 gap-2">
        {[10, 20, 30, 45].map((minutes) => (
          <button
            key={minutes}
            type="button"
            disabled={sending}
            onClick={() => void tell(minutes)}
            className={cn("min-h-14 rounded-[18px] text-[18px] font-bold transition active:scale-[0.95] disabled:opacity-60", job.etaAt ? "border-2 border-foreground/70" : "bg-primary text-primary-foreground")}
          >
            {minutes} min
          </button>
        ))}
      </div>
    </section>
  );
}
