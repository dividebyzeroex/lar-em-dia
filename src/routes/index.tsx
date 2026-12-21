import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, CalendarCheck2, Check, HandCoins, HeartHandshake, Link2, MessageCircle, QrCode, ShieldCheck, Smartphone, Users } from "lucide-react";
import { BrandMark, ClientHomeIllustration, WindowIllustration } from "@/components/lar/illustrations";
import { BrandName } from "@/components/lar/ui";
import { SiteFooter } from "@/components/lar/SiteFooter";
import { PLAN_PRICE, TRIAL_DAYS, formatBRL } from "@/lib/model";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/")({ component: Landing });

const steps = [
  { icon: Link2, title: "Crie seu link", text: "Em 2 minutos: nome, bairros, diária e chave Pix." },
  { icon: MessageCircle, title: "Mande no WhatsApp", text: "Seus clientes marcam a faxina em 4 toques, sem baixar nada." },
  { icon: QrCode, title: "Receba no Pix", text: "Terminou, cobrou. O dinheiro cai direto na sua conta." },
];

const features = [
  { icon: CalendarCheck2, title: "Agenda que se organiza", text: "Pedidos chegam com dia e hora. Você aceita com um toque e confirma na véspera." },
  { icon: Users, title: "Seus clientes são seus", text: "Endereço, recados e histórico de cada casa num lugar só. Nada fica com a gente." },
  { icon: HandCoins, title: "Zero comissão", text: "Você cobra o que quiser. O Pix vai direto do cliente para você, sem intermediário." },
  { icon: HeartHandshake, title: "Imprevisto acontece", text: "Não vai conseguir ir? Avise o cliente e indique uma colega de confiança." },
  { icon: ShieldCheck, title: "Avaliações de verdade", text: "Quem contratou avalia. Sua reputação ajuda a conquistar clientes novos." },
  { icon: Smartphone, title: "Feito para o celular", text: "Letras grandes, botões grandes e um botão que lê a tela em voz alta." },
];

const faqs = [
  { q: "Preciso pagar para testar?", a: `Não. Você usa tudo por ${TRIAL_DAYS} dias sem pagar nada e sem cadastrar cartão.` },
  { q: "Vocês ficam com parte do meu dinheiro?", a: "Não. O cliente paga a faxina por Pix direto para a sua chave. O Lustrei cobra só o plano mensal." },
  { q: "Como pago o plano?", a: "Por Pix, boleto ou cartão. Se atrasar, seu link fica pausado até pagar, mas seus dados continuam guardados." },
  { q: "Posso cancelar quando quiser?", a: "Sim, pelo próprio app, sem multa. O link funciona até o fim do mês já pago." },
  { q: "Meu cliente precisa baixar aplicativo?", a: "Não. Ele abre o seu link no WhatsApp, escolhe dia e hora e pronto." },
  { q: "E se a casa pedir mais de dois dias por semana?", a: "O app avisa: três dias ou mais na mesma casa pode virar vínculo de empregada doméstica." },
];

function Landing() {
  useTitle("Lustrei · agenda, clientes e Pix para diaristas");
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
              <a href="#precos" className="hidden min-h-12 items-center rounded-full px-4 text-[17px] font-extrabold sm:flex">Preço</a>
              <Link to={startTo} className="flex min-h-12 items-center rounded-full bg-card/15 px-5 text-[17px] font-extrabold">
                Entrar
              </Link>
            </div>
          </nav>
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_0.9fr]">
            <div className="max-w-2xl">
              <p className="mb-3 flex items-center gap-2 text-[18px] font-extrabold text-sol">
                <BadgeCheck className="size-6" aria-hidden="true" />
                Para diaristas que trabalham por conta própria
              </p>
              <h1 className="font-display text-[42px] font-extrabold leading-[1.05] sm:text-[58px]">Seu trabalho, no seu ritmo.</h1>
              <p className="mt-5 max-w-xl text-[20px] leading-8 text-brand-soft">
                Clientes marcam faxina pelo seu link, você organiza a semana e recebe por Pix. Sem comissão.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link to={startTo} className="flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-manga px-7 text-[20px] font-extrabold text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]">
                  Testar {TRIAL_DAYS} dias grátis <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <Link to="/demo" className="flex min-h-16 items-center justify-center rounded-[18px] border-2 border-card/40 px-7 text-[18px] font-extrabold">
                  Ver como funciona
                </Link>
              </div>
              <p className="mt-4 text-[16px] font-bold text-brand-soft">Sem cartão para começar. Cancele quando quiser.</p>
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
          <h2 id="recursos-title" className="font-display text-[34px] font-extrabold leading-tight sm:text-[42px]">Tudo que a diarista precisa, nada que atrapalhe</h2>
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
              <h2 id="cliente-title" className="font-display text-[34px] font-extrabold leading-tight">Para o cliente, é só tocar</h2>
              <ul className="mt-5 flex flex-col gap-3 text-[18px] font-bold text-warm-text">
                {["Vê só os dias em que você está livre", "Escolhe o horário e o tamanho da casa", "Acompanha a confirmação pelo mesmo link", "Paga por Pix e avalia no fim"].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="mt-1 size-5 shrink-0 text-success" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="precos" className="mx-auto max-w-3xl px-5 py-16 text-center sm:px-8" aria-labelledby="preco-title">
          <h2 id="preco-title" className="font-display text-[34px] font-extrabold leading-tight sm:text-[42px]">Um preço só, sem surpresa</h2>
          <div className="card-lar mx-auto mt-8 flex max-w-md flex-col gap-4 border-2 border-primary p-8">
            <p className="text-[18px] font-extrabold text-stone">Plano mensal</p>
            <p className="font-display text-[56px] font-extrabold leading-none text-primary">
              {formatBRL(PLAN_PRICE)}
              <span className="text-[22px] text-stone">/mês</span>
            </p>
            <p className="text-[17px] font-bold text-stone">Uma faxina paga o mês inteiro.</p>
            <ul className="flex flex-col gap-2 text-left text-[17px] font-bold">
              {[`${TRIAL_DAYS} dias grátis, sem cartão`, "Clientes e pedidos ilimitados", "Zero comissão sobre as faxinas", "Pix, boleto ou cartão", "Cancele quando quiser"].map((item) => (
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
