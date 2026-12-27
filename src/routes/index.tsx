import { inStoreApp } from "@/lib/storeApp";
import { useTopColor } from "@/lib/useTopColor";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, Building2, ChevronRight, Sparkles, UserRound } from "lucide-react";
import { FreePros } from "@/components/lar/FreePros";
import { HOOD_PAGES } from "@/lib/hoodPages";
import { ClientSteps } from "@/components/lar/ClientSteps";
import { HelpButton } from "@/components/lar/Easy";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { OnlyHere, SiteTop } from "@/components/lar/SiteTop";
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
  { q: "Preciso criar conta ou baixar aplicativo?", a: "Não. Você pede aqui mesmo, pelo celular, sem senha e sem cartão." },
  { q: "Quanto custa pedir?", a: "Nada. Você só paga a faxina, direto para a diarista, depois que ela termina. Vale para qualquer dia, até para hoje e amanhã." },
  { q: "O preço da lista é o final?", a: "É a partir de quanto cada diarista cobra. Ela confirma o preço depois de ver o tamanho da sua casa, e você só fecha se gostar. Quando aparece “Preço a combinar”, ela diz o preço ao responder o seu pedido." },
  { q: "Preciso escolher a diarista?", a: "Só se quiser. No fim do pedido, toque em “O Lustrei escolhe por mim” e diga até quanto quer pagar. A gente escolhe, manda o nome e o preço dela, e você ainda pode trocar. Não custa nada." },
  { q: "Já pedi. Onde vejo os preços?", a: "Abra esta página no mesmo celular em que você pediu: aparece um aviso no alto com o seu pedido. Se preferir, toque no botão do e-mail que mandamos para você." },
  { q: "Quanto tempo demora para receber um preço?", a: "Depende de quem está livre no dia. O pedido fica aberto por até 1 dia, e avisamos no seu e-mail quando chegar o primeiro preço. Quem pede com alguns dias de antecedência dá mais tempo para as diaristas responderem." },
  { q: "Como sei se a diarista é boa?", a: "No perfil dela você vê as estrelas, os comentários e as recomendações que ela já tem. Quem está começando aparece como “Nova no Lustrei”. O selo “Identidade conferida” mostra quem já teve o documento conferido pela nossa equipe. Ele não é consulta de antecedentes criminais." },
  { q: "Errei alguma coisa no pedido. E agora?", a: "Abra o seu pedido. Telefone e e-mail você corrige ali mesmo. Se errou o dia ou o tipo de faxina, toque em “Cancelar pedido” e faça outro. Não paga nada por isso." },
  { q: "E se a diarista não vier?", a: "Avise na página do seu pedido. A gente chama outras diaristas, sem você preencher tudo de novo." },
  { q: "Posso pedir faxina para a casa dos meus pais?", a: "Pode. Você pede e paga pelo celular, de onde estiver. Avisamos quando a diarista chegar e quando ela terminar." },
];

function Landing() {
  useTitle("Lustrei · faxina com diarista em São Paulo");
  useTopColor("primary");
  useEffect(() => countStep("inicial"), []);
  const [types, setTypes] = useState(SERVICE_TYPES);
  useEffect(() => {
    void getServiceTypes().then(setTypes);
  }, []);
  const shown = types.filter((type) => type.id !== TURN_ID);
  const [allPrices, setAllPrices] = useState(false);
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
        <header className="bg-linear-to-br from-primary to-brand-deep px-5 pb-10 pt-5 text-primary-foreground sm:px-10">
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            <SiteTop enterTo={enterTo} onEnter={openEnter} />
            <SiteNotice audience="clientes" />
            <WelcomeBack />
            {entering ? <EnterOptions enterTo={enterTo} /> : null}
            <div>
              <h1 className="font-display text-[40px] font-extrabold leading-[1.05] sm:text-[54px]">Precisa de faxina? Peça aqui.</h1>
              <p className="mt-3 text-[21px] font-bold leading-8 text-white">Veja abaixo quem está livre. Escolha uma, ou peça o preço para todas.</p>
              <OnlyHere className="mt-3" />
            </div>
            <div ref={mainCta} className="flex flex-col gap-3">
              <Link
                to="/pedir"
                className="flex min-h-[76px] items-center justify-center gap-3 rounded-[22px] bg-manga px-4 text-[26px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
              >
                <Sparkles className="size-8 shrink-0" aria-hidden="true" /> Pedir faxina
              </Link>
              <p className="text-center text-[17px] font-extrabold">Pedir é grátis. Sem senha e sem cartão.</p>
              <a href="#passo-a-passo" className="flex min-h-11 items-center justify-center gap-2 text-[17px] font-extrabold underline underline-offset-4">
                Ver como funciona <ArrowDown className="size-5 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        </header>

        <main>
          <FreePros types={shown} />

          <nav aria-label="Outras opções" className="mx-auto max-w-3xl px-5 pt-10 sm:px-8">
            <p className="text-[17px] font-extrabold">Não quer faxina para casa?</p>
            <div className={inStoreApp ? "mt-2 grid gap-3" : "mt-2 grid grid-cols-2 gap-3"}>
              <Link to="/sou-diarista" className="flex min-h-16 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border-2 border-mist bg-card px-2 text-[17px] font-extrabold text-primary">
                <UserRound className="size-5 shrink-0" aria-hidden="true" /> Sou diarista
              </Link>
              {inStoreApp ? null : <Link to="/negocios" className="flex min-h-16 items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border-2 border-mist bg-card px-2 text-[17px] font-extrabold text-primary">
                <Building2 className="size-5 shrink-0" aria-hidden="true" /> Sou empresa
              </Link>}
            </div>
          </nav>

          <ClientSteps />

          <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="precos-title">
            <h2 id="precos-title" className="font-display text-[32px] font-extrabold leading-tight">Quanto custa</h2>
            <p className="mt-2 text-[19px] font-semibold">Cada diarista diz o preço dela, e você vê antes de escolher. Estes são os menores preços:</p>
            <ul className="mt-4 flex flex-col gap-2">
              {(allPrices ? shown : shown.slice(0, 3)).map((type) => (
                <li key={type.id} className="flex min-h-16 items-center gap-3 rounded-[20px] border-2 border-mist bg-card px-3">
                  <ServiceIcon icon={type.icon} className="size-11" />
                  <span className="flex-1 text-[19px] font-extrabold">{type.name}</span>
                  <span className="text-right">
                    <span className="block text-[14px] font-bold text-foreground/70">a partir de</span>
                    <span className="block font-display text-[22px] font-extrabold text-primary">R$ {type.minPrice}</span>
                  </span>
                </li>
              ))}
            </ul>
            {!allPrices && shown.length > 3 ? (
              <button type="button" onClick={() => setAllPrices(true)} className="mt-2 flex min-h-14 w-full items-center justify-center gap-2 rounded-[18px] text-[18px] font-extrabold text-primary underline underline-offset-4">
                Ver os outros {shown.length - 3} tipos
              </button>
            ) : null}
            <Link
              to="/pedir"
              className="mt-5 flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-manga px-7 text-[21px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
            >
              Pedir faxina <ArrowRight className="size-6" aria-hidden="true" />
            </Link>
          </section>

          <nav className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="bairros-title">
            <h2 id="bairros-title" className="font-display text-[32px] font-extrabold leading-tight">Veja no seu bairro</h2>
            <p className="mt-2 text-[19px] font-semibold">Atendemos outros bairros de São Paulo também. É só escolher no pedido.</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {HOOD_PAGES.map((page) => (
                <li key={page.slug}>
                  <Link to="/faxina/$bairro" params={{ bairro: page.slug }} className="flex min-h-12 items-center rounded-full border-2 border-mist bg-card px-5 text-[17px] font-extrabold text-primary">
                    {page.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="duvidas-title">
            <h2 id="duvidas-title" className="font-display text-[32px] font-extrabold">Dúvidas</h2>
            <div className="mt-4 flex flex-col gap-3">
              {faqs.map(({ q, a }) => (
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
            <div className="mt-6 rounded-[22px] bg-brand-pale p-5">
              <p className="text-[21px] font-extrabold leading-tight">Ainda ficou com dúvida?</p>
              <p className="mb-3 mt-1 text-[18px] font-semibold">Chame a gente. A gente ajuda você a pedir.</p>
              <HelpButton text="Oi! Quero pedir uma faxina e estou com uma dúvida." label="Perguntar no WhatsApp" />
            </div>
          </section>

          {inStoreApp ? null : <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="empresas-title">
            <div className="card-lar flex flex-col gap-3 border-2 border-primary p-6">
              <h2 id="empresas-title" className="flex items-center gap-2 font-display text-[28px] font-extrabold leading-tight">
                <Building2 className="size-7 shrink-0 text-primary" aria-hidden="true" /> Para empresas e condomínios
              </h2>
              <p className="text-[19px] font-semibold">
                <strong className="font-extrabold">Precisa de faxina?</strong> Peça para o seu imóvel de temporada, escritório, consultório, loja ou para os imóveis da sua imobiliária.
              </p>
              <p className="text-[19px] font-semibold">
                <strong className="font-extrabold">Quer indicar diaristas?</strong> Seja parceiro: você recebe um valor por diarista que indicar e que assinar o Lustrei. Condomínio ganha também uma página para os moradores pedirem faxina.
              </p>
              <Link to="/negocios" className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-manga px-4 text-[18px] font-extrabold text-night">
                Pedir faxina para a empresa <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link to="/temporada" className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-brand-pale px-4 text-[18px] font-extrabold text-brand-deep">
                Aluga no Airbnb? Veja aqui <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <div className="grid gap-2 sm:grid-cols-2">
                <Link to="/empresas" className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-[18px] font-extrabold text-primary-foreground">
                  Ver como ser parceiro <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <Link to="/parceiro" className="flex min-h-14 items-center justify-center rounded-2xl border-2 border-mist bg-card px-4 text-[18px] font-extrabold text-primary">
                  Já sou parceiro: entrar
                </Link>
              </div>
            </div>
          </section>}

          <section className="mx-auto max-w-3xl px-5 pb-10 pt-6 sm:px-8" aria-label="Para diaristas">
            <Link to="/sou-diarista" className="flex min-h-16 items-center justify-between gap-3 rounded-[22px] bg-sol-tint px-5 py-3 text-[19px] font-extrabold">
              É diarista? Veja os pedidos abertos e como trabalhar com a gente <ChevronRight className="size-6 shrink-0" aria-hidden="true" />
            </Link>
          </section>
        </main>
      </div>
      <SiteFooter />
      {ctaAway ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-mist bg-card/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <Link to="/pedir" className="mx-auto flex min-h-14 max-w-md items-center justify-center gap-2 rounded-[18px] bg-manga px-4 text-[21px] font-extrabold text-night shadow-[0_3px_0_var(--manga-escura)]">
            <Sparkles className="size-6 shrink-0" aria-hidden="true" /> Pedir faxina
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** Quem já tem conta escolhe a sua porta. */
function EnterOptions({ enterTo }: { enterTo: "/entrar" | "/demo" }) {
  return (
    <div id="entrar-opcoes" className="bubble-in grid grid-cols-2 gap-3 rounded-[22px] bg-night/25 p-3">
      <p className="col-span-2 text-[18px] font-extrabold">Você é:</p>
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
