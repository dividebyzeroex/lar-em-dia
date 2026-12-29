import { inStoreApp } from "@/lib/storeApp";
import { useTopColor } from "@/lib/useTopColor";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown, ChevronRight, Handshake, KeyRound, Store, UserRound, Zap, type LucideIcon } from "lucide-react";
import { BackupPanel } from "@/components/lar/BackupPanel";
import { FreePros } from "@/components/lar/FreePros";
import { HOOD_PAGES } from "@/lib/hoodPages";
import { ClientSteps } from "@/components/lar/ClientSteps";
import { HelpButton } from "@/components/lar/Easy";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { SiteTop } from "@/components/lar/SiteTop";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { expressStatus, savedExpress, type ExpressView } from "@/lib/express";
import { SERVICE_TYPES, TURN_ID, firstName, formatBRLShort } from "@/lib/model";
import { isStandalone } from "@/lib/install";
import { getClientMemory, getServiceTypes, type SavedRequest } from "@/lib/market";
import { useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";
import { countStep } from "@/lib/funnel";
import { useAppSettings } from "@/lib/settings";
import { SERVICE_PAGES } from "@/lib/servicePages";
import { SITE_PAGES } from "@/lib/sitePages";
import { HOME_FAQS, HOME_TEXT, HOME_TITLE } from "@/lib/siteText";
import { usePageMeta } from "@/lib/usePageMeta";

export const Route = createFileRoute("/")({ component: Landing });

/** Portas de quem não veio pedir faxina para casa. No app da loja, só a da diarista. */
const doors = [
  { to: "/sou-diarista", icon: UserRound, title: "Sou diarista", text: "Quero receber pedidos de faxina" },
  { to: "/negocios", icon: Store, title: "Tenho empresa", text: "Escritório, loja, imobiliária" },
  { to: "/temporada", icon: KeyRound, title: "Alugo por temporada", text: "Limpeza entre um hóspede e outro" },
  { to: "/empresas", icon: Handshake, title: "Quero ser parceiro", text: "Condomínios e quem indica diaristas" },
].filter(({ to }) => !inStoreApp || to === "/sou-diarista") as { to: "/sou-diarista" | "/negocios" | "/temporada" | "/empresas"; icon: LucideIcon; title: string; text: string }[];

const moreClass = "flex min-h-14 w-full items-center justify-center gap-1.5 text-[18px] font-extrabold text-primary";

/** Só na tela inicial: títulos na letra do texto e cantos mais retos. A marca, no topo, não muda. */
const sober = "[--font-title:var(--font-text)] [--radius:0.5rem] [&_.card-lar]:rounded-[14px]";

const FIRST_FAQS = 4;

function Landing() {
  usePageMeta(SITE_PAGES.home);
  useTopColor("night");
  useEffect(() => countStep("inicial"), []);
  const [types, setTypes] = useState(SERVICE_TYPES);
  // Os preços vêm do banco: antes disso, melhor não mostrar preço nenhum.
  const [priced, setPriced] = useState(false);
  useEffect(() => {
    void getServiceTypes().then((list) => {
      setTypes(list);
      setPriced(true);
    });
  }, []);
  const shown = types.filter((type) => type.id !== TURN_ID);
  const [allPrices, setAllPrices] = useState(false);
  const [allFaqs, setAllFaqs] = useState(false);
  // O botão de pedir fica sempre à mão: quando o de cima sai da tela, aparece outro embaixo.
  const mainCta = useRef<HTMLDivElement>(null);
  const [ctaAway, setCtaAway] = useState(false);
  useEffect(() => {
    if (!mainCta.current || !("IntersectionObserver" in window)) return;
    const watcher = new IntersectionObserver(([entry]) => setCtaAway(Boolean(entry && !entry.isIntersecting && entry.boundingClientRect.top < 0)));
    watcher.observe(mainCta.current);
    return () => watcher.disconnect();
  }, []);
  const { express } = useAppSettings();
  const enterTo = liveEnabled ? "/entrar" : "/demo";
  const [entering, setEntering] = useState(false);
  const openEnter = () => {
    setEntering(true);
    window.setTimeout(() => document.getElementById("entrar-opcoes")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };
  return (
    <div className={ctaAway ? "min-h-screen bg-background pb-[88px]" : "min-h-screen bg-background"}>
      <div data-speech>
        <header className="bg-night pb-8 pt-5 text-primary-foreground sm:pb-14">
          <div className="mx-auto flex max-w-3xl flex-col gap-7 px-5 sm:px-8">
            <SiteTop enterTo={enterTo} onEnter={openEnter} quiet />
            <ExpressResume />
            <WelcomeBack />
            {entering ? <EnterOptions enterTo={enterTo} /> : null}
            <div className={sober}>
              <h1 className="max-w-[13ch] font-display text-[clamp(38px,11vw,62px)] font-extrabold leading-[1.04] tracking-[-0.025em]">{HOME_TITLE}</h1>
              <p className="mt-4 max-w-[34ch] text-[20px] font-semibold leading-snug text-brand-soft">{HOME_TEXT}</p>
              <div ref={mainCta} className="mt-7 max-w-md">
                <Link to="/pedir" className="flex min-h-16 items-center justify-center rounded-2xl bg-manga px-4 text-[22px] font-extrabold text-night transition active:scale-[0.99]">
                  Pedir faxina
                </Link>
                {express ? (
                  <Link to="/faxina-express" className="mt-3 flex min-h-[72px] items-center gap-3 rounded-2xl border-2 border-[#5ff0d0] px-4 py-2 text-primary-foreground transition active:scale-[0.99]">
                    <Zap className="size-7 shrink-0 text-[#5ff0d0]" aria-hidden="true" />
                    <span>
                      <span className="block text-[20px] font-extrabold leading-tight">Faxina express</span>
                      <span className="block text-[16px] font-semibold leading-snug text-brand-soft">Sem esperar propostas: a primeira que aceitar</span>
                    </span>
                  </Link>
                ) : null}
              </div>
              <div className="mt-2 flex max-w-md flex-wrap items-center justify-between gap-x-4 text-[16px] font-semibold text-brand-soft">
                <span>Pedir é grátis. Só na cidade de São Paulo.</span>
                <Link to="/sou-diarista" className="flex min-h-11 items-center font-extrabold text-primary-foreground underline underline-offset-4">
                  Sou diarista
                </Link>
              </div>
            </div>
          </div>
        </header>

        <main className={sober}>
          <BackupPanel className="mx-5 mt-5 max-w-[704px] sm:mx-auto" />
          <SiteNotice audience="clientes" className="mx-5 mt-5 max-w-[704px] bg-sol-tint font-bold text-sol sm:mx-auto" />
          <FreePros types={shown} />
          <ClientSteps />

          {priced ? <section className="mx-auto max-w-3xl px-5 pt-12 sm:px-8" aria-labelledby="precos-title">
            <h2 id="precos-title" className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.015em]">Preços a partir de</h2>
            <ul className="card-lar mt-4 divide-y-2 divide-mist">
              {(allPrices ? shown : shown.slice(0, 3)).map((type) => (
                <li key={type.id}>
                  <Link to="/pedir" search={{ tipo: type.id }} className="flex min-h-[68px] items-center gap-3 px-4 py-2">
                    <ServiceIcon icon={type.icon} className="size-11" />
                    <span className="flex-1 text-[19px] font-extrabold leading-tight">{type.name}</span>
                    <span className="font-display text-[23px] font-extrabold text-primary">R$ {type.minPrice}</span>
                    <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
                  </Link>
                </li>
              ))}
              {!allPrices && shown.length > 3 ? (
                <li>
                  <button type="button" onClick={() => setAllPrices(true)} className={moreClass}>
                    Ver mais {shown.length - 3} <ChevronDown className="size-5" aria-hidden="true" />
                  </button>
                </li>
              ) : null}
            </ul>
          </section> : null}

          <section className="mx-auto max-w-3xl px-5 pt-12 sm:px-8" aria-labelledby="duvidas-title">
            <h2 id="duvidas-title" className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.015em]">Dúvidas</h2>
            <div className="card-lar mt-4 divide-y-2 divide-mist">
              {(allFaqs ? HOME_FAQS : HOME_FAQS.slice(0, FIRST_FAQS)).map(({ q, a }) => (
                <details key={q} className="group px-4">
                  <summary className="cursor-pointer list-none py-4 text-[19px] font-extrabold leading-snug marker:hidden">
                    <span className="flex items-center justify-between gap-3">
                      {q}
                      <ChevronRight className="size-6 shrink-0 text-primary transition group-open:rotate-90" aria-hidden="true" />
                    </span>
                  </summary>
                  <p className="pb-5 text-[18px] font-semibold text-foreground/85">{a}</p>
                </details>
              ))}
              {allFaqs ? null : (
                <button type="button" onClick={() => setAllFaqs(true)} className={moreClass}>
                  Ver mais {HOME_FAQS.length - FIRST_FAQS} <ChevronDown className="size-5" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="mt-4">
              <HelpButton text="Oi! Quero pedir uma faxina e estou com uma dúvida." label="Perguntar no WhatsApp" />
            </div>
          </section>

          <nav className="mx-auto max-w-3xl px-5 pt-12 sm:px-8" aria-labelledby="servicos-title">
            <h2 id="servicos-title" className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.015em]">O que cada faxina inclui</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {SERVICE_PAGES.map((page) => (
                <li key={page.slug}>
                  <Link to="/servico/$tipo" params={{ tipo: page.slug }} className="flex min-h-12 items-center rounded-xl border-2 border-mist bg-card px-4 text-[17px] font-extrabold text-primary">
                    {page.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="mx-auto max-w-3xl px-5 pt-12 sm:px-8" aria-labelledby="bairros-title">
            <h2 id="bairros-title" className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.015em]">Veja no seu bairro</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {HOOD_PAGES.map((page) => (
                <li key={page.slug}>
                  <Link to="/faxina/$bairro" params={{ bairro: page.slug }} className="flex min-h-12 items-center rounded-xl border-2 border-mist bg-card px-4 text-[17px] font-extrabold text-primary">
                    {page.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="mx-auto max-w-3xl px-5 pb-12 pt-12 sm:px-8" aria-labelledby="outros-title">
            <h2 id="outros-title" className="font-display text-[28px] font-extrabold leading-tight tracking-[-0.015em]">{inStoreApp ? "Para diaristas" : "Para diaristas e empresas"}</h2>
            <ul className="card-lar mt-4 divide-y-2 divide-mist">
              {doors.map(({ to, icon: Icon, title, text }) => (
                <li key={to}>
                  <Link to={to} className="flex min-h-[72px] items-center gap-3 px-4 py-3">
                    <Icon className="size-7 shrink-0 text-primary" aria-hidden="true" />
                    <span className="flex-1">
                      <span className="block text-[19px] font-extrabold leading-tight">{title}</span>
                      <span className="block text-[16px] font-semibold leading-snug text-foreground/80">{text}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </main>
      </div>
      <SiteFooter />
      {ctaAway ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-mist bg-card/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <Link to="/pedir" className="mx-auto flex min-h-14 max-w-md items-center justify-center rounded-[14px] bg-manga px-4 text-[21px] font-extrabold text-night">
            Pedir faxina
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** Quem já tem conta escolhe a sua porta. */
function EnterOptions({ enterTo }: { enterTo: "/entrar" | "/demo" }) {
  return (
    <div id="entrar-opcoes" className="bubble-in grid grid-cols-2 gap-3 rounded-[22px] bg-primary p-3">
      <p className="col-span-2 text-[18px] font-extrabold text-primary-foreground">Você é:</p>
      <Link to="/minha-conta" className="flex min-h-16 items-center justify-center rounded-2xl bg-card px-3 text-center text-[19px] font-extrabold text-primary">
        Cliente
      </Link>
      <Link to={enterTo} className="flex min-h-16 items-center justify-center rounded-2xl bg-card px-3 text-center text-[19px] font-extrabold text-primary">
        Diarista
      </Link>
      {inStoreApp ? null : <><Link to="/meu-negocio" className="col-span-2 flex min-h-14 items-center justify-center rounded-2xl bg-card px-3 text-center text-[18px] font-extrabold text-primary">
        Empresa que pede faxina
      </Link>
      <Link to="/parceiro" className="col-span-2 flex min-h-14 items-center justify-center rounded-2xl bg-card px-3 text-center text-[18px] font-extrabold text-primary">
        Parceiro que indica diaristas
      </Link></>}
    </div>
  );
}

/** Busca da Faxina express aberta neste celular: quem saiu da tela volta por aqui. */
function ExpressResume() {
  const [view, setView] = useState<ExpressView | null>(null);
  useEffect(() => {
    const ref = savedExpress();
    if (!ref) return;
    let alive = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      void expressStatus(ref).then((next) => alive && next !== undefined && setView(next));
    };
    load();
    const timer = window.setInterval(load, 10_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  if (view?.status !== "buscando") return null;
  const offer = view.offers.find((item) => item.status === "ativa");
  return (
    <Link to="/faxina-express" className="flex min-h-16 items-center gap-3 rounded-3xl bg-[#5ff0d0] p-4 text-[#04211c] shadow-float">
      <Zap className="size-7 shrink-0" aria-hidden="true" />
      <span className="flex-1" role="status">
        <span className="block text-[20px] font-extrabold leading-tight">{offer ? `${offer.pro.name} aceitou por ${formatBRLShort(offer.price)}` : "Sua busca está aberta"}</span>
        <span className="block text-[17px] font-bold">{offer ? "Toque para ver e fechar" : "Procurando diaristas. Toque para acompanhar"}</span>
      </span>
      <ArrowRight className="size-6 shrink-0" aria-hidden="true" />
    </Link>
  );
}

/** Quem já usou o Lustrei neste celular vê logo onde continuar, sem procurar. */
function WelcomeBack() {
  const navigate = useNavigate();
  const { status, data } = useStore();
  const [lastRequest, setLastRequest] = useState<SavedRequest | null>(null);
  const proName = status === "ready" && data.profile?.name ? firstName(data.profile.name) : null;

  useEffect(() => {
    setLastRequest(getClientMemory()?.requests[0] ?? null);
  }, []);

  // Aberto pelo atalho na tela do celular: a diarista vai direto para a agenda.
  useEffect(() => {
    if (proName && isStandalone()) void navigate({ to: "/diarista", replace: true });
  }, [proName, navigate]);

  if (proName) {
    return (
      <Link to="/diarista" className="flex min-h-16 items-center gap-3 rounded-3xl bg-card p-4 text-foreground shadow-float">
        <span className="flex-1">
          <span className="block text-[20px] font-extrabold">Olá, {proName}!</span>
          <span className="block text-[17px] font-bold text-foreground/75">Toque aqui para abrir sua agenda</span>
        </span>
        <ArrowRight className="size-6 shrink-0 text-primary" aria-hidden="true" />
      </Link>
    );
  }
  if (lastRequest) {
    return (
      <Link to="/pedido/$id" params={{ id: lastRequest.id }} className="flex min-h-16 items-center gap-3 rounded-3xl bg-card p-4 text-foreground shadow-float">
        <span className="flex-1">
          <span className="block text-[20px] font-extrabold">Você já pediu faxina por aqui</span>
          <span className="block text-[17px] font-bold text-foreground/75">Toque aqui para ver seu último pedido</span>
        </span>
        <ArrowRight className="size-6 shrink-0 text-primary" aria-hidden="true" />
      </Link>
    );
  }
  return null;
}
