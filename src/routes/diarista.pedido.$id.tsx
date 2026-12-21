import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Clock3, Gavel, Home, Lock, MapPin, Repeat2, Sparkles, StickyNote, Undo2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PriceStepper } from "@/components/lar/PriceStepper";
import { Badge, Button, IconChip, inputClass } from "@/components/lar/ui";
import { dayInfo, formatBRLShort, hour, normalizeServices, relativeDay } from "@/lib/model";
import { bidLabel, closesIn } from "@/lib/feedLabels";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/pedido/$id")({ component: PedidoLance });

function PedidoLance() {
  useTitle("Pedido · Lustrei");
  const { id } = Route.useParams();
  const { data, feed, plan, placeBid, withdrawBid } = useStore();
  const navigate = useNavigate();
  const item = feed.find((entry) => entry.id === id);
  const profile = data.profile!;
  const usual = normalizeServices(profile.services, profile.dailyRate).find((service) => service.id === item?.serviceId)?.price;
  const [price, setPrice] = useState(() => item?.mine?.price ?? Math.max(usual ?? 0, item?.minPrice ?? 0));
  const [message, setMessage] = useState(item?.mine?.message ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"lance" | "retirar" | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        <h1 className="font-display text-3xl font-extrabold">Pedido não está mais aberto</h1>
        <p className="text-[18px] text-stone">Outra diarista pode ter sido escolhida ou a cliente cancelou.</p>
        <Link to="/diarista/pedidos" className="font-extrabold text-primary underline">
          Ver outros pedidos
        </Link>
      </div>
    );
  }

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
    toast.success(active ? "Lance alterado" : "Lance enviado", { description: `${item.clientName} vê seu preço e suas avaliações.` });
  };

  const withdraw = async () => {
    setBusy("retirar");
    await withdrawBid(item.id);
    setBusy(null);
    setEditing(false);
    toast("Lance retirado");
  };

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-manga to-manga-tint px-5 pb-16 pt-28">
        <Badge tone={label.tone}>{label.text}</Badge>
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
          <IconChip icon={Home} label={`Casa ${item.size.toLowerCase()} · ${item.rooms} cômodos`} />
          <IconChip icon={Clock3} label={`${hour(item.start)} até ${hour(item.end)}`} tone="sol" />
          <IconChip icon={Repeat2} label={item.frequency} tone="green" />
          {item.notes ? <IconChip icon={StickyNote} label={item.notes} tone="manga" /> : null}
          <IconChip icon={Users} label={item.bidCount === 0 ? "Ninguém deu lance ainda" : item.bidCount === 1 ? "1 lance até agora" : `${item.bidCount} lances até agora`} />
          <p className="flex items-start gap-2 rounded-2xl bg-foam p-3 text-[15px] font-bold text-stone">
            <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> O telefone e o endereço aparecem quando a cliente escolher você.
          </p>
        </section>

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
            {item.clientName} escolheu outra diarista desta vez. Seu lance era {formatBRLShort(item.mine.price)}.
          </div>
        ) : !open ? (
          <div className="rounded-3xl bg-warning-bg p-5 text-[18px] font-bold text-warning">Este pedido fechou sem escolha.</div>
        ) : !plan.active ? (
          <Link to="/diarista/eu" hash="plano" className="rounded-3xl bg-error-bg p-5 text-[18px] font-bold text-error-deep">
            Seu plano está pausado. Para dar lances, ative o plano. Toque aqui.
          </Link>
        ) : null}

        {active && !editing ? (
          <section className="card-lar flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between">
              <span className="text-[18px] font-extrabold">Seu lance</span>
              <span className="font-display text-[32px] font-extrabold text-success">{formatBRLShort(item.mine!.price)}</span>
            </div>
            {item.mine!.message ? <p className="text-[16px] text-stone">“{item.mine!.message}”</p> : null}
            <p className="text-[16px] text-stone">Agora é com {item.clientName}. Avisamos quando ela escolher.</p>
            <Button variant="secondary" icon={<Gavel className="size-5" aria-hidden="true" />} onClick={() => setEditing(true)}>
              Mudar lance
            </Button>
            <Button variant="ghost" className="text-error" sending={busy === "retirar"} icon={<Undo2 className="size-5" aria-hidden="true" />} onClick={() => void withdraw()}>
              Retirar lance
            </Button>
          </section>
        ) : null}

        {showForm ? (
          <section className="card-lar flex flex-col gap-4 p-5">
            <h2 className="text-[22px] font-extrabold">{active ? "Mudar meu lance" : "Quanto você cobra?"}</h2>
            <PriceStepper value={price} min={item.minPrice} label="Seu lance" onChange={setPrice} />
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
            <p className="text-[15px] text-stone">Ela vê seu preço, suas estrelas e a última avaliação. As outras diaristas não veem seu lance.</p>
            {error ? (
              <p role="alert" className="rounded-2xl bg-error-bg p-3 text-[16px] font-bold text-error-deep">
                {error}
              </p>
            ) : null}
            <Button variant="success" className="min-h-16 text-[21px]" sending={busy === "lance"} icon={<Gavel className="size-6" aria-hidden="true" />} onClick={() => void send()}>
              {active ? `Mudar para ${formatBRLShort(price)}` : `Dar lance de ${formatBRLShort(price)}`}
            </Button>
            {editing ? (
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Deixar como está
              </Button>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
