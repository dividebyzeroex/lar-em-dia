// Diarista numa cidade em pré-lançamento: contagem até a abertura e convite às colegas.
import { publicOrigin } from "@/lib/host";
import { Link } from "@tanstack/react-router";
import { Award, MessageCircle, Rocket } from "lucide-react";
import { Button } from "@/components/lar/ui";
import { openExternal, whatsappLink, type LaunchInfo } from "@/lib/model";
import { isWholeCity } from "@/lib/places";
import { referralLink } from "@/lib/referral";

export function PreLaunchCard({ launch, slug }: { launch: LaunchInfo; slug: string }) {
  const pilot = launch.pilot.length > 0;
  const whole = isWholeCity(launch.pilot);
  const goalText = whole ? "a abertura oficial" : pilot ? "abrirmos a cidade toda" : "abrirmos os pedidos";
  const missing = Math.max(0, launch.goal - launch.count);
  const percent = Math.min(100, Math.round((launch.count / Math.max(1, launch.goal)) * 100));
  const link = slug ? referralLink(slug) : `${publicOrigin()}/sou-diarista?origem=convite-fundadora`;
  const message =
    `Oi! O Lustrei ${whole ? `já recebe pedidos de faxina em ${launch.city}` : `vai abrir em ${launch.city}`} e está chamando diaristas. Quem se cadastra agora vira Fundadora: ` +
    `${launch.founderDays} dias grátis, que só começam quando você responder ao primeiro pedido, e selo de Fundadora no perfil. Você escolhe o preço e não tem comissão. ${link}`;

  return (
    <section className="card-lar flex flex-col gap-4 border-2 border-primary p-5" aria-labelledby="abertura-titulo">
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-pale text-primary">
          <Rocket className="size-7" aria-hidden="true" />
        </span>
        <h2 id="abertura-titulo" className="font-display text-[23px] font-extrabold leading-tight">
          {whole ? `Os pedidos já começaram em toda ${launch.city}` : pilot ? "Os pedidos já começaram em alguns bairros" : `O Lustrei abre em ${launch.city} em breve`}
        </h2>
      </div>

      {whole ? (
        <p className="text-[17px] font-bold leading-6">Você vê os pedidos da cidade toda, mesmo fora dos seus bairros. Se der para ir, responda com o seu preço.</p>
      ) : pilot ? (
        <p className="text-[17px] font-bold leading-6">
          {launch.pilot.join(", ")}. Quando chegar um pedido nos seus dias livres, avisamos você. O resto de {launch.city} abre depois.
        </p>
      ) : null}

      {launch.position ? (
        <p className="text-[19px] font-extrabold">Você é a diarista nº {launch.position} da lista.</p>
      ) : (
        <Link to="/diarista/cadastro" className="rounded-2xl bg-sol-tint p-3 text-[17px] font-extrabold text-night underline">
          Termine seu cadastro para entrar na lista.
        </Link>
      )}

      <div>
        <div className="h-4 overflow-hidden rounded-full bg-mist" role="progressbar" aria-valuemin={0} aria-valuemax={launch.goal} aria-valuenow={launch.count} aria-label="Diaristas cadastradas">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${percent}%` }} />
        </div>
        <p className="mt-2 text-[17px] font-bold">
          {launch.count} de {launch.goal} diaristas.{" "}
          {missing > 0 ? `Faltam ${missing} para ${goalText}.` : "Meta batida! Vamos abrir em breve."}
        </p>
      </div>

      <p className="flex items-start gap-2 rounded-2xl bg-brand-pale p-3 text-[16px] font-bold text-brand-deep">
        <Award className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        Você é Fundadora: seus {launch.founderDays} dias grátis só começam quando você responder ao primeiro pedido ou fechar a primeira faxina. O selo de Fundadora entra no seu perfil {whole ? "na abertura oficial" : "na abertura"}.
      </p>

      <p className="text-[16px] text-stone">{whole ? "Quanto mais colegas entrarem, mais clientes conseguimos atender." : pilot ? "Quanto mais colegas entrarem, mais bairros abrimos." : "Quanto mais colegas entrarem, mais cedo os pedidos começam. Avisamos você no dia da abertura."}</p>
      <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(null, message))}>
        Chamar colegas pelo WhatsApp
      </Button>
    </section>
  );
}
