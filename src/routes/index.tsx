import { ONLY_HERE } from "@/lib/coverage";
import { useTopColor } from "@/lib/useTopColor";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { useEffect, useState } from "react";
import { ArrowRight, Building2, CalendarDays, ChevronRight, HandCoins, LogIn, QrCode, Sparkles, Star, UserRound, Users } from "lucide-react";
import { DemandBoard } from "@/components/lar/DemandBoard";
import { HelpButton } from "@/components/lar/Easy";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { PhoneShot, SiteTop } from "@/components/lar/SiteTop";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { SERVICE_TYPES, TURN_ID, firstName } from "@/lib/model";
import { isStandalone } from "@/lib/install";
import { getClientMemory, getServiceTypes, type SavedRequest } from "@/lib/market";
import { useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/")({ component: Landing });

const steps = [
  { icon: CalendarDays, title: "Diga o dia e a faxina", text: "Leva 2 minutos. Não precisa baixar nada." },
  { icon: Users, title: "Veja quem pode ir", text: "Cada diarista manda o preço dela. Compare e veja o perfil de cada uma." },
  { icon: QrCode, title: "Escolha e pague no Pix", text: "Você paga direto para ela, depois da faxina. Gostou? Deixe ela como sua diarista fixa." },
];

const faqs = [
  { q: "Pedir faxina é pago?", a: "Não. Pedir é grátis e você paga a faxina direto para a diarista. Só o pedido urgente, para hoje ou amanhã, tem uma taxa do Lustrei. Ela aparece antes de você pedir, e você só paga quando escolher a diarista." },
  { q: "Preciso baixar aplicativo?", a: "Não. Tudo funciona aqui no site, pelo celular." },
  { q: "Como sei se a diarista é boa?", a: "No perfil dela você vê as estrelas, os comentários e as recomendações que ela já tem. Quem está começando aparece como “Nova no Lustrei”." },
  { q: "Posso pedir faxina para a casa dos meus pais?", a: "Pode. Você pede e paga pelo celular, de onde estiver. Avisamos quando a diarista chegar e quando ela terminar." },
  { q: "Quando eu pago?", a: "Você paga a faxina depois que ela termina, no Pix, direto para a diarista. O Lustrei não desconta nada desse valor. No pedido urgente, só a taxa é paga antes, quando você escolhe a diarista." },
];

function Landing() {
  useTitle("Lustrei · faxina com diarista em São Paulo");
  useTopColor("primary");
  const [types, setTypes] = useState(SERVICE_TYPES);
  useEffect(() => {
    void getServiceTypes().then(setTypes);
  }, []);
  const enterTo = liveEnabled ? "/entrar" : "/demo";
  const [entering, setEntering] = useState(false);
  const openEnter = () => {
    setEntering(true);
    window.setTimeout(() => document.getElementById("entrar-opcoes")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };
  return (
    <div className="min-h-screen bg-background">
      <div data-speech>
        <header className="bg-linear-to-br from-primary to-brand-bright px-5 pb-10 pt-5 text-primary-foreground sm:px-10">
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            <SiteTop enterTo={enterTo} onEnter={openEnter} />
            <SiteNotice audience="clientes" />
            <WelcomeBack />
            <div>
              <h1 className="font-display text-[40px] font-extrabold leading-[1.05] sm:text-[54px]">Peça sua faxina. Escolha quem vai.</h1>
              <p className="mt-3 text-[21px] font-bold leading-8 text-white">Cada diarista diz o preço dela. Você compara, escolhe e paga no Pix.</p>
              <p className="mt-2 text-[18px] font-extrabold text-sol">{ONLY_HERE}</p>
            </div>
            <div className="flex flex-col gap-3" role="group" aria-label="O que você quer fazer?">
              <p className="text-[19px] font-extrabold text-sol">O que você quer fazer?</p>
              <Choice to="/pedir" icon={<Sparkles className="size-8" aria-hidden="true" />} title="Quero uma faxina" text="Para a minha casa ou a dos meus pais" tone="manga" />
              <Choice to="/sou-diarista" icon={<UserRound className="size-8" aria-hidden="true" />} title="Sou diarista" text="Quero receber pedidos" />
              <Choice to="/negocios" icon={<Building2 className="size-8" aria-hidden="true" />} title="Sou empresa" text="Airbnb e temporada, escritório, imobiliária" />
              <button
                type="button"
                aria-expanded={entering}
                onClick={() => (entering ? setEntering(false) : openEnter())}
                className="flex min-h-[84px] items-center gap-4 rounded-[22px] bg-card px-4 py-3 text-left text-foreground shadow-[0_4px_0_rgba(0,0,0,0.18)] transition active:translate-y-[2px]"
              >
                <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
                  <LogIn className="size-8" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[22px] font-extrabold leading-tight">Já tenho conta</span>
                  <span className="block text-[16px] font-bold opacity-80">Entrar com e-mail e PIN</span>
                </span>
                <ChevronRight className={`size-7 shrink-0 transition ${entering ? "rotate-90" : ""}`} aria-hidden="true" />
              </button>
              {entering ? (
                <div id="entrar-opcoes" className="bubble-in grid grid-cols-2 gap-3 rounded-[22px] bg-night/25 p-3">
                  <p className="col-span-2 text-[18px] font-extrabold">Você é:</p>
                  <Link to="/minha-conta" className="flex min-h-16 items-center justify-center rounded-2xl bg-card px-3 text-center text-[19px] font-extrabold text-primary">
                    Cliente
                  </Link>
                  <Link to={enterTo} className="flex min-h-16 items-center justify-center rounded-2xl bg-card px-3 text-center text-[19px] font-extrabold text-primary">
                    Diarista
                  </Link>
                  <Link to="/meu-negocio" className="col-span-2 flex min-h-14 items-center justify-center rounded-2xl bg-card px-3 text-center text-[18px] font-extrabold text-primary">
                    Empresa que pede faxina
                  </Link>
                  <Link to="/parceiro" className="col-span-2 flex min-h-14 items-center justify-center rounded-2xl bg-card px-3 text-center text-[18px] font-extrabold text-primary">
                    Parceiro que indica diaristas
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main>
          <div className="mx-auto max-w-3xl px-5 pt-8 sm:px-8">
            <DemandBoard />
          </div>
          <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="como-title">
            <h2 id="como-title" className="font-display text-[32px] font-extrabold leading-tight">Como funciona</h2>
            <ol className="mt-5 flex flex-col gap-3">
              {steps.map(({ icon: Icon, title, text }, index) => (
                <li key={title} className="card-lar flex items-center gap-4 p-4">
                  <span className="relative flex size-16 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary">
                    <Icon className="size-8" aria-hidden="true" />
                    <span className="absolute -left-1 -top-1 flex size-8 items-center justify-center rounded-full bg-sol text-[18px] font-extrabold text-night" aria-hidden="true">
                      {index + 1}
                    </span>
                  </span>
                  <span>
                    <span className="block text-[21px] font-extrabold leading-tight">{title}</span>
                    <span className="mt-1 block text-[18px] font-semibold text-foreground/80">{text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <section className="mx-auto grid max-w-3xl items-center gap-6 px-5 pt-10 sm:grid-cols-[1fr_auto] sm:px-8" aria-labelledby="tela-title">
            <div>
              <h2 id="tela-title" className="font-display text-[32px] font-extrabold leading-tight">É assim que você escolhe</h2>
              <ul className="mt-4 flex flex-col gap-3 text-[19px] font-bold">
                <li className="flex items-center gap-3">
                  <HandCoins className="size-7 shrink-0 text-primary" aria-hidden="true" /> O preço de cada uma
                </li>
                <li className="flex items-center gap-3">
                  <Star className="size-7 shrink-0 fill-sol text-sol" aria-hidden="true" /> As estrelas e os comentários que ela já tem
                </li>
                <li className="flex items-center gap-3">
                  <Users className="size-7 shrink-0 text-primary" aria-hidden="true" /> Toque em "Escolher" e pronto
                </li>
              </ul>
            </div>
            <PhoneShot src="/telas/escolher-diarista.webp" height={1085} alt="Tela do Lustrei com duas diaristas disponíveis, o preço e as estrelas de cada uma, e o botão Escolher." />
          </section>

          <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="precos-title">
            <h2 id="precos-title" className="font-display text-[32px] font-extrabold leading-tight">Quanto custa</h2>
            <p className="mt-2 text-[18px] font-semibold text-foreground/80">Cada diarista diz o preço dela. Nenhuma cobra menos que:</p>
            <ul className="mt-4 flex flex-col gap-2">
              {types.filter((type) => type.id !== TURN_ID).map((type) => (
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
            <Link
              to="/pedir"
              className="mt-5 flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-manga px-7 text-[21px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
            >
              Quero uma faxina <ArrowRight className="size-6" aria-hidden="true" />
            </Link>
          </section>

          <section className="mx-auto max-w-3xl px-5 pt-10 sm:px-8" aria-labelledby="empresas-title">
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
          </section>

          <section className="mx-auto max-w-3xl px-5 py-10 sm:px-8" aria-labelledby="duvidas-title">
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
            <div className="mt-6">
              <HelpButton />
            </div>
            <Link to="/sou-diarista" className="mt-6 flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-brand-pale px-5 text-[19px] font-extrabold text-brand-deep">
              É diarista? Veja como funciona para você <ChevronRight className="size-6 shrink-0" aria-hidden="true" />
            </Link>
          </section>
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}

function Choice({ to, icon, title, text, tone = "light" }: { to: string; icon: React.ReactNode; title: string; text: string; tone?: "manga" | "light" }) {
  return (
    <Link
      to={to}
      className={
        tone === "manga"
          ? "flex min-h-[84px] items-center gap-4 rounded-[22px] bg-manga px-4 py-3 text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
          : "flex min-h-[84px] items-center gap-4 rounded-[22px] bg-card px-4 py-3 text-foreground shadow-[0_4px_0_rgba(0,0,0,0.18)] transition active:translate-y-[2px]"
      }
    >
      <span className={tone === "manga" ? "flex size-14 shrink-0 items-center justify-center rounded-full bg-card text-manga-dark" : "flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-pale text-primary"}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[22px] font-extrabold leading-tight">{title}</span>
        <span className="block text-[16px] font-bold opacity-80">{text}</span>
      </span>
      <ChevronRight className="size-7 shrink-0" aria-hidden="true" />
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
