import { inStoreApp } from "@/lib/storeApp";
import { useTopColor } from "@/lib/useTopColor";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown, ChevronRight, Handshake, KeyRound, Store, UserRound, type LucideIcon } from "lucide-react";
import { Casinha } from "@/components/lar/Casinha";
import { FreePros } from "@/components/lar/FreePros";
import { HOOD_PAGES } from "@/lib/hoodPages";
import { ClientSteps } from "@/components/lar/ClientSteps";
import { HelpButton } from "@/components/lar/Easy";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { SiteTop } from "@/components/lar/SiteTop";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { SERVICE_TYPES, TURN_ID, firstName } from "@/lib/model";
import { isStandalone } from "@/lib/install";
import { getClientMemory, getServiceTypes, type SavedRequest } from "@/lib/market";
import { useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";
import { countStep } from "@/lib/funnel";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/")({ component: Landing });

const faqs = [
  { q: "O preço da lista é o final?", a: "É a partir de quanto cada diarista cobra. Ela confirma o preço depois de ver o tamanho da sua casa, e você só fecha se gostar. Quando aparece “Preço a combinar”, ela diz o preço ao responder o seu pedido." },
  { q: "Como sei se a diarista é boa?", a: "No perfil dela você vê as estrelas, os comentários e as recomendações que ela já tem. Quem está começando aparece como “Nova no Lustrei”. O selo “Identidade conferida” mostra quem já teve o documento conferido pela nossa equipe. Ele não é consulta de antecedentes criminais." },
  { q: "E se a diarista não vier?", a: "Avise na página do seu pedido. A gente chama outras diaristas, sem você preencher tudo de novo." },
  { q: "Já pedi. Onde vejo os preços?", a: "Abra esta página no mesmo celular em que você pediu: aparece um aviso no alto com o seu pedido. Se preferir, toque no botão do e-mail que mandamos para você." },
  { q: "Preciso criar conta ou baixar aplicativo?", a: "Não. Você pede aqui mesmo, pelo celular, sem senha e sem cartão." },
  { q: "Quanto custa pedir?", a: "Nada. Você só paga a faxina, direto para a diarista, depois que ela termina. Vale para qualquer dia, até para hoje e amanhã." },
  { q: "Preciso escolher a diarista?", a: "Só se quiser. No fim do pedido, toque em “O Lustrei escolhe por mim” e diga até quanto quer pagar. A gente escolhe, manda o nome e o preço dela, e você ainda pode trocar. Não custa nada." },
  { q: "Quanto tempo demora para receber um preço?", a: "Depende de quem está livre no dia. O pedido fica aberto por até 1 dia, e avisamos no seu e-mail quando chegar o primeiro preço. Quem pede com alguns dias de antecedência dá mais tempo para as diaristas responderem." },
  { q: "Errei alguma coisa no pedido. E agora?", a: "Abra o seu pedido. Telefone e e-mail você corrige ali mesmo. Se errou o dia ou o tipo de faxina, toque em “Cancelar pedido” e faça outro. Não paga nada por isso." },
  { q: "Posso pedir faxina para a casa dos meus pais?", a: "Pode. Você pede e paga pelo celular, de onde estiver. Avisamos quando a diarista chegar e quando ela terminar." },
];

/** Portas de quem não veio pedir faxina para casa. No app da loja, só a da diarista. */
const doors = [
  { to: "/sou-diarista", icon: UserRound, title: "Sou diarista", text: "Quero receber pedidos de faxina" },
  { to: "/negocios", icon: Store, title: "Tenho empresa", text: "Escritório, loja, imobiliária" },
  { to: "/temporada", icon: KeyRound, title: "Alugo por temporada", text: "Limpeza entre um hóspede e outro" },
  { to: "/empresas", icon: Handshake, title: "Quero ser parceiro", text: "Condomínios e quem indica diaristas" },
].filter(({ to }) => !inStoreApp || to === "/sou-diarista") as { to: "/sou-diarista" | "/negocios" | "/temporada" | "/empresas"; icon: LucideIcon; title: string; text: string }[];

const moreClass = "flex min-h-14 w-full items-center justify-center gap-1.5 text-[18px] font-extrabold text-primary";

/** A casinha chega suja e fica limpa: é o que o Lustrei faz, sem precisar ler. */
function CleanHouse() {
  const [clean, setClean] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const timer = window.setTimeout(() => setClean(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div className="relative">
      <div className="absolute inset-x-0 bottom-0 h-[10.8%] bg-brand-soft" aria-hidden="true" />
      <Casinha
        className="relative mx-auto max-w-[480px]"
        house={{ bedrooms: 2, livingRooms: 1, bathrooms: 1, extras: [] }}
        answers={{ lugar: ["Casa"], estado: [clean ? "Em dia" : "Bem suja"], produtos: ["Tenho tudo"], bichos: ["Cachorro", "Gato"] }}
      />
    </div>
  );
}

const FIRST_FAQS = 4;

function Landing() {
  useTitle("Lustrei · faxina com diarista em São Paulo");
  useTopColor("sky");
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
  const enterTo = liveEnabled ? "/entrar" : "/demo";
  const [entering, setEntering] = useState(false);
  const openEnter = () => {
    setEntering(true);
    window.setTimeout(() => document.getElementById("entrar-opcoes")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };
  return (
    <div className={ctaAway ? "min-h-screen bg-background pb-[88px]" : "min-h-screen bg-background"}>
      <div data-speech>
        <header className="overflow-hidden bg-brand-pale">
          <div className="mx-auto flex max-w-3xl flex-col gap-5 px-5 pt-5 sm:px-8">
            <SiteTop enterTo={enterTo} onEnter={openEnter} />
            <WelcomeBack />
            {entering ? <EnterOptions enterTo={enterTo} /> : null}
            <div className="text-center">
              <h1 className="font-display text-[clamp(34px,10.2vw,58px)] font-extrabold leading-[1.05] text-brand-deep">Precisa de faxina?</h1>
              <p className="mt-1 text-[20px] font-bold leading-snug">Escolha a diarista. Pague só depois.</p>
            </div>
          </div>
          <div className="mt-3">
            <CleanHouse />
          </div>
          <div className="bg-primary px-5 pb-4 pt-5 text-center text-primary-foreground sm:px-8">
            <div ref={mainCta} className="mx-auto max-w-xl">
              <Link
                to="/pedir"
                className="flex min-h-[72px] items-center justify-center rounded-[22px] bg-manga px-4 font-display text-[28px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
              >
                Pedir faxina
              </Link>
              <p className="mt-3 text-[17px] font-bold">Pedir é grátis. Só na cidade de São Paulo.</p>
            </div>
            <Link to="/sou-diarista" className="mx-auto mt-1 flex min-h-11 w-fit items-center text-[17px] font-extrabold underline underline-offset-4">
              Sou diarista
            </Link>
          </div>
        </header>

        <main>
          <SiteNotice audience="clientes" className="mx-5 mt-5 max-w-[704px] sm:mx-auto" />
          <FreePros types={shown} />
          <ClientSteps />

          {priced ? <section className="mx-auto max-w-3xl px-5 pt-12 sm:px-8" aria-labelledby="precos-title">
            <h2 id="precos-title" className="font-display text-[30px] font-extrabold leading-tight">Preços a partir de</h2>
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
            <h2 id="duvidas-title" className="font-display text-[30px] font-extrabold leading-tight">Dúvidas</h2>
            <div className="card-lar mt-4 divide-y-2 divide-mist">
              {(allFaqs ? faqs : faqs.slice(0, FIRST_FAQS)).map(({ q, a }) => (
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
                  Ver mais {faqs.length - FIRST_FAQS} <ChevronDown className="size-5" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="mt-4">
              <HelpButton text="Oi! Quero pedir uma faxina e estou com uma dúvida." label="Perguntar no WhatsApp" />
            </div>
          </section>

          <nav className="mx-auto max-w-3xl px-5 pt-12 sm:px-8" aria-labelledby="bairros-title">
            <h2 id="bairros-title" className="font-display text-[30px] font-extrabold leading-tight">Veja no seu bairro</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {HOOD_PAGES.map((page) => (
                <li key={page.slug}>
                  <Link to="/faxina/$bairro" params={{ bairro: page.slug }} className="flex min-h-12 items-center rounded-full border-2 border-mist bg-card px-4 text-[17px] font-extrabold text-primary">
                    {page.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="mx-auto max-w-3xl px-5 pb-12 pt-12 sm:px-8" aria-labelledby="outros-title">
            <h2 id="outros-title" className="font-display text-[30px] font-extrabold leading-tight">{inStoreApp ? "Para diaristas" : "Para diaristas e empresas"}</h2>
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
          <Link to="/pedir" className="mx-auto flex min-h-14 max-w-md items-center justify-center rounded-[18px] bg-manga px-4 font-display text-[23px] font-extrabold text-night shadow-[0_3px_0_var(--manga-escura)]">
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
