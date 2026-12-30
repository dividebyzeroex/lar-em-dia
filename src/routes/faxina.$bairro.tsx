// Página de um bairro (/faxina/moema): quem chega do Google já vê as diaristas que atendem ali e pede no bairro certo.
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowRight, Check, ChevronRight, MapPin, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { FreePros } from "@/components/lar/FreePros";
import { HelpButton } from "@/components/lar/Easy";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { SiteTop } from "@/components/lar/SiteTop";
import { hoodDescription, hoodFaqs, hoodPage, hoodPath, hoodTitle } from "@/lib/hoodPages";
import { getServiceTypes, isDemoMarket } from "@/lib/market";
import { formatBRLShort, SERVICE_TYPES, TURN_ID, type ServiceType } from "@/lib/model";
import { rememberOrigin } from "@/lib/origin";
import { usePageMeta } from "@/lib/usePageMeta";
import { useTopColor } from "@/lib/useTopColor";

export const Route = createFileRoute("/faxina/$bairro")({
  beforeLoad: ({ params }) => {
    if (!hoodPage(params.bairro)) throw redirect({ to: "/", replace: true });
  },
  component: Bairro,
});

const steps = ["Escolha o dia e a diarista, ou peça para todas.", "Veja o preço e o perfil antes de marcar.", "Pague direto para ela, no Pix, depois da faxina."];

/** A visita começou nesta página? (veio do Google ou de um link, e não de dentro do site) */
function landedHere(path: string): boolean {
  const first = performance.getEntriesByType("navigation")[0];
  return Boolean(first && new URL(first.name).pathname.replace(/\/$/, "") === path);
}

function Bairro() {
  const page = hoodPage(Route.useParams().bairro)!;
  const path = hoodPath(page);
  usePageMeta({ title: hoodTitle(page), description: hoodDescription(page), path });
  useTopColor("primary");
  const [types, setTypes] = useState<ServiceType[]>(SERVICE_TYPES);
  // Os mínimos vêm do banco: antes disso, melhor não mostrar preço nenhum.
  const [priced, setPriced] = useState(false);
  useEffect(() => {
    void getServiceTypes().then((list) => {
      setTypes(list);
      setPriced(true);
    });
  }, []);
  // Conta os pedidos que nasceram desta página ("De onde vieram", no painel).
  useEffect(() => {
    if (landedHere(path)) rememberOrigin(`bairro-${page.slug}`);
  }, [path, page.slug]);
  const shown = types.filter((type) => type.id !== TURN_ID);

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-linear-to-br from-primary to-brand-deep px-5 pb-10 pt-5 text-primary-foreground sm:px-10">
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <SiteTop enterTo={isDemoMarket() ? "/demo" : "/entrar"} />
          <div>
            <p className="flex items-center gap-2 text-[17px] font-extrabold">
              <MapPin className="size-5 shrink-0" aria-hidden="true" /> {page.name}, São Paulo
            </p>
            <h1 className="mt-1 font-display text-[40px] font-extrabold leading-[1.05] sm:text-[54px]">Diarista {page.where}</h1>
            <p className="mt-3 text-[21px] font-bold leading-8 text-white">{page.intro}</p>
          </div>
          <Link
            to="/pedir"
            search={{ bairro: page.name }}
            className="flex min-h-[72px] items-center justify-center gap-3 rounded-[22px] bg-manga px-4 text-[24px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
          >
            <Sparkles className="size-7 shrink-0" aria-hidden="true" /> Pedir faxina
          </Link>
          <p className="-mt-3 text-center text-[17px] font-extrabold">Pedir é grátis. Sem senha e sem cartão.</p>
        </div>
      </header>

      <main className="pb-12">
        <FreePros key={page.slug} types={shown} place={{ name: page.name, title: `Quem atende ${page.where}` }} />

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="dicas-title">
          <h2 id="dicas-title" className="font-display text-[32px] font-extrabold leading-tight">{page.tipsTitle}</h2>
          <ul className="mt-4 flex flex-col gap-3">
            {page.tips.map((tip) => (
              <li key={tip.title} className="card-lar p-5">
                <h3 className="text-[20px] font-extrabold">{tip.title}</h3>
                <p className="mt-1 text-[18px] font-semibold text-foreground/85">{tip.text}</p>
              </li>
            ))}
          </ul>
        </section>

        {priced ? <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="precos-title">
          <h2 id="precos-title" className="font-display text-[32px] font-extrabold leading-tight">Quanto custa</h2>
          <p className="mt-2 text-[19px] font-semibold">Cada diarista define o próprio preço. Estes são os mínimos do Lustrei:</p>
          <ul className="mt-4 flex flex-col gap-2">
            {shown.slice(0, 3).map((type) => (
              <li key={type.id} className="flex min-h-16 items-center gap-3 rounded-[20px] border-2 border-mist bg-card px-3">
                <ServiceIcon icon={type.icon} className="size-11" />
                <span className="flex-1 text-[19px] font-extrabold">{type.name}</span>
                <span className="text-right">
                  <span className="block text-[14px] font-bold text-foreground/70">a partir de</span>
                  <span className="block font-display text-[22px] font-extrabold text-primary">{formatBRLShort(type.minPrice)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section> : null}

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="como-title">
          <h2 id="como-title" className="font-display text-[32px] font-extrabold leading-tight">Como funciona</h2>
          <ul className="mt-4 flex flex-col gap-2 text-[19px] font-bold">
            {steps.map((step) => (
              <li key={step} className="flex items-start gap-2">
                <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" /> {step}
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="duvidas-title">
          <h2 id="duvidas-title" className="font-display text-[32px] font-extrabold">Dúvidas</h2>
          <div className="mt-4 flex flex-col gap-3">
            {hoodFaqs(page).map(({ q, a }) => (
              <details key={q} className="group rounded-2xl border-2 border-mist bg-card p-5">
                <summary className="cursor-pointer list-none text-[20px] font-extrabold marker:hidden">
                  <span className="flex items-center justify-between gap-3">
                    {q}
                    <ChevronRight className="size-6 shrink-0 text-primary transition group-open:rotate-90" aria-hidden="true" />
                  </span>
                </summary>
                <p className="mt-3 text-[19px] font-semibold text-foreground/85">{a}</p>
              </details>
            ))}
          </div>
          <div className="mt-6">
            <HelpButton text={`Oi! Quero pedir uma faxina ${page.where} e estou com uma dúvida.`} label="Perguntar no WhatsApp" />
          </div>
        </section>

        <nav className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-label="Bairros perto">
          <h2 className="font-display text-[28px] font-extrabold leading-tight">Aqui perto também</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {page.near.map((slug) => hoodPage(slug)!).map((near) => (
              <li key={near.slug}>
                <Link to="/faxina/$bairro" params={{ bairro: near.slug }} className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border-2 border-mist bg-card px-4 text-[18px] font-extrabold text-primary">
                  Diarista {near.where} <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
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
