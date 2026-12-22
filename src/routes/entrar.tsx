import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Mail } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BrandMark, WelcomeIllustration } from "@/components/lar/illustrations";
import { BrandName, Button, Field, inputClass } from "@/components/lar/ui";
import { leaveDemo, useStore } from "@/lib/store";
import { demoChosen, liveEnabled, supabase } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/entrar")({ component: Entrar });

function Entrar() {
  useTitle("Entrar · Lustrei");
  const { mode, status } = useStore();
  const navigate = useNavigate();
  const [step, setStep] = useState<"email" | "codigo">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [cooldown, setCooldown] = useState(0);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (demoChosen()) leaveDemo();
  }, []);

  useEffect(() => {
    if (step === "codigo") codeInput.current?.focus();
  }, [step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  if (!liveEnabled) return <Navigate to="/demo" />;
  if (mode === "live" && status === "ready") return <Navigate to="/diarista" />;

  const sendCode = async () => {
    const value = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setError("Confira o e-mail.");
      return;
    }
    setSending(true);
    setError(undefined);
    const { error: otpError } = await supabase!.auth.signInWithOtp({
      email: value,
      options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/diarista` },
    });
    setSending(false);
    if (otpError) {
      setError(otpError.status === 429 ? "Muitas tentativas. Espere um minuto e tente de novo." : "Não conseguimos mandar o código. Tente de novo.");
      return;
    }
    setEmail(value);
    setCode("");
    setCooldown(60);
    setStep("codigo");
    toast.success("Código enviado. Olhe seu e-mail (e a caixa de spam).");
  };

  const verify = async (token: string) => {
    setSending(true);
    setError(undefined);
    const { error: verifyError } = await supabase!.auth.verifyOtp({ email, token, type: "email" });
    setSending(false);
    if (verifyError) {
      setError("Código errado ou vencido. Confira o e-mail mais recente.");
      return;
    }
    navigate({ to: "/diarista" });
  };

  const onCode = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 8);
    setCode(digits);
    setError(undefined);
    if (digits.length === 6) void verify(digits);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (step === "email") void sendCode();
    else if (code.length >= 6) void verify(code);
  };

  return (
    <main className="min-h-screen bg-night sm:p-5">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-clip bg-foam shadow-float sm:min-h-[860px] sm:rounded-[32px]">
        <section className="relative overflow-hidden bg-linear-to-br from-night via-brand-deep to-primary px-5 pb-8 pt-6 text-primary-foreground">
          <Link to="/" className="flex items-center gap-2" aria-label="Início do Lustrei">
            <BrandMark className="size-10" />
            <BrandName compact />
          </Link>
          <WelcomeIllustration className="mx-auto mt-4 w-full max-w-[200px]" />
          <h1 className="mt-4 font-display text-[34px] font-extrabold leading-tight">
            {step === "email" ? "Entrar ou criar conta" : "Confira seu e-mail"}
          </h1>
          <p className="mt-2 text-[18px] text-brand-soft">
            {step === "email" ? "Sem senha: mandamos um código para o seu e-mail." : `Mandamos um e-mail para ${email}. Toque no botão do e-mail ou digite aqui o código, se ele vier com um.`}
          </p>
        </section>

        <form onSubmit={submit} className="flex flex-col gap-4 px-5 pb-8 pt-6">
          {step === "email" ? (
            <>
              <Field label="Seu e-mail" error={error}>
                <input
                  className={inputClass}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  inputMode="email"
                  placeholder="voce@email.com"
                  required
                  autoFocus
                />
              </Field>
              <Button type="submit" sending={sending} icon={<Mail className="size-5" aria-hidden="true" />}>
                Mandar código
              </Button>
              <p className="text-center text-[15px] text-stone">
                Ao continuar você aceita os <Link to="/termos" className="font-bold text-primary underline">termos de uso</Link> e a{" "}
                <Link to="/privacidade" className="font-bold text-primary underline">política de privacidade</Link>.
              </p>
            </>
          ) : (
            <>
              <Field label="Código" error={error}>
                <input
                  ref={codeInput}
                  className={`${inputClass} text-center font-display text-[32px] tracking-[0.4em]`}
                  value={code}
                  onChange={(event) => onCode(event.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  placeholder="••••••"
                />
              </Field>
              <Button type="submit" sending={sending} disabled={code.length < 6}>
                Entrar
              </Button>
              <p className="rounded-2xl bg-mint px-4 py-3 text-[15px] text-brand-soft">
                Não achou? Veja a caixa de spam ou lixo eletrônico. O remetente é noreply@mail.app.supabase.io.
              </p>
              <Button variant="ghost" disabled={cooldown > 0 || sending} onClick={() => void sendCode()}>
                {cooldown > 0 ? `Mandar de novo em ${cooldown}s` : "Mandar o e-mail de novo"}
              </Button>
              <Button variant="ghost" icon={<ArrowLeft className="size-5" aria-hidden="true" />} onClick={() => setStep("email")}>
                Usar outro e-mail
              </Button>
            </>
          )}
        </form>
      </div>
    </main>
  );
}
