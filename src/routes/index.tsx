import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, BadgeCheck, CalendarCheck2, Check, ClipboardList, HandCoins, HeartHandshake, QrCode, Scale, ShieldCheck, Sparkles, Users } from "lucide-react";
import { BrandMark, ClientHomeIllustration, WindowIllustration } from "@/components/lar/illustrations";
import { BrandName } from "@/components/lar/ui";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { MAX_PER_CLIENT_WEEK, PLAN_PRICE, SERVICE_TYPES, TRIAL_DAYS, formatBRL } from "@/lib/model";
import { isStandalone } from "@/lib/install";
import { getClientMemory, type SavedRequest } from "@/lib/market";
import { firstName } from "@/lib/model";
import { useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/")({ component: Landing });

const steps = [
  { icon: Sparkles, title: "Você solicita", text: "Diz o tipo de faxina, o dia, o horário e o bairro. Sem baixar nada." },
  { icon: Users, title: "Veja quem está disponível", text: "As diaristas livres naquele dia aparecem com o preço e as avaliações." },
  { icon: QrCode, title: "Escolha e pague no Pix", text: "Escolha quem vai e pague por Pix direto para a diarista, depois da faxina." },
];

const features = [
  { icon: ClipboardList, title: "Solicitações todo dia", text: "As solicitações da sua cidade chegam só nos dias em que você está livre. Você escolhe quais responder." },
  { icon: Scale, title: "Preço mínimo garantido", text: "Cada tipo de faxina tem um valor mínimo. Ninguém derruba o preço da profissão." },
  { icon: HandCoins, title: "Zero comissão", text: "O Pix vai direto da cliente para você. O Lustrei cobra só o plano mensal." },
  { icon: ShieldCheck, title: "Reputação que vale", text: "Quem contratou avalia. Boas avaliações ajudam você a ganhar mesmo sem ser a mais barata." },
  { icon: CalendarCheck2, title: "Agenda que se organiza", text: "Ganhou o pedido, a faxina já entra na agenda com endereço e telefone." },
  { icon: HeartHandshake, title: "Imprevisto acontece", text: "Não vai conseguir ir? Avise a cliente e indique uma colega de confiança." },
];

const faqs = [
  { q: "Preciso pagar para testar?", a: `Não. Você usa tudo por ${TRIAL_DAYS} dias sem pagar nada e sem cadastrar cartão.` },
  { q: "Vocês ficam com parte do meu dinheiro?", a: "Não. O cliente paga a faxina por Pix direto para a sua chave. O Lustrei cobra só o plano mensal." },
  { q: "Como escolho a diarista?", a: "Você solicita a faxina e vê as diaristas disponíveis naquele dia, com o preço, as estrelas e o que outras clientes disseram. Escolhe uma e pronto. Nenhuma cobra menos que o mínimo justo de cada tipo de faxina." },
  { q: "Como pago o plano?", a: "No cartão de crédito, todo mês. Se a cobrança falhar, você paga a fatura ou troca o cartão pelo próprio app. Seus dados continuam guardados." },
  { q: "Ganho algo indicando uma colega?", a: "Sim. Ela ganha 30 dias grátis e, quando pagar a primeira mensalidade, você ganha um mês grátis. Não tem limite de indicações." },
  { q: "Posso cancelar quando quiser?", a: "Sim, pelo próprio app, sem multa. Você continua recebendo solicitações até o fim do mês já pago." },
  { q: "A cliente precisa baixar aplicativo?", a: "Não. Ela solicita pelo site, escolhe a diarista pelo mesmo endereço e paga por Pix." },
  { q: `Quantas faxinas posso fazer na mesma casa?`, a: `No máximo ${MAX_PER_CLIENT_WEEK} por semana para a mesma cliente: três dias ou mais na mesma casa pode virar vínculo de empregada doméstica. Para clientes diferentes, quantas você conseguir.` },
];

function Landing() {
  useTitle("Lustrei · faxina com preço justo, escolhida por você");
  const startTo = liveEnabled ? "/entrar" : "/demo";
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-linear-to-br from-primary to-brand-bright px-5 pb-16 pt-6 text-primary-foreground sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-10">
          <nav className="flex flex-wrap items-center justify-between gap-4" aria-label="Principal">
            <Link to="/" className="flex items-center gap-3">
              <BrandMark />
              <BrandName />
            </Link>
            <div className="flex items-center gap-2">
              <Link to="/pedir" className="hidden min-h-12 items-center rounded-full px-4 text-[17px] font-extrabold sm:flex">
                Solicitar faxina
              </Link>
              <a href="#precos" className="hidden min-h-12 items-center rounded-full px-4 text-[17px] font-extrabold sm:flex">Para diaristas</a>
              <Link to={startTo} className="flex min-h-12 items-center rounded-full bg-card/15 px-5 text-[17px] font-extrabold">
                Entrar
              </Link>
            </div>
          </nav>
          <WelcomeBack />
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_0.9fr]">
            <div className="max-w-2xl">
              <p className="mb-3 flex items-center gap-2 text-[18px] font-extrabold text-sol">
                <BadgeCheck className="size-6" aria-hidden="true" />
                Diaristas avaliadas, preço mínimo justo
              </p>
              <h1 className="font-display text-[42px] font-extrabold leading-[1.05] sm:text-[58px]">Solicite sua faxina. Escolha quem vai.</h1>
              <p className="mt-5 max-w-xl text-[20px] leading-8 text-brand-soft">
                Você diz o dia e o tipo de faxina e vê as diaristas disponíveis na sua cidade, com preço e avaliações. Escolhe quem vai e paga por Pix direto para ela.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link to="/pedir" className="flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-manga px-7 text-[20px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]">
                  Solicitar faxina <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <Link to={startTo} className="flex min-h-16 items-center justify-center rounded-[18px] border-2 border-card/40 px-7 text-[18px] font-extrabold">
                  Sou diarista
                </Link>
              </div>
              <p className="mt-4 text-[16px] font-bold text-brand-soft">A cliente não paga nada para solicitar. O Pix vai direto para a diarista.</p>
            </div>
            <WindowIllustration className="mx-auto w-full max-w-[420px]" />
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto -mt-8 grid max-w-6xl gap-4 px-5 sm:grid-cols-3 sm:px-8" aria-label="Como funciona">
          {steps.map(({ icon: Icon, title, text }, index) => (
            <div key={title} className="card-lar flex flex-col gap-3 p-6">
              <span className="flex size-14 items-center justify-center rounded-full bg-brand-pale text-primary">
                <Icon className="size-7" aria-hidden="true" />
              </span>
              <p className="text-[15px] font-extrabold text-stone">Passo {index + 1}</p>
              <h2 className="font-display text-[26px] font-extrabold leading-tight">{title}</h2>
              <p className="text-[18px] text-stone">{text}</p>
            </div>
          ))}
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16 sm:px-8" aria-labelledby="recursos-title">
          <h2 id="recursos-title" className="font-display text-[34px] font-extrabold leading-tight sm:text-[42px]">Para a diarista: mais trabalho, sem desvalorizar</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-3xl border-2 border-mist bg-card p-6">
                <Icon className="size-8 text-primary" aria-hidden="true" />
                <h3 className="mt-3 text-[21px] font-extrabold">{title}</h3>
                <p className="mt-2 text-[17px] text-stone">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-manga-tint px-5 py-16 sm:px-8" aria-labelledby="cliente-title">
          <div className="mx-auto grid max-w-6xl items-center gap-8 lg:grid-cols-2">
            <ClientHomeIllustration className="mx-auto w-full max-w-[360px]" />
            <div>
              <h2 id="cliente-title" className="font-display text-[34px] font-extrabold leading-tight">Para a cliente, é só solicitar</h2>
              <ul className="mt-5 flex flex-col gap-3 text-[18px] font-bold text-warm-text">
                {["Solicita o tipo de faxina, o dia e o horário", "Vê as diaristas disponíveis no dia, com o preço de cada uma", "Compara estrelas, avaliações e quem atende o bairro", "Paga por Pix direto para a diarista e avalia no fim"].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-[16px] font-bold text-warm-text">
                Preço mínimo: {SERVICE_TYPES.map((type) => `${type.name.toLowerCase()} ${formatBRL(type.minPrice)}`).join(" · ")}.
              </p>
              <Link to="/pedir" className="mt-5 inline-flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-primary px-7 text-[20px] font-extrabold text-primary-foreground shadow-[0_4px_0_var(--turquesa-escura)]">
                Solicitar faxina <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section id="precos" className="mx-auto max-w-3xl px-5 py-16 text-center sm:px-8" aria-labelledby="preco-title">
          <h2 id="preco-title" className="font-display text-[34px] font-extrabold leading-tight sm:text-[42px]">Para a diarista: um preço só, sem comissão</h2>
          <div className="card-lar mx-auto mt-8 flex max-w-md flex-col gap-4 border-2 border-primary p-8">
            <p className="text-[18px] font-extrabold text-stone">Plano mensal</p>
            <p className="font-display text-[56px] font-extrabold leading-none text-primary">
              {formatBRL(PLAN_PRICE)}
              <span className="text-[22px] text-stone">/mês</span>
            </p>
            <p className="text-[17px] font-bold text-stone">Uma faxina paga o mês inteiro.</p>
            <ul className="flex flex-col gap-2 text-left text-[17px] font-bold">
              {[`${TRIAL_DAYS} dias grátis, sem cartão`, "Solicitações ilimitadas na sua cidade", "Zero comissão sobre as faxinas", "Indique colegas e ganhe meses grátis", "Cancele quando quiser"].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="size-5 shrink-0 text-success" aria-hidden="true" /> {item}
                </li>
              ))}
            </ul>
            <Link to={startTo} className="flex min-h-16 items-center justify-center rounded-[18px] bg-primary px-6 text-[20px] font-extrabold text-primary-foreground shadow-[0_4px_0_var(--turquesa-escura)]">
              Começar meu teste grátis
            </Link>
          </div>
        </section>

        <section className="mx-auto max-w-3xl px-5 pb-16 sm:px-8" aria-labelledby="duvidas-title">
          <h2 id="duvidas-title" className="font-display text-[34px] font-extrabold">Dúvidas</h2>
          <div className="mt-6 flex flex-col gap-3">
            {faqs.map(({ q, a }) => (
              <details key={q} className="group rounded-2xl border-2 border-mist bg-card p-5">
                <summary className="cursor-pointer list-none text-[19px] font-extrabold marker:hidden">
                  <span className="flex items-center justify-between gap-3">
                    {q}
                    <span className="text-primary transition group-open:rotate-45" aria-hidden="true">+</span>
                  </span>
                </summary>
                <p className="mt-3 text-[17px] text-stone">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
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
          <span className="block text-[19px] font-extrabold">Olá, {proName}!</span>
          <span className="block text-[16px] font-bold text-stone">Toque aqui para abrir sua agenda</span>
        </span>
        <ArrowRight className="size-6 shrink-0 text-primary" aria-hidden="true" />
      </Link>
    );
  }
  if (lastRequest) {
    return (
      <Link to="/pedido/$id" params={{ id: lastRequest.id }} className="flex min-h-16 items-center gap-3 rounded-3xl bg-card p-4 text-foreground shadow-float">
        <span className="flex-1">
          <span className="block text-[19px] font-extrabold">Você já pediu faxina por aqui</span>
          <span className="block text-[16px] font-bold text-stone">Toque aqui para ver seu último pedido</span>
        </span>
        <ArrowRight className="size-6 shrink-0 text-primary" aria-hidden="true" />
      </Link>
    );
  }
  return null;
}
