import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, LogIn, Mail, UserPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { HelpButton } from "@/components/lar/Easy";
import { BrandMark, WelcomeIllustration } from "@/components/lar/illustrations";
import { PIN_LENGTH, PinInput, onlyPin, weakPin } from "@/components/lar/PinInput";
import { BrandName, Button, Field, inputClass } from "@/components/lar/ui";
import { pendingReferral } from "@/lib/referral";
import { supabase } from "@/lib/supabase";

type Step = "entrar" | "criar" | "esqueci" | "enviado";

const TITLES_PRO: Record<Step, [string, string]> = {
  entrar: ["Entrar", "Use seu e-mail e o PIN de 6 números."],
  criar: ["Criar minha conta", "Escolha um PIN de 6 números. Ele é a sua senha para entrar."],
  esqueci: ["Esqueci meu PIN", "Mandamos um e-mail para você entrar e criar um PIN novo."],
  enviado: ["Confira seu e-mail", ""],
};

const TITLES_CLIENT: Record<Step, [string, string]> = {
  entrar: ["Minha conta", "Entre com seu e-mail e PIN para ver seus pedidos de faxina."],
  criar: ["Guardar meus pedidos", "Crie um PIN de 6 números. Com ele você vê seus pedidos em qualquer celular."],
  esqueci: ["Esqueci meu PIN", "Mandamos um e-mail para você entrar e criar um PIN novo."],
  enviado: ["Confira seu e-mail", ""],
};

export type Audience = "diarista" | "cliente";

const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Entrar, criar conta e recuperar o PIN. Serve para a diarista e para quem pede faxina. */
export function PinAuth({ audience, initialStep, afterLogin }: { audience: Audience; initialStep?: Step; afterLogin?: "/admin" }) {
  const navigate = useNavigate();
  const after = afterLogin ?? (audience === "diarista" ? "/diarista" : "/minha-conta");
  const TITLES = audience === "diarista" ? TITLES_PRO : TITLES_CLIENT;
  const [step, setStep] = useState<Step>(() => initialStep ?? (audience === "diarista" && pendingReferral() ? "criar" : "entrar"));
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [pinError, setPinError] = useState<string | undefined>();
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const go = (next: Step) => {
    setStep(next);
    setError(undefined);
    setPinError(undefined);
    setPin("");
    setPin2("");
    setCode("");
  };

  const cleanEmail = () => {
    const value = email.trim().toLowerCase();
    if (!validEmail(value)) {
      setError("Confira o e-mail.");
      return null;
    }
    return value;
  };

  const signIn = async () => {
    const value = cleanEmail();
    if (!value) return;
    if (pin.length !== PIN_LENGTH) return setPinError("O PIN tem 6 números.");
    setSending(true);
    const { error: authError } = await supabase!.auth.signInWithPassword({ email: value, password: pin });
    setSending(false);
    if (!authError) return navigate({ to: after });
    if (authError.status === 429) return setPinError("Muitas tentativas. Espere alguns minutos e tente de novo.");
    if (authError.code === "email_not_confirmed") return setPinError("Falta confirmar seu e-mail. Toque em “Esqueci meu PIN” para receber um link.");
    setPinError("E-mail ou PIN errado. Se não lembra o PIN, toque em “Esqueci meu PIN”.");
  };

  const signUp = async () => {
    const value = cleanEmail();
    if (!value) return;
    if (pin.length !== PIN_LENGTH) return setPinError("O PIN precisa ter 6 números.");
    if (weakPin(pin)) return setPinError("Esse PIN é fácil de adivinhar. Evite números repetidos ou em sequência.");
    if (pin !== pin2) return setPinError("Os dois PINs estão diferentes.");
    setSending(true);
    const { data, error: authError } = await supabase!.auth.signUp({
      email: value,
      password: pin,
      options: { emailRedirectTo: `${window.location.origin}${after}` },
    });
    setSending(false);
    if (authError) {
      if (authError.code === "user_already_exists" || /already registered/i.test(authError.message)) {
        setStep("entrar");
        setPin("");
        setPin2("");
        setPinError("Esse e-mail já tem conta. Digite seu PIN ou toque em “Esqueci meu PIN”.");
        return;
      }
      if (authError.status === 429) return setPinError("Muitas tentativas. Espere alguns minutos e tente de novo.");
      return setPinError("Não conseguimos criar a conta. Tente de novo.");
    }
    if (data.session) {
      toast.success("Conta criada! Guarde seu PIN.");
      return navigate({ to: after });
    }
    // Projeto ainda pede confirmação por e-mail.
    setEmail(value);
    setCooldown(60);
    setStep("enviado");
  };

  const sendLink = async () => {
    const value = cleanEmail();
    if (!value) return;
    setSending(true);
    const { error: otpError } = await supabase!.auth.signInWithOtp({
      email: value,
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/novo-pin${audience === "cliente" ? "?para=cliente" : ""}` },
    });
    setSending(false);
    if (otpError) {
      if (otpError.status === 429) return setError("Já mandamos um e-mail há pouco. Espere alguns minutos.");
      if (/signups not allowed|not found/i.test(otpError.message)) return setError("Não achamos conta com esse e-mail. Toque em “Criar minha conta”.");
      return setError("Não conseguimos mandar o e-mail. Tente de novo.");
    }
    setEmail(value);
    setCode("");
    setCooldown(60);
    setStep("enviado");
  };

  const verifyCode = async (token: string) => {
    setSending(true);
    setError(undefined);
    const { error: verifyError } = await supabase!.auth.verifyOtp({ email, token, type: "email" });
    setSending(false);
    if (verifyError) {
      return setError("Código errado ou vencido. Confira o e-mail mais recente.");
    }
    navigate({ to: "/novo-pin", search: audience === "cliente" ? { para: "cliente" } : {} });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(undefined);
    setPinError(undefined);
    if (step === "entrar") void signIn();
    else if (step === "criar") void signUp();
    else if (step === "esqueci") void sendLink();
    else if (code.length === PIN_LENGTH) void verifyCode(code);
  };

  const [title, subtitle] = TITLES[step];

  return (
    <main className="min-h-screen bg-night sm:p-5">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-clip bg-foam shadow-float sm:min-h-[860px] sm:rounded-[32px]">
        <section className="relative overflow-hidden bg-linear-to-br from-night via-brand-deep to-primary px-5 pb-8 pt-6 text-primary-foreground">
          <Link to="/" className="flex items-center gap-2" aria-label="Início do Lustrei">
            <BrandMark className="size-10" />
            <BrandName compact />
          </Link>
          <WelcomeIllustration className="mx-auto mt-4 w-full max-w-[200px]" />
          <h1 className="mt-4 font-display text-[34px] font-extrabold leading-tight">{title}</h1>
          <p className="mt-2 text-[18px] text-brand-soft">
            {step === "enviado" ? `Mandamos um e-mail para ${email}. Toque no botão do e-mail para entrar e criar seu PIN.` : subtitle}
          </p>
        </section>

        <form onSubmit={submit} className="flex flex-col gap-4 px-5 pb-8 pt-6" noValidate>
          {step !== "enviado" ? (
            <Field label="Seu e-mail" error={error}>
              <input
                className={inputClass}
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(undefined);
                }}
                autoComplete="email"
                inputMode="email"
                placeholder="voce@email.com"
                required
                autoFocus={!email}
              />
            </Field>
          ) : null}

          {step === "entrar" ? (
            <>
              <PinInput label="PIN" value={pin} onChange={(value) => { setPin(value); setPinError(undefined); }} error={pinError} autoComplete="current-password" />
              <Button type="submit" sending={sending} icon={<LogIn className="size-5" aria-hidden="true" />}>
                Entrar
              </Button>
              <Button variant="ghost" icon={<KeyRound className="size-5" aria-hidden="true" />} onClick={() => go("esqueci")}>
                Esqueci meu PIN
              </Button>
              <div className="mt-2 rounded-[20px] bg-mint p-4 text-center">
                <p className="text-[17px] font-bold">Primeira vez no Lustrei?</p>
                <Button variant="secondary" className="mt-3" icon={<UserPlus className="size-5" aria-hidden="true" />} onClick={() => go("criar")}>
                  Criar minha conta
                </Button>
              </div>
            </>
          ) : null}

          {step === "criar" ? (
            <>
              <PinInput
                label="Crie seu PIN"
                value={pin}
                onChange={(value) => { setPin(value); setPinError(undefined); }}
                autoComplete="new-password"
                hint="6 números que você vai lembrar. Não use 123456 nem números repetidos."
              />
              <PinInput label="Repita o PIN" value={pin2} onChange={(value) => { setPin2(onlyPin(value)); setPinError(undefined); }} error={pinError} autoComplete="new-password" />
              <Button type="submit" sending={sending} icon={<UserPlus className="size-5" aria-hidden="true" />}>
                Criar conta
              </Button>
              <p className="text-center text-[15px] text-stone">
                Ao continuar você aceita os <Link to="/termos" className="font-bold text-primary underline">termos de uso</Link> e a{" "}
                <Link to="/privacidade" className="font-bold text-primary underline">política de privacidade</Link>.
              </p>
              <Button variant="ghost" icon={<ArrowLeft className="size-5" aria-hidden="true" />} onClick={() => go("entrar")}>
                Já tenho conta
              </Button>
            </>
          ) : null}

          {step === "esqueci" ? (
            <>
              <Button type="submit" sending={sending} icon={<Mail className="size-5" aria-hidden="true" />}>
                Mandar e-mail
              </Button>
              <Button variant="ghost" icon={<ArrowLeft className="size-5" aria-hidden="true" />} onClick={() => go("entrar")}>
                Voltar
              </Button>
            </>
          ) : null}

          {step === "enviado" ? (
            <>
              <p className="rounded-2xl bg-mint px-4 py-3 text-[16px] text-brand-soft">
                Não achou? Veja a caixa de spam ou lixo eletrônico. O remetente é noreply@mail.app.supabase.io.
              </p>
              <Field label="Veio um código no e-mail? Digite aqui" error={error}>
                <input
                  className={`${inputClass} text-center font-display text-[30px] tracking-[0.4em]`}
                  value={code}
                  onChange={(event) => {
                    const digits = onlyPin(event.target.value);
                    setCode(digits);
                    setError(undefined);
                    if (digits.length === PIN_LENGTH) void verifyCode(digits);
                  }}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={PIN_LENGTH}
                  placeholder="••••••"
                />
              </Field>
              <Button variant="ghost" disabled={cooldown > 0 || sending} onClick={() => void sendLink()}>
                {cooldown > 0 ? `Mandar de novo em ${cooldown}s` : "Mandar o e-mail de novo"}
              </Button>
              <Button variant="ghost" icon={<ArrowLeft className="size-5" aria-hidden="true" />} onClick={() => go("entrar")}>
                Voltar para entrar
              </Button>
            </>
          ) : null}
        </form>
        <div className="px-5 pb-8">
          <HelpButton text="Oi! Não estou conseguindo entrar no Lustrei." label="Não consegue entrar? Chame no WhatsApp" />
        </div>
      </div>
    </main>
  );
}
