import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, ChevronRight, MapPin, MessageCircle, Receipt, StickyNote } from "lucide-react";
import { Avatar, Badge, Button, IconChip, StatPill, WarningBox } from "@/components/lar/ui";
import { CLIENTS, formatBRLShort, slugify, type ClientInfo } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/clientes_/$nome")({ component: ClienteDetalhe });

function ClienteDetalhe() {
  const { nome } = Route.useParams();
  const { state } = useDemo();
  const navigate = useNavigate();
  const router = useRouter();

  const fromRequest = state.requests.find((request) => slugify(request.name) === nome);
  const client: ClientInfo | undefined =
    CLIENTS.find((item) => item.slug === nome) ??
    (fromRequest
      ? {
          slug: nome,
          name: fromRequest.name,
          initial: fromRequest.name.slice(0, 1).toUpperCase(),
          tone: "goiaba",
          since: "Cliente nova",
          days: fromRequest.frequency,
          address: `${fromRequest.neighborhood} · endereço combinado no pedido`,
          cleanings: 0,
          received: 0,
          rating: "Novo",
          note: "Chegou pelo seu link.",
          history: [],
        }
      : undefined);
  useTitle(client ? `${client.name} · Lustrei` : "Cliente · Lustrei");

  if (!client) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Cliente não encontrado</h1>
        <Link to="/diarista/clientes" className="font-extrabold text-primary underline">Ver meus clientes</Link>
      </div>
    );
  }

  const jobs = state.jobs.filter((job) => slugify(job.clientName) === client.slug && !job.paid && job.status !== "falta");
  const pending = state.requests.filter((request) => slugify(request.name) === client.slug && request.status === "novo");
  const whatsapp = `https://wa.me/5511900000000?text=${encodeURIComponent(`Oi ${client.name}! Tudo bem?`)}`;
  const back = () => (window.history.length > 1 ? router.history.back() : navigate({ to: "/diarista/clientes" }));

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-28 text-primary-foreground">
        <button type="button" onClick={back} className="mb-4 flex min-h-12 items-center gap-2 rounded-full bg-card/15 px-4 text-[17px] font-extrabold" aria-label="Voltar">
          <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
        </button>
        <div className="flex items-center gap-4">
          <Avatar initial={client.initial} name={client.name} size="lg" tone={client.tone} />
          <div className="min-w-0">
            <h1 className="font-display text-[34px] font-extrabold leading-tight">{client.name}</h1>
            <p className="text-[17px] font-bold text-brand-soft">{client.since}</p>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <StatPill value={String(client.cleanings)} label="faxinas" />
          <StatPill value={client.received > 0 ? formatBRLShort(client.received) : "R$ 0"} label="recebido" />
          <StatPill value={client.rating === "Novo" ? "Novo" : `★ ${client.rating}`} label="nota" />
        </div>
        <span className="bubble-float pointer-events-none absolute -right-4 top-24 block size-20 rounded-full border-4 border-card/25" aria-hidden="true" />
      </section>

      <div className="flex flex-col gap-4 px-5 pt-5">
        {client.warning ? <WarningBox>{client.warning}</WarningBox> : null}

        {pending.map((request) => (
          <Link
            key={request.id}
            to="/diarista/pedido/$id"
            params={{ id: request.id }}
            className="flex min-h-[76px] items-center gap-3 rounded-[22px] bg-manga p-4 text-night shadow-[0_4px_0_var(--manga-escura)] transition active:scale-[0.97]"
          >
            <Badge tone="new">PEDIDO</Badge>
            <span className="min-w-0 flex-1 text-[17px] font-extrabold">{request.dayLabel}, {request.time}</span>
            <ChevronRight className="size-6" aria-hidden="true" />
          </Link>
        ))}

        <section className="card-lar flex flex-col gap-4 p-5">
          <IconChip icon={CalendarDays} label={client.days} />
          <IconChip icon={MapPin} label={client.address} tone="manga" />
          <IconChip icon={StickyNote} label={client.note} tone="sol" />
        </section>

        {jobs.length > 0 ? (
          <section className="flex flex-col gap-3" aria-labelledby="proximas-title">
            <h2 id="proximas-title" className="font-display text-[24px] font-bold">Próximas faxinas</h2>
            {jobs.map((job) => (
              <Link
                key={job.id}
                to="/diarista/faxina/$id"
                params={{ id: job.id }}
                className="flex min-h-[76px] items-center gap-3 rounded-[22px] bg-night p-4 text-primary-foreground shadow-float transition active:scale-[0.98]"
              >
                <span className="font-display text-[28px] font-extrabold leading-none">{job.time}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[18px] font-extrabold">{job.dayLabel}</span>
                  <span className="block text-[16px] font-semibold text-brand-soft">{job.status === "esperando" ? "Falta você confirmar" : "Confirmada"}</span>
                </span>
                <ChevronRight className="size-6" aria-hidden="true" />
              </Link>
            ))}
          </section>
        ) : null}

        {client.history.length > 0 ? (
          <section className="card-lar flex flex-col gap-1 p-5" aria-labelledby="historico-title">
            <h2 id="historico-title" className="mb-2 flex items-center gap-2 font-display text-[24px] font-bold">
              <Receipt className="size-6 text-primary" aria-hidden="true" /> Últimas faxinas
            </h2>
            {client.history.map((item) => (
              <div key={item.date} className="flex items-center justify-between gap-3 border-t-2 border-mist py-3 first:border-0">
                <span className="text-[17px] font-bold">{item.date}</span>
                <span className="shrink-0 text-[17px] font-extrabold text-success">{formatBRLShort(item.value)} · Pix</span>
              </div>
            ))}
          </section>
        ) : null}

        <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => window.open(whatsapp, "_blank", "noopener,noreferrer")}>
          Mandar mensagem para {client.name}
        </Button>
      </div>
    </div>
  );
}
