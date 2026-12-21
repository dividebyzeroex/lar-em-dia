import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, Check, ChevronRight, MapPin, MessageCircle } from "lucide-react";
import { Avatar, Badge, Button } from "@/components/lar/ui";
import { formatBRLShort, getEarnings } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/")({ component: Hoje });

function Hoje() {
  useTitle("Hoje · Lustrei");
  const { state, markArrived, confirmJob } = useDemo();
  const navigate = useNavigate();
  const ana = state.jobs.find((job) => job.id === "ana-hoje");
  const paulo = state.jobs.find((job) => job.id === "paulo-amanha");
  const newRequests = state.requests.filter((request) => request.status === "novo");
  const earnings = getEarnings(state);
  const firstName = state.profile.name.split(" ")[0] ?? "Maria";

  if (!ana || !paulo) return null;

  return (
    <div className="pb-6">
      <section className="relative overflow-hidden bg-linear-to-br from-primary to-brand-bright px-5 pb-20 pt-28 text-primary-foreground">
        <div className="flex items-center gap-3">
          <Avatar initial={firstName.slice(0, 1)} name={state.profile.name} size="sm" verified />
          <div>
            <p className="text-[17px] font-bold text-brand-soft">Segunda, 21 de dezembro</p>
            <h1 className="font-display text-[32px] font-extrabold leading-tight">Bom dia, {firstName}!</h1>
          </div>
        </div>
        {ana.paid ? (
          <div className="mt-5 rounded-2xl bg-success-bg p-3 text-[17px] font-extrabold text-success-deep">
            R$ 180 da Ana caiu na sua conta.
          </div>
        ) : null}
        <div className="pointer-events-none absolute -right-2 bottom-14 flex gap-3 opacity-40" aria-hidden="true">
          <span className="bubble-float block size-10 rounded-full border-4 border-card" />
          <span className="bubble-float-delayed mt-8 block size-6 rounded-full border-4 border-card" />
          <span className="bubble-float block size-14 rounded-full border-4 border-card" />
        </div>
      </section>

      <div className="relative -mt-14 flex flex-col gap-4 px-5">
        <section className="card-lar p-5" aria-labelledby="ganhos-title">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p id="ganhos-title" className="text-[17px] font-semibold text-stone">Você ganhou nos últimos 7 dias</p>
              <p className="font-display text-[40px] font-extrabold leading-none text-primary">{formatBRLShort(earnings.total)}</p>
            </div>
            <Badge tone="paid">{earnings.count} faxinas</Badge>
          </div>
          <div className="mt-5 flex h-20 items-end gap-2" role="img" aria-label="Ganhos por dia nos últimos sete dias">
            {earnings.bars.map((value, index) => {
              const labels = ["Ter", "Qua", "Qui", "Sex", "Sáb", "Dom", "Hoje"];
              const height = value === 0 ? 8 : Math.max(24, (value / 180) * 56);
              return (
                <div key={labels[index]} className="flex flex-1 flex-col items-center gap-1">
                  <div
                    className={value === 0 ? "w-full rounded-lg bg-mist" : index === 6 ? "w-full rounded-lg bg-primary" : "w-full rounded-lg bg-brand-light"}
                    style={{ height, transition: "height 500ms cubic-bezier(0.22,1,0.36,1)" }}
                  />
                  <span className="text-[15px] font-extrabold text-stone">{labels[index]}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-3xl bg-linear-to-br from-night to-brand-deep p-5 text-primary-foreground shadow-float" aria-labelledby="agora-title">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[17px] font-extrabold text-mint">
              <span className="soft-pulse block size-3 rounded-full bg-sol" aria-hidden="true" />
              AGORA
            </span>
            <Badge tone={ana.paid ? "paid" : "confirmed"}>{ana.paid ? "Paga" : "Confirmada"}</Badge>
          </div>
          <Link to="/diarista/faxina/$id" params={{ id: ana.id }} className="mt-3 flex items-center gap-3 rounded-2xl transition active:scale-[0.98]">
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-[44px] font-extrabold leading-none">{ana.time}</span>
              <span id="agora-title" className="font-display text-[26px] font-bold">Casa da Ana</span>
            </span>
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-card/15" aria-label="Ver detalhes da faxina">
              <ChevronRight className="size-6" aria-hidden="true" />
            </span>
          </Link>
          <p className="mt-2 flex items-center gap-2 text-[17px] text-brand-soft">
            <MapPin className="size-5 shrink-0" aria-hidden="true" />
            {ana.address} · {formatBRLShort(ana.value)}
          </p>
          {ana.paid ? (
            <p className="mt-4 rounded-2xl bg-success-bg p-3 text-[17px] font-extrabold text-success-deep">Pix recebido. Bom descanso!</p>
          ) : ana.arrived ? (
            <>
              <p className="mt-4 text-[17px] font-bold text-mint">Você chegou às 7:56. A Ana foi avisada.</p>
              <Button variant="manga" className="mt-4" onClick={() => navigate({ to: "/diarista/cobrar", search: { id: ana.id } })}>
                Terminei, cobrar
              </Button>
            </>
          ) : (
            <Button variant="success" className="mt-4" icon={<MapPin className="size-5" aria-hidden="true" />} onClick={() => markArrived(ana.id)}>
              Cheguei
            </Button>
          )}
        </section>

        {newRequests.map((request) => (
          <Link
            key={request.id}
            to="/diarista/pedido/$id"
            params={{ id: request.id }}
            className="screen-enter flex min-h-[86px] items-center gap-3 rounded-[22px] bg-manga p-4 text-night shadow-[0_4px_0_var(--manga-escura)] transition active:scale-[0.97]"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-card text-manga-dark">
              <MessageCircle className="size-7" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[19px] font-extrabold">Pedido novo</span>
              <span className="block text-[17px] font-semibold">
                {request.name} · {request.dayLabel.toLowerCase()}, {request.time} · {request.neighborhood}
              </span>
            </span>
            <ChevronRight className="size-7 shrink-0" aria-hidden="true" />
          </Link>
        ))}

        <section className="card-lar flex flex-col gap-4 p-5" aria-labelledby="paulo-title">
          <Link to="/diarista/faxina/$id" params={{ id: paulo.id }} className="flex items-start gap-3 rounded-2xl transition active:scale-[0.98]">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
              <CalendarDays className="size-7" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span id="paulo-title" className="block text-[19px] font-extrabold">Amanhã, 8h, casa do Paulo</span>
              <span className="block text-[17px] font-semibold text-stone">
                {paulo.status === "esperando" ? "Ele espera sua confirmação" : paulo.status === "falta" ? "Falta avisada" : "Você confirmou esta faxina"}
              </span>
            </span>
            <ChevronRight className="mt-3 size-6 shrink-0 text-stone" aria-hidden="true" />
          </Link>
          {paulo.status === "esperando" ? (
            <div className="grid grid-cols-2 gap-3">
              <Button variant="success" icon={<Check className="size-5" aria-hidden="true" />} onClick={() => confirmJob(paulo.id)}>
                Confirmo
              </Button>
              <Button variant="danger" className="px-3 text-[17px] leading-tight" onClick={() => navigate({ to: "/diarista/naovou", search: { id: paulo.id } })}>
                Não vou conseguir
              </Button>
            </div>
          ) : paulo.status === "falta" ? (
            <div className="rounded-2xl bg-error-bg p-3 text-[17px] font-bold text-error-deep">
              Avisamos o Paulo. {paulo.colleague ?? "Sua colega"} foi indicada.
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-2xl bg-success-bg p-3 text-[17px] font-bold text-success-deep">
              <Check className="size-5" aria-hidden="true" />
              O Paulo foi avisado.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
