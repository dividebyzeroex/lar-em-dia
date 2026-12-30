// Página de um tipo de faxina (/servico/faxina-pesada): o que inclui, quanto custa e quem está livre.
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { Check, Clock3, X } from "lucide-react";
import { useEffect, useState } from "react";
import { FreePros } from "@/components/lar/FreePros";
import { HelpButton } from "@/components/lar/Easy";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { SiteTop } from "@/components/lar/SiteTop";
import { getServiceTypes, isDemoMarket } from "@/lib/market";
import { formatBRLShort, SERVICE_TYPES, TURN_ID, type ServiceType } from "@/lib/model";
import { serviceLists, serviceMeta, servicePage } from "@/lib/servicePages";
import { usePageMeta } from "@/lib/usePageMeta";
import { useTopColor } from "@/lib/useTopColor";

export const Route = createFileRoute("/servico/$tipo")({
  beforeLoad: ({ params }) => {
    if (!servicePage(params.tipo)) throw redirect({ to: "/", replace: true });
  },
  component: Servico,
});

const titleClass = "font-display text-[28px] font-extrabold leading-tight tracking-[-0.015em]";

function Servico() {
  const page = servicePage(Route.useParams().tipo)!;
  usePageMeta(serviceMeta(page));
  useTopColor("cliente");
  const [types, setTypes] = useState<ServiceType[]>(SERVICE_TYPES);
  // Os mínimos vêm do banco: antes disso, melhor não mostrar preço nenhum.
  const [priced, setPriced] = useState(false);
  useEffect(() => {
    void getServiceTypes().then((list) => {
      setTypes(list);
      setPriced(true);
    });
  }, []);
  const now = priced ? types.find((type) => type.id === page.id) : undefined;
  const { includes, excludes } = serviceLists(page);

  return (
    <div className="min-h-screen bg-background">
      <header className="lado-cliente bg-foam pb-8 pt-5 text-foreground sm:pb-12">
        <div className="mx-auto flex max-w-3xl flex-col gap-7 px-5 sm:px-8">
          <SiteTop enterTo={isDemoMarket() ? "/demo" : "/entrar"} />
          <div className="[--font-title:var(--font-text)]">
            <h1 className="max-w-[17ch] font-display text-[clamp(34px,9.6vw,54px)] font-bold leading-[1.02] tracking-[-0.03em]">{page.heading}</h1>
            <p className="mt-4 max-w-[46ch] text-[19px] font-semibold leading-snug">{page.intro}</p>
            {now ? (
              <p className="mt-5 flex flex-wrap items-baseline gap-x-3 text-[18px] font-bold">
                <span>
                  A partir de <strong className="text-[30px] font-extrabold">{formatBRLShort(now.minPrice)}</strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock3 className="size-5" aria-hidden="true" /> cerca de {now.hours} horas
                </span>
              </p>
            ) : null}
            <Link to="/pedir" search={{ tipo: page.id }} className="mt-6 flex min-h-16 max-w-md items-center justify-center rounded-2xl bg-primary px-4 text-[21px] font-extrabold text-primary-foreground transition active:scale-[0.99]">
              Pedir preço
            </Link>
            <p className="mt-2 text-[16px] font-semibold">Pedir é grátis. Só na cidade de São Paulo.</p>
          </div>
        </div>
      </header>

      <main className="pb-12 [--font-title:var(--font-text)] [--radius:0.5rem] [&_.card-lar]:rounded-[14px]">
        <section className="mx-auto grid max-w-3xl gap-8 px-5 pt-10 sm:grid-cols-2 sm:px-8">
          <div>
            <h2 className={titleClass}>O que inclui</h2>
            <ul className="mt-4 flex flex-col gap-2.5 text-[18px] font-semibold">
              {includes.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" /> {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className={titleClass}>O que não inclui</h2>
            <ul className="mt-4 flex flex-col gap-2.5 text-[18px] font-semibold">
              {excludes.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <X className="mt-1 size-5 shrink-0 text-stone" aria-hidden="true" /> {item}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {now ? (
          <div className="mx-auto max-w-3xl px-5 pt-12 sm:px-8">
            <FreePros key={page.id} types={types.filter((type) => type.id !== TURN_ID)} initial={page.id} />
          </div>
        ) : null}

        <section className="mx-auto max-w-3xl px-5 pt-12 sm:px-8" aria-labelledby="antes-title">
          <h2 id="antes-title" className={titleClass}>Antes de pedir</h2>
          <dl className="mt-4 flex flex-col gap-5">
            {page.tips.map((tip) => (
              <div key={tip.title}>
                <dt className="text-[20px] font-extrabold leading-tight">{tip.title}</dt>
                <dd className="mt-1 text-[18px] font-semibold text-foreground/85">{tip.text}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-7">
            <HelpButton text={`Oi! Estou com uma dúvida sobre ${page.name.toLowerCase()}.`} label="Perguntar no WhatsApp" />
          </div>
        </section>

        <nav className="mx-auto max-w-3xl px-5 pt-12 sm:px-8" aria-labelledby="outras-title">
          <h2 id="outras-title" className={titleClass}>Veja também</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {page.near.map((slug) => servicePage(slug)!).map((near) => (
              <li key={near.slug}>
                <Link to="/servico/$tipo" params={{ tipo: near.slug }} className="flex min-h-12 items-center rounded-xl border-2 border-mist bg-card px-4 text-[17px] font-extrabold text-primary">
                  {near.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </main>
      <SiteFooter />
    </div>
  );
}
