import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, CalendarX2, Check, ChevronDown, ChevronRight, Clock3, HeartHandshake, Home, MapPin, Repeat2, Sparkles, XCircle } from "lucide-react";
import { toast } from "sonner";
import { RateClient } from "@/components/lar/ClientRep";
import { FlagButton } from "@/components/lar/FlagPerson";
import { PickFriendSheet } from "@/components/lar/Friends";
import { ProHomeCard } from "@/components/lar/HomeCards";
import { HouseSummary } from "@/components/lar/HouseDetails";
import { RequestNotes } from "@/components/lar/RequestDetails";
import { arrivedMessage, confirmMessage, statusInfo } from "@/components/lar/jobs";
import { Avatar, Button, IconChip } from "@/components/lar/ui";
import { addDays, firstName, formatBRLShort, homeOf, hour, initialOf, isTurn, openExternal, payBy, proGets, relativeDay, todayKey, whatsappLink } from "@/lib/model";
import { cancelOffer, offerJob } from "@/lib/friends";
import { JobShortcuts } from "@/components/lar/JobShortcuts";
import { NoContact } from "@/components/lar/NoContact";
import { ReceiverInfo } from "@/components/lar/Receiver";
import { SafetyBar } from "@/components/lar/Safety";
import { useClientPhoto } from "@/components/lar/ProfilePhoto";
import { House } from "@/components/lar/House";
import { TwoPrices } from "@/components/lar/PayoutLine";
import { JobTrail } from "@/components/lar/JobTrail";
import { OnMyWay } from "@/components/lar/OnMyWay";
import { useStore } from "@/lib/store";
import { useFriends } from "@/lib/useFriends";
import { useState } from "react";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/faxina/$id")({ component: FaxinaDetalhe });

function FaxinaDetalhe() {
  const { id } = Route.useParams();
  const { data, markArrived, confirmJob, cancelJob, notifyAbsence, stopRepeat, refresh } = useStore();
  const navigate = useNavigate();
  const router = useRouter();
  const job = data.jobs.find((item) => item.id === id);
  useTitle(job ? `Faxina de ${job.clientName} · Lustrei` : "Faxina · Lustrei");
  const { friends, offers, reload } = useFriends();
  const [passing, setPassing] = useState(false);
  const clientPhoto = useClientPhoto(job?.requestId ? job.id : null);

  if (!job) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Faxina não encontrada</h1>
        <Link to="/diarista/agenda" className="font-extrabold text-primary underline">
          Ver minha agenda
        </Link>
      </div>
    );
  }

  const proName = firstName(data.profile!.name);
  const client = data.clients.find((item) => item.id === job.clientId);
  const status = statusInfo(job);
  const today = todayKey();
  const isToday = job.date === today;
  const isPast = job.date < today;
  const pending = offers.find((offer) => offer.direction === "enviado" && offer.jobId === job.id) ?? null;
  const canPass = (job.status === "confirmada" || job.status === "esperando") && !job.arrivedAt && !isPast;
  const fullAddress = [job.address, job.neighborhood].filter(Boolean).join(", ");
  const back = () => (window.history.length > 1 ? router.history.back() : navigate({ to: "/diarista/agenda" }));
  const open = job.status !== "paga" && job.status !== "falta" && job.status !== "cancelada";
  const clientFirst = firstName(job.clientName);
  const soon = job.date <= addDays(today, 1);

  const didNotHappen = async (why: "cliente" | "eu") => {
    const text =
      why === "cliente"
        ? `A faxina de ${clientFirst} não aconteceu porque ela cancelou ou não ${job.receiverName ? "tinha ninguém" : "estava"} em casa?`
        : `Você não conseguiu ir à faxina de ${clientFirst}?`;
    if (!window.confirm(text)) return;
    if (why === "cliente") await cancelJob(job.id);
    else await notifyAbsence(job.id, null);
    toast.success("Anotado. Obrigado por avisar.");
  };

  const confirm = async () => {
    await confirmJob(job.id);
    if (job.clientPhone) openExternal(whatsappLink(job.clientPhone, confirmMessage(job, proName)));
  };

  const stopFixed = async () => {
    if (!window.confirm(`Parar de repetir a faxina de ${clientFirst}? As próximas, de amanhã em diante, saem da sua agenda.`)) return;
    if (!(await stopRepeat(job.repeatId!))) return;
    toast.success("Pronto. Essa faxina não se repete mais.");
    void navigate({ to: "/diarista/agenda" });
  };

  const cancel = async () => {
    const fromLustrei = Boolean(job.requestId);
    if (!window.confirm(fromLustrei ? `${job.clientName} desmarcou com você? A faxina sai da sua agenda. Se é você que não pode ir, toque em "Não vou conseguir ir".` : `Cancelar a faxina de ${job.clientName}? O dia volta a ficar livre para novos pedidos.`)) return;
    await cancelJob(job.id);
    toast.success("Faxina cancelada.");
    if (job.clientPhone) openExternal(whatsappLink(job.clientPhone, `Oi ${job.clientName}! Aqui é a ${proName}. ${fromLustrei ? "Como combinamos, cancelei" : "Preciso cancelar"} a faxina de ${relativeDay(job.date).toLowerCase()}, às ${hour(job.start)}. Podemos remarcar?`));
  };

  return (
    <div className="pb-8">
      <section className="overflow-x-clip px-5 pb-5 pt-20">
        <button type="button" onClick={back} className="flex min-h-12 items-center gap-2 text-[17px] font-semibold underline decoration-2 underline-offset-[5px]">
          <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
        </button>
        <p className="mt-2 text-[18px] font-semibold">
          {relativeDay(job.date)}. {status.label}
        </p>
        <span className="block font-display text-[64px] font-bold leading-[0.95] tracking-[-0.04em]">{hour(job.start)}</span>
        <h1 className="mt-1 font-display text-[28px] font-bold leading-tight tracking-[-0.02em]">Casa de {homeOf(job)}</h1>
        <p className="mt-1 text-[18px] leading-snug">
          {isTurn(job.service) ? "Pronto até" : "Até"} {hour(job.end)}. {job.appPay ? "Já está paga. Não cobre nada da cliente." : `${formatBRLShort(job.value)} por Pix`}
          {job.clientDiscount ? ` (${formatBRLShort(job.value - job.clientDiscount)} da cliente e ${formatBRLShort(job.clientDiscount)} do Lustrei)` : ""}
        </p>
        {job.appPay && job.appPay.price > 0 ? (
          <div className="mt-3 text-foreground">
            <TwoPrices client={job.appPay.price} pro={job.appPay.amount} />
            {job.appPay.paidAt ? null : (
              <p className="mt-2 text-[16px] leading-snug text-white">
                Ela pagou no {job.appPay.method === "card" ? "cartão" : "Pix"}. Seu Pix sai até {payBy(job)}.
              </p>
            )}
          </div>
        ) : null}
        {job.house ? <House house={job.house} shine={job.status === "paga"} className="mt-4 h-[min(50vw,250px)]" /> : null}
        {isToday && job.status !== "falta" && job.status !== "cancelada" ? <JobTrail job={job} className="mt-6" /> : null}
      </section>

      <div className="flex flex-col gap-4 px-5">
        <section className="card-lar flex flex-col gap-4 p-4">
          <IconChip icon={MapPin} label={fullAddress || "Endereço a combinar com a cliente"} tone="manga" />
          <JobShortcuts job={job} proName={proName} />
        </section>

        {/* Quem não confirmou na véspera ainda confirma (ou desiste) no próprio dia. */}
        {job.status === "esperando" && !isPast && !job.arrivedAt ? (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void confirm()}>
              Confirmo
            </Button>
            <Button variant="danger" className="px-3 text-[17px] leading-tight" onClick={() => navigate({ to: "/diarista/naovou", search: { id: job.id } })}>
              Não vou conseguir
            </Button>
          </div>
        ) : null}
        {job.status === "esperando" && job.date > today ? null : job.status === "falta" && job.clientReport === "nao_veio" ? (
          <div className="rounded-3xl bg-error-bg p-5 text-[18px] font-bold text-error-deep">{clientFirst} avisou que você não chegou, e a faxina saiu da sua agenda. Contou como falta. Se foi engano, fale com o suporte do Lustrei.</div>
        ) : job.status === "falta" ? (
          <div className="rounded-3xl bg-error-bg p-5 text-[18px] font-bold text-error-deep">Falta avisada.{job.colleague ? ` ${job.colleague} foi indicada no seu lugar.` : ""}</div>
        ) : job.status === "cancelada" ? (
          <div className="rounded-3xl bg-error-bg p-5 text-[18px] font-bold text-error-deep">Faxina cancelada.</div>
        ) : job.status === "paga" ? (
          <>
            <div className="rounded-3xl bg-success-bg p-5 text-[18px] font-bold text-success-deep">{job.appPay ? (job.appPay.paidAt ? "O Lustrei já fez o seu Pix. Faxina encerrada." : `Faxina feita. O Lustrei faz o seu Pix de ${formatBRLShort(proGets(job))} até ${payBy(job)}.`) : "Pix recebido. Faxina encerrada."}</div>
            {job.requestId ? <RateClient requestId={job.requestId} clientName={firstName(job.clientName)} /> : null}
          </>
        ) : isToday || isPast ? (
          job.arrivedAt || isPast ? (
            <>
              <Button variant="manga" className="min-h-16 text-[20px]" onClick={() => navigate({ to: "/diarista/cobrar", search: { id: job.id } })}>
                {job.appPay ? "Terminei" : "Terminei, cobrar"}
              </Button>
              {isPast ? (
                <div className="flex flex-col gap-2 rounded-3xl border-2 border-mist p-4">
                  <p className="text-[17px] font-extrabold">A faxina não aconteceu?</p>
                  <Button variant="secondary" onClick={() => void didNotHappen("cliente")}>
                    {clientFirst} cancelou ou não estava
                  </Button>
                  <Button variant="secondary" onClick={() => void didNotHappen("eu")}>
                    Eu não consegui ir
                  </Button>
                </div>
              ) : null}
            </>
          ) : (
            <Button
              variant="success"
              className="min-h-16 text-[21px]"
              icon={<MapPin className="size-6" aria-hidden="true" />}
              onClick={async () => {
                await markArrived(job.id);
                if (job.receiverName) toast.success(`Chegada marcada. ${clientFirst} já fica sabendo.`);
                else if (job.clientPhone) toast.success("Chegada marcada.", { action: { label: "Avisar", onClick: () => openExternal(whatsappLink(job.clientPhone, arrivedMessage(job, proName))) } });
              }}
            >
              Cheguei
            </Button>
          )
        ) : null}
        {job.requestId && open ? (
          job.clientReport === "nao_veio" ? (
            <p className="rounded-3xl bg-error-bg p-4 text-[17px] font-bold text-error-deep">
              {clientFirst} disse no app que você não foi. Se você foi, fale com ela e com o suporte do Lustrei.
            </p>
          ) : job.clientReport === "feita" ? (
            <p className="flex items-center gap-2 rounded-3xl bg-success-bg p-4 text-[17px] font-bold text-success-deep">
              <Check className="size-6 shrink-0" aria-hidden="true" /> {clientFirst} confirmou no app que a faxina foi feita.
            </p>
          ) : job.clientConfirmedAt ? (
            <p className="flex items-center gap-2 rounded-3xl bg-success-bg p-4 text-[17px] font-bold text-success-deep">
              <Check className="size-6 shrink-0" aria-hidden="true" /> {job.receiverName ? `${clientFirst} confirmou: ${job.receiverName} vai estar em casa.` : isTurn(job.service) ? `${clientFirst} confirmou a limpeza. Veja abaixo como entrar.` : `${clientFirst} confirmou que vai estar em casa.`}
            </p>
          ) : soon && !isPast ? (
            <p className="rounded-3xl bg-brand-pale p-4 text-[16px] font-bold text-brand-deep">{clientFirst} ainda não confirmou pelo app. Na dúvida, mande uma mensagem.</p>
          ) : null
        ) : null}

        <OnMyWay job={job} />
        <SafetyBar job={job} />
        <ReceiverInfo job={job} proName={proName} />
        <NoContact job={job} />
        <section className="card-lar flex flex-col gap-4 p-5">
          {job.service ? <IconChip icon={Sparkles} label={job.service} tone="green" /> : null}
          {job.house || !job.size ? null : <IconChip icon={Home} label={`Casa ${job.size.toLowerCase()} · ${job.rooms} cômodos`} />}
          <IconChip icon={Clock3} label={isTurn(job.service) ? `Chegar às ${hour(job.start)}. Pronto até ${hour(job.end)}` : `${hour(job.start)} até ${hour(job.end)}`} tone="sol" />
          <IconChip icon={Repeat2} label={job.frequency} tone="green" />
          <RequestNotes notes={job.notes || client?.notes || ""} title="Observações" />
          {job.house ? (
            <div className="border-t-2 border-mist pt-4">
              <h2 className="mb-3 flex items-center gap-2 text-[19px] font-extrabold">
                <Home className="size-5 text-primary" aria-hidden="true" /> A casa
              </h2>
              <HouseSummary house={job.house} />
            </div>
          ) : null}
        </section>

        {job.requestId && job.status !== "falta" && job.status !== "cancelada" ? <ProHomeCard job={job} /> : null}
        {client ? (
          <Link to="/diarista/clientes/$id" params={{ id: client.id }} className="card-lar flex min-h-[64px] items-center gap-3 p-3 transition active:scale-[0.98]">
            <Avatar initial={initialOf(client.name)} name={client.name} photo={clientPhoto} size={clientPhoto ? "md" : "sm"} />
            <span className="min-w-0 flex-1 truncate text-[17px] font-extrabold">Ficha de {client.name}</span>
            <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
          </Link>
        ) : null}

        {pending && canPass ? (
          <div className="flex items-center gap-3 rounded-3xl bg-brand-pale p-4 text-brand-deep">
            <HeartHandshake className="size-6 shrink-0" aria-hidden="true" />
            <span className="flex-1 text-[16px] font-bold">Você ofereceu para {pending.otherName}. Até ela aceitar, a faxina continua com você.</span>
            <button type="button" className="min-h-11 px-1 font-extrabold underline" onClick={async () => {
              const result = await cancelOffer(pending.id);
              if (!result.ok) return toast.error(result.error);
              void reload();
            }}>
              Cancelar
            </button>
          </div>
        ) : null}
        {open && !isPast ? (
          <details className="card-lar group p-4">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 text-[18px] font-extrabold [&::-webkit-details-marker]:hidden">
              <CalendarX2 className="size-6 shrink-0 text-error" aria-hidden="true" />
              <span className="flex-1">Não posso ir ou desmarcaram</span>
              <ChevronDown className="size-6 shrink-0 text-stone transition group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              {canPass && !pending ? (
                <Button variant="secondary" icon={<HeartHandshake className="size-5" aria-hidden="true" />} onClick={() => setPassing(true)}>
                  Passar para uma amiga
                </Button>
              ) : null}
              {!job.arrivedAt ? (
                <Button variant="secondary" onClick={() => navigate({ to: "/diarista/naovou", search: { id: job.id } })}>
                  Não vou conseguir ir
                </Button>
              ) : null}
              <Button variant="ghost" icon={<XCircle className="size-5" aria-hidden="true" />} onClick={() => void cancel()}>
                {job.requestId ? "A cliente desmarcou" : job.repeatId ? "Cancelar só esta" : "Cancelar esta faxina"}
              </Button>
              {job.repeatId ? (
                <Button variant="ghost" icon={<Repeat2 className="size-5" aria-hidden="true" />} onClick={() => void stopFixed()}>
                  Parar de repetir
                </Button>
              ) : null}
            </div>
          </details>
        ) : null}
        <FlagButton target={{ from: "diarista", kind: "faxina", ref: job.id }} name={clientFirst} canBlock={Boolean(job.clientPhone || job.requestId)} jobStays={open && !isPast} onBlocked={() => void refresh()} />
      </div>
      <PickFriendSheet
        open={passing}
        title="Passar para uma amiga"
        intro={`Ela recebe a faxina de ${firstName(job.clientName)} com o mesmo dia, horário e valor (${formatBRLShort(proGets(job))}).${job.appPay ? " A cliente já pagou, e o Pix vai para a sua amiga." : ""} Só muda de mãos quando ela aceitar, e a cliente é avisada.`}
        friends={friends}
        withNote
        confirmLabel="Oferecer para"
        onClose={() => setPassing(false)}
        onConfirm={async (friend, note) => {
          const result = await offerJob(job, friend, note);
          if (!result.ok) {
            toast.error(result.error);
            return false;
          }
          setPassing(false);
          void reload();
          toast.success(`Oferecida para ${friend.name.split(" ")[0]}`, { description: "Avisamos quando ela responder." });
          return true;
        }}
      />
    </div>
  );
}
