// A diarista não consegue falar com a cliente: o Lustrei pede para ela conferir o número e cuida do prazo.
import { Check, Clock3, PhoneOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { reportNoContact } from "@/lib/market";
import { firstName, momentText, todayKey, type Job } from "@/lib/model";
import { useStore } from "@/lib/store";

export function NoContact({ job, hint = false }: { job: Job; hint?: boolean }) {
  const { refresh, mode } = useStore();
  const [sending, setSending] = useState(false);
  const client = firstName(job.clientName);
  const now = new Date();
  const nowHM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const today = todayKey();
  const ahead = job.date > today || (job.date === today && job.start > nowHM);
  if (mode === "demo" || !job.requestId || job.arrivedAt || (job.status !== "esperando" && job.status !== "confirmada")) return null;

  if (job.contactUntil) {
    return (
      <p className="flex items-start gap-3 rounded-3xl bg-sol-tint p-4 text-[17px] font-bold">
        <Clock3 className="mt-0.5 size-6 shrink-0 text-warning" aria-hidden="true" />
        <span>
          Pedimos para {client} conferir o WhatsApp. Avisamos você quando responder. Se não responder até {momentText(job.contactUntil)}, a faxina sai da sua agenda e não conta como falta.
        </span>
      </p>
    );
  }
  if (!ahead) return null;

  const report = async () => {
    if (!window.confirm(`Você já tentou falar com ${client} e não conseguiu? Vamos pedir para ${client} conferir o número.`)) return;
    setSending(true);
    const result = await reportNoContact(job.id);
    if (result.ok) await refresh();
    setSending(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Pronto! O Lustrei cuida disso e avisa você.");
  };

  return (
    <div className="flex flex-col gap-2">
      {job.contactOkAt ? (
        <p className="flex items-center gap-2 rounded-3xl bg-success-bg p-4 text-[17px] font-bold text-success-deep">
          <Check className="size-6 shrink-0" aria-hidden="true" /> {client} conferiu o WhatsApp. Tente falar de novo.
        </p>
      ) : null}
      {hint ? <p className="text-[17px] font-bold">É porque {client} não responde? Não precisa desistir: avise aqui e não conta como falta.</p> : null}
      <Button variant="secondary" sending={sending} icon={<PhoneOff className="size-5" aria-hidden="true" />} onClick={() => void report()}>
        Não consigo falar com {client}
      </Button>
    </div>
  );
}
