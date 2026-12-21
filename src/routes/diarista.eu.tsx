import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, MessageCircle, RotateCcw, Send, ShieldCheck, Tags } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PixPaymentCard } from "@/components/lar/PixCode";
import { Avatar, Badge, Button, CopyButton, Stars } from "@/components/lar/ui";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { formatBRLShort, getPublicLink, REVIEWS } from "@/lib/demo";
import { useDemo } from "@/lib/demo-store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/eu")({ component: Eu });

function Eu() {
  useTitle("Eu · Lustrei");
  const { state, resetDemo, setPlanPaid, updateProfile } = useDemo();
  const [showPlanPix, setShowPlanPix] = useState(false);
  const navigate = useNavigate();
  const publicLink = getPublicLink(state.profile.slug);
  const shareMessage = `Oi! Agora você marca sua faxina comigo por aqui: ${publicLink}`;

  const restart = () => {
    resetDemo();
    toast.success("Demonstração recomeçada.");
    navigate({ to: "/diarista" });
  };

  const showSignup = () => {
    updateProfile({ registered: false });
    navigate({ to: "/diarista/cadastro" });
  };

  return (
    <div className="pb-8">
      <section className="flex flex-col items-center gap-3 bg-linear-to-br from-night to-brand-deep px-5 pb-8 pt-28 text-center text-primary-foreground">
        <Avatar initial={state.profile.name.slice(0, 1)} name={state.profile.name} size="lg" verified />
        <h1 className="font-display text-[34px] font-extrabold">{state.profile.name}</h1>
        <div className="flex flex-wrap justify-center gap-2">
          <Badge tone="verified">Verificada</Badge>
          <Badge tone="waiting">★ 4,9 · {12 + state.newReviews.length} avaliações</Badge>
        </div>
      </section>
      <div className="flex flex-col gap-4 px-5 pt-5">
        <section className="card-lar flex flex-col gap-3 p-5">
          <div className="flex items-center gap-2 text-[17px] font-bold text-stone">
            <Send className="size-5 text-primary" aria-hidden="true" />
            Seu link para clientes
          </div>
          <p className="break-all font-display text-[24px] font-extrabold text-primary">{publicLink.replace(/^https?:\/\//, "")}</p>
          <p className="text-[17px]">Clientes e avaliações são seus, mesmo se você sair.</p>
          <CopyButton value={publicLink} label="Copiar meu link" client={false} />
          <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(shareMessage)}`, "_blank", "noopener,noreferrer")}>
            Mandar meu link no WhatsApp
          </Button>
        </section>

        <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="servicos-title">
          <div className="flex items-center gap-2">
            <Tags className="size-6 text-primary" aria-hidden="true" />
            <h2 id="servicos-title" className="font-display text-[26px] font-bold">Meus serviços</h2>
          </div>
          <ul className="flex flex-col gap-2">
            {state.profile.services
              .filter((service) => service.enabled)
              .map((service) => (
                <li key={service.id} className="flex items-center gap-3">
                  <ServiceIcon icon={service.icon} className="size-10" />
                  <span className="min-w-0 flex-1 text-[18px] font-extrabold">{service.name}</span>
                  <span className="font-display text-[22px] font-extrabold text-primary">{formatBRLShort(service.price)}</span>
                </li>
              ))}
          </ul>
          <Link
            to="/diarista/servicos"
            className="flex min-h-14 items-center justify-center gap-2 rounded-[18px] bg-primary px-5 text-[18px] font-extrabold text-primary-foreground shadow-[0_4px_0_var(--turquesa-escura)] transition active:translate-y-[2px] active:scale-[0.97] active:shadow-none"
          >
            Mudar serviços e preços <ChevronRight className="size-5" aria-hidden="true" />
          </Link>
        </section>

        <section className="card-lar flex flex-col gap-4 p-5" aria-labelledby="avaliacoes-title">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-6 text-primary" aria-hidden="true" />
            <h2 id="avaliacoes-title" className="font-display text-[26px] font-bold">Quem já chamou</h2>
          </div>
          {[...state.newReviews, ...REVIEWS].map((review, index) => (
            <div key={`${review.name}-${index}`} className={index < state.newReviews.length ? "bubble-in border-t-2 border-mist pt-3 first:border-0 first:pt-0" : "border-t-2 border-mist pt-3 first:border-0 first:pt-0"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-[18px] font-extrabold">
                  {review.name}
                  {index < state.newReviews.length ? <Badge tone="new">nova</Badge> : null}
                </h3>
                <Stars value={review.rating} />
              </div>
              <p className="mt-2 text-[17px] italic text-stone">“{review.quote}”</p>
            </div>
          ))}
        </section>

        <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="plano-title">
          <div className="flex items-end justify-between gap-3">
            <h2 id="plano-title" className="font-display text-[26px] font-bold">Plano mensal</h2>
            <span className="font-display text-[32px] font-extrabold text-primary">R$ 59</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-mist" role="img" aria-label="Faltam 19 dias para vencer">
            <div className="h-full w-[37%] rounded-full bg-brand-light" />
          </div>
          <p className="text-[17px] font-semibold text-stone">Vence dia 10, daqui a 19 dias. Se atrasar, o link pausa até pagar.</p>
          {state.planPaid ? (
            <div className="rounded-2xl bg-success-bg p-3 text-[17px] font-extrabold text-success-deep">Plano de exemplo marcado como pago.</div>
          ) : (
            <Button variant="success" onClick={() => setShowPlanPix((current) => !current)}>
              {showPlanPix ? "Fechar Pix de exemplo" : "Pagar com Pix"}
            </Button>
          )}
          {showPlanPix && !state.planPaid ? (
            <div className="flex flex-col gap-3">
              <PixPaymentCard pixKey="lustrei.exemplo@lustrei.test" amount={59} name="Lustrei" caption="Plano do Lustrei. Exemplo, nada é cobrado." />
              <Button variant="secondary" onClick={() => setPlanPaid(true)}>Simular plano pago</Button>
            </div>
          ) : null}
        </section>

        <Button variant="secondary" onClick={showSignup}>Ver o cadastro de novo</Button>
        <Button variant="secondary" icon={<RotateCcw className="size-5" aria-hidden="true" />} onClick={restart}>
          Recomeçar demonstração
        </Button>
      </div>
    </div>
  );
}
