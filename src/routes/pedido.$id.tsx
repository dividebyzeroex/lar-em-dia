import { publicOrigin } from "@/lib/host";
import { inStoreApp } from "@/lib/storeApp";
import { AutoOffer, AutoPicked, AutoTerms, momentText } from "@/components/lar/AutoChoice";
import { InstallCard, NotifyCard } from "@/components/lar/Easy";
import { BlockedList, FlagButton } from "@/components/lar/FlagPerson";
import { AddressField, MissingAddressCard } from "@/components/lar/AddressCard";
import { LaterDetailsCard } from "@/components/lar/LaterDetails";
import { FreeWatchCard } from "@/components/lar/FreeDay";
import { ReceiverCard } from "@/components/lar/Receiver";
import { ArrivalCard, CallTodayButton } from "@/components/lar/ArrivalCard";
import { FixedCard } from "@/components/lar/FixedCard";
import { ClientHomeCard } from "@/components/lar/HomeCards";
import { NewDayCard } from "@/components/lar/NewDayCard";
import { ContactCard, ContactCheckCard } from "@/components/lar/ContactCard";
import { InviteFriendCard, useRequestPromo } from "@/components/lar/ClientPromo";
import { InviteProCard } from "@/components/lar/InvitePro";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronLeft, ChevronRight, Heart, Home, Loader2, MessageCircle, UserRound, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Celebration, ProSummary, Shell, StatusLine } from "@/components/lar/ClientShell";
import { RequestNotes, SuppliesNote } from "@/components/lar/RequestDetails";
import { House } from "@/components/lar/House";
import { PixPaymentCard } from "@/components/lar/PixCode";
import { CancelRulesBox } from "@/components/lar/CancelRules";
import { cancelCharge, formatMoney, type PayMethod } from "@/lib/rules";
import { Button, inputClass, Sheet, Stars } from "@/components/lar/ui";
import { addressProblem, cleanAddress } from "@/lib/address";
import { getClientAccount } from "@/lib/clientAccount";
import { acceptBid, cancelRequest, checkRequestFee, cancelPaid, chargedOutside, checkFaxinaPayment, payFaxina, confirmAtHome, openToAll, getRequest, isDemoMarket, mergeSavedRequests, payRequestFee, reportJob, setRequestAddress, submitReview, tokenFor, type AppPrice, type BidView, type RequestFee, type RequestView } from "@/lib/market";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { addDays, dayInfo, extraLabels, firstName, formatBRLShort, hour, houseSummary, openExternal, relativeDay, REVIEW_TAGS, todayKey, TURN_ID, whatsappLink } from "@/lib/model";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/pedido/$id")({ component: PedidoCliente });

function timeLeft(iso: string): string {
  const minutes = Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h`;
}

function PedidoCliente() {
  useTitle("Meu pedido · Lustrei");
  const { id } = Route.useParams();
  // Link do e-mail traz a chave do pedido (?t=...): guarda neste aparelho para a tela abrir.
  if (typeof window !== "undefined" && !isDemoMarket() && !tokenFor(id)) {
    const fromLink = new URLSearchParams(window.location.search).get("t");
    if (fromLink && /^[0-9a-f-]{36}$/i.test(fromLink)) mergeSavedRequests([{ id, token: fromLink, createdAt: new Date().toISOString() }]);
  }
  const requestToken = isDemoMarket() ? null : tokenFor(id);
  const navigate = useNavigate();
  const demo = isDemoMarket();
  const [request, setRequest] = useState<RequestView | null | undefined>(undefined);
  const [choosing, setChoosing] = useState<BidView | null>(null);
  const [address, setAddress] = useState("");
  const [addressTried, setAddressTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [quote, setQuote] = useState("");
  const [hasAccount, setHasAccount] = useState(true);
  const [otherDay, setOtherDay] = useState(false);
  const [blocks, setBlocks] = useState(0);
  const blocked = () => {
    setBlocks((count) => count + 1);
    void load();
  };

  const promo = useRequestPromo(id, `${request?.status}|${request?.jobStatus}|${request?.proName}|${request?.value}`);

  useEffect(() => {
    if (!demo) void getClientAccount().then((account) => setHasAccount(Boolean(account)));
  }, [demo]);

  const load = useCallback(async () => setRequest(await getRequest(id)), [id]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), demo ? 4000 : 12_000);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onVisible);
    };
  }, [load, demo]);

  // Voltou do pagamento da taxa: confere até o Stripe confirmar.
  const [paying, setPaying] = useState(() => {
    if (typeof window === "undefined") return false;
    const search = new URLSearchParams(window.location.search);
    return search.get("taxa") === "ok" || search.get("pago") === "ok";
  });
  useEffect(() => {
    if (!paying || demo) return;
    let alive = true;
    void (async () => {
      for (let round = 0; alive && round < 12; round += 1) {
        const faxina = new URLSearchParams(window.location.search).get("pago") === "ok";
        const status = faxina ? await checkFaxinaPayment(id) : await checkRequestFee(id);
        if (!alive) return;
        if (status !== "pendente") break;
        await new Promise((resolve) => window.setTimeout(resolve, 2500));
      }
      if (!alive) return;
      await load();
      setPaying(false);
      window.history.replaceState(null, "", `/pedido/${id}`);
    })();
    return () => {
      alive = false;
    };
  }, [paying, demo, id, load]);

  const newRequest = () => request?.business ? navigate({ to: "/meu-negocio" }) : navigate({ to: "/pedir", search: request ? { tipo: request.serviceId, ...(request.receiver ? { para: "outra" as const } : {}) } : {} });

  if (request === undefined) {
    return (
      <Shell demo={demo}>
        <div className="flex flex-1 items-center justify-center text-primary" role="status">
          <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          <span className="sr-only">Carregando</span>
        </div>
      </Shell>
    );
  }

  if (request === null) {
    return (
      <Shell demo={demo}>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <h1 className="font-display text-3xl font-extrabold">Pedido não encontrado neste celular</h1>
          <p className="text-[17px] text-stone">Abra pelo mesmo celular em que você fez o pedido, ou faça um novo.</p>
          <Button client onClick={() => navigate({ to: "/pedir" })}>
            Solicitar faxina
          </Button>
        </div>
      </Shell>
    );
  }

  const when = `${relativeDay(request.date)}, ${hour(request.start)}`;
  const pro = request.pro ? firstName(request.pro.fullName) : "";
  const today = todayKey();
  // Desconto de indicação: ela paga menos e o Lustrei completa para a diarista.
  const discount = promo?.discount ?? 0;
  const credit = promo?.credit ?? 0;
  const toPay = (request.value ?? 0) - discount;
  const due = request.status === "aceito" && request.date <= today && request.jobStatus !== "falta" && request.jobStatus !== "cancelada";
  const paid = request.jobStatus === "paga";
  const noShow = request.clientReport === "nao_veio";
  const now = new Date();
  const nowHM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const ended = request.date < today || (request.date === today && nowHM >= request.end);
  const canReview = (due || paid) && !request.reviewed && !noShow && (demo || paid || Boolean(request.arrivedAt) || ended);
  const soon = request.date <= addDays(today, 1);
  const upcoming = request.status === "aceito" && !due && !paid && request.jobStatus !== "falta" && request.jobStatus !== "cancelada";

  const upcomingOrToday = request.date >= today && (request.jobStatus === "esperando" || request.jobStatus === "confirmada");

  const feeDue = request.fee?.status === "pendente" ? request.fee.amount : 0;

  const directName = request.directPro ? firstName(request.directPro.fullName) : "";
  const openAll = async () => {
    setBusy(true);
    const result = await openToAll(id);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Pronto! As diaristas da região já podem responder.");
    void load();
  };

  const confirmHome = async () => {
    setBusy(true);
    const result = await confirmAtHome(id);
    setBusy(false);
    if (!result.ok) return toast.error(result.error);
    toast.success(`Confirmado! ${pro} fica sabendo.`);
    void load();
  };

  const answer = async (report: "feita" | "nao_veio") => {
    if (report === "nao_veio" && !window.confirm(`${pro} não veio fazer a faxina?`)) return;
    setBusy(true);
    const result = await reportJob(id, report);
    setBusy(false);
    if (!result.ok) return toast.error(result.error);
    if (report === "feita") toast.success("Obrigado por responder!");
    void load();
  };
  // Só esperando: a tela fica da cor das diaristas, que estão com o pedido.
  const working = request.status === "aberto" && request.bids.length === 0 && !request.directDeclined && !request.leftPro;
  const settled = request.status === "aceito" && request.jobStatus !== "falta" && request.jobStatus !== "cancelada" && !noShow;
  // O preço que ela vê é o que ela paga, e não muda depois.
  const appPrice = (bid: BidView) => bid.app ?? null;
  const priceOf = (bid: BidView) => appPrice(bid)?.pix ?? bid.price;
  const payment = request.payment && ["paga", "liberar", "liberada"].includes(request.payment.status) ? request.payment : null;
  const cheapest = request.bids.length ? Math.min(...request.bids.map(priceOf)) : 0;
  const best = request.bids.length ? [...request.bids].sort((a, b) => (b.pro.rating ?? 0) - (a.pro.rating ?? 0) || b.pro.jobsDone - a.pro.jobsDone)[0] : null;

  const choose = (bid: BidView) => {
    setAddress(request.address);
    setAddressTried(false);
    setChoosing(bid);
  };

  const confirmChoice = async (method?: PayMethod) => {
    if (!choosing) return;
    setAddressTried(true);
    if (addressProblem(address)) return;
    setBusy(true);
    if (cleanAddress(address) !== request.address) {
      const saved = await setRequestAddress(id, address, Boolean(request.receiver));
      if (!saved.ok) {
        setBusy(false);
        return void toast.error(saved.error);
      }
    }
    if (method) {
      const payment = await payFaxina(id, choosing.id, method);
      if (payment.ok && payment.url) return void window.location.assign(payment.url);
      if (!payment.ok) {
        setBusy(false);
        setChoosing(null);
        toast.error(payment.error);
        return void load();
      }
      // Desligada no banco: segue como hoje, Pix direto para a diarista.
    }
    if (feeDue > 0) {
      const payment = await payRequestFee(id, choosing.id);
      if (payment.ok && payment.url) return void window.location.assign(payment.url);
      setBusy(false);
      setChoosing(null);
      if (!payment.ok) toast.error(payment.error);
      return void load();
    }
    const result = await acceptBid(id, choosing.id);
    setBusy(false);
    setChoosing(null);
    if (!result.ok) {
      toast.error(result.error);
      void load();
      return;
    }
    toast.success(`Pronto! ${firstName(choosing.pro.fullName)} vai fazer sua faxina.`);
    void load();
  };

  const cancel = async () => {
    if (!window.confirm("Cancelar o pedido?")) return;
    const result = await cancelRequest(id);
    if (!result.ok) return toast.error(result.error);
    void load();
  };

  const outside = async () => {
    const note = window.prompt(`${pro} pediu dinheiro além do que você já pagou aqui? Conte quanto e como. Vamos segurar o pagamento dela e falar com você.`, "");
    if (note === null) return;
    setBusy(true);
    const result = await chargedOutside(id, note);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Avisado. Vamos conferir e falar com você.");
    void load();
  };

  // Desistir de uma faxina paga: mostra antes quanto volta. A conta que vale é a do servidor.
  const giveUp = async () => {
    if (!payment) return;
    const charge = cancelCharge(payment.price, new Date(`${request.date}T${request.start}:00-03:00`), new Date(), payment.paidAt ? new Date(payment.paidAt) : null, Boolean(request.arrivedAt));
    const back = payment.price - charge;
    const question = charge === 0 ? `Desistir da faxina? Devolvemos os ${formatMoney(payment.price)}.` : back > 0 ? `Desistir agora custa ${formatMoney(charge)}, porque falta menos de 24 horas. Devolvemos ${formatMoney(back)}. Desistir mesmo assim?` : `Faltam menos de 3 horas para a faxina. Pelas regras, o valor não volta. Desistir mesmo assim?`;
    if (!window.confirm(question)) return;
    setBusy(true);
    const result = await cancelPaid(id);
    setBusy(false);
    if (!result.ok) toast.error(result.error);
    else toast.success(result.refund > 0 ? `Faxina cancelada. Voltam ${formatMoney(result.refund)}.` : "Faxina cancelada.");
    void load();
  };

  const sendReview = async () => {
    setBusy(true);
    const ok = await submitReview(id, rating, tags, quote.trim() || (tags.length ? `${tags.join(", ")}.` : ""));
    setBusy(false);
    if (!ok) return toast.error("Não conseguimos enviar agora. Tente de novo.");
    void load();
  };

  const trackLink = requestToken ? `${publicOrigin()}/pedido/${request.id}?t=${requestToken}` : "";
  const answerBy = new Date(request.expiresAt);
  const answerByText = Number.isNaN(answerBy.getTime())
    ? ""
    : `${answerBy.toDateString() === now.toDateString() ? "hoje" : answerBy.toDateString() === new Date(now.getTime() + 864e5).toDateString() ? "amanhã" : answerBy.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric" })} às ${answerBy.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;

  const checking = !demo && (request.status === "aceito" ? request.contactState === "conferir" && upcomingOrToday : request.contactState === "parado");

  // O Lustrei escolhe por ela: a escolhida aparece sozinha até a hora de marcar.
  const auto = request.status === "aberto" ? (request.auto ?? null) : null;
  const picked = auto?.state === "escolhida" ? (request.bids.find((bid) => bid.id === auto.bidId) ?? null) : null;
  const waitingAuto = auto !== null && auto.state !== "sem_valor" && !picked;
  const canAuto = !demo && !auto && !request.directPro && !request.business && !feeDue && !checking;
  const pickText = (() => {
    if (!auto?.pickAt) return "";
    if (new Date(auto.pickAt).getTime() > Date.now()) return `até ${momentText(auto.pickAt).replace(/^hoje às/, "as").replace(/ às /, ", às ")}`;
    // De noite a escolha espera a manhã, menos para amanhã.
    return !soon && (now.getHours() >= 20 || now.getHours() < 8) ? "de manhã, a partir das 8:00" : "em poucos minutos";
  })();
  const confirmPicked = async (bid: BidView) => {
    if (appPrice(bid)) return choose(bid);
    setBusy(true);
    const result = await acceptBid(id, bid.id);
    setBusy(false);
    if (!result.ok) toast.error(result.error);
    else toast.success(`Pronto! ${firstName(bid.pro.fullName)} vai fazer sua faxina.`);
    void load();
  };

  // Avisos e atalhos. Enquanto o pedido está aberto, vêm depois da espera, que é o que interessa agora.
  const extras = (
    <>
        {!checking && (request.status === "aberto" || upcoming || request.jobStatus === "falta" || (request.status === "expirado" && (request.leftPro || request.pickDay))) ? <ContactCard key={request.phone} requestId={request.id} waiting={request.status === "aberto" && request.bids.length === 0} /> : null}
        {request.status === "aberto" && requestToken ? <NotifyCard who="cliente" watch={{ requestId: request.id, token: requestToken }} /> : null}
        {upcoming && requestToken ? (
          <NotifyCard
            who="cliente"
            watch={{ requestId: request.id, token: requestToken }}
            heading="Quer um lembrete na véspera?"
            message="O celular avisa um dia antes da faxina, para você confirmar que vai estar em casa."
          />
        ) : null}

        {(!hasAccount && !request.business) || (request.status === "aberto" && trackLink) ? (
          <section className="card-lar px-4 py-2" aria-label="Para achar este pedido depois">
            <h2 className="pt-2 text-[17px] font-extrabold">Para achar este pedido depois</h2>
            {request.status === "aberto" && trackLink ? (
              <a
                href={whatsappLink(request.phone, `Meu pedido no Lustrei (${request.service}, ${dayInfo(request.date).short}). Os preços aparecem aqui: ${trackLink}`)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-14 items-center gap-3 text-[17px] font-bold"
              >
                <MessageCircle className="size-6 shrink-0 text-success" aria-hidden="true" />
                <span className="flex-1">Guardar o link no meu WhatsApp</span>
                <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
              </a>
            ) : null}
            {!hasAccount && !request.business ? (
              <Link to="/minha-conta" className="flex min-h-14 items-center gap-3 border-t-2 border-mist text-[17px] font-bold first-of-type:border-0">
                <UserRound className="size-6 shrink-0 text-primary" aria-hidden="true" />
                <span className="flex-1">Criar minha conta com PIN</span>
                <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
              </Link>
            ) : null}
          </section>
        ) : null}
      {requestToken && !demo && !request.business ? <FreeWatchCard requestId={request.id} neighborhood={request.neighborhood} /> : null}
      <InstallCard who="cliente" />
    </>
  );

  return (
    <Shell demo={demo} working={working}>
      <div className="flex flex-1 flex-col gap-4 px-5 pb-8 pt-5" data-speech>
        {request.business && !inStoreApp ? (
          <Link to="/meu-negocio" className="-my-1 flex min-h-11 items-center gap-1 self-start text-[17px] font-extrabold text-primary">
            <ChevronLeft className="size-5" aria-hidden="true" /> Meu negócio
          </Link>
        ) : null}
        <div>
          {request.house ? <House key={settled ? "pronta" : "pedido"} house={request.house} shine={settled} className="mb-4 h-[min(44vw,230px)]" /> : null}
          <p className="text-[21px] font-bold leading-tight">
            {request.service}, {relativeDay(request.date).toLowerCase()}, às {hour(request.start)}
          </p>
          <p className="mt-0.5 text-[17px] leading-snug">
            {request.place ? `${request.place}, ` : request.receiver ? `Casa de ${request.receiver}, ` : ""}
            {request.neighborhood}. {request.house ? `${houseSummary(request.house)}. ` : request.size ? `Casa ${request.size.toLowerCase()}. ` : ""}
            {request.frequency}.{request.house && request.house.extras.length > 0 ? ` Também: ${extraLabels(request.house).join(", ").toLowerCase()}.` : ""}
          </p>
        </div>

        {paying ? (
          <p className="flex items-center gap-3 rounded-3xl bg-brand-pale p-4 text-[17px] font-extrabold text-brand-deep" role="status">
            <Loader2 className="size-6 shrink-0 animate-spin" aria-hidden="true" /> Confirmando o pagamento…
          </p>
        ) : request.payment && !payment ? (
          <p className="rounded-3xl bg-success-bg p-4 text-[16px] font-bold text-success-deep" role="status">
            {request.payment.refund > 0
              ? request.payment.status === "devolvida"
                ? `Devolvemos ${formatMoney(request.payment.refund)} para você. ${request.payment.method === "card" ? "No cartão, aparece em até duas faturas." : "No Pix, costuma cair no mesmo dia."}`
                : `Estamos devolvendo ${formatMoney(request.payment.refund)} para você.`
              : "Você desistiu perto da hora. Pelas regras, o valor fica pela diarista, que reservou o dia."}
            {request.payment.refund > 0 && request.payment.penalty > 0 ? ` Ficaram ${formatMoney(request.payment.penalty)} pela desistência perto da hora.` : ""}
          </p>
        ) : request.fee && !inStoreApp ? (
          <FeeNote fee={request.fee} open={request.status === "aberto"} />
        ) : request.waivedFee && !inStoreApp && request.status === "aberto" ? (
          <p className="rounded-3xl bg-sol-tint p-4 text-[16px] font-bold" role="status">
            Se você fechar esta faxina antes das outras, ela é sem taxa. Se já tiver fechado outra, a taxa do Lustrei é {formatBRLShort(request.waivedFee)}, só quando você escolher a diarista.
          </p>
        ) : null}
        {checking && request.contactState ? (
          <ContactCheckCard key={request.contactState} requestId={request.id} state={request.contactState} pro={pro} until={request.contactDeadline ?? ""} onDone={() => void load()} />
        ) : null}
        {request.status === "aceito" && upcomingOrToday && addressProblem(request.address) ? (
          <MissingAddressCard requestId={request.id} pro={pro} neighborhood={request.neighborhood} initial={request.address} receiver={request.receiver} onSaved={() => void load()} />
        ) : null}
        {request.status === "aceito" && upcomingOrToday ? (
          <LaterDetailsCard requestId={request.id} serviceId={request.serviceId} notes={request.notes} pro={pro} onSaved={() => void load()} />
        ) : null}
        {due && !paid && !noShow && !demo && request.date === today && !ended ? <ArrivalCard request={request} pro={pro} onDone={() => void load()} /> : null}
        {(request.status === "aberto" && request.date >= today) || (request.status === "aceito" && upcomingOrToday) ? request.business ? null : <ReceiverCard request={request} onSaved={() => void load()} /> : null}
        {request.status !== "aberto" ? extras : null}

        {request.status === "aberto" && credit > 0 ? (
          <p className="rounded-3xl bg-success-bg p-4 text-[16px] font-extrabold text-success-deep" role="status">
            Você tem {formatBRLShort(credit)} de desconto nesta faxina. Ele entra quando você fechar com a diarista.
          </p>
        ) : null}

        {request.status === "aberto" ? (
          <>
            {request.leftPro ? (
              otherDay ? (
                <NewDayCard
                  requestId={request.id}
                  start={request.start} phone={request.phone}
                  answers={request.bids.length}
                  onKeep={() => setOtherDay(false)}
                  onSaved={() => {
                    setOtherDay(false);
                    void load();
                  }}
                />
              ) : (
                <section className="flex flex-col gap-2 rounded-3xl bg-sol-tint p-4">
                  <h2 className="text-[19px] font-extrabold">{request.sameDay ? `Procurando outra diarista para hoje, às ${hour(request.start)}` : `${request.leftPro} não vai conseguir ir`}</h2>
                  <p className="text-[16px]">
                    Sentimos muito. {request.sameDay ? (request.bids.length > 0 ? "Já tem diarista que pode ir hoje. Escolha abaixo." : `Chamamos agora quem está livre. Se ninguém puder até ${answerByText.replace("hoje às ", "as ").replace(/^as 0?/, "as ")}, avisamos você.`) : request.bids.length > 0 ? "Seu pedido abriu de novo e já tem diarista disponível. Escolha abaixo." : "Seu pedido já está aberto de novo e estamos chamando outras diaristas."}
                  </p>
                  <button type="button" onClick={() => setOtherDay(true)} className="min-h-11 self-start text-[16px] font-extrabold text-primary underline underline-offset-4">
                    Prefiro outro dia
                  </button>
                </section>
              )
            ) : null}
            {request.directPro && request.directDeclined && request.bids.length === 0 ? (
              <section className="card-lar flex flex-col gap-3 p-5">
                <h1 className="font-display text-[26px] font-extrabold leading-tight">{directName} não pode nesse dia</h1>
                <p className="text-[17px]">Abra o pedido para as outras diaristas da região. Elas respondem com o preço e você escolhe.</p>
                <Button client variant="success" sending={busy} onClick={() => void openAll()}>
                  Pedir para outras diaristas
                </Button>
              </section>
            ) : request.directPro && request.bids.length === 0 ? (
              <>
                <Celebration title={`Pedido enviado para ${directName}`} text={`Só ${directName} recebeu. O preço dela aparece aqui, nesta tela, e você confirma.`}>
                  <StatusLine tone="wait">Esperando {directName}. Pode fechar a página: avisamos quando ela responder.</StatusLine>
                </Celebration>
                <div className="card-lar p-4">
                  <ProSummary pro={request.directPro} />
                </div>
                <div className="flex flex-col gap-2 rounded-3xl border-2 border-mist p-4">
                  <p className="text-[16px] font-bold text-stone">Ela está demorando ou não pode?</p>
                  <Button client variant="secondary" sending={busy} onClick={() => void openAll()}>
                    Pedir também para outras diaristas
                  </Button>
                </div>
              </>
            ) : auto && picked ? (
              <AutoPicked
                request={request}
                auto={auto}
                bid={picked}
                busy={busy}
                onConfirm={() => void confirmPicked(picked)}
                onDone={() => void load()}
                profile={
                  picked.pro.slug ? (
                    <Link to="/$slug" params={{ slug: picked.pro.slug }} className="flex min-h-12 items-center justify-center rounded-[18px] border-2 border-mist px-4 text-[16px] font-extrabold text-primary">
                      Ver o perfil dela
                    </Link>
                  ) : null
                }
              />
            ) : auto && waitingAuto ? (
              <>
                <Celebration
                  title="O Lustrei vai escolher para você"
                  text="Não precisa fazer nada. Avisamos você quando escolhermos a diarista."
                >
                  <StatusLine tone="wait">
                    {request.bids.length > 0
                      ? `${request.bids.length === 1 ? "Já chegou 1 preço" : `Já chegaram ${request.bids.length} preços`}. Escolhemos ${pickText}.`
                      : `Esperando as diaristas responderem${answerByText ? `. Elas podem responder até ${answerByText}` : ""}.`}
                  </StatusLine>
                </Celebration>
                <AutoTerms request={request} auto={auto} onDone={() => void load()} />
                <WaitSteps auto />
              </>
            ) : request.bids.length === 0 ? (
              <>
                <Celebration title="Os preços estão chegando" text="Eles aparecem aqui, com a nota de cada diarista.">
                  <StatusLine tone="wait">Esperando as diaristas responderem{answerByText ? `. Elas podem responder até ${answerByText}` : ""}.</StatusLine>
                </Celebration>
                <WaitSteps />
                {request.house ? <SuppliesNote /> : null}
                {canAuto ? <AutoOffer request={request} onDone={() => void load()} /> : null}
              </>
            ) : (
              <section className="flex flex-col gap-3" aria-labelledby="diaristas-title">
                {auto ? <AutoTerms request={request} auto={auto} onDone={() => void load()} /> : null}
                <div>
                  <h1 id="diaristas-title" className="font-display text-[clamp(30px,8.6vw,42px)] font-bold leading-[1.02] tracking-[-0.03em]">
                    {request.bids.length === 1 ? "1 preço chegou" : `${request.bids.length} preços chegaram`}
                  </h1>
                  <p className="mt-2 text-[19px] font-medium leading-snug">Escolha quem vai, em até {timeLeft(request.expiresAt)}.{request.bids.some((bid) => bid.app) ? " Você paga aqui, e a diarista só recebe depois da faxina." : ""}</p>
                </div>
                <div className="border-t-2 border-foreground/25">
                  {request.bids.map((bid) => {
                    const notes = [
                      priceOf(bid) === cheapest && request.bids.length > 1 ? "Menor preço" : "",
                      best && bid.id === best.id && (bid.pro.rating ?? 0) > 0 ? "Mais bem avaliada" : "",
                      bid.pro.neighborhoods.some((item) => item.toLowerCase() === request.neighborhood.toLowerCase()) ? "Atende seu bairro" : "",
                    ].filter(Boolean);
                    return (
                      <article key={bid.id} className="bubble-in flex flex-col gap-3 border-b-2 border-foreground/25 py-5">
                        <div className="flex items-start justify-between gap-2">
                          <ProSummary pro={bid.pro} />
                          <span className="shrink-0 whitespace-nowrap font-display text-[32px] font-bold leading-none tracking-[-0.03em]">{formatBRLShort(priceOf(bid))}</span>
                        </div>
                        {notes.length > 0 ? <p className="text-[16px] font-bold">{notes.join(" · ")}</p> : null}
                        <p className="text-[16px] leading-snug">{appPrice(bid) ? `Valor final no Pix. No cartão, ${formatMoney(appPrice(bid)!.card)}.` : "Pague direto a ela, no Pix, depois da faxina."}</p>
                        {bid.message ? <p className="rounded-2xl bg-card p-3 text-[17px] leading-snug">“{bid.message}”</p> : null}
                        {bid.pro.lastReview ? <p className="text-[16px] leading-snug">Uma cliente disse: “{bid.pro.lastReview}”</p> : null}
                        <div className="flex gap-2">
                          <Button client className="min-h-14 flex-1 text-[19px]" onClick={() => choose(bid)}>
                            Escolher {firstName(bid.pro.fullName)}
                          </Button>
                          {bid.pro.slug ? (
                            <Link to="/$slug" params={{ slug: bid.pro.slug }} className="flex min-h-14 items-center rounded-[18px] border-2 border-foreground/80 px-4 text-[17px] font-bold">
                              Perfil
                            </Link>
                          ) : null}
                        </div>
                        {bid.pro.slug ? <FlagButton target={{ from: "cliente", requestId: request.id, slug: bid.pro.slug }} name={firstName(bid.pro.fullName)} onBlocked={blocked} className="-my-2" /> : null}
                      </article>
                    );
                  })}
                </div>
                <StatusLine tone="wait">Outras diaristas ainda podem aparecer.</StatusLine>
                {request.house ? <SuppliesNote /> : null}
                {canAuto ? <AutoOffer request={request} onDone={() => void load()} /> : null}
              </section>
            )}
            {extras}
            {request.notes ? (
              <details className="card-lar p-4">
                <summary className="min-h-8 cursor-pointer text-[17px] font-extrabold text-primary">Ver o que eu contei no pedido</summary>
                <div className="mt-3">
                  <RequestNotes notes={request.notes} title="As diaristas leem isto" />
                </div>
              </details>
            ) : null}
            <Button client variant="ghost" icon={<X className="size-5" aria-hidden="true" />} onClick={() => void cancel()}>
              Cancelar pedido
            </Button>
          </>
        ) : request.contactState === "parado" ? null : request.status === "expirado" && request.pickDay && !request.leftPro ? (
          <NewDayCard requestId={request.id} start={request.start} phone={request.phone} onSaved={() => void load()} />
        ) : request.status === "expirado" && request.leftPro ? (
          <>
            <Celebration title={request.sameDay ? "Não conseguimos outra para hoje" : "Ainda não achamos outra diarista"} text={`Sentimos muito. ${request.leftPro} não pôde ir e nenhuma outra foi escolhida a tempo. Com outro dia fica mais fácil.`} />
            <NewDayCard requestId={request.id} start={request.start} phone={request.phone} onSaved={() => void load()} />
          </>
        ) : request.status === "expirado" ? (
          <Celebration title="O prazo do pedido acabou" text="Nenhuma diarista foi escolhida a tempo. Peça de novo. Com um ou dois dias de antecedência fica mais fácil.">
            <Button client className="min-h-14 text-[18px]" onClick={newRequest}>
              Pedir de novo
            </Button>
          </Celebration>
        ) : request.status === "cancelado" ? (
          <Celebration title={request.payment ? "Faxina cancelada" : "Pedido cancelado"} text="Quando precisar, é só pedir de novo.">
            <Button client className="min-h-14 text-[18px]" onClick={newRequest}>
              Solicitar faxina
            </Button>
          </Celebration>
        ) : request.jobStatus === "falta" ? (
          demo ? (
            <Celebration title={`${pro} não vai conseguir ir`} text="Peça de novo para ver outras diaristas disponíveis.">
              <Button client className="min-h-14 text-[18px]" onClick={newRequest}>
                Pedir de novo
              </Button>
            </Celebration>
          ) : (
            <>
              <Celebration
                title={`${pro} não vai conseguir ir`}
                text={`Sentimos muito. ${request.colleague ? `Ela indicou a ${request.colleague}: combine pelo WhatsApp ou escolha` : request.todayAt ? "Tente outra para hoje ou escolha" : "Escolha"} outro dia e chamamos outras diaristas.`}
              />
              {request.todayAt ? (
                <section className="card-lar flex flex-col gap-3 p-5" aria-label="Chamar outra para hoje">
                  <CallTodayButton requestId={request.id} at={request.todayAt} pro={pro} gone onDone={() => void load()} />
                </section>
              ) : null}
              <NewDayCard requestId={request.id} start={request.start} phone={request.phone} onSaved={() => void load()} />
            </>
          )
        ) : request.jobStatus === "cancelada" ? (
          <Celebration title="Faxina cancelada" text="Peça de novo para ver outras diaristas disponíveis.">
            <Button client className="min-h-14 text-[18px]" onClick={newRequest}>
              Pedir de novo
            </Button>
          </Celebration>
        ) : paid || (payment && request.clientReport === "feita") ? (
          <Celebration title="Faxina feita e paga!" text={`Obrigado por chamar ${pro}.`} />
        ) : due && noShow ? (
          <>
          <Celebration title="Sentimos muito" text={`Você contou que ${pro} não veio. A equipe do Lustrei vai olhar o que aconteceu. ${demo ? "Peça de novo para ver outras diaristas." : "Escolha outro dia e chamamos outras diaristas, sem preencher de novo."}`}>
            {demo ? (
              <Button client className="min-h-14 text-[18px]" onClick={newRequest}>
                Pedir de novo
              </Button>
            ) : null}
            {SUPPORT_WHATSAPP ? (
              <Button client variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(SUPPORT_WHATSAPP, `Oi! A diarista ${pro} não veio fazer a minha faxina de ${when.toLowerCase()}.`))}>
                Falar com o suporte
              </Button>
            ) : null}
          </Celebration>
          {demo ? null : <NewDayCard requestId={request.id} start={request.start} phone={request.phone} onSaved={() => void load()} />}
          </>
        ) : due ? (
          <>
            {ended && !request.clientReport ? (
              <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="aconteceu">
                <h2 id="aconteceu" className="font-display text-[24px] font-extrabold">A faxina com {pro} aconteceu?</h2>
                <div className="grid grid-cols-2 gap-3">
                  <Button client variant="success" disabled={busy} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void answer("feita")}>
                    Sim, foi feita
                  </Button>
                  <Button client variant="secondary" className="px-3 text-[17px] leading-tight" disabled={busy} onClick={() => void answer("nao_veio")}>
                    {pro} não veio
                  </Button>
                </div>
              </section>
            ) : null}
            <div>
              <h1 className="font-display text-[clamp(30px,8.6vw,42px)] font-bold leading-[1.02] tracking-[-0.03em]">
                {payment ? "Já está pago. Não pague nada a mais" : null}
                {payment ? null : !demo && !ended && !request.arrivedAt ? "Depois da faxina, pague" : "Pague"}{payment ? null : ` ${formatBRLShort(toPay)} para ${pro} por Pix`}
              </h1>
              {discount > 0 ? <p className="mt-1 text-[16px] font-bold text-success-deep">A faxina é {formatBRLShort(request.value ?? 0)}. Você tem {formatBRLShort(discount)} de desconto, e o Lustrei completa para {pro}.</p> : null}
            </div>
            {payment ? <p className="text-[17px] leading-snug">Você pagou {formatMoney(payment.price)} no app. {pro} recebe do Lustrei depois da faxina. Se ela não vier, avise aqui e devolvemos tudo.</p> : null}
            {!payment && request.pixKey && promo !== undefined ? (
              <PixPaymentCard pixKey={request.pixKey} pixKeyType={request.pixKeyType} amount={toPay} name={request.proName} city={request.pixCity} client caption={`Pix direto para ${pro}. O Lustrei não desconta nada.`} demo={demo} />
            ) : null}
          </>
        ) : (
          <>
            <Celebration title={request.serviceId === TURN_ID ? `${pro} vai fazer a limpeza!` : `${pro} vai fazer sua faxina!`} text={`${dayInfo(request.date).long}, ${request.serviceId === TURN_ID ? `chega às ${hour(request.start)}. Pronto até ${hour(request.end)}` : `das ${hour(request.start)} às ${hour(request.end)}`}. ${payment ? `Já está pago: ${formatMoney(payment.price)}` : `${formatBRLShort(toPay)} no Pix, depois da faxina`}${discount > 0 ? `, já com ${formatBRLShort(discount)} de desconto` : ""}.`}>
              {soon ? (
                <StatusLine tone="ok">{request.proConfirmed ? `${pro} confirmou que vai.` : `${pro} confirma na véspera.`}</StatusLine>
              ) : (
                <StatusLine tone="ok">Combinado. Na véspera, você e {pro} confirmam por aqui.</StatusLine>
              )}
            </Celebration>
            {soon ? (
              request.clientConfirmed ? (
                <p className="flex items-center gap-2 rounded-3xl bg-success-bg p-4 text-[17px] font-extrabold text-success-deep">
                  <Check className="size-6 shrink-0" aria-hidden="true" /> {request.receiver ? `Você confirmou: ${request.receiver} vai estar em casa.` : request.business ? "Você confirmou: está tudo certo para a diarista entrar." : "Você confirmou que vai estar em casa."}
                </p>
              ) : (
                <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="em-casa">
                  <h2 id="em-casa" className="font-display text-[22px] font-extrabold leading-tight">
                    {request.business ? "Tudo certo para" : `${request.receiver || "Você"} vai estar em casa`} {relativeDay(request.date).toLowerCase()}, às {hour(request.start)}?
                  </h2>
                  <p className="text-[16px] text-stone">{request.receiver ? `Combine com ${request.receiver} e confirme` : "Confirme"} {request.business ? `que ${pro} vai conseguir entrar` : `para ${pro} saber que pode ir`}. Se não puder, fale com ela no WhatsApp para remarcar.</p>
                  <Button client variant="success" sending={busy} icon={<Home className="size-5" aria-hidden="true" />} onClick={() => void confirmHome()}>
                    {request.business ? "Sim, está tudo certo" : request.receiver ? "Sim, vai estar em casa" : "Sim, vou estar em casa"}
                  </Button>
                </section>
              )
            ) : null}
            {request.passedBy ? (
              <p className="rounded-3xl bg-brand-pale p-4 text-[16px] font-bold text-brand-deep">
                {request.passedBy} não ia conseguir ir e passou sua faxina para {pro}, uma amiga de confiança. O dia, o horário e o valor continuam os mesmos.
              </p>
            ) : null}
            {request.pro ? (
              <div className="card-lar p-4">
                <ProSummary pro={request.pro} />
              </div>
            ) : null}
          </>
        )}

        {!demo && request.status === "aceito" && request.jobStatus !== "falta" && request.jobStatus !== "cancelada" && !noShow ? (
          <ClientHomeCard requestId={request.id} house={request.house ?? null} pro={pro} open={upcomingOrToday && !ended} />
        ) : null}

        {canReview ? (
          <div className="card-lar flex flex-col items-center gap-3 p-5 text-center">
            <h2 className="font-display text-[24px] font-bold">Como foi a faxina?</h2>
            <Stars value={rating} onChange={setRating} client />
            {rating > 0 ? (
              <div className="bubble-in flex w-full flex-col gap-3">
                <div className="flex flex-wrap justify-center gap-2">
                  {REVIEW_TAGS.map((tag) => {
                    const on = tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setTags((current) => (on ? current.filter((item) => item !== tag) : [...current, tag]))}
                        className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold transition active:scale-[0.95]", on ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card")}
                      >
                        {on ? "✓ " : ""}
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <input className={cn(inputClass, "min-h-12 text-[16px]")} value={quote} onChange={(event) => setQuote(event.target.value)} maxLength={300} placeholder="Quer deixar um comentário? (opcional)" aria-label="Comentário" />
                <Button client variant="success" sending={busy} onClick={() => void sendReview()}>
                  Mandar avaliação
                </Button>
              </div>
            ) : null}
          </div>
        ) : request.reviewed ? (
          <div className="bubble-in flex items-center justify-center gap-2 rounded-2xl bg-success-bg p-4 text-[17px] font-extrabold text-success-deep">
            <Heart className="size-6 fill-goiaba text-goiaba" aria-hidden="true" /> Obrigado pela avaliação!
          </div>
        ) : null}

        {!demo && request.status === "aceito" && !noShow ? <FixedCard requestId={request.id} refreshKey={`${request.jobStatus}|${request.clientReport}|${request.arrivedAt}`} /> : null}

        {(paid || request.clientReport === "feita") && request.pro?.slug && !request.business ? (
          <Link to="/pedir" search={{ diarista: request.pro.slug, ...(request.receiver ? { para: "outra" as const } : {}) }} className="block">
            <Button client variant={demo ? "success" : "secondary"} icon={<Heart className="size-5" aria-hidden="true" />}>
              Pedir de novo com {pro}
            </Button>
          </Link>
        ) : null}
        {(paid || request.clientReport === "feita") && !request.business && !noShow ? <InviteFriendCard requestId={request.id} name={request.name} promo={promo} /> : null}
        {(paid || request.clientReport === "feita") && !request.business ? <InviteProCard name={request.name} neighborhood={request.neighborhood} city={request.city} /> : null}

        {request.status === "aceito" && request.proPhone && request.jobStatus !== "cancelada" ? (
          <Button client variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(request.proPhone, `Oi ${pro}! Aqui é ${firstName(request.name)}, sobre a faxina de ${when.toLowerCase()}.`))}>
            Falar com {pro} no WhatsApp
          </Button>
        ) : null}
        {request.status === "aceito" && request.jobStatus !== "falta" && request.jobStatus !== "cancelada" ? (
          <Button client variant={paid ? "primary" : "ghost"} onClick={newRequest}>
            Solicitar outra faxina
          </Button>
        ) : null}
        {payment && request.date <= today && !noShow ? (
          payment.held ? (
            <p className="rounded-3xl bg-sol-tint p-4 text-[16px] font-bold" role="status">
              Recebemos o seu aviso. O pagamento de {pro} está parado, e a equipe do Lustrei vai falar com você.
            </p>
          ) : (
            <section className="card-lar flex flex-col gap-2 p-4">
              <p className="text-[17px] font-bold">Pediram mais dinheiro? Não pague.</p>
              <p className="text-[16px]">O valor que você pagou é o final. Se {pro} cobrar qualquer coisa, avise a gente.</p>
              <button type="button" disabled={busy} onClick={() => void outside()} className="min-h-11 self-start text-[17px] font-extrabold text-primary underline underline-offset-4">
                Ela me cobrou por fora
              </button>
            </section>
          )
        ) : null}
        {payment && upcomingOrToday && !request.arrivedAt && !request.clientReport ? (
          <Button client variant="ghost" icon={<X className="size-5" aria-hidden="true" />} onClick={() => void giveUp()}>
            Desistir da faxina
          </Button>
        ) : null}
        {request.status === "aceito" && request.pro?.slug ? (
          <FlagButton
            target={{ from: "cliente", requestId: request.id, slug: request.pro.slug }}
            name={pro}
            jobStays={!paid && request.jobStatus !== "falta" && request.jobStatus !== "cancelada"}
            onBlocked={blocked}
          />
        ) : null}
        <BlockedList requestId={request.id} version={blocks} onChange={() => void load()} />
      </div>

      <Sheet open={choosing !== null} title={choosing ? `Escolher ${firstName(choosing.pro.fullName)}?` : ""} onClose={() => setChoosing(null)}>
        {choosing ? (
          <div className="flex flex-col gap-4">
            <ProSummary pro={choosing.pro} />
            <p className="text-[17px]">
              {dayInfo(request.date).long}, às {hour(request.start)}
              {appPrice(choosing) ? (
                <>. {feeDue > 0 ? "Depois da taxa, você paga a faxina aqui mesmo:" : "Você paga agora:"} <strong>{formatMoney(appPrice(choosing)!.pix)}</strong> no Pix ou <strong>{formatMoney(appPrice(choosing)!.card)}</strong> no cartão. É o valor final. {firstName(choosing.pro.fullName)} só recebe depois da faxina.</>
              ) : (
                <>, por <strong>{formatBRLShort(choosing.price)}</strong> no Pix, direto para ela, depois da faxina.</>
              )}
              {!appPrice(choosing) && credit > 0 && credit < choosing.price ? ` Com o seu desconto, você paga ${formatBRLShort(choosing.price - credit)}.` : ""}
            </p>
            <AddressField value={address} onChange={setAddress} neighborhood={request.neighborhood} error={addressTried ? addressProblem(address) || undefined : undefined} />
            <p className="text-[15px] font-bold text-stone">Seu telefone e endereço vão só para ela.</p>
            {appPrice(choosing) ? <CancelRulesBox /> : null}
            {feeDue > 0 && inStoreApp ? (
              <p className="rounded-2xl bg-sol-tint p-4 text-[16px] font-bold">Neste aplicativo não dá para escolher a diarista de um pedido de empresa.</p>
            ) : feeDue > 0 ? (
              <p className="rounded-2xl bg-sol-tint p-4 text-[16px] font-bold">
                <strong className="font-extrabold">Taxa do Lustrei: {formatBRLShort(feeDue)}, uma vez só.</strong> Pague agora por Pix ou cartão para fechar com {firstName(choosing.pro.fullName)}. Se a faxina não acontecer, devolvemos.
              </p>
            ) : null}
            {appPrice(choosing) && feeDue === 0 ? (
              <PayButtons price={appPrice(choosing)!} busy={busy} onPay={(method) => void confirmChoice(method)} />
            ) : feeDue > 0 && inStoreApp ? null : (
              <Button client variant="success" sending={busy} onClick={() => void confirmChoice()}>
                {feeDue > 0 ? `Pagar ${formatBRLShort(feeDue)} e escolher` : `Sim, quero ${firstName(choosing.pro.fullName)}`}
              </Button>
            )}
            <p className="text-center text-[13px] text-stone">
              Ao escolher, você aceita os <Link to="/termos" className="underline">termos</Link> e a <Link to="/privacidade" className="underline">privacidade</Link>.
            </p>
          </div>
        ) : null}
      </Sheet>
    </Shell>
  );
}

/** Em que pé está a taxa do pedido, em uma frase. */
function FeeNote({ fee, open }: { fee: RequestFee; open: boolean }) {
  const value = formatBRLShort(fee.amount);
  const text =
    fee.status === "pendente"
      ? open
        ? `Taxa do Lustrei: ${value}, só quando você escolher a diarista.`
        : ""
      : fee.status === "paga"
        ? open
          ? `Os ${value} já estão pagos. Agora é só escolher a diarista. Se ninguém fizer a faxina, devolvemos.`
          : ""
        : fee.status === "devolver"
          ? `Estamos devolvendo os ${value} para você.`
          : `Devolvemos os ${value} para você.`;
  if (!text) return null;
  return (
    <p className={cn("rounded-3xl p-4 text-[16px] font-bold", fee.status === "pendente" ? "bg-sol-tint" : "bg-success-bg text-success-deep")} role="status">
      {text}
    </p>
  );
}

function WaitSteps({ auto = false }: { auto?: boolean }) {
  const steps = [
    { title: "Pedido enviado", text: "As diaristas da região já podem ver.", state: "ok" },
    { title: "Preços chegando", text: "Pode fechar esta tela. O pedido fica guardado, e avisamos no seu e-mail.", state: "now" },
    auto
      ? { title: "O Lustrei escolhe quem vai", text: "Mandamos o nome e o preço dela, e você ainda pode trocar.", state: "next" }
      : { title: "Você escolhe quem vai", text: "Depois é só combinar com ela pelo WhatsApp.", state: "next" },
  ] as const;
  return (
    <ol aria-label="O que acontece agora">
      {steps.map((item) => (
        <li key={item.title} className={cn("flex items-start gap-3 border-t-2 border-foreground/25 py-3.5", item.state === "next" && "opacity-75")} aria-current={item.state === "now" ? "step" : undefined}>
          <span className="flex size-7 shrink-0 items-center justify-center" aria-hidden="true">
            {item.state === "ok" ? <Check className="size-6" strokeWidth={3} /> : <span className={cn("size-3.5 rounded-full", item.state === "now" ? "soft-pulse bg-sol" : "border-2 border-foreground")} />}
          </span>
          <span>
            <span className="block text-[20px] font-bold leading-tight">{item.title}</span>
            <span className="block text-[17px] leading-snug">{item.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Faxina paga pelo app: Pix ou cartão, com o preço de cada um. */
function PayButtons({ price, busy, onPay }: { price: AppPrice; busy: boolean; onPay: (method: PayMethod) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {price.demand > 0 ? <p className="text-[15px] font-bold text-stone">Preço com {price.demand}% a mais pela procura neste dia. Metade fica com a diarista.</p> : null}
      <Button client variant="success" sending={busy} onClick={() => onPay("pix")}>
        Pagar {formatMoney(price.pix)} no Pix
      </Button>
      <Button client variant="ghost" disabled={busy} onClick={() => onPay("card")}>
        Pagar {formatMoney(price.card)} no cartão
      </Button>
      <p className="text-center text-[14px] text-stone">A diarista só recebe depois da faxina. Se ela faltar, devolvemos tudo.</p>
    </div>
  );
}
