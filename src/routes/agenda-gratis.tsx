import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Repeat2, ChevronRight, ClipboardList, FileText, HeartHandshake, Lock, QrCode, Wallet } from "lucide-react";
import { HelpButton } from "@/components/lar/Easy";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { PhoneShot, SiteTop } from "@/components/lar/SiteTop";
import { SOON_CITIES } from "@/lib/coverage";
import { formatBRL, PLAN_PRICE } from "@/lib/model";
import { SITE_PAGES } from "@/lib/sitePages";
import { AGENDA_FAQS, AGENDA_GOOD, AGENDA_TEXT, AGENDA_TITLE } from "@/lib/siteText";
import { inStoreApp } from "@/lib/storeApp";
import { liveEnabled } from "@/lib/supabase";
import { usePageMeta } from "@/lib/usePageMeta";
import { useTopColor } from "@/lib/useTopColor";

export const Route = createFileRoute("/agenda-gratis")({ component: AgendaGratis });

const icons = [Repeat2, HeartHandshake, QrCode, Wallet, FileText];

/** Para a diarista que já tem as clientes dela e só quer se organizar. Os textos ficam em siteText.ts. */
function AgendaGratis() {
  usePageMeta(SITE_PAGES.agenda);
  useTopColor("primary");
  const startTo = liveEnabled ? "/comecar" : "/demo";
  const enterTo = liveEnabled ? "/entrar" : "/demo";
  const start = (
    <Link to={startTo} className="flex min-h-[68px] items-center justify-center gap-2 rounded-[22px] bg-manga px-6 text-[22px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]">
      Começar grátis <ArrowRight className="size-6" aria-hidden="true" />
    </Link>
  );
  return (
    <div className="min-h-screen bg-background">
      <div data-speech>
        <header className="bg-linear-to-br from-primary to-brand-deep px-5 pb-10 pt-5 text-primary-foreground sm:px-10">
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            <SiteTop enterTo={enterTo} />
            <div>
              <h1 className="font-display text-[40px] font-extrabold leading-[1.05] sm:text-[54px]">{AGENDA_TITLE}</h1>
              <p className="mt-4 text-[21px] font-bold leading-8 text-white">{AGENDA_TEXT}</p>
            </div>
            {start}
            <Link to={enterTo} className="text-center text-[18px] font-extrabold text-white underline underline-offset-4">
              Já tenho conta: entrar
            </Link>
          </div>
        </header>

        <main className="mx-auto flex max-w-3xl flex-col gap-10 px-5 py-10 sm:px-8">
          <section className="grid items-center gap-8 sm:grid-cols-[1fr_auto]" aria-labelledby="faz-title">
            <div>
              <h2 id="faz-title" className="font-display text-[32px] font-extrabold leading-tight">O que você faz de graça</h2>
              <ul className="mt-5 flex flex-col gap-5">
                {AGENDA_GOOD.map(({ title, text }, index) => {
                  const Icon = icons[index] ?? Repeat2;
                  return (
                    <li key={title} className="flex items-start gap-4">
                      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
                        <Icon className="size-6" aria-hidden="true" />
                      </span>
                      <span>
                        <span className="block text-[20px] font-extrabold leading-tight">{title}</span>
                        <span className="mt-1 block text-[18px] font-semibold text-foreground/80">{text}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <PhoneShot src="/telas/agenda-diarista.webp" height={788} alt="Tela do Lustrei com a agenda da semana e a faxina de uma cliente fixa." />
          </section>

          <section className="flex items-start gap-4 rounded-[22px] bg-brand-pale p-5 text-brand-deep" aria-labelledby="suas-title">
            <Lock className="mt-1 size-8 shrink-0" aria-hidden="true" />
            <div>
              <h2 id="suas-title" className="text-[22px] font-extrabold leading-tight">Suas clientes são só suas</h2>
              <p className="mt-1 text-[18px] font-semibold">Não mandamos propaganda para elas nem mostramos para outras diaristas.</p>
            </div>
          </section>

          <Link to="/sou-diarista" className="card-lar flex items-center gap-4 p-5 transition active:scale-[0.98]">
            <ClipboardList className="size-9 shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1">
              <span className="block text-[21px] font-extrabold leading-tight">Quer clientes novas também?</span>
              <span className="mt-1 block text-[18px] font-semibold text-foreground/80">
                {inStoreApp ? "Receba pedidos de faxina nos seus dias livres." : `Receba pedidos nos seus dias livres. Tem dias grátis para testar e depois custa ${formatBRL(PLAN_PRICE)} por mês, só se você quiser.`}
              </span>
            </span>
            <ChevronRight className="size-6 shrink-0 text-primary" aria-hidden="true" />
          </Link>

          <section aria-labelledby="duvidas-title">
            <h2 id="duvidas-title" className="font-display text-[32px] font-extrabold">Dúvidas</h2>
            <div className="mt-4 flex flex-col gap-3">
              {[...AGENDA_FAQS, { q: "Em quais cidades posso me cadastrar?", a: `Hoje o cadastro está aberto em São Paulo, ${SOON_CITIES}.` }].map(({ q, a }) => (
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
          </section>

          {start}
          <HelpButton text="Oi! Sou diarista e quero usar a agenda grátis do Lustrei." />
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}
