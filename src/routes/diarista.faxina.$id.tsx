import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Check, Clock3, Home, MapPin, Navigation, Repeat2, Sparkles, StickyNote, UserRound } from "lucide-react";
import { Avatar, Badge, Button, IconChip } from "@/components/lar/ui";
import { CLIENTS, formatBRLShort, slugify, type Job } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/faxina/$id")({ component: FaxinaDetalhe });

const TODAY = "2026-12-21";
const TOMORROW = "2026-12-22";

function statusInfo(job: Job): { tone: "confirmed" | "waiting" | "absence" | "paid"; label: string } {
  if (job.status === "paga") return { tone: "paid", label: "Paga" };
  if (job.status === "falta") return { tone: "absence", label: "Falta avisada" };
  if (job.status === "esperando") return { tone: "waiting", label: "Esperando você confirmar" };
  return { tone: "confirmed", label: "Confirmada" };
}

function MiniMap({ label }: { label: string }) {
  return (
    <div className="relative h-36 overflow-hidden rounded-2xl bg-mint-light" role="img" aria-label={`Mapa ilustrativo: ${label}`}>
      <svg viewBox="0 0 360 144" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="360" height="144" fill="#ddf4f1" />
        <path d="M-10 96 C 80 80, 140 120, 220 92 S 330 60, 380 74" stroke="#ffffff" strokeWidth="16" fill="none" strokeLinecap="round" />
        <path d="M120 -10 L 150 160" stroke="#ffffff" strokeWidth="12" />
        <path d="M260 -10 L 236 160" stroke="#ffffff" strokeWidth="10" />
        <rect x="24" y="18" width="70" height="44" rx="10" fill="#c4ebe4" />
        <rect x="170" y="14" width="52" height="56" rx="10" fill="#c4ebe4" />
        <rect x="282" y="94" width="62" height="38" rx="10" fill="#c4ebe4" />
        <circle cx="300" cy="30" r="16" fill="#3cc8b4" opacity="0.5" />
        <path d="M60 120 C 110 112, 150 98, 196 86" stroke="#0b7f78" strokeWidth="5" strokeDasharray="2 10" strokeLinecap="round" fill="none" />
        <circle cx="60" cy="120" r="9" fill="#10302d" />
        <circle cx="60" cy="120" r="4" fill="#ffffff" />
      </svg>
      <span className="soft-pulse absolute left-[52%] top-[38%] flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-manga text-night shadow-float">
        <Home className="size-6" aria-hidden="true" />
      </span>
    </div>
  );
}

function FaxinaDetalhe() {
  const { id } = Route.useParams();
  const { state, markArrived, confirmJob } = useDemo();
  const navigate = useNavigate();
  const router = useRouter();
  const job = state.jobs.find((item) => item.id === id);
  useTitle(job ? `Faxina de ${job.clientName} · Lustrei` : "Faxina · Lustrei");

  if (!job) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Faxina não encontrada</h1>
        <Link to="/diarista/agenda" className="font-extrabold text-primary underline">Ver minha semana</Link>
      </div>
    );
  }

  const client = CLIENTS.find((item) => item.slug === slugify(job.clientName));
  const status = statusInfo(job);
  const isToday = job.dayKey === TODAY;
  const isTomorrow = job.dayKey === TOMORROW;
  const when = isToday ? "Hoje" : isTomorrow ? "Amanhã" : job.dayLabel;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}`;
  const back = () => (window.history.length > 1 ? router.history.back() : navigate({ to: "/diarista/agenda" }));

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-night to-brand-deep px-5 pb-16 pt-28 text-primary-foreground">
        <button type="button" onClick={back} className="mb-3 flex min-h-12 items-center gap-2 rounded-full bg-card/15 px-4 text-[17px] font-extrabold" aria-label="Voltar">
          <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
        </button>
        <Badge tone={status.tone}>{status.label}</Badge>
        <p className="mt-3 text-[18px] font-bold text-brand-soft">{when}</p>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-display text-[48px] font-extrabold leading-none">{job.time}</span>
          <h1 className="font-display text-[28px] font-bold">Casa de {job.clientName}</h1>
        </div>
        <p className="mt-1 text-[17px] font-semibold text-brand-soft">até {job.endTime} · {formatBRLShort(job.value)} por Pix</p>
      </section>

      <div className="relative -mt-10 flex flex-col gap-4 px-5">
        <section className="card-lar flex flex-col gap-4 p-4">
          <MiniMap label={job.address} />
          <IconChip icon={MapPin} label={job.address} tone="manga" />
          <Button variant="secondary" icon={<Navigation className="size-5" aria-hidden="true" />} onClick={() => window.open(mapsUrl, "_blank", "noopener,noreferrer")}>
            Como chegar
          </Button>
        </section>

        <section className="card-lar flex flex-col gap-4 p-5">
          {job.service ? <IconChip icon={Sparkles} label={job.service} tone="green" /> : null}
          <IconChip icon={Home} label={`Casa ${job.size.toLowerCase()} · ${job.rooms} cômodos`} />
          <IconChip icon={Clock3} label={`${job.time} até ${job.endTime}`} tone="sol" />
          <IconChip icon={Repeat2} label={job.frequency} tone="green" />
          {client?.note ? <IconChip icon={StickyNote} label={client.note} tone="manga" /> : null}
        </section>

        {client ? (
          <Link
            to="/diarista/clientes/$nome"
            params={{ nome: client.slug }}
            className="card-lar flex min-h-[76px] items-center gap-3 p-4 transition active:scale-[0.98]"
          >
            <Avatar initial={client.initial} name={client.name} size="sm" tone={client.tone} />
            <span className="min-w-0 flex-1">
              <span className="block text-[19px] font-extrabold">{client.name}</span>
              <span className="block text-[17px] font-semibold text-stone">{client.since}</span>
            </span>
            <UserRound className="size-6 text-primary" aria-hidden="true" />
          </Link>
        ) : null}

        {job.status === "esperando" ? (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => confirmJob(job.id)}>
              Confirmo
            </Button>
            <Button variant="danger" className="px-3 text-[17px] leading-tight" onClick={() => navigate({ to: "/diarista/naovou", search: { id: job.id } })}>
              Não vou conseguir
            </Button>
          </div>
        ) : job.status === "falta" ? (
          <div className="rounded-3xl bg-error-bg p-5 text-[18px] font-bold text-error-deep">
            Falta avisada. {job.colleague ?? "Sua colega"} foi indicada no seu lugar.
          </div>
        ) : job.paid ? (
          <div className="rounded-3xl bg-success-bg p-5 text-[18px] font-bold text-success-deep">Pix recebido. Faxina encerrada.</div>
        ) : isToday ? (
          job.arrived ? (
            <Button variant="manga" className="min-h-16 text-[20px]" onClick={() => navigate({ to: "/diarista/cobrar", search: { id: job.id } })}>
              Terminei, cobrar
            </Button>
          ) : (
            <Button variant="success" className="min-h-16 text-[20px]" icon={<MapPin className="size-6" aria-hidden="true" />} onClick={() => markArrived(job.id)}>
              Cheguei
            </Button>
          )
        ) : (
          <div className="flex flex-col gap-3">
            <div className="rounded-3xl bg-success-bg p-4 text-[17px] font-bold text-success-deep">
              Confirmada. {job.clientName} já recebeu o aviso.
            </div>
            <Button variant="secondary" onClick={() => navigate({ to: "/diarista/naovou", search: { id: job.id } })}>
              Não vou conseguir ir
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
