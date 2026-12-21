import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Check, Clock3, Home, MapPin, Repeat2, Sparkles, X } from "lucide-react";
import { Avatar, Badge, Button, IconChip } from "@/components/lar/ui";
import { formatBRLShort } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/pedido/$id")({ component: PedidoNovo });

function PedidoNovo() {
  useTitle("Pedido novo · Lustrei");
  const { id } = Route.useParams();
  const { state, acceptRequest, rejectRequest } = useDemo();
  const navigate = useNavigate();
  const request = state.requests.find((item) => item.id === id);

  if (!request) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Pedido não encontrado</h1>
        <Link to="/diarista" className="font-extrabold text-primary underline">Voltar para Hoje</Link>
      </div>
    );
  }

  const decline = () => {
    rejectRequest(request.id);
    navigate({ to: "/diarista" });
  };

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-manga to-manga-tint px-5 pb-16 pt-28">
        <Badge tone="new">PEDIDO NOVO</Badge>
        <h1 className="mt-3 max-w-[280px] font-display text-[36px] font-extrabold leading-tight">{request.dayLabel}, {request.time}</h1>
        <p className="mt-2 text-[18px] font-bold text-warm-text">Chegou pelo seu link</p>
        <Home className="absolute -right-4 bottom-4 size-32 text-card/70" strokeWidth={1.5} aria-hidden="true" />
      </section>
      <div className="relative -mt-8 flex flex-col gap-4 px-5">
        <section className="card-lar flex flex-col gap-5 p-5">
          <div className="flex items-center gap-3">
            <Avatar initial={request.name.slice(0, 1)} name={request.name} tone="goiaba" />
            <div>
              <h2 className="text-[22px] font-extrabold">{request.name}</h2>
              <p className="text-[17px] font-semibold text-stone">Cliente nova · chegou pelo seu link</p>
            </div>
          </div>
          <div className="flex flex-col gap-4">
            {request.service ? <IconChip icon={Sparkles} label={request.service} tone="green" /> : null}
            <IconChip icon={MapPin} label={`Bairro ${request.neighborhood}`} tone="manga" />
            <IconChip icon={Home} label={`Casa ${request.size.toLowerCase()} · ${request.rooms} cômodos`} />
            <IconChip icon={Clock3} label={`${request.time} até ${request.endTime}`} tone="sol" />
            <IconChip icon={Repeat2} label={request.frequency} tone="green" />
          </div>
          <div className="flex items-center justify-between rounded-2xl bg-success-bg p-4">
            <span className="text-[18px] font-extrabold text-success-deep">Você recebe</span>
            <span className="font-display text-[32px] font-extrabold text-success">{formatBRLShort(request.value)}</span>
          </div>
        </section>

        {request.status === "novo" ? (
          <>
            <Button variant="success" className="min-h-16 text-[21px]" icon={<Check className="size-6" aria-hidden="true" />} onClick={() => acceptRequest(request.id)}>
              Aceitar
            </Button>
            <Button variant="secondary" icon={<X className="size-5" aria-hidden="true" />} onClick={decline}>
              Não posso
            </Button>
          </>
        ) : request.status === "aceito" ? (
          <>
            <div className="screen-enter rounded-3xl bg-success-bg p-5 text-[18px] font-bold text-success-deep">
              Pronto! A {request.name} recebe a confirmação agora. Já está na sua agenda.
            </div>
            <Button icon={<CalendarDays className="size-5" aria-hidden="true" />} onClick={() => navigate({ to: "/diarista/agenda", search: { dia: request.dayKey } })}>
              Ver minha semana
            </Button>
          </>
        ) : (
          <div className="rounded-3xl bg-warning-bg p-5 text-[18px] font-bold text-warning">Você recusou este pedido. Ele saiu da sua lista.</div>
        )}
      </div>
    </div>
  );
}
