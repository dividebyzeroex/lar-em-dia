import { inStoreApp } from "@/lib/storeApp";
import { Go } from "@/components/lar/Go";
import { acceptTerms } from "@/lib/terms";
import { useAppSettings } from "@/lib/settings";
import { SOON_CITIES } from "@/lib/coverage";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight, ClipboardList, Mail, QrCode, Users } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { WelcomeIllustration } from "@/components/lar/illustrations";
import { PinInput, PIN_LENGTH, weakPin } from "@/components/lar/PinInput";
import { HelpButton } from "@/components/lar/Easy";
import { Button, inputClass, SpeechButton } from "@/components/lar/ui";
import { formatBRL, PLAN_PRICE } from "@/lib/model";
import { pendingReferral } from "@/lib/referral";
import { pendingPartner } from "@/lib/partners";
import { ACCOUNT_STEPS, markJourney } from "@/lib/signupJourney";
import { leaveDemo, useStore } from "@/lib/store";
import { demoChosen, liveEnabled, supabase } from "@/lib/supabase";
import { runTransition } from "@/lib/transitions";
import { useFounderCampaign } from "@/lib/launch";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/comecar")({
  // Convite para outra profissão (montador, jardineiro...): segue para o cadastro já escolhida.
  validateSearch: (search: Record<string, unknown>): { profissao?: string } =>
    typeof search.profissao === "string" && /^[a-z-]{3,20}$/.test(search.profissao) ? { profissao: search.profissao } : {},
  component: Comecar,
});

type Step = "inicio" | "email" | "pin" | "repetir" | "confirmar";
const ORDER: Step[] = ["inicio", "email", "pin", "repetir", "confirmar"];
/** Total de passos da jornada: 3 da conta + 9 do cadastro da diarista. */
const TOTAL = ACCOUNT_STEPS + 9;

const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function Comecar() {
  useTitle("Começar grátis · Lustrei");
  const { mode, status, data } = useStore();

  useEffect(() => {
    if (demoChosen()) leaveDemo();
  }, []);

  if (!liveEnabled) return <Go to="/demo" />;
  // Já tem conta aberta: o app leva ao cadastro ou à agenda.
  if (mode === "live" && status === "ready" && data.profile) return <Go to="/diarista" />;
  return <Jornada />;
}

function Jornada() {
  const { profissao } = Route.useSearch();
  const { trialDays: TRIAL_DAYS, referralTrialDays: REFERRAL_TRIAL_DAYS } = useAppSettings();
  const campaign = useFounderCampaign();
  const navigate = useNavigate();
  const invited = Boolean(pendingReferral() || pendingPartner());
  const [step, setStep] = useState<Step>("inicio");
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const stepNumber = ORDER.indexOf(step); // email = 1, pin = 2, repetir = 3

  const goTo = (next: Step) => {
    const back = ORDER.indexOf(next) < ORDER.indexOf(step);
    setError("");
    runTransition(() => setStep(next), back ? "back" : "forward");
    window.scrollTo({ top: 0 });
  };

  const createAccount = async () => {
    setSending(true);
    const { data: result, error: authError } = await supabase!.auth.signUp({
      email: email.trim().toLowerCase(),
      password: pin,
      options: { emailRedirectTo: `${window.location.origin}/diarista/cadastro${profissao ? `?profissao=${profissao}` : ""}` },
    });
    setSending(false);
    if (authError) {
      if (authError.code === "user_already_exists" || /already registered/i.test(authError.message)) {
        goTo("email");
        setError("Esse e-mail já tem conta no Lustrei. Toque em “Já tenho conta” lá embaixo.");
        return;
      }
      if (authError.status === 429) return setError("Muitas tentativas. Espere alguns minutos e tente de novo.");
      return setError("Não conseguimos criar a conta. Confira a internet e tente de novo.");
    }
    markJourney();
    if (result.session) {
      await acceptTerms("diarista");
      void navigate({ to: "/diarista/cadastro", search: profissao ? { profissao } : {} });
      return;
    }
    goTo("confirmar");
  };

  const next = (event: FormEvent) => {
    event.preventDefault();
    if (step === "email") {
      if (!validEmail(email.trim())) return setError("Confira o e-mail. Exemplo: maria@gmail.com");
      return goTo("pin");
    }
    if (step === "pin") {
      if (pin.length !== PIN_LENGTH) return setError("O PIN tem 6 números.");
      if (weakPin(pin)) return setError("Esse PIN é fácil de adivinhar. Não use números repetidos ou em sequência.");
      return goTo("repetir");
    }
    if (step === "repetir") {
      if (pin2 !== pin) return setError("Os números estão diferentes. Digite de novo o mesmo PIN.");
      void createAccount();
    }
  };

  if (step === "inicio") {
    return (
      <Shell dark>
        <div className="flex flex-1 flex-col px-5 pb-8 pt-6 text-primary-foreground" data-speech>
          <TopBar />
          <WelcomeIllustration className="mx-auto mt-4 w-full max-w-[220px]" />
          <h1 className="mt-4 font-display text-[36px] font-extrabold leading-tight">Vamos começar!</h1>
          <p className="mt-2 text-[19px] text-brand-soft">Uma pergunta por tela. Leva uns 3 minutos.</p>
          <ul className="mt-6 flex flex-col gap-3">
            {[
              { icon: ClipboardList, text: `Pedidos de faxina em São Paulo e, em breve, em ${SOON_CITIES}` },
              { icon: Users, text: "Agenda e clientes, sempre grátis" },
              { icon: QrCode, text: "Pix direto na sua conta" },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 rounded-2xl bg-card/12 p-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sol text-night">
                  <Icon className="size-6" aria-hidden="true" />
                </span>
                <span className="text-[18px] font-extrabold">{text}</span>
              </li>
            ))}
          </ul>
          {campaign ? (
            <p className="mt-5 rounded-2xl bg-sol p-3 text-[17px] font-extrabold text-night">
              Lançamento em {campaign.city}: quem se cadastra agora é Fundadora. Seus {campaign.founderDays} dias grátis só começam quando você responder ao primeiro pedido. {inStoreApp ? "Depois deles, é preciso ter um plano para responder pedidos." : `Depois, ${formatBRL(PLAN_PRICE)} por mês, só se quiser continuar recebendo pedidos.`}
            </p>
          ) : (
            <p className="mt-5 text-[17px] font-bold text-sol">
              {invited ? REFERRAL_TRIAL_DAYS : TRIAL_DAYS} dias grátis{invited ? " com o convite" : ""}{inStoreApp ? ". Depois deles, é preciso ter um plano para responder pedidos." : ` para receber pedidos, sem cartão. Depois, ${formatBRL(PLAN_PRICE)} por mês, só se quiser continuar recebendo. Se no primeiro mês pago não chegar nenhum pedido, devolvemos o dinheiro.`}
            </p>
          )}
          <div className="mt-auto flex flex-col gap-3 pt-6">
            <Button variant="manga" className="min-h-16 text-[21px]" icon={<ChevronRight className="size-6" aria-hidden="true" />} onClick={() => goTo("email")}>
              Começar
            </Button>
            <Link to="/entrar" className="flex min-h-12 items-center justify-center text-[18px] font-extrabold text-white underline underline-offset-4">
              Já tenho conta: entrar
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  if (step === "confirmar") {
    return (
      <Shell dark>
        <div className="flex flex-1 flex-col px-5 pb-8 pt-6 text-primary-foreground" data-speech>
          <TopBar />
          <span className="mx-auto mt-8 flex size-24 items-center justify-center rounded-full bg-sol text-night">
            <Mail className="size-12" aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-center font-display text-[34px] font-extrabold leading-tight">Falta só confirmar seu e-mail</h1>
          <ol className="mt-6 flex flex-col gap-3 text-[19px] font-bold">
            <li className="rounded-2xl bg-card/12 p-4">1. Abra o e-mail que mandamos para {email.trim().toLowerCase()}.</li>
            <li className="rounded-2xl bg-card/12 p-4">2. Toque no botão do e-mail.</li>
            <li className="rounded-2xl bg-card/12 p-4">3. O cadastro continua sozinho.</li>
          </ol>
          <p className="mt-4 text-[17px] text-brand-soft">Não achou? Veja na caixa de spam ou lixo eletrônico.</p>
          <div className="mt-auto pt-6">
            <HelpButton dark text="Oi! Criei minha conta no Lustrei e não recebi o e-mail." label="Não chegou? Chame no WhatsApp" />
          </div>
        </div>
      </Shell>
    );
  }

  const screens: Record<"email" | "pin" | "repetir", { title: string; help: string; body: ReactNode; cta: string }> = {
    email: {
      title: "Qual é o seu e-mail?",
      help: "Você vai usar ele para entrar no Lustrei.",
      cta: "Continuar",
      body: (
        <input
          className={inputClass}
          type="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError("");
          }}
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          placeholder="maria@gmail.com"
          aria-label="Seu e-mail"
          autoFocus
        />
      ),
    },
    pin: {
      title: "Crie uma senha de 6 números",
      help: "É o seu PIN. Escolha números fáceis de lembrar, mas não 123456.",
      cta: "Continuar",
      body: <PinInput label="Seu PIN" value={pin} onChange={(value) => { setPin(value); setError(""); }} autoComplete="new-password" autoFocus />,
    },
    repetir: {
      title: "Digite o PIN de novo",
      help: "Só para ter certeza de que está certo.",
      cta: "Criar minha conta",
      body: (
        <>
          <PinInput label="Repita o PIN" value={pin2} onChange={(value) => { setPin2(value); setError(""); }} autoComplete="new-password" autoFocus />
          <p className="text-[16px] font-semibold text-stone">
            Ao continuar você aceita os <Link to="/termos" className="font-bold text-primary underline">termos de uso</Link> e a{" "}
            <Link to="/privacidade" className="font-bold text-primary underline">política de privacidade</Link>.
          </p>
        </>
      ),
    },
  };
  const screen = screens[step];

  return (
    <Shell>
      <section className="bg-linear-to-br from-primary to-brand-deep px-5 pb-6 pt-6 text-primary-foreground" data-speech>
        <TopBar />
        <div className="mt-5 flex items-center justify-between gap-3">
          <button type="button" onClick={() => goTo(ORDER[stepNumber - 1]!)} className="-ml-2 flex min-h-12 items-center gap-1 rounded-xl px-2 text-[17px] font-extrabold text-brand-soft">
            <ArrowLeft className="size-6" aria-hidden="true" /> Voltar
          </button>
          <p className="text-[17px] font-bold text-brand-soft">
            Passo {stepNumber} de {TOTAL}
          </p>
        </div>
        <ProgressBar done={stepNumber} />
        <h1 className="mt-5 font-display text-[32px] font-extrabold leading-tight">{screen.title}</h1>
        <p className="mt-2 text-[18px] text-brand-soft">{screen.help}</p>
      </section>
      <form onSubmit={next} className="flex flex-1 flex-col gap-4 px-5 pb-6 pt-5" noValidate>
        {screen.body}
        {error ? (
          <p role="alert" className="text-[17px] font-bold text-error">
            {error}
          </p>
        ) : null}
        <div className="mt-auto flex flex-col gap-2 pt-4">
          <Button type="submit" sending={sending} icon={<ChevronRight className="size-6" aria-hidden="true" />}>
            {screen.cta}
          </Button>
          {step === "email" ? (
            <Link to="/entrar" className="flex min-h-12 items-center justify-center text-[17px] font-extrabold text-primary">
              Já tenho conta
            </Link>
          ) : null}
        </div>
      </form>
    </Shell>
  );
}

/** Barra de progresso da jornada inteira (conta + cadastro). */
function ProgressBar({ done }: { done: number }) {
  return (
    <div className="mt-3 flex gap-1" aria-hidden="true">
      {Array.from({ length: TOTAL }, (_, index) => (
        <span key={index} className={cn("h-2 flex-1 rounded-full transition-colors duration-300", index < done ? "bg-sol" : "bg-card/35")} />
      ))}
    </div>
  );
}

function TopBar() {
  return (
    <div className="flex items-center justify-between gap-2">
      <Link to="/" className="flex min-h-12 items-center gap-2 rounded-full bg-card/90 px-3 text-[17px] font-extrabold text-primary" aria-label="Voltar para o início do Lustrei">
        <ArrowLeft className="size-5" aria-hidden="true" /> Início
      </Link>
      <SpeechButton />
    </div>
  );
}

function Shell({ children, dark = false }: { children: ReactNode; dark?: boolean }) {
  return (
    <div className="min-h-screen bg-night sm:p-5">
      <div
        className={cn(
          "relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-clip shadow-float sm:min-h-[860px] sm:rounded-[32px]",
          dark ? "bg-linear-to-b from-night via-brand-deep to-primary" : "bg-foam",
        )}
      >
        {children}
      </div>
    </div>
  );
}
