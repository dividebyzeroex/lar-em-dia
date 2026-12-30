import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarPlus, Check, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { JobDoneIllustration } from "@/components/lar/illustrations";
import { chargeMessage, nextDateFor } from "@/components/lar/jobs";
import { PixPaymentCard } from "@/components/lar/PixCode";
import { Button } from "@/components/lar/ui";
import { addDays, buildPixPayload, clientPays, dayInfo, firstName, formatBRL, normalizePixKey, openExternal, payBy, proGets, whatsappLink } from "@/lib/model";
import { jobDone } from "@/lib/market";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/cobrar")({
  validateSearch: (search: Record<string, unknown>): { id?: string } => {
    const id = search["id"];
    return typeof id === "string" ? { id } : {};
  },
  component: Cobrar,
});

function Cobrar() {
  useTitle("Fim da faxina · Lustrei");
  const { data, mode, markPaid, createJob } = useStore();
  const navigate = useNavigate();
  const { id } = Route.useSearch();
  const [scheduled, setScheduled] = useState(false);
  const job = data.jobs.find((item) => item.id === id);
  const profile = data.profile!;

  // Quem pediu está longe e não viu a diarista sair: avisamos uma vez que a faxina terminou.
  const far = Boolean(job?.receiverName && job.arrivedAt && job.status !== "paga");
  const payer = firstName(job?.clientName ?? "");
  useEffect(() => {
    if (!far || !id) return;
    void jobDone(id).then((told) => told && toast.success(`Avisamos ${payer} que a faxina terminou.`));
  }, [far, id, payer]);

  if (!job) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Faxina não encontrada</h1>
        <Link to="/diarista" className="font-extrabold text-primary underline">
          Voltar para Hoje
        </Link>
      </div>
    );
  }

  const gap = nextDateFor(job);
  const nextDate = gap ? addDays(job.date, gap) : null;
  const nextExists = nextDate ? data.jobs.some((item) => item.date === nextDate && item.clientName === job.clientName && item.status !== "cancelada") : true;

  const scheduleNext = async () => {
    if (!nextDate) return;
    const created = await createJob({ ...job, date: nextDate, notes: job.notes });
    if (created) {
      setScheduled(true);
      toast.success(`Marcada: ${dayInfo(nextDate).long}.`);
    }
  };

  if (job.status === "paga") {
    return (
      <div className="flex min-h-[720px] flex-col items-center justify-center gap-5 px-5 pb-8 pt-28 text-center">
        <JobDoneIllustration className="w-full max-w-[320px]" />
        <span className="confetti-pop rounded-2xl bg-success-bg px-4 py-2 text-[18px] font-extrabold text-success-deep">Deu certo</span>
        <h1 className="font-display text-[34px] font-extrabold leading-tight">{job.appPay ? "Faxina feita!" : "Faxina feita e paga!"}</h1>
        <p className="text-[20px] font-semibold text-stone">
          {job.appPay ? (job.appPay.paidAt ? `O Lustrei já fez o seu Pix de ${formatBRL(proGets(job))}.` : `O Lustrei faz o seu Pix de ${formatBRL(proGets(job))} até ${payBy(job)}.`) : `${formatBRL(clientPays(job))} de ${job.clientName}.`}{!job.appPay && job.clientDiscount ? ` Mais ${formatBRL(job.clientDiscount)} que o Lustrei completa no seu Pix.` : ""}
        </p>
        {nextDate && !nextExists && !scheduled ? (
          <Button variant="secondary" icon={<CalendarPlus className="size-5" aria-hidden="true" />} onClick={() => void scheduleNext()}>
            Marcar a próxima: {dayInfo(nextDate).short.toLowerCase()}
          </Button>
        ) : null}
        <Button onClick={() => navigate({ to: "/diarista" })}>Voltar para Hoje</Button>
      </div>
    );
  }

  // Paga no app: não há nada para cobrar da cliente.
  if (job.appPay) {
    return (
      <div className="flex flex-col gap-5 px-5 pb-8 pt-28 text-center">
        <JobDoneIllustration className="mx-auto h-36 w-full max-w-[280px]" />
        <h1 className="font-display text-[32px] font-extrabold leading-tight">Não precisa cobrar</h1>
        <p className="text-[19px]">
          {payer} já pagou tudo ao Lustrei. Fazemos o seu Pix de <strong>{formatBRL(proGets(job))}</strong> até {payBy(job)}.
        </p>
        <p className="text-[17px]">Não peça nada por fora: cobrar de novo segura o seu Pix e pode suspender a sua conta.</p>
        <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void markPaid(job.id)}>
          Terminei a faxina
        </Button>
      </div>
    );
  }

  const payload = buildPixPayload(normalizePixKey(profile.pixKey, profile.pixKeyType), clientPays(job), profile.name, profile.pixCity);

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <JobDoneIllustration className="mx-auto h-36 w-full max-w-[280px]" />
      <div className="text-center">
        <h1 className="font-display text-[32px] font-extrabold leading-tight">Faxina feita! Agora é só cobrar.</h1>
        <p className="mt-2 text-[18px] text-stone">Mostre o QR code ou mande o Pix no WhatsApp. Recebeu? Toque em Recebi.</p>
        {job.clientDiscount ? (
          <p className="mt-3 rounded-2xl bg-sol-tint p-3 text-[17px] font-bold">
            {payer} tem {formatBRL(job.clientDiscount)} de desconto e paga {formatBRL(clientPays(job))}. O Lustrei manda os {formatBRL(job.clientDiscount)} no seu Pix depois que você tocar em Recebi. Você recebe {formatBRL(job.value)} no total.
          </p>
        ) : null}
      </div>
      <PixPaymentCard pixKey={profile.pixKey} pixKeyType={profile.pixKeyType} amount={clientPays(job)} name={profile.name} city={profile.pixCity} demo={mode === "demo"} />
      <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(job.clientPhone, chargeMessage(job, firstName(profile.name), payload)))}>
        Mandar para {job.clientName} no WhatsApp
      </Button>
      <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void markPaid(job.id)}>
        Recebi o Pix
      </Button>
    </div>
  );
}
