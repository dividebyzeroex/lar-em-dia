import { createFileRoute, Link } from "@tanstack/react-router";
import { isServedCity } from "@/lib/coverage";
import { areaSummary } from "@/lib/places";
import { ClipboardList, Loader2, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { countStep } from "@/lib/funnel";
import { ProSummary, Shell } from "@/components/lar/ClientShell";
import { FlagButton } from "@/components/lar/FlagPerson";
import { IdentityNote } from "@/components/lar/Identity";
import { ReferenceList } from "@/components/lar/References";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { Badge, Button } from "@/components/lar/ui";
import { getPublicProfile, isDemoMarket, type PublicProfile } from "@/lib/market";
import { firstName } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/$slug")({ component: PublicPro });

function sinceLabel(since: string): string | null {
  const date = new Date(since);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
}

// Página de reputação da diarista. Faxina se pede sempre pelo leilão, em /pedir.
function PublicPro() {
  const { slug } = Route.useParams();
  const demo = isDemoMarket();
  const { mode, userId, data } = useStore();
  const signedIn = mode === "demo" || Boolean(userId);
  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  useTitle(profile ? `${profile.fullName} no Lustrei` : "Lustrei");

  useEffect(() => {
    let alive = true;
    void getPublicProfile(slug).then((result) => {
      if (!alive) return;
      setProfile(result);
      if (result) countStep("pagina");
    });
    return () => {
      alive = false;
    };
  }, [slug]);

  if (profile === undefined) {
    return (
      <Shell demo={demo}>
        <div className="flex flex-1 items-center justify-center text-primary" role="status">
          <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          <span className="sr-only">Carregando</span>
        </div>
      </Shell>
    );
  }

  if (profile === null) {
    return (
      <Shell demo={demo}>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <h1 className="font-display text-3xl font-extrabold">Perfil não encontrado</h1>
          <p className="text-[17px] text-stone">Confira o endereço. Você também pode solicitar uma faxina e escolher entre as diaristas disponíveis.</p>
          <Link to="/pedir" className="mt-2 font-extrabold text-primary underline">
            Solicitar faxina
          </Link>
        </div>
      </Shell>
    );
  }

  const first = firstName(profile.fullName);
  const mine = data.profile?.slug === profile.slug;
  // Só o cadastro está aberto na cidade dela: ainda não dá para pedir.
  const soon = !demo && ![profile.city, ...(profile.extraCities ?? [])].some(isServedCity);
  const since = sinceLabel(profile.since);
  const area = areaSummary(profile.neighborhoods, profile.city, profile.extraCities ?? []);

  return (
    <Shell demo={demo}>
      <div className="flex flex-1 flex-col bg-foam">
        <div className="bg-linear-to-br from-primary to-brand-deep px-5 pb-6 pt-6 text-primary-foreground">
          <ProSummary pro={profile} light />
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge tone="verified" client>
              <ShieldCheck className="mr-1 size-4" aria-hidden="true" /> Você paga direto para ela, no Pix
            </Badge>
            {since ? (
              <Badge tone="waiting" client>
                No Lustrei desde {since}
              </Badge>
            ) : null}
          </div>
          {area ? (
            <p className="mt-3 flex items-center gap-2 text-[16px] font-bold">
              <MapPin className="size-5 shrink-0" aria-hidden="true" /> {area}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-5 px-5 pb-8 pt-5">
          {soon ? (
            <p className="rounded-2xl bg-warning-bg p-4 text-[16px] font-bold text-warning">O Lustrei ainda não recebe pedidos em {profile.city}.</p>
          ) : !profile.active ? (
            <p className="rounded-2xl bg-warning-bg p-4 text-[16px] font-bold text-warning">{first} não está recebendo pedidos agora.</p>
          ) : null}

          {profile.identityAt ? <IdentityNote first={first} at={profile.identityAt} /> : null}

          {profile.services.length > 0 ? (
            <section className="card-lar flex flex-col gap-3 p-5">
              <h2 className="font-display text-[22px] font-bold">O que {first} faz</h2>
              <ul className="flex flex-col gap-2">
                {profile.services.map((service) => (
                  <li key={service.id} className="flex items-center gap-3">
                    <ServiceIcon icon={service.icon} className="size-10" />
                    <span className="text-[17px] font-extrabold">{service.name}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <ReferenceList first={first} items={profile.referenceList ?? []} total={profile.references ?? 0} />

          <section className="flex flex-col gap-3">
            <h2 className="font-display text-[22px] font-bold">O que as clientes dizem</h2>
            {profile.reviews.length === 0 ? (
              <p className="card-lar p-4 text-[16px] text-stone">{first} ainda não tem avaliação de faxina feita pelo Lustrei.</p>
            ) : (
              profile.reviews.map((review) => (
                <blockquote key={review.id} className="card-lar p-4 text-[16px]">
                  <span className="text-sol" aria-label={`${review.rating} de 5 estrelas`}>
                    {"★".repeat(review.rating)}
                  </span>
                  {review.quote ? <> “{review.quote}”</> : null}
                  {review.tags.length > 0 ? <p className="mt-1 text-[14px] text-stone">{review.tags.join(" · ")}</p> : null}
                  <footer className="mt-1 text-[14px] font-bold text-stone">{review.name}</footer>
                </blockquote>
              ))
            )}
          </section>

          {soon ? null : (
          <section className="rounded-3xl bg-night p-5 text-primary-foreground">
            <h2 className="flex items-center gap-2 text-[18px] font-extrabold text-mint">
              <ClipboardList className="size-5" aria-hidden="true" /> Como chamar {first}
            </h2>
            {profile.active ? (
              <>
                <p className="mt-2 text-[16px]">Peça direto para {first}: só ela recebe o pedido, responde com o preço e você confirma. Se ela não puder no dia, você abre para outras diaristas.</p>
                <Link to="/pedir" search={{ diarista: profile.slug }} className="mt-4 block">
                  <Button client variant="success" icon={<Sparkles className="size-5" aria-hidden="true" />}>
                    Pedir faxina com {first}
                  </Button>
                </Link>
                <Link to="/pedir" className="mt-3 block text-center text-[15px] font-extrabold text-mint underline">
                  Prefiro ver todas as diaristas
                </Link>
              </>
            ) : (
              <>
                <p className="mt-2 text-[16px]">
                  {first} não está recebendo pedidos agora. Faça um pedido para todas: as diaristas que podem ir mandam o preço, e você escolhe.
                </p>
                <Link to="/pedir" className="mt-4 block">
                  <Button client variant="success" icon={<Sparkles className="size-5" aria-hidden="true" />}>
                    Solicitar faxina
                  </Button>
                </Link>
              </>
            )}
          </section>
          )}
          {mine ? null : <FlagButton target={{ from: "pagina", slug: profile.slug }} name={first} canBlock={signedIn} />}
        </div>
      </div>
    </Shell>
  );
}
