import { inStoreApp } from "@/lib/storeApp";
import { Link } from "@tanstack/react-router";
import { CalendarPlus, Sparkles } from "lucide-react";
import { formatBRLShort, PLAN_PRICE, proGets, todayKey, type Job } from "@/lib/model";

const COUNTED = new Set(["esperando", "confirmada", "paga"]);

/** Resumo do mês em Meus ganhos: quanto veio pelo Lustrei e quanto das clientes dela. */
export function MonthSummary({ jobs }: { jobs: Job[] }) {
  const today = todayKey();
  const month = today.slice(0, 7);
  const done = jobs.filter((job) => job.date.startsWith(month) && job.date <= today && COUNTED.has(job.status));
  const viaLustrei = done.filter((job) => job.requestId);
  const own = done.filter((job) => !job.requestId);
  const sum = (list: Job[]) => list.reduce((total, job) => total + proGets(job), 0);
  const lustrei = sum(viaLustrei);
  const mine = sum(own);
  const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(new Date(`${month}-15T12:00:00`));
  const count = (n: number) => `${n} ${n === 1 ? "faxina" : "faxinas"}`;

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="mes-title">
      <h2 id="mes-title" className="text-[18px] font-extrabold text-stone">
        Seu mês de {monthName}
      </h2>
      {done.length > 0 ? (
        <>
          <p className="font-display text-[34px] font-extrabold leading-none text-primary">{formatBRLShort(lustrei + mine)}</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl bg-brand-pale p-3">
              <p className="text-[15px] font-bold text-stone">Pelo Lustrei</p>
              <p className="text-[22px] font-extrabold">{formatBRLShort(lustrei)}</p>
              <p className="text-[15px] font-semibold text-stone">{count(viaLustrei.length)}</p>
            </div>
            <div className="rounded-2xl bg-mist/60 p-3">
              <p className="text-[15px] font-bold text-stone">Suas clientes</p>
              <p className="text-[22px] font-extrabold">{formatBRLShort(mine)}</p>
              <p className="text-[15px] font-semibold text-stone">{count(own.length)}</p>
            </div>
          </div>
          {lustrei > 0 ? (
            <p className="flex items-start gap-2 text-[17px] font-bold text-success">
              <Sparkles className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              {!inStoreApp && lustrei >= PLAN_PRICE
                ? `Só as faxinas do Lustrei renderam ${Math.floor(lustrei / PLAN_PRICE)} vezes o seu plano de ${formatBRLShort(PLAN_PRICE)}.`
                : `As faxinas do Lustrei já renderam ${formatBRLShort(lustrei)} este mês.`}
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-[17px] font-semibold text-stone">As faxinas feitas este mês aparecem aqui, as do Lustrei e as das suas clientes.</p>
      )}
      <Link
        to="/diarista/nova"
        className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-mist bg-card px-4 text-[17px] font-extrabold text-primary"
      >
        <CalendarPlus className="size-5" aria-hidden="true" /> Anotar faxina de cliente sua
      </Link>
      <p className="-mt-1 text-center text-[15px] font-semibold text-stone">Combinou direto? Anote aqui e fica tudo na sua agenda, com lembrete e cobrança no Pix.</p>
      <Link to="/diarista/comprovante" className="flex min-h-11 items-center justify-center text-[16px] font-extrabold text-primary underline underline-offset-4">
        Fazer comprovante de trabalho
      </Link>
    </section>
  );
}
