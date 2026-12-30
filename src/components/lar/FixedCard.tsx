// Cliente: "Quero sempre ela". Chama a diarista para ser fixa e cuida das datas marcadas.
import { Link } from "@tanstack/react-router";
import { CalendarHeart, Repeat2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { endFixed, everyText, getFixed, inviteFixed, otherForDay, skipFixed, type FixedDate, type FixedOffer, type FixedPlan } from "@/lib/fixed";
import { dayInfo, formatBRLShort, hour, START_TIMES, weekdayOf } from "@/lib/model";
import { useAppSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

const chip = (active: boolean) => cn("rounded-2xl border-2 font-extrabold transition active:scale-[0.95]", active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card");

export function FixedCard({ requestId, refreshKey = "" }: { requestId: string; refreshKey?: string }) {
  // Diarista fixa é paga direto: com o pagamento pelo app ligado, não oferece convite novo.
  const { payInApp } = useAppSettings();
  const [offer, setOffer] = useState<FixedOffer | null>(null);
  const [plan, setPlan] = useState<FixedPlan | null>(null);

  const load = useCallback(async () => {
    const data = await getFixed(requestId);
    setOffer(data.offer);
    setPlan(data.plan);
  }, [requestId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const live = plan && (plan.status === "ativa" || plan.status === "convite" || plan.dates.length > 0);
  return (
    <>
      {live ? <PlanCard requestId={requestId} plan={plan} onChange={load} /> : null}
      {plan && !live ? (
        <p className="rounded-3xl bg-brand-pale p-4 text-[16px] font-bold text-brand-deep">
          {plan.status === "recusada"
            ? `${plan.pro} não pode ser sua diarista fixa agora. Você continua podendo pedir faxina quando quiser.`
            : plan.status === "vencida"
              ? `${plan.pro} não respondeu ao seu convite. Você continua podendo pedir faxina quando quiser.`
              : `As faxinas fixas com ${plan.pro} foram encerradas.`}
        </p>
      ) : null}
      {offer && !payInApp ? <OfferCard requestId={requestId} offer={offer} onSent={load} /> : null}
    </>
  );
}

function OfferCard({ requestId, offer, onSent }: { requestId: string; offer: FixedOffer; onSent: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [every, setEvery] = useState<7 | 14>(7);
  const [date, setDate] = useState("");
  const [time, setTime] = useState(offer.start);
  const [saving, setSaving] = useState(false);
  // O mesmo dia da semana da última faxina vem primeiro.
  const same = offer.days.filter((day) => weekdayOf(day) === weekdayOf(offer.date));
  const days = [...new Set([...same, ...offer.days])].slice(0, 12).sort();
  const times = START_TIMES.includes(offer.start) ? START_TIMES : [...START_TIMES, offer.start].sort();

  const start = () => {
    setDate(same[0] ?? offer.days[0] ?? "");
    setOpen(true);
  };

  const send = async () => {
    setSaving(true);
    const result = await inviteFixed(requestId, every, date, time);
    setSaving(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Convite enviado para ${offer.pro}.`);
    await onSent();
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="fixa-titulo">
      <h2 id="fixa-titulo" className="flex items-center gap-2 font-display text-[24px] font-extrabold leading-tight">
        <CalendarHeart className="size-7 shrink-0 text-primary" aria-hidden="true" /> Gostou de {offer.pro}?
      </h2>
      {offer.days.length === 0 ? (
        <p className="text-[17px]">A agenda de {offer.pro} está cheia nas próximas semanas. Volte aqui outro dia para deixar as faxinas marcadas com ela.</p>
      ) : !open ? (
        <>
          <p className="text-[17px]">Deixe os dias reservados com ela. Você não precisa pedir de novo, e a gente avisa na véspera.</p>
          <Button client variant="success" icon={<Repeat2 className="size-5" aria-hidden="true" />} onClick={start}>
            Quero sempre ela
          </Button>
        </>
      ) : (
        <div className="bubble-in flex flex-col gap-4">
          <div>
            <h3 className="mb-2 text-[17px] font-extrabold">De quanto em quanto tempo?</h3>
            <div className="grid grid-cols-2 gap-2">
              {([7, 14] as const).map((value) => (
                <button key={value} type="button" aria-pressed={every === value} onClick={() => setEvery(value)} className={cn(chip(every === value), "min-h-14 text-[17px]")}>
                  {value === 7 ? "Toda semana" : "A cada 15 dias"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-[17px] font-extrabold">Qual é o primeiro dia?</h3>
            <div className="grid grid-cols-4 gap-2">
              {days.map((key) => {
                const info = dayInfo(key);
                return (
                  <button key={key} type="button" aria-pressed={key === date} aria-label={info.long} onClick={() => setDate(key)} className={cn(chip(key === date), "flex min-h-[68px] flex-col items-center justify-center")}>
                    <span className="text-[14px]">{info.weekdayShort}</span>
                    <span className="font-display text-[24px] leading-none">{info.day}</span>
                    <span className="text-[13px] text-stone">{info.monthShort}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[15px] font-bold text-stone">São os dias livres de {offer.pro}.</p>
          </div>
          <div>
            <h3 className="mb-2 text-[17px] font-extrabold">Que horas ela chega?</h3>
            <div className="grid grid-cols-3 gap-2">
              {times.map((item) => (
                <button key={item} type="button" aria-pressed={item === time} onClick={() => setTime(item)} className={cn(chip(item === time), "min-h-12 text-[18px]")}>
                  {hour(item)}
                </button>
              ))}
            </div>
          </div>
          <p className="rounded-2xl bg-foam p-3 text-[16px]">
            <b>{formatBRLShort(offer.value)} por faxina</b>, o mesmo valor da última, no Pix direto para {offer.pro}. Você pode pular um dia até dois dias antes e parar quando quiser.
          </p>
          <Button client variant="success" sending={saving} disabled={!date} onClick={() => void send()}>
            Convidar {offer.pro} {everyText(every)}
          </Button>
          <p className="text-center text-[15px] font-bold text-stone">Ela tem até 3 dias para responder.</p>
        </div>
      )}
    </section>
  );
}

const STATE_TEXT: Record<FixedDate["state"], string> = {
  marcada: "Marcada",
  pulada: "Você pulou este dia",
  sem_vaga: "Ela não pode neste dia",
  procurando: "Procurando outra diarista",
  outra: "Marcada",
  cancelada: "Desmarcada",
};

function PlanCard({ requestId, plan, onChange }: { requestId: string; plan: FixedPlan; onChange: () => Promise<void> }) {
  const [busy, setBusy] = useState("");
  const active = plan.status === "ativa";

  const run = async (key: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>, message: string) => {
    setBusy(key);
    const result = await action();
    setBusy("");
    if (!result.ok) toast.error(result.error);
    else toast.success(message);
    await onChange();
  };

  const skip = (item: FixedDate) => {
    const undo = item.state === "pulada";
    if (!undo && !window.confirm(`Pular a faxina de ${dayInfo(item.date).long.toLowerCase()}? As outras continuam marcadas.`)) return;
    void run(item.key, () => skipFixed(requestId, item.key, !undo), undo ? "Dia marcado de novo." : `Dia pulado. ${plan.pro} já fica sabendo.`);
  };

  const end = () => {
    if (!window.confirm(active ? `Parar as faxinas fixas com ${plan.pro}? Faxina de hoje ou de amanhã continua marcada.` : `Cancelar o convite para ${plan.pro}?`)) return;
    void run("fim", () => endFixed(requestId), active ? "Faxinas fixas encerradas." : "Convite cancelado.");
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby={`plano-${plan.id}`}>
      <h2 id={`plano-${plan.id}`} className="flex items-center gap-2 font-display text-[24px] font-extrabold leading-tight">
        <CalendarHeart className="size-7 shrink-0 text-primary" aria-hidden="true" />
        {active ? `${plan.pro}, sua diarista fixa` : plan.status === "convite" ? `Convite enviado para ${plan.pro}` : `Últimas datas com ${plan.pro}`}
      </h2>
      <p className="text-[17px]">
        {plan.every === 7 ? "Toda semana" : "A cada 15 dias"}, às {hour(plan.start)}, por {formatBRLShort(plan.value)}.
        {plan.status === "convite" ? ` O primeiro dia é ${dayInfo(plan.date).long.toLowerCase()}. Ela tem até 3 dias para responder, e avisamos você.` : ""}
        {plan.status === "encerrada" ? " As faxinas fixas foram encerradas. Só estas continuam marcadas:" : ""}
      </p>
      {plan.dates.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-label="Próximas datas">
          {plan.dates.map((item) => (
            <li key={item.key} className="rounded-2xl bg-foam p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className={cn("block text-[17px] font-extrabold", (item.state === "pulada" || item.state === "cancelada") && "text-stone line-through")}>{dayInfo(item.date).long}</span>
                  <span className={cn("block text-[15px] font-bold", item.state === "sem_vaga" || item.state === "procurando" ? "text-warning" : "text-stone")}>
                    {item.state === "outra" ? `Quem vai é ${item.pro}` : STATE_TEXT[item.state]}
                  </span>
                </span>
                {item.canSkip && (item.state === "marcada" || item.state === "pulada") ? (
                  <button type="button" disabled={busy !== ""} onClick={() => skip(item)} className="min-h-11 shrink-0 px-2 text-[16px] font-extrabold text-primary underline underline-offset-4 disabled:opacity-50">
                    {item.state === "pulada" ? "Marcar de novo" : "Pular"}
                  </button>
                ) : item.requestId && item.requestId !== requestId && (item.state === "procurando" || item.state === "outra" || item.state === "marcada") ? (
                  <Link to="/pedido/$id" params={{ id: item.requestId }} className="flex min-h-11 shrink-0 items-center px-2 text-[16px] font-extrabold text-primary underline underline-offset-4">
                    Ver
                  </Link>
                ) : null}
              </div>
              {active && item.state === "sem_vaga" ? (
                <Button
                  client
                  variant="secondary"
                  className="mt-2 min-h-12 text-[16px]"
                  sending={busy === item.key}
                  onClick={() => void run(item.key, () => otherForDay(requestId, item.key), "Pedido enviado para as outras diaristas.")}
                >
                  Pedir outra só neste dia
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {active || plan.status === "convite" ? (
        <button type="button" disabled={busy !== ""} onClick={end} className="min-h-11 self-start text-[16px] font-extrabold text-stone underline underline-offset-4 disabled:opacity-50">
          {active ? "Parar as faxinas fixas" : "Cancelar o convite"}
        </button>
      ) : null}
    </section>
  );
}
