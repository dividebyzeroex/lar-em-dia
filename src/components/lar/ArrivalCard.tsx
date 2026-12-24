// "Chegou ou a gente resolve": no dia da faxina, a cliente conta se a diarista chegou e, se não, chama outra.
import { Check, Clock3, MapPin, MessageCircle, Phone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { NewDayCard } from "@/components/lar/NewDayCard";
import { callToday, clientArrival, type RequestView } from "@/lib/market";
import { hour, openExternal, telLink, whatsappLink } from "@/lib/model";

const clock = (iso: string) => hour(new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));

/** "Chamar outra para hoje": aparece quando ainda dá tempo. A promessa é tentar, não garantir. */
export function CallTodayButton({ requestId, at, pro, gone, onDone }: { requestId: string; at: string; pro: string; gone: boolean; onDone: () => void }) {
  const [sending, setSending] = useState(false);
  const call = async () => {
    if (!gone && !window.confirm(`Vamos desmarcar com ${pro} e chamar outra diarista para hoje, às ${hour(at)}. Continuar?`)) return;
    setSending(true);
    const result = await callToday(requestId);
    setSending(false);
    if (!result.ok) toast.error(result.error);
    else toast.success("Pronto! Já estamos chamando outras diaristas.");
    onDone();
  };
  return (
    <div className="flex flex-col gap-2">
      <Button client variant="success" sending={sending} onClick={() => void call()}>
        Tentar outra para hoje, às {hour(at)}
      </Button>
      <p className="text-[15px] font-bold text-stone">Chamamos na hora quem está livre perto de você. Quem puder ir responde com o preço e você escolhe. Se ninguém puder, avisamos e você marca outro dia.</p>
    </div>
  );
}

export function ArrivalCard({ request, pro, onDone }: { request: RequestView; pro: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [otherDay, setOtherDay] = useState(false);
  const starts = new Date(`${request.date}T${request.start}:00`).getTime();
  const late = Math.floor((Date.now() - starts) / 60000);
  const limit = clock(new Date(starts + 30 * 60000).toISOString());

  const at = request.receiver ? ` na casa de ${request.receiver}` : "";

  if (request.arrivedAt) {
    return (
      <p className="flex items-center gap-2 rounded-3xl bg-success-bg p-4 text-[17px] font-extrabold text-success-deep">
        <Check className="size-6 shrink-0" aria-hidden="true" /> {pro} chegou{at} às {clock(request.arrivedAt)}.
      </p>
    );
  }

  const answer = async (here: boolean) => {
    setBusy(true);
    const result = await clientArrival(request.id, here);
    setBusy(false);
    if (!result.ok) toast.error(result.error);
    else if (here) toast.success("Que bom! Boa faxina.");
    else toast.success(`Avisamos ${pro} agora.`);
    onDone();
  };

  const onTheWay = request.etaAt ? (
    <p className="flex items-start gap-2 rounded-2xl bg-sol-tint p-3 text-[17px] font-bold">
      <MapPin className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden="true" /> {pro} avisou que está a caminho e deve chegar por volta das {clock(request.etaAt)}.
    </p>
  ) : null;

  if (late < 0) {
    return (
      <section className="card-lar flex flex-col gap-3 p-5" aria-label="Hoje é o dia da faxina">
        <h2 className="flex items-center gap-2 font-display text-[24px] font-extrabold">
          <Clock3 className="size-6 shrink-0 text-primary" aria-hidden="true" /> {pro} chega hoje, às {hour(request.start)}
        </h2>
        {onTheWay ?? <p className="text-[16px]">Se houver atraso, esta tela mostra. Se {pro} não chegar, a gente ajuda você a resolver por aqui.</p>}
      </section>
    );
  }

  const whatsapp = request.proPhone ? (
    <Button client variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(request.proPhone, `Oi, ${pro}! ${request.receiver ? `${request.receiver} está esperando` : "Estou esperando"} você para a faxina das ${hour(request.start)}. Está chegando?`))}>
      Falar com {pro}
    </Button>
  ) : null;

  if (!request.waitingAt) {
    return (
      <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="ja-chegou">
        <h2 id="ja-chegou" className="font-display text-[26px] font-extrabold">{pro} já chegou{at}?</h2>
        {onTheWay}
        {request.receiver && request.receiverPhone ? (
          <a href={telLink(request.receiverPhone)} className="flex min-h-12 items-center gap-2 text-[17px] font-extrabold text-primary underline underline-offset-4">
            <Phone className="size-5 shrink-0" aria-hidden="true" /> Ligar para {request.receiver}
          </a>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <Button client variant="success" disabled={busy} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void answer(true)}>
            Sim
          </Button>
          <Button client variant="secondary" disabled={busy} onClick={() => void answer(false)}>
            Ainda não
          </Button>
        </div>
      </section>
    );
  }

  const canChange = late >= 30;
  return (
    <>
      <section className="card-lar flex flex-col gap-3 border-2 border-sol p-5" aria-labelledby="atraso">
        <h2 id="atraso" className="font-display text-[24px] font-extrabold">{canChange ? `${pro} ainda não chegou` : `Avisamos ${pro}`}</h2>
        {onTheWay}
        {!canChange ? (
          <p className="text-[17px]">
            Assim que {pro} responder, aparece aqui. Se não chegar até {limit}, você pode chamar outra diarista ou escolher outro dia, sem preencher nada de novo.
          </p>
        ) : request.todayAt ? (
          <CallTodayButton requestId={request.id} at={request.todayAt} pro={pro} gone={false} onDone={onDone} />
        ) : (
          <p className="text-[17px]">Sentimos muito. Já é tarde para chamar outra diarista hoje. Escolha outro dia e chamamos as outras.</p>
        )}
        <Button client variant={canChange ? "secondary" : "success"} disabled={busy} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void answer(true)}>
          {pro} chegou
        </Button>
        {whatsapp}
        {canChange && request.todayAt && !otherDay ? (
          <button type="button" onClick={() => setOtherDay(true)} className="min-h-11 self-center text-[16px] font-extrabold text-primary underline underline-offset-4">
            Prefiro outro dia
          </button>
        ) : null}
      </section>
      {canChange && (otherDay || !request.todayAt) ? (
        <NewDayCard requestId={request.id} start={request.start} phone={request.phone} onSaved={onDone} {...(request.todayAt ? { onKeep: () => setOtherDay(false), keepLabel: "Voltar" } : {})} />
      ) : null}
    </>
  );
}
