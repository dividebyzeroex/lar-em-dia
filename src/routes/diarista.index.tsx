import { OnMyWay } from "@/components/lar/OnMyWay";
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
import { CalendarDays, Check, ChevronRight, ClipboardList, HandCoins, HeartHandshake, MapPin, Wallet } from "lucide-react";
import { toast } from "sonner";
import { arrivedMessage, confirmMessage, isActive } from "@/components/lar/jobs";
import { Avatar, Badge, Button } from "@/components/lar/ui";
import { addDays, dayInfo, firstName, formatBRLShort, getEarnings, getToReceive, greeting, homeOf, hour, openExternal, relativeDay, todayKey, whatsappLink, type Job } from "@/lib/model";
import { awaitingAnswer } from "@/lib/feedLabels";
import { useStore } from "@/lib/store";
import { useInstall } from "@/lib/install";
import { useDeclined } from "@/lib/useDeclined";
import { useFriends } from "@/lib/useFriends";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/")({ component: Hoje });

function Hoje() {
  useTitle("Hoje · Lustrei");
  const { data, feed, markArrived, confirmJob } = useStore();
  const declined = useDeclined();
  const friendsData = useFriends();
  const navigate = useNavigate();
  const profile = data.profile!;
  const name = firstName(profile.name);
  const [photo] = useMyPhoto("diarista");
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
      <section className="relative overflow-hidden bg-linear-to-br from-primary to-brand-deep px-5 pb-20 pt-24 text-primary-foreground">
        <SiteNotice audience="diaristas" className="mb-4" />
        <div className="flex items-center gap-3">
          <Avatar initial={name.slice(0, 1)} name={profile.name} photo={photo} size="sm" verified />
          <div>
            <p className="text-[17px] font-bold text-brand-soft">{dayInfo(today).long}</p>
            <h1 className="font-display text-[32px] font-extrabold leading-tight">
              {greeting()}, {name}!
            </h1>
          </div>
        </div>
        <div className="pointer-events-none absolute -right-2 bottom-14 flex gap-3 opacity-40" aria-hidden="true">
          <span className="bubble-float block size-10 rounded-full border-4 border-card" />
          <span className="bubble-float-delayed mt-8 block size-6 rounded-full border-4 border-card" />
          <span className="bubble-float block size-14 rounded-full border-4 border-card" />
        </div>
      </section>

      <div className="relative -mt-14 flex flex-col gap-4 px-5">
        {todayJobs.map((job) => (
          <section key={job.id} className="rounded-3xl bg-linear-to-br from-night to-brand-deep p-5 text-primary-foreground shadow-float" aria-label={`Faxina de hoje na casa de ${homeOf(job)}`}>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-[17px] font-extrabold text-mint">
                <span className="soft-pulse block size-3 rounded-full bg-sol" aria-hidden="true" />
                HOJE
              </span>
              <Badge tone={job.status === "paga" ? "paid" : "confirmed"}>{job.status === "paga" ? "Paga" : "Confirmada"}</Badge>
            </div>
            <Link to="/diarista/faxina/$id" params={{ id: job.id }} className="mt-3 flex items-center gap-3 rounded-2xl transition active:scale-[0.98]">
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="font-display text-[44px] font-extrabold leading-none">{hour(job.start)}</span>
                <span className="font-display text-[26px] font-bold">Casa de {homeOf(job)}</span>
              </span>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-card/15" aria-label="Ver detalhes da faxina">
                <ChevronRight className="size-6" aria-hidden="true" />
              </span>
            </Link>
            <p className="mt-2 flex items-center gap-2 text-[17px] text-brand-soft">
              <MapPin className="size-5 shrink-0" aria-hidden="true" />
              {[job.address, job.neighborhood].filter(Boolean).join(" · ") || "Endereço a combinar"} · {formatBRLShort(job.value)}
            </p>
            {job.status === "paga" ? (
              <p className="mt-4 rounded-2xl bg-success-bg p-3 text-[17px] font-extrabold text-success-deep">Pix recebido. Bom descanso!</p>
            ) : job.arrivedAt ? (
              <>
                <p className="mt-4 text-[17px] font-bold text-mint">
                  Você chegou às {new Date(job.arrivedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.
                </p>
                <Button variant="manga" className="mt-4" onClick={() => navigate({ to: "/diarista/cobrar", search: { id: job.id } })}>
                  Terminei, cobrar
                </Button>
              </>
            ) : (
              <>
                <JobShortcuts job={job} proName={name} className="mt-4" />
                <Button variant="success" className="my-3 min-h-16 text-[21px]" icon={<MapPin className="size-5" aria-hidden="true" />} onClick={() => void arrive(job)}>
                  Cheguei
                </Button>
                <OnMyWay job={job} />
              </>
            )}
            <SafetyBar job={job} />
          </section>
        ))}

        <ExpressCalls />
        {openFeed.length > 0 ? (
          <Link
            to="/diarista/pedidos"
            className="screen-enter flex min-h-[86px] items-center gap-3 rounded-[22px] bg-manga p-4 text-night shadow-[0_4px_0_var(--manga-escura)] transition active:scale-[0.97]"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-card text-manga-dark">
              <ClipboardList className="size-7" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[19px] font-extrabold">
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
          <Link to="/diarista/cobrar" search={{ id: toReceive.overdue.first.id }} className="flex items-center gap-3 rounded-3xl bg-sol-tint p-4 text-brand-deep shadow-card transition active:scale-[0.98]">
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
          <PhotoNudge photo={photo} />
          {data.reviews.length < 3 ? <ReferencesNudge /> : null}
          <BuildingsNudge />
          {profile.launch?.position ? <LaunchNudge launch={profile.launch} /> : null}
        </OneTip>
      </div>
    </div>
  );
}
