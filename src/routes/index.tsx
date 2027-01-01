import { usePayTexts } from "@/lib/payTexts";
import { inStoreApp } from "@/lib/storeApp";
import { useTopColor } from "@/lib/useTopColor";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Plus, Zap } from "lucide-react";
import { FreePros } from "@/components/lar/FreePros";
import { HOOD_PAGES } from "@/lib/hoodPages";
import { HelpButton } from "@/components/lar/Easy";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { expressStatus, savedExpress, type ExpressView } from "@/lib/express";
import { contatoStatus, savedContato, type ContatoView } from "@/lib/expressContato";
import { categoryOf, DEFAULT_HOUSE, isCleaning, SERVICE_TYPES, TURN_ID, firstName, formatBRLShort, type HouseDetails, type ServiceType } from "@/lib/model";
import { draftHouse, saveDraftHouse } from "@/lib/requestDraft";
import { serviceGuide } from "@/lib/serviceDetails";
import { House } from "@/components/lar/House";
import { HouseStart, shownHouse } from "@/components/lar/HouseStart";
import { Scene, sceneLink } from "@/components/lar/Scene";
import { cn } from "@/lib/utils";
import { isStandalone } from "@/lib/install";
import { getClientMemory, getServiceTypes, type SavedRequest } from "@/lib/market";
import { useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";
import { countStep } from "@/lib/funnel";
import { useAppSettings } from "@/lib/settings";
import { SERVICE_PAGES } from "@/lib/servicePages";
import { SITE_PAGES } from "@/lib/sitePages";
import { faqsFor, HOME_FAQS, HOME_TEXT, HOME_TITLE, mixedHome } from "@/lib/siteText";
import { usePageMeta } from "@/lib/usePageMeta";

export const Route = createFileRoute("/")({ component: Landing });

/** Portas de quem não veio pedir faxina para casa. No app da loja, nenhuma além da diarista. */
const doors = inStoreApp
  ? []
  : ([
      { to: "/negocios", title: "Tenho empresa" },
      { to: "/temporada", title: "Alugo por temporada" },
      { to: "/empresas", title: "Condomínios e parceiros" },
    ] as const);

const FIRST_FAQS = 5;
const wide = "mx-auto max-w-[1240px] px-5 lg:px-10";
const band = "py-[clamp(56px,9vw,112px)]";
const two = "grid gap-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16";
const heading = "font-display text-[clamp(36px,8.4vw,68px)] font-bold leading-none tracking-[-0.03em]";

function Landing() {
  const pay = usePayTexts();
  const baseFaqs = faqsFor(HOME_FAQS, useAppSettings().payInApp ? "app" : "direct");
  usePageMeta(SITE_PAGES.home);
  useTopColor("cliente");
  useEffect(() => countStep("inicial"), []);
  const navigate = useNavigate();
  const { express } = useAppSettings();
  const [types, setTypes] = useState(SERVICE_TYPES);
  // Os preços vêm do banco: antes disso, melhor não mostrar a lista.
  const [priced, setPriced] = useState(false);
  useEffect(() => {
    void getServiceTypes().then((list) => {
      setTypes(list);
      setPriced(true);
    });
  }, []);
  const shown = types.filter((type) => type.id !== TURN_ID);
  // A página se ajusta sozinha ao painel: sem serviço além da limpeza ligado, fala só de faxina.
  const cleaning = shown.filter((item) => isCleaning(item.id));
  const trades = shown.filter((item) => !isCleaning(item.id));
  const mixed = trades.length > 0 ? mixedHome(trades.map((item) => item.name)) : null;
  const homeFaqs = mixed ? [mixed.faq, ...baseFaqs] : baseFaqs;
  const [tipo, setTipo] = useState("padrao");
  const [house, setHouse] = useState<HouseDetails>(() => shownHouse(draftHouse() ?? getClientMemory()?.house ?? DEFAULT_HOUSE));
  const [allFaqs, setAllFaqs] = useState(false);
  const enterTo = liveEnabled ? "/entrar" : "/demo";
  const [entering, setEntering] = useState(false);
  const type = shown.find((item) => item.id === tipo) ?? shown[0]!;

  const go = () => {
    countStep("tipo");
    // Jardim, pintura e outros não têm casa para montar: seguem para as perguntas do serviço.
    if (!isCleaning(type.id)) return void navigate({ to: "/pedir", search: { tipo: type.id, passo: "detalhes" } });
    countStep("detalhes");
    saveDraftHouse(house);
    void navigate({ to: "/pedir", search: { tipo: type.id, passo: "quando" } });
  };

  return (
    <div className="min-h-screen bg-white" data-speech>
      <Scene
        big
        title={mixed?.title ?? HOME_TITLE}
        text={mixed?.text ?? HOME_TEXT}
        links={
          <>
            <Link to="/sou-diarista" className={sceneLink}>
              Sou diarista
            </Link>
            <button type="button" onClick={() => setEntering((value) => !value)} aria-expanded={entering} className={sceneLink}>
              Entrar
            </button>
          </>
        }
        notices={
          <div className="flex flex-col gap-3 empty:hidden [&>*:last-child]:mb-4">
            {entering ? <EnterOptions enterTo={enterTo} /> : null}
            <SiteNotice audience="clientes" className="bg-white" />
            <ExpressResume />
            <WelcomeBack />
          </div>
        }
        stage={<House house={house} bathroomsOnly={serviceGuide(type).rooms === "bathrooms"} className="h-[min(62vw,380px)]" />}
      >
        {express ? <ExpressHero /> : null}
        {express ? <p className="mb-3 mt-7 text-[18px] font-bold">{mixed ? "Ou escolha o serviço e o dia com calma" : "Ou escolha o dia com calma"}</p> : null}
        <HouseStart
          types={shown}
          tipo={type.id}
          onTipo={(id) => {
            countStep("tipo");
            setTipo(id);
          }}
          house={house}
          onHouse={(value) => {
            countStep("tipo");
            setHouse(value);
          }}
          cta={isCleaning(type.id) ? "Escolher o dia" : "Continuar"}
          onGo={go}
        />
      </Scene>

      <main>
        <section className={band} aria-labelledby="quem-title">
          <div className={cn(wide, two)}>
            <div>
              <h2 id="quem-title" className={heading}>Você vê quem é antes de abrir a porta</h2>
              <p className="mt-4 max-w-[36ch] text-[20px] font-medium leading-snug">{mixed ? "Cada profissional responde com o próprio preço." : "Cada diarista responde com o preço dela."} Você compara com calma e escolhe quem vai.</p>
            </div>
            <div>
              <FreePros types={cleaning} />
            </div>
          </div>
        </section>

        <section className={cn(band, "bg-[#0b7f78] text-white")} aria-labelledby="outra-title">
          <div className={cn(wide, two)}>
            <h2 id="outra-title" className={heading}>{mixed ? "Se a diarista não for, a gente acha outra" : "Se ela não for, a gente acha outra"}</h2>
            <ul className="text-[21px] font-medium leading-snug">
              {PROMISES.map((item) => (item === PAY_PROMISE ? pay.homePromise : item)).map((text) => (
                <li key={text} className="border-t-2 border-white/30 py-[18px]">
                  {text}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {priced ? (
          <section id="precos" className={cn(band, "scroll-mt-2")} aria-labelledby="precos-title">
            <div className={cn(wide, two)}>
              <div>
                <h2 id="precos-title" className={heading}>Quanto custa</h2>
                <p className="mt-4 max-w-[36ch] text-[20px] font-medium leading-snug">Preços a partir de. Existe um valor mínimo para cada {mixed ? "serviço" : "faxina"}, para ninguém trabalhar por menos do que vale.</p>
              </div>
              {mixed ? (
                <div className="grid gap-10">
                  <div>
                    <h3 className="mb-3 text-[21px] font-bold">Limpeza da casa</h3>
                    <PriceList types={cleaning} />
                  </div>
                  <div>
                    <h3 className="mb-3 text-[21px] font-bold">Outros serviços</h3>
                    <PriceList types={trades} />
                  </div>
                </div>
              ) : (
                <PriceList types={shown} />
              )}
            </div>
          </section>
        ) : null}

        <section className={cn(band, "bg-[#ff8791]")} aria-labelledby="pro-title">
          <div className={cn(wide, two)}>
            <h2 id="pro-title" className={heading}>Diarista: o preço é seu, e o Pix também</h2>
            <div>
              <p className="max-w-[40ch] text-[20px] font-medium leading-snug">{pay.homePro}</p>
              <Link to="/sou-diarista" className="mt-6 flex min-h-16 items-center justify-center rounded-[18px] bg-night px-6 text-[21px] font-bold text-white transition active:scale-[0.98]">
                Quero receber pedidos
              </Link>
              {trades.length > 0 ? (
                <>
                  <p className="mt-7 text-[18px] font-bold">Faz outro serviço? Cadastre-se como:</p>
                  <div className="flex flex-wrap gap-x-5">
                    {trades.map((item) => categoryOf(item.id)).map((group) => (
                      <Link key={group.id} to="/comecar" search={{ profissao: group.id }} className={sceneLink}>
                        {group.pro}
                      </Link>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </section>

        <section className={band} aria-labelledby="duvidas-title">
          <div className={cn(wide, two)}>
            <h2 id="duvidas-title" className={heading}>Dúvidas</h2>
            <div>
              {(allFaqs ? homeFaqs : homeFaqs.slice(0, FIRST_FAQS)).map(({ q, a }) => (
                <details key={q} className="group border-t-2 border-mist">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-[18px] text-[21px] font-semibold leading-tight [&::-webkit-details-marker]:hidden">
                    {q}
                    <Plus className="size-6 shrink-0 transition-transform group-open:rotate-45" strokeWidth={2.5} aria-hidden="true" />
                  </summary>
                  <p className="max-w-[58ch] pb-5 text-[18px]">{a}</p>
                </details>
              ))}
              {allFaqs ? null : (
                <button type="button" onClick={() => setAllFaqs(true)} className={cn(sceneLink, "border-t-2 border-mist pt-4")}>
                  Ver mais {homeFaqs.length - FIRST_FAQS} dúvidas
                </button>
              )}
              <div className="mt-6">
                <HelpButton text={`Oi! Quero pedir ${mixed ? "um serviço" : "uma faxina"} e estou com uma dúvida.`} label="Perguntar no WhatsApp" />
              </div>
            </div>
          </div>
        </section>

        <div className={cn(wide, "grid gap-10 border-t-2 border-mist py-14 sm:grid-cols-2 lg:grid-cols-3")}>
          <Links title="O que cada faxina inclui">
            {SERVICE_PAGES.map((page) => (
              <Link key={page.slug} to="/servico/$tipo" params={{ tipo: page.slug }} className={linkClass}>
                {page.name}
              </Link>
            ))}
          </Links>
          <Links title="Veja no seu bairro">
            {HOOD_PAGES.map((page) => (
              <Link key={page.slug} to="/faxina/$bairro" params={{ bairro: page.slug }} className={linkClass}>
                {page.name}
              </Link>
            ))}
          </Links>
          {doors.length > 0 ? (
            <Links title="Para empresas">
              {doors.map(({ to, title }) => (
                <Link key={to} to={to} className={linkClass}>
                  {title}
                </Link>
              ))}
            </Links>
          ) : null}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

/** Nome, o que faz e o preço inicial. Tocar já começa o pedido daquele serviço. */
function PriceList({ types }: { types: ServiceType[] }) {
  return (
    <ul>
      {types.map((item) => (
        <li key={item.id}>
          <Link to="/pedir" search={{ tipo: item.id }} className="flex items-baseline justify-between gap-4 border-t-2 border-mist py-4 transition-colors hover:text-primary">
            <span className="min-w-0">
              <span className="block text-[clamp(25px,6vw,38px)] font-bold leading-[1.08] tracking-[-0.03em]">{item.name}</span>
              <span className="mt-1 block text-[16px] font-medium leading-snug">{item.description}</span>
            </span>
            <span className="shrink-0 whitespace-nowrap text-[clamp(25px,6vw,38px)] font-bold tracking-[-0.03em]">R$ {item.minPrice}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** O lugar da frase que muda com a chave de pagamento. */
const PAY_PROMISE = "pagamento";
const PROMISES = ["Se ninguém puder no mesmo dia, você escolhe outro.", PAY_PROMISE, "Seu telefone e seu endereço vão apenas para quem você escolher.", "Pedir é grátis, sem senha e sem cartão."];
const linkClass = "flex min-h-11 items-center text-[18px] font-medium underline-offset-4 hover:underline";

function Links({ title, children }: { title: string; children: ReactNode }) {
  return (
    <nav aria-label={title}>
      <h2 className="text-[21px] font-bold">{title}</h2>
      <div className="mt-1 flex flex-wrap gap-x-5">{children}</div>
    </nav>
  );
}

/** Quem já tem conta escolhe a sua porta. */
function EnterOptions({ enterTo }: { enterTo: "/entrar" | "/demo" }) {
  return (
    <div id="entrar-opcoes" className="bubble-in grid grid-cols-2 gap-3 rounded-[22px] bg-night p-3">
      <p className="col-span-2 text-[18px] font-bold text-white">Você é:</p>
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
  const [whats, setWhats] = useState<ContatoView | null>(null);
  useEffect(() => {
    const ref = savedContato();
    if (!ref) return;
    let alive = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      void contatoStatus(ref).then((next) => alive && next !== undefined && setWhats(next));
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
  if (whats?.status === "buscando") {
    const first = whats.offers[0];
    return (
      <Link to="/faxina-express" className="flex min-h-16 items-center gap-3 rounded-[22px] bg-night p-4 text-white">
        <Zap className="size-7 shrink-0" aria-hidden="true" />
        <span className="flex-1" role="status">
          <span className="block text-[20px] font-extrabold leading-tight">{first ? (whats.offers.length === 1 ? `${first.pro.name} pode ir` : `${whats.offers.length} diaristas podem ir`) : "Sua busca está aberta"}</span>
          <span className="block text-[17px] font-bold">{first ? "Toque para escolher" : "Procurando diaristas. Toque para acompanhar"}</span>
        </span>
        <ArrowRight className="size-6 shrink-0" aria-hidden="true" />
      </Link>
    );
  }
  if (view?.status !== "buscando") return null;
  const offer = view.offers.find((item) => item.status === "ativa");
  return (
    <Link to="/faxina-express" className="flex min-h-16 items-center gap-3 rounded-[22px] bg-night p-4 text-white">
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
      <Link to="/diarista" className="flex min-h-16 items-center gap-3 rounded-[22px] bg-card p-4">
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
      <Link to="/pedido/$id" params={{ id: lastRequest.id }} className="flex min-h-16 items-center gap-3 rounded-[22px] bg-card p-4">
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

/** A faxina express em primeiro lugar: hoje ou amanhã, só nome e WhatsApp. */
function ExpressHero() {
  return (
    <Link to="/faxina-express" className="group block rounded-[26px] bg-night p-5 text-white shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)] transition active:scale-[0.98]">
      <span className="flex items-center gap-2 text-[16px] font-bold uppercase tracking-[0.08em] text-[#5ff0d0]">
        <Zap className="size-5" aria-hidden="true" />
        Faxina express
      </span>
      <span className="mt-2 block font-display text-[clamp(28px,7.4vw,40px)] font-bold leading-[1.05] tracking-[-0.03em]">Diarista para hoje ou amanhã</span>
      <span className="mt-2 block text-[18px] font-medium leading-snug text-white/85">Só nome e WhatsApp. Você pode sair do celular: avisamos quando uma diarista puder ir.</span>
      <span className="mt-4 flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-[#5ff0d0] px-5 text-[21px] font-bold text-[#04201c]">
        Pedir faxina express
        <ArrowRight className="size-6 transition group-active:translate-x-1" aria-hidden="true" />
      </span>
    </Link>
  );
}
