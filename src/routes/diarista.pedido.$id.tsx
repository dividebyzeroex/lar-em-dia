import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Check, Clock3, Home, MapPin, MessageCircle, Repeat2, Sparkles, StickyNote, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, Badge, Button, IconChip } from "@/components/lar/ui";
import { dayInfo, firstName, formatBRLShort, hour, initialOf, openExternal, relativeDay, whatsappLink } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/pedido/$id")({ component: PedidoNovo });

function PedidoNovo() {
  useTitle("Pedido novo · Lustrei");
  const { id } = Route.useParams();
  const { data, acceptRequest, rejectRequest } = useStore();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<"aceitar" | "recusar" | null>(null);
  const request = data.requests.find((item) => item.id === id);

  if (!request) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Pedido não encontrado</h1>
        <Link to="/diarista" className="font-extrabold text-primary underline">
          Voltar para Hoje
        </Link>
      </div>
    );
  }

  const proName = firstName(data.profile!.name);
  const known = data.clients.some((client) => client.name.toLowerCase() === request.name.toLowerCase());
  const conflict = data.jobs.filter((job) => job.date === request.date && job.status !== "cancelada" && job.status !== "falta");
  const when = `${relativeDay(request.date).toLowerCase()} (${dayInfo(request.date).long.toLowerCase()}), às ${hour(request.start)}`;

  const accept = async () => {
    setBusy("aceitar");
    const job = await acceptRequest(request.id);
    setBusy(null);
    if (!job) return toast.error("Não conseguimos aceitar agora. Tente de novo.");
    openExternal(whatsappLink(request.phone, `Oi ${request.name}! Aqui é a ${proName}. Aceitei sua faxina: ${when}. Pode me mandar o endereço completo por aqui?`));
  };

  const decline = async () => {
    setBusy("recusar");
    await rejectRequest(request.id);
    setBusy(null);
    openExternal(whatsappLink(request.phone, `Oi ${request.name}! Aqui é a ${proName}. Infelizmente não consigo ${when}. Se quiser, escolha outro dia pelo meu link.`));
    navigate({ to: "/diarista" });
  };

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-manga to-manga-tint px-5 pb-16 pt-28">
        <Badge tone="new">{request.status === "novo" ? "PEDIDO NOVO" : request.status === "aceito" ? "ACEITO" : "RECUSADO"}</Badge>
        <h1 className="mt-3 max-w-[300px] font-display text-[36px] font-extrabold leading-tight">
          {relativeDay(request.date)}, {hour(request.start)}
        </h1>
        <p className="mt-2 text-[18px] font-bold text-warm-text">{dayInfo(request.date).long} · chegou pelo seu link</p>
        <Home className="absolute -right-4 bottom-4 size-32 text-card/70" strokeWidth={1.5} aria-hidden="true" />
      </section>
      <div className="relative -mt-8 flex flex-col gap-4 px-5">
        <section className="card-lar flex flex-col gap-5 p-5">
          <div className="flex items-center gap-3">
            <Avatar initial={initialOf(request.name)} name={request.name} tone="goiaba" />
            <div className="min-w-0">
              <h2 className="truncate text-[22px] font-extrabold">{request.name}</h2>
              <p className="text-[17px] font-semibold text-stone">
                {known ? "Já é seu cliente" : "Cliente nova"} · {request.phone}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-4">
            {request.service ? <IconChip icon={Sparkles} label={request.service} tone="green" /> : null}
            <IconChip icon={MapPin} label={[request.address, request.neighborhood].filter(Boolean).join(" · ") || "Endereço a combinar"} tone="manga" />
            <IconChip icon={Home} label={`Casa ${request.size.toLowerCase()} · ${request.rooms} cômodos`} />
            <IconChip icon={Clock3} label={`${hour(request.start)} até ${hour(request.end)}`} tone="sol" />
            <IconChip icon={Repeat2} label={request.frequency} tone="green" />
            {request.notes ? <IconChip icon={StickyNote} label={request.notes} tone="manga" /> : null}
          </div>
          <div className="flex items-center justify-between rounded-2xl bg-success-bg p-4">
            <span className="text-[18px] font-extrabold text-success-deep">Você recebe</span>
            <span className="font-display text-[32px] font-extrabold text-success">{formatBRLShort(request.value)}</span>
          </div>
        </section>

        {conflict.length > 0 && request.status === "novo" ? (
          <p className="rounded-2xl bg-warning-bg p-4 text-[17px] font-bold text-warning">
            Atenção: você já tem {conflict.length === 1 ? `a faxina de ${conflict[0]!.clientName}` : `${conflict.length} faxinas`} neste dia.
          </p>
        ) : null}

        {request.status === "novo" ? (
          <>
            <Button variant="success" className="min-h-16 text-[21px]" sending={busy === "aceitar"} icon={<Check className="size-6" aria-hidden="true" />} onClick={() => void accept()}>
              Aceitar
            </Button>
            <Button variant="secondary" sending={busy === "recusar"} icon={<X className="size-5" aria-hidden="true" />} onClick={() => void decline()}>
              Não posso
            </Button>
          </>
        ) : request.status === "aceito" ? (
          <>
            <div className="screen-enter rounded-3xl bg-success-bg p-5 text-[18px] font-bold text-success-deep">
              Pronto! {request.name} vê a confirmação no link. Já está na sua agenda.
            </div>
            <Button icon={<CalendarDays className="size-5" aria-hidden="true" />} onClick={() => navigate({ to: "/diarista/agenda", search: { dia: request.date } })}>
              Ver na agenda
            </Button>
            <Button variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(request.phone, `Oi ${request.name}! Aqui é a ${proName}.`))}>
              Falar com {request.name}
            </Button>
          </>
        ) : (
          <div className="rounded-3xl bg-warning-bg p-5 text-[18px] font-bold text-warning">Você recusou este pedido.</div>
        )}
      </div>
    </div>
  );
}
