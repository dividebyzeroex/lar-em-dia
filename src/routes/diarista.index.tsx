import { JobTrail } from "@/components/lar/JobTrail";
import { canTell, OnMyWay } from "@/components/lar/OnMyWay";
import { InstallCard, NotifyCard } from "@/components/lar/Easy";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { LaunchNudge, OneTip, OwnClientsNudge } from "@/components/lar/Tips";
import { PriceCheckCard } from "@/components/lar/PriceCheck";
import { BuildingsNudge } from "@/components/lar/BuildingsNudge";
import { PhotoNudge, useMyPhoto } from "@/components/lar/ProfilePhoto";
import { FixedInvites } from "@/components/lar/FixedInvites";
import { ReferencesNudge } from "@/components/lar/References";
import { SafetyBar } from "@/components/lar/Safety";
import { ExpressCalls } from "@/components/lar/ExpressCalls";
import { FreeDayCard } from "@/components/lar/FreeDay";
import { JobShortcuts } from "@/components/lar/JobShortcuts";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Check, ChevronRight, ClipboardList, HandCoins, HeartHandshake, Wallet } from "lucide-react";
import { toast } from "sonner";
import { arrivedMessage, confirmMessage, isActive } from "@/components/lar/jobs";
import { Avatar, Button } from "@/components/lar/ui";
import { addDays, dayInfo, firstName, formatBRLShort, getEarnings, getToReceive, greeting, proGets, homeOf, hour, openExternal, relativeDay, todayKey, whatsappLink, type Job } from "@/lib/model";
import { awaitingAnswer } from "@/lib/feedLabels";
import { useAppPay } from "@/lib/appPay";
import { useStore } from "@/lib/store";
import { useInstall } from "@/lib/install";
import { useDeclined } from "@/lib/useDeclined";
import { useFriends } from "@/lib/useFriends";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/")({ component: Hoje });

function Hoje() {
  useTitle("Hoje · Lustrei");
  const { data, feed, mode, markArrived, confirmJob } = useStore();
  const declined = useDeclined();
  const friendsData = useFriends();
  const navigate = useNavigate();
  const profile = data.profile!;
  const name = firstName(profile.name);
  const [photo] = useMyPhoto("diarista");
  const [appPay] = useAppPay();
  const today = todayKey();
  const tomorrow = addDays(today, 1);
  // A faxina já paga desce: em cima fica a que ainda falta fazer.
  const todayJobs = data.jobs.filter((job) => job.date === today && isActive(job)).sort((a, b) => Number(a.status === "paga") - Number(b.status === "paga"));
  const tomorrowJobs = data.jobs.filter((job) => job.date === tomorrow && isActive(job));
  const openFeed = feed.filter((item) => awaitingAnswer(item, declined));
  const offersIn = friendsData.offers.filter((offer) => offer.direction === "recebido");
  const friendNews = offersIn.length + friendsData.friends.filter((friend) => friend.status === "pendente" && friend.direction === "recebido").length;
  const nearby = openFeed.filter((item) => item.inMyArea).length;
  const upcoming = data.jobs.filter((job) => job.date > tomorrow && isActive(job)).slice(0, 3);
  const earnings = getEarnings(data.jobs);
  const toReceive = getToReceive(data.jobs);
  const iphone = useInstall().platform === "iphone";

  const arrive = async (job: Job) => {
    await markArrived(job.id);
    toast.success(`Chegada marcada às ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`, {
      action: job.clientPhone ? { label: "Avisar", onClick: () => openExternal(whatsappLink(job.clientPhone, arrivedMessage(job, name))) } : undefined,
    });
  };

  const confirm = async (job: Job) => {
    await confirmJob(job.id);
    if (job.clientPhone) openExternal(whatsappLink(job.clientPhone, confirmMessage(job, name)));
    else toast.success("Confirmada.");
  };

  return (
    <div className="pb-6">
      <section className="px-5 pb-5 pt-24">
        <SiteNotice audience="diaristas" className="mb-4" />
        <div className="flex items-center gap-3">
          <Avatar initial={name.slice(0, 1)} name={profile.name} photo={photo} size="sm" />
          <div>
            <p className="text-[17px] font-medium">{dayInfo(today).long}</p>
            <h1 className="font-display text-[34px] font-bold leading-none tracking-[-0.03em]">
              {greeting()}, {name}
            </h1>
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-4 px-5">
        {todayJobs.map((job) => (
          <section key={job.id} className="rounded-[26px] bg-sol p-5" aria-label={`Faxina de hoje na casa de ${homeOf(job)}`}>
            <Link to="/diarista/faxina/$id" params={{ id: job.id }} className="flex items-start gap-3 transition active:scale-[0.98]">
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-semibold">{job.status === "paga" ? job.appPay ? "Hoje, já feita" : "Hoje, já paga" : job.status === "confirmada" ? "Hoje, confirmada" : "Hoje"}</span>
                <span className="block font-display text-[64px] font-bold leading-[0.95] tracking-[-0.04em]">{hour(job.start)}</span>
                <span className="mt-1 block text-[24px] font-bold leading-tight">Casa de {homeOf(job)}</span>
                <span className="mt-1 block text-[17px] leading-snug">
                  {[job.address, job.neighborhood].filter(Boolean).join(", ") || "Endereço a combinar"}. {job.appPay ? `Já paga no app: você recebe ${formatBRLShort(proGets(job))}` : formatBRLShort(job.value)}
                </span>
              </span>
              <ChevronRight className="mt-1 size-7 shrink-0" aria-label="Ver detalhes da faxina" />
            </Link>
            <JobTrail job={job} className="my-4" />
            {job.status === "paga" ? (
              <p className="text-[19px] font-bold">{job.appPay ? "Faxina feita. O Lustrei faz o seu Pix." : "Pix recebido."} Bom descanso!</p>
            ) : job.arrivedAt ? (
              <Button className="min-h-16 text-[22px]" onClick={() => navigate({ to: "/diarista/cobrar", search: { id: job.id } })}>
                {job.appPay ? "Terminei" : "Terminei, cobrar"}
              </Button>
            ) : (
              <div className="flex flex-col gap-3">
                {canTell(job, mode) && !job.etaAt ? (
                  <>
                    <OnMyWay job={job} />
                    <Button variant="secondary" onClick={() => void arrive(job)}>
                      Já cheguei
                    </Button>
                  </>
                ) : (
                  <>
                    <Button className="min-h-16 text-[22px]" onClick={() => void arrive(job)}>
                      Cheguei
                    </Button>
                    <OnMyWay job={job} />
                  </>
                )}
                <JobShortcuts job={job} proName={name} />
              </div>
            )}
            <SafetyBar job={job} />
          </section>
        ))}

        <ExpressCalls />
        {openFeed.length > 0 ? (
          <Link
            to="/diarista/pedidos"
            className="screen-enter flex min-h-[86px] items-center gap-3 rounded-[22px] bg-manga p-4 text-night transition active:scale-[0.97]"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[24px] font-bold leading-tight tracking-[-0.02em]">
                {openFeed.length === 1 ? "1 pedido novo" : `${openFeed.length} pedidos novos`}
              </span>
              <span className="block text-[17px] font-semibold">
                {nearby > 0 ? `${nearby} no seu bairro · ` : ""}
                {relativeDay(openFeed[0]!.date).toLowerCase()}, {hour(openFeed[0]!.start)} · {openFeed[0]!.service}
              </span>
            </span>
            <ChevronRight className="size-7 shrink-0" aria-hidden="true" />
          </Link>
        ) : null}

        {toReceive.overdue.count > 0 && toReceive.overdue.first ? (
          <Link to="/diarista/cobrar" search={{ id: toReceive.overdue.first.id }} className="flex items-center gap-3 rounded-3xl bg-sol-tint p-4 text-foreground transition active:scale-[0.98]">
            <HandCoins className="size-8 shrink-0" aria-hidden="true" />
            <span className="flex-1">
              <span className="block text-[19px] font-extrabold">Falta cobrar {formatBRLShort(toReceive.overdue.total)}</span>
              <span className="block text-[16px] font-bold">{toReceive.overdue.count === 1 ? "1 faxina já feita" : `${toReceive.overdue.count} faxinas já feitas`}</span>
            </span>
            <ChevronRight className="size-6 shrink-0" aria-hidden="true" />
          </Link>
        ) : null}

        <FixedInvites />
        {friendNews > 0 ? (
          <Link to="/diarista/amigas" className="flex items-center gap-3 rounded-3xl border-2 border-primary bg-card p-4 shadow-float">
            <HeartHandshake className="size-8 shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1">
              <span className="block text-[18px] font-extrabold">
                {offersIn.length > 0 ? `${offersIn[0]!.otherName} passou uma faxina para você` : "Uma diarista quer ser sua amiga"}
              </span>
              <span className="block text-[15px] font-bold text-stone">Toque para responder</span>
            </span>
            <ChevronRight className="size-6 text-stone" aria-hidden="true" />
          </Link>
        ) : null}

        {tomorrowJobs.map((job) => (
          <section key={job.id} className="card-lar flex flex-col gap-4 p-5" aria-label={`Amanhã na casa de ${homeOf(job)}`}>
            <Link to="/diarista/faxina/$id" params={{ id: job.id }} className="flex items-start gap-3 rounded-2xl transition active:scale-[0.98]">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
                <CalendarDays className="size-7" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[19px] font-extrabold">
                  Amanhã, {hour(job.start)}, casa de {homeOf(job)}
                </span>
                <span className="block text-[17px] font-semibold text-stone">
                  {job.status === "esperando" ? `Confirme com ${job.clientName} hoje` : "Você já confirmou esta faxina"}
                </span>
                {job.clientConfirmedAt ? (
                  <span className="mt-1 flex items-center gap-1 text-[16px] font-extrabold text-success-deep">
                    <Check className="size-4" aria-hidden="true" /> {job.receiverName ? `${job.clientName} confirmou: ${job.receiverName} vai estar em casa` : `${job.clientName} confirmou que vai estar em casa`}
                  </span>
                ) : null}
              </span>
              <ChevronRight className="mt-3 size-6 shrink-0 text-stone" aria-hidden="true" />
            </Link>
            {job.status === "esperando" ? (
              <div className="grid grid-cols-2 gap-3">
                <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void confirm(job)}>
                  Confirmo
                </Button>
                <Button variant="danger" className="px-3 text-[17px] leading-tight" onClick={() => navigate({ to: "/diarista/naovou", search: { id: job.id } })}>
                  Não vou conseguir
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-2xl bg-success-bg p-3 text-[17px] font-bold text-success-deep">
                <Check className="size-5" aria-hidden="true" />
                Confirmada.
              </div>
            )}
          </section>
        ))}

        <PriceCheckCard />
        <FreeDayCard />

        {todayJobs.length === 0 && tomorrowJobs.length === 0 && openFeed.length === 0 ? (
          <section className="card-lar flex flex-col gap-3 p-5">
            <h2 className="font-display text-[24px] font-bold">Nenhuma faxina hoje nem amanhã</h2>
            <p className="text-[17px] text-stone">Quando uma cliente pedir faxina, o pedido aparece aqui. Você responde com o seu preço.</p>
            <Button icon={<ClipboardList className="size-5" aria-hidden="true" />} onClick={() => navigate({ to: "/diarista/pedidos" })}>
              Ver pedidos
            </Button>
            <Button variant="secondary" onClick={() => navigate({ to: "/diarista/nova" })}>
              Anotar uma faxina
            </Button>
          </section>
        ) : null}

        {upcoming.length > 0 ? (
          <section className="flex flex-col gap-2" aria-labelledby="proximas-title">
            <h2 id="proximas-title" className="px-1 text-[18px] font-extrabold text-stone">
              Próximas
            </h2>
            {upcoming.map((job) => (
              <Link key={job.id} to="/diarista/faxina/$id" params={{ id: job.id }} className="card-lar flex min-h-[68px] items-center gap-3 p-4 transition active:scale-[0.98]">
                <span className="w-24 shrink-0 text-[16px] font-extrabold text-primary">{relativeDay(job.date)}</span>
                <span className="min-w-0 flex-1 text-[17px] font-bold">
                  {hour(job.start)} · {homeOf(job)}
                </span>
                <ChevronRight className="size-5 text-stone" aria-hidden="true" />
              </Link>
            ))}
          </section>
        ) : null}

        <Link to="/diarista/ganhos" className="card-lar flex items-center gap-3 p-4 transition active:scale-[0.98]" aria-label="Ver meus ganhos">
          <span className="grid min-w-0 flex-1 grid-cols-2 gap-x-2 gap-y-1">
            <span className="col-span-2 flex items-center gap-2 text-[18px] font-extrabold">
              <Wallet className="size-6 shrink-0 text-primary" aria-hidden="true" /> Meus ganhos
            </span>
            <span>
              <span className="block text-[15px] font-bold text-stone">Últimos 7 dias</span>
              <span className="block font-display text-[24px] font-extrabold leading-tight text-primary">{formatBRLShort(earnings.total)}</span>
            </span>
            <span>
              <span className="block text-[15px] font-bold text-stone">Vou receber</span>
              <span className="block font-display text-[24px] font-extrabold leading-tight">{formatBRLShort(toReceive.scheduled.total)}</span>
            </span>
          </span>
          <ChevronRight className="size-6 shrink-0 text-stone" aria-hidden="true" />
        </Link>

        <OneTip>
          {iphone ? <InstallCard who="diarista" /> : null}
          <NotifyCard who="diarista" />
          {iphone ? null : <InstallCard who="diarista" />}
          {profile.launch && !profile.launch.position ? <LaunchNudge launch={profile.launch} /> : null}
          {data.clients.length === 0 && !data.jobs.some((job) => !job.requestId) ? <OwnClientsNudge /> : null}
          {appPay?.on && !appPay.ready ? (
            <Link to="/diarista/eu" hash="receber" className="flex items-center gap-3 rounded-3xl border-2 border-primary bg-card p-4">
              <Wallet className="size-8 shrink-0 text-primary" aria-hidden="true" />
              <span className="flex-1">
                <span className="block text-[18px] font-extrabold">Quer receber pelo app?</span>
                <span className="block text-[16px] font-bold text-stone">A cliente paga antes. Veja a taxa e decida</span>
              </span>
              <ChevronRight className="size-6 text-stone" aria-hidden="true" />
            </Link>
          ) : null}
          <PhotoNudge photo={photo} />
          {data.reviews.length < 3 ? <ReferencesNudge /> : null}
          <BuildingsNudge />
          {profile.launch?.position ? <LaunchNudge launch={profile.launch} /> : null}
        </OneTip>
      </div>
    </div>
  );
}
