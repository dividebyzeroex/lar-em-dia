import { createFileRoute, Link } from "@tanstack/react-router";
import { ExternalLink, MessageCircle, ShieldCheck } from "lucide-react";
import { IdentityCard } from "@/components/lar/Identity";
import { SubPage } from "@/components/lar/SubPage";
import { Button, CopyButton, Stars } from "@/components/lar/ui";
import { firstName, getPublicLink, openExternal, whatsappLink } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/pagina")({ component: Pagina });

function Pagina() {
  useTitle("Minha página · Lustrei");
  const { data } = useStore();
  const profile = data.profile!;
  const publicLink = getPublicLink(profile.slug);
  const message = `Oi! Estas são minhas avaliações no Lustrei: ${publicLink} . Para marcar faxina comigo, toque em "Pedir faxina com" na página.`;
  return (
    <SubPage title="Minha página" intro="Mostra suas estrelas. Quem abre pode pedir faxina para você.">
      <section className="card-lar flex flex-col gap-3 p-5" aria-label="Mandar minha página">
        <p className="break-all font-display text-[24px] font-extrabold text-primary">{publicLink.replace(/^https?:\/\//, "")}</p>
        <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(null, message))}>
          Mandar no WhatsApp
        </Button>
        <CopyButton value={publicLink} label="Copiar endereço" client={false} />
        <Link to="/$slug" params={{ slug: profile.slug }} className="flex min-h-12 items-center justify-center gap-2 text-[17px] font-extrabold text-primary">
          Ver como a cliente vê <ExternalLink className="size-5" aria-hidden="true" />
        </Link>
      </section>
      <IdentityCard />
      {data.reviews.length > 0 ? (
        <section className="card-lar flex flex-col gap-4 p-5" aria-labelledby="avaliacoes-title">
          <h2 id="avaliacoes-title" className="flex items-center gap-2 font-display text-[26px] font-bold">
            <ShieldCheck className="size-6 text-primary" aria-hidden="true" /> Quem já chamou
          </h2>
          {data.reviews.slice(0, 10).map((review) => (
            <div key={review.id} className="border-t-2 border-mist pt-3 first-of-type:border-0 first-of-type:pt-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[18px] font-extrabold">{firstName(review.name)}</h3>
                <Stars value={review.rating} />
              </div>
              {review.quote ? <p className="mt-2 text-[17px] italic text-stone">“{review.quote}”</p> : null}
            </div>
          ))}
        </section>
      ) : null}
    </SubPage>
  );
}
