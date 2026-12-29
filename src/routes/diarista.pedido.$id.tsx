import { feePercentText, formatMoney, proReceives } from "@/lib/rules";
import { inStoreApp } from "@/lib/storeApp";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Heart, ClipboardList, Clock3, HeartHandshake, Home, Lock, MapPin, Repeat2, Sparkles, ThumbsDown, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FlagButton } from "@/components/lar/FlagPerson";
import { ClientRepCard } from "@/components/lar/ClientRep";
import { PickFriendSheet } from "@/components/lar/Friends";
import { HouseSummary } from "@/components/lar/HouseDetails";
import { ExpectedWork, RequestNotes } from "@/components/lar/RequestDetails";
import { PriceStepper } from "@/components/lar/PriceStepper";
import { Badge, Button, IconChip, inputClass } from "@/components/lar/ui";
import { dayInfo, formatBRLShort, PLAN_PRICE, hour, normalizeServices, relativeDay, TURN_ID } from "@/lib/model";
import { bidLabel, closesIn, setDeclined } from "@/lib/feedLabels";
import { declineDirect } from "@/lib/market";
import { useDeclined } from "@/lib/useDeclined";
import { shareRequest, type Friend } from "@/lib/friends";
import { useFriends } from "@/lib/useFriends";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/pedido/$id")({ component: PedidoLance });

function PedidoLance() {
  useTitle("Pedido · Lustrei");
  const { id } = Route.useParams();
  const { data, feed, plan, placeBid, withdrawBid, refresh } = useStore();
  const navigate = useNavigate();
  const item = feed.find((entry) => entry.id === id);
  const profile = data.profile!;
  const usual = normalizeServices(profile.services, profile.dailyRate).find((service) => service.id === item?.serviceId)?.price;
  const [price, setPrice] = useState(() => item?.mine?.price ?? Math.max(usual ?? 0, item?.minPrice ?? 0));
  const [message, setMessage] = useState(item?.mine?.message ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"lance" | "retirar" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const { friends } = useFriends();
  const declined = useDeclined();

  // O feed chega depois da tela abrir: preenche o preço quando ele aparece.
  const loadedId = item?.id;
  useEffect(() => {
    if (!item) return;
    setPrice(item.mine?.price ?? Math.max(usual ?? 0, item.minPrice));
    setMessage(item.mine?.message ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedId]);

  if (!item) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Pedido encerrado</h1>
        <p className="text-[18px] text-stone">Outra diarista pode ter sido escolhida ou a cliente cancelou.</p>
        <Link to="/diarista/pedidos" className="font-extrabold text-primary underline">
          Ver outros pedidos
        </Link>
      </div>
    );
  }

  const turn = item.serviceId === TURN_ID;
  const label = bidLabel(item);
  const open = item.status === "aberto";
  const active = item.mine?.status === "ativo";
  const won = item.mine?.status === "aceito";
  const job = won ? data.jobs.find((entry) => entry.requestId === item.id) : undefined;
  const showForm = open && plan.active && (!active || editing);

  const send = async () => {
    setBusy("lance");
    setError(null);
    const problem = await placeBid(item.id, price, message.trim());
    setBusy(null);
    if (problem) {
      setError(problem);
      return;
    }
    setEditing(false);
    toast.success(active ? "Preço alterado" : "Resposta enviada", { description: `${item.clientName} vê seu preço e suas avaliações.` });
  };

  const share = async (friend: Friend) => {
    const result = await shareRequest(item.id, friend);
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    setSharing(false);
    setDeclined(item.id, true);
    toast.success(`Pedido indicado para ${friend.name.split(" ")[0]}`, { description: "Ela vê o pedido em destaque e manda o preço dela." });
    navigate({ to: "/diarista/pedidos" });
    return true;
  };

  const cantGo = async () => {
    if (!window.confirm(`Avisar ${item.clientName} que você não pode nesse dia? Ela poderá pedir para outras diaristas.`)) return;
    const result = await declineDirect(item.id);
    if (!result.ok) return void toast.error(result.error);
    setDeclined(item.id, true);
    toast(`Avisamos ${item.clientName}.`);
    navigate({ to: "/diarista/pedidos" });
  };

  const refuse = () => {
    setDeclined(item.id, true);
    toast("Você recusou esta faxina", {
      description: "Ela saiu da sua lista.",
      action: { label: "Desfazer", onClick: () => setDeclined(item.id, false) },
    });
    navigate({ to: "/diarista/pedidos" });
  };

  const withdraw = async () => {
    setBusy("retirar");
    await withdrawBid(item.id);
    setBusy(null);
    setEditing(false);
    toast("Você desistiu desta faxina");
  };

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-manga to-manga-tint px-5 pb-16 pt-28">
        <Badge tone={label.tone}>{label.text}</Badge>
        {item.direct ? (
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-card/80 px-3 py-1 text-[15px] font-extrabold text-brand-deep">
            <Heart className="size-4 fill-goiaba text-goiaba" aria-hidden="true" /> {item.clientName} pediu direto para você
          </p>
        ) : null}
        {item.sharedBy ? (
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-card/80 px-3 py-1 text-[15px] font-extrabold text-brand-deep">
            <HeartHandshake className="size-4" aria-hidden="true" /> {item.sharedBy} indicou você
          </p>
        ) : null}
        <h1 className="mt-3 max-w-[300px] font-display text-[36px] font-extrabold leading-tight">
          {relativeDay(item.date)}, {hour(item.start)}
        </h1>
        <p className="mt-2 text-[18px] font-bold text-warm-text">
          {dayInfo(item.date).long}
          {open ? ` · ${closesIn(item.expiresAt)}` : ""}
        </p>
        <Home className="absolute -right-4 bottom-4 size-32 text-card/70" strokeWidth={1.5} aria-hidden="true" />
      </section>
      <div className="relative -mt-8 flex flex-col gap-4 px-5">
        <section className="card-lar flex flex-col gap-4 p-5">
          <h2 className="text-[22px] font-extrabold">Pedido de {item.clientName}</h2>
          <IconChip icon={Sparkles} label={`${item.service} · ${item.hours} horas`} tone="green" />
          <IconChip icon={MapPin} label={[item.neighborhood, item.city].filter(Boolean).join(" · ") + (item.inMyArea ? " (seu bairro)" : "")} tone="manga" />
          {item.house || !item.size ? null : <IconChip icon={Home} label={`Casa ${item.size.toLowerCase()} · ${item.rooms} cômodos`} />}
          <IconChip icon={Clock3} label={turn ? `Chegar às ${hour(item.start)}. Pronto até ${hour(item.end)}` : `${hour(item.start)} até ${hour(item.end)}`} tone="sol" />
          <IconChip icon={Repeat2} label={item.frequency} tone="green" />
          <RequestNotes notes={item.notes} />
          <ExpectedWork serviceId={item.serviceId} />
          {item.house ? (
            <div className="border-t-2 border-mist pt-4">
              <h3 className="mb-3 flex items-center gap-2 text-[19px] font-extrabold">
                <Home className="size-5 text-primary" aria-hidden="true" /> A casa
              </h3>
              <HouseSummary house={item.house} />
            </div>
          ) : null}
          <p className="flex items-start gap-2 rounded-2xl bg-foam p-3 text-[15px] font-bold text-stone">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> O telefone e o endereço aparecem quando a cliente escolher você.
          </p>
        </section>
        <ClientRepCard name={item.clientName} rep={item.client} />

        {won ? (
          <>
            <div className="screen-enter rounded-3xl bg-success-bg p-5 text-[18px] font-bold text-success-deep">
              {item.clientName} escolheu você por {formatBRLShort(item.mine!.price)}. Já está na sua agenda.
            </div>
            {job ? (
              <Button icon={<CalendarDays className="size-5" aria-hidden="true" />} onClick={() => navigate({ to: "/diarista/faxina/$id", params: { id: job.id } })}>
                Ver a faxina
              </Button>
            ) : null}
          </>
        ) : item.mine?.status === "perdeu" ? (
          <div className="rounded-3xl bg-warning-bg p-5 text-[18px] font-bold text-warning">
            {item.clientName} escolheu outra diarista desta vez. Seu preço era {formatBRLShort(item.mine.price)}.
          </div>
        ) : !open ? (
          <div className="rounded-3xl bg-warning-bg p-5 text-[18px] font-bold text-warning">Este pedido foi encerrado.</div>
        ) : !plan.active ? (
          <Link to="/diarista/plano" className="rounded-3xl bg-error-bg p-5 text-[18px] font-bold text-error-deep">
            {inStoreApp ? "Seu plano está pausado. Por isso não dá para responder agora." : "Seu plano está pausado. Para responder, pague o plano. Toque aqui."}
          </Link>
        ) : null}

        {active && !editing ? (
          <section className="card-lar flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between">
              <span className="text-[18px] font-extrabold">Seu preço</span>
              <span className="font-display text-[32px] font-extrabold text-success">{formatBRLShort(item.mine!.price)}</span>
            </div>
            {item.mine!.message ? <p className="text-[16px] text-stone">“{item.mine!.message}”</p> : null}
            <p className="text-[16px] text-stone">Agora é com {item.clientName}. Avisamos quando ela escolher.</p>
            <Button variant="secondary" icon={<ClipboardList className="size-5" aria-hidden="true" />} onClick={() => setEditing(true)}>
              Mudar meu preço
            </Button>
            <Button variant="ghost" className="text-error" sending={busy === "retirar"} icon={<Undo2 className="size-5" aria-hidden="true" />} onClick={() => void withdraw()}>
              Desistir desta faxina
            </Button>
          </section>
        ) : null}

        {showForm ? (
          <section className="card-lar flex flex-col gap-4 p-5">
            <h2 className="text-[22px] font-extrabold">{active ? "Mudar meu preço" : "Aceita? Quanto você cobra?"}</h2>
            {item.offDay ? (
              <p className="rounded-2xl bg-warning-bg p-3 text-[16px] font-bold text-warning">Este dia não está livre na sua agenda. Só mande o preço se você puder ir.</p>
            ) : null}
            {turn ? (
              <p className="rounded-2xl bg-sol-tint p-3 text-[17px] font-bold">
                Entra outro hóspede no mesmo dia ou logo depois. Só mande o preço se você consegue deixar tudo pronto até <strong className="font-extrabold">{hour(item.end)}</strong>.
              </p>
            ) : null}
            <PriceStepper value={price} min={item.minPrice} label="Seu preço" onChange={setPrice} />
            <p className="rounded-2xl bg-mint p-3 text-[16px] font-bold text-primary">
              Você recebe <strong className="font-extrabold">{formatMoney(proReceives(price))}</strong>. A cliente paga pelo app e o Lustrei fica com {feePercentText}. O dinheiro cai na sua conta depois da faxina.
            </p>
            <label className="flex flex-col gap-2 text-[17px] font-bold">
              Recado para {item.clientName} (opcional)
              <input
                className={inputClass}
                value={message}
                maxLength={200}
                placeholder="Ex.: Levo meus produtos."
                onChange={(event) => setMessage(event.target.value)}
              />
            </label>
            <p className="text-[15px] text-stone">
              {item.direct
                ? `Só você recebeu este pedido. ${item.clientName} vê seu preço e confirma.`
                : "Antes de dar o preço, veja o tamanho da casa e o que ela pediu a mais. A cliente vê o seu preço e o seu perfil."}
            </p>
            {profile.launch && !active ? (
              <p className="rounded-2xl bg-brand-pale p-3 text-[15px] font-bold text-brand-deep">
                Seus {profile.launch.founderDays} dias grátis começam quando você enviar este primeiro preço. {inStoreApp ? "Depois deles, é preciso ter um plano para responder pedidos." : `Depois deles, o plano custa ${formatBRLShort(PLAN_PRICE)} por mês, só se você quiser continuar.`}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="rounded-2xl bg-error-bg p-3 text-[16px] font-bold text-error-deep">
                {error}
              </p>
            ) : null}
            <Button variant="success" className="min-h-16 text-[21px]" sending={busy === "lance"} icon={<ClipboardList className="size-6" aria-hidden="true" />} onClick={() => void send()}>
              {active ? `Mudar para ${formatBRLShort(price)}` : `Quero fazer por ${formatBRLShort(price)}`}
            </Button>
            {editing ? (
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Deixar como está
              </Button>
            ) : item.direct ? (
              <Button variant="ghost" className="text-error" icon={<ThumbsDown className="size-5" aria-hidden="true" />} onClick={() => void cantGo()}>
                Não posso nesse dia
              </Button>
            ) : declined.has(item.id) ? (
              <Button variant="ghost" icon={<Undo2 className="size-5" aria-hidden="true" />} onClick={() => setDeclined(item.id, false)}>
                Desfazer recusa
              </Button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" className="px-3 text-[16px] leading-tight" icon={<HeartHandshake className="size-5 shrink-0" aria-hidden="true" />} onClick={() => setSharing(true)}>
                  Indicar uma amiga
                </Button>
                <Button variant="ghost" className="px-3 text-[16px] leading-tight text-error" icon={<ThumbsDown className="size-5 shrink-0" aria-hidden="true" />} onClick={refuse}>
                  Não quero
                </Button>
              </div>
            )}
          </section>
        ) : null}
        <FlagButton
          target={{ from: "diarista", kind: "pedido", ref: item.id }}
          name={item.clientName}
          jobStays={won}
          onBlocked={() => {
            void refresh();
            navigate({ to: "/diarista/pedidos" });
          }}
        />
      </div>
      <PickFriendSheet
        open={sharing}
        title="Indicar para uma amiga"
        intro={`Não pode ir? Indique o pedido de ${item.clientName} para uma amiga. Ela vê em destaque e manda o preço dela.`}
        friends={friends}
        confirmLabel="Indicar para"
        onClose={() => setSharing(false)}
        onConfirm={(friend) => share(friend)}
      />
    </div>
  );
}
