import { outsideStoreApp } from "@/lib/storeApp";
import { Link, useNavigate } from "@tanstack/react-router";
import { acceptTerms } from "@/lib/terms";
import { ArrowLeft, KeyRound, LogIn, MessageCircle, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { HelpButton } from "@/components/lar/Easy";
import { BrandMark, WelcomeIllustration } from "@/components/lar/illustrations";
import { PIN_LENGTH, PinInput, onlyPin, weakPin } from "@/components/lar/PinInput";
import { BrandName, Button, Field, inputClass } from "@/components/lar/ui";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { whatsappLink } from "@/lib/model";
import { loginFromHash, loginToEmail } from "@/lib/loginId";
import { returnPath } from "@/lib/returnTo";
import { supabase } from "@/lib/supabase";

type Step = "entrar" | "criar" | "esqueci";

const TITLES_PRO: Record<Step, [string, string]> = {
  entrar: ["Entrar na área da diarista", "Use seu e-mail ou celular e o PIN de 6 números."],
  criar: ["Criar minha conta", "Escolha um PIN de 6 números. Ele é a sua senha para entrar."],
  esqueci: ["Esqueci meu PIN", "Sem problema! O suporte cria um PIN provisório para você entrar."],
};

const TITLES_CLIENT: Record<Step, [string, string]> = {
  entrar: ["Entrar na conta de cliente", "Use seu e-mail ou celular e o PIN de 6 números para ver seus pedidos de faxina."],
  criar: ["Guardar meus pedidos", "Crie um PIN de 6 números. Com ele você vê seus pedidos em qualquer celular."],
  esqueci: ["Esqueci meu PIN", "Sem problema! O suporte cria um PIN provisório para você entrar."],
};

export type Audience = "diarista" | "cliente" | "parceiro" | "empresa";

const TITLES_BUSINESS: Record<Step, [string, string]> = {
  entrar: ["Entrar na conta da empresa", "Use o e-mail e o PIN de 6 números para pedir faxina para a empresa."],
  criar: ["Criar conta da empresa", "Crie um PIN de 6 números. Com ele você pede faxina para a empresa."],
  esqueci: ["Esqueci meu PIN", "Sem problema! O suporte cria um PIN provisório para você entrar."],
};

const TITLES_PARTNER: Record<Step, [string, string]> = {
  entrar: ["Entrar na área do parceiro", "Para quem indica diaristas ou tem a página dos moradores. Use o e-mail e o PIN de 6 números."],
  criar: ["Quero ser parceiro", "Crie um PIN de 6 números. Com ele você entra no painel de parceiro."],
  esqueci: ["Esqueci meu PIN", "Sem problema! O suporte cria um PIN provisório para você entrar."],
};

/** Cada pessoa entra por uma porta: quem errou acha a certa aqui. */
const ALL_AREAS = [
  { audience: "cliente", to: "/minha-conta", label: "Sou cliente" },
  { audience: "diarista", to: "/entrar", label: "Sou diarista" },
  { audience: "empresa", to: "/meu-negocio", label: "Minha empresa pede faxina" },
  { audience: "parceiro", to: "/parceiro", label: "Sou parceiro" },
] as const;
const AREAS = ALL_AREAS.filter((area) => !outsideStoreApp(area.to));

const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Entrar, criar conta e recuperar o PIN. Serve para a diarista e para quem pede faxina. */
export function PinAuth({ audience, initialStep, afterLogin }: { audience: Audience; initialStep?: Step; afterLogin?: "/admin" }) {
  const navigate = useNavigate();
  const after = afterLogin ?? (audience === "diarista" ? "/diarista" : audience === "parceiro" ? "/parceiro" : audience === "empresa" ? "/meu-negocio" : "/minha-conta");
  const TITLES = audience === "diarista" ? TITLES_PRO : audience === "parceiro" ? TITLES_PARTNER : audience === "empresa" ? TITLES_BUSINESS : TITLES_CLIENT;
  const [step, setStep] = useState<Step>(() => initialStep ?? "entrar");
  // Quem foi cadastrada pelo suporte pode entrar com o celular, sem e-mail.
  const phoneOk = (audience === "diarista" || audience === "cliente") && !afterLogin;
  const [email, setEmail] = useState(() => (phoneOk ? loginFromHash() : ""));
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [pinError, setPinError] = useState<string | undefined>();
  const go = (next: Step) => {
    setStep(next);
    setError(undefined);
    setPinError(undefined);
    setPin("");
    setPin2("");
  };

  const cleanEmail = () => {
    const value = phoneOk && step === "entrar" ? (loginToEmail(email) ?? "") : email.trim().toLowerCase();
    if (!validEmail(value)) {
      setError(phoneOk && step === "entrar" ? "Confira o e-mail ou o celular com DDD." : "Confira o e-mail.");
      return null;
    }
    return value;
  };

  const signIn = async () => {
    const value = cleanEmail();
    if (!value) return;
    if (pin.length !== PIN_LENGTH) return setPinError("O PIN tem 6 números.");
    setSending(true);
    const { data: signed, error: authError } = await supabase!.auth.signInWithPassword({ email: value, password: pin });
    setSending(false);
    if (!authError) {
      // PIN provisório criado pelo suporte: a pessoa escolhe o PIN dela antes de seguir.
      if (signed.user?.user_metadata?.pin_provisorio) {
        return navigate({ to: "/novo-pin", search: audience === "cliente" || audience === "empresa" ? { para: audience } : {} });
      }
      return navigate({ to: audience === "diarista" && !afterLogin ? returnPath(after) : after });
    }
    if (authError.status === 429) return setPinError("Muitas tentativas. Espere alguns minutos e tente de novo.");
    if (authError.code === "email_not_confirmed") return setPinError("Sua conta ainda não está liberada. Toque em “Esqueci meu PIN” e fale com o suporte.");
    setPinError(
      `${value.endsWith("@lustrei.local") ? "Celular ou PIN errado. Se você criou a conta com e-mail, entre com o e-mail." : "E-mail ou PIN errado."} Se não lembra o PIN, toque em “Esqueci meu PIN”.`,
    );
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
      await acceptTerms(audience);
      toast.success("Conta criada! Guarde seu PIN.");
      return navigate({ to: after });
    }
    // Sem sessão (o projeto voltou a pedir confirmação por e-mail): entra com o PIN.
    toast.success("Conta criada! Agora entre com seu e-mail e PIN.");
    go("entrar");
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(undefined);
    setPinError(undefined);
    if (step === "entrar") void signIn();
    else if (step === "criar") void signUp();
  };

  const [title, subtitle] = afterLogin ? ["Entrar no painel", "Use o e-mail e o PIN de 6 números da equipe."] : TITLES[step];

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
            {subtitle}
          </p>
        </section>

        <form onSubmit={submit} className="flex flex-col gap-4 px-5 pb-8 pt-6" noValidate>
          {step !== "esqueci" ? (
            <Field label={phoneOk && step === "entrar" ? "Seu e-mail ou celular" : "Seu e-mail"} error={error}>
              <input
                className={inputClass}
                type={phoneOk && step === "entrar" ? "text" : "email"}
                autoCapitalize="none"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(undefined);
                }}
                autoComplete={phoneOk && step === "entrar" ? "username" : "email"}
                inputMode="email"
                placeholder={phoneOk && step === "entrar" ? "voce@email.com ou (11) 91234-5678" : "voce@email.com"}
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
                <Button variant="secondary" className="mt-3" icon={<UserPlus className="size-5" aria-hidden="true" />} onClick={() => (audience === "diarista" && !afterLogin ? void navigate({ to: "/comecar" }) : go("criar"))}>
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
              <ol className="flex flex-col gap-3">
                {[
                  "Toque no botão verde e mande a mensagem no WhatsApp.",
                  "O suporte manda para você um PIN provisório.",
                  "Entre com esse PIN. Na hora, você escolhe um PIN novo.",
                ].map((text, index) => (
                  <li key={text} className="flex items-start gap-3 rounded-[18px] bg-card p-4 text-[17px] shadow-card">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-display text-[19px] font-extrabold text-primary-foreground">{index + 1}</span>
                    <span className="pt-1">{text}</span>
                  </li>
                ))}
              </ol>
              {SUPPORT_WHATSAPP ? (
                <a
                  href={whatsappLink(SUPPORT_WHATSAPP, `Oi! Esqueci meu PIN do Lustrei.${email.trim() ? ` Entro com ${email.trim().toLowerCase()}.` : ""}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-16 items-center justify-center gap-2 rounded-full bg-success px-5 text-[20px] font-extrabold text-white"
                >
                  <MessageCircle className="size-6" aria-hidden="true" /> Chamar o suporte no WhatsApp
                </a>
              ) : (
                <p className="rounded-2xl bg-sol-tint px-4 py-3 text-[17px]">O suporte pelo WhatsApp ainda está sendo ligado. Tente de novo mais tarde.</p>
              )}
              <Button variant="ghost" icon={<ArrowLeft className="size-5" aria-hidden="true" />} onClick={() => go("entrar")}>
                Voltar para entrar
              </Button>
            </>
          ) : null}
        </form>
        {step === "entrar" && !afterLogin ? (
          <nav className="px-5 pb-6" aria-label="Entrar em outra área">
            <p className="text-center text-[16px] font-bold text-stone">Não é aqui? Escolha a sua área:</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {AREAS.filter((area) => area.audience !== audience).map((area) => (
                <Link key={area.to} to={area.to} className="flex min-h-12 items-center rounded-full border-2 border-mist bg-card px-4 text-[16px] font-extrabold text-primary">
                  {area.label}
                </Link>
              ))}
            </div>
          </nav>
        ) : null}
        <div className={step === "esqueci" ? "hidden" : "px-5 pb-8"}>
          <HelpButton text="Oi! Não estou conseguindo entrar no Lustrei." label="Não consegue entrar? Chame no WhatsApp" />
        </div>
      </div>
    </main>
  );
}
