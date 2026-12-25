import { Go } from "@/components/lar/Go";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, Loader2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { BrandMark } from "@/components/lar/illustrations";
import { PIN_LENGTH, PinInput, weakPin } from "@/components/lar/PinInput";
import { BrandName, Button } from "@/components/lar/ui";
import { isPhoneLogin, loginLabel } from "@/lib/loginId";
import { useStore } from "@/lib/store";
import { liveEnabled, supabase } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/novo-pin")({
  validateSearch: (search: Record<string, unknown>): { para?: "cliente" | "empresa" } => (search.para === "cliente" || search.para === "empresa" ? { para: search.para } : {}),
  component: NovoPin,
});

function NovoPin() {
  useTitle("Criar PIN · Lustrei");
  const { mode, status, email } = useStore();
  const navigate = useNavigate();
  const { para } = Route.useSearch();
  const after = para === "cliente" ? "/minha-conta" : para === "empresa" ? "/meu-negocio" : "/diarista";
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [sending, setSending] = useState(false);
  // PIN provisório dado pelo suporte: precisa trocar antes de seguir.
  const [provisional, setProvisional] = useState(false);
  useEffect(() => {
    void supabase?.auth.getUser().then(({ data }) => setProvisional(Boolean(data.user?.user_metadata?.pin_provisorio)));
  }, []);

  if (!liveEnabled || mode === "demo") return <Go to={after} />;
  if (status === "signed-out") return <Go to="/entrar" />;
  if (status === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-foam text-primary">
        <Loader2 className="size-10 animate-spin" aria-hidden="true" />
        <span className="sr-only">Carregando</span>
      </main>
    );
  }

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (pin.length !== PIN_LENGTH) return setError("O PIN precisa ter 6 números.");
    if (weakPin(pin)) return setError("Esse PIN é fácil de adivinhar. Evite números repetidos ou em sequência.");
    if (pin !== pin2) return setError("Os dois PINs estão diferentes.");
    setSending(true);
    const { error: updateError } = await supabase!.auth.updateUser({ password: pin, data: { pin_provisorio: null } });
    setSending(false);
    if (updateError) {
      if (updateError.code === "same_password" && !provisional) {
        toast.success("Esse já é o seu PIN.");
        return navigate({ to: after });
      }
      return setError(updateError.status === 429 ? "Muitas tentativas. Espere alguns minutos." : "Não conseguimos salvar o PIN. Tente de novo.");
    }
    toast.success(`PIN salvo! Use seu ${isPhoneLogin(email) ? "celular" : "e-mail"} e esse PIN para entrar.`);
    navigate({ to: after });
  };

  return (
    <main className="min-h-screen bg-night sm:p-5">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-clip bg-foam shadow-float sm:min-h-[860px] sm:rounded-[32px]">
        <section className="bg-linear-to-br from-night via-brand-deep to-primary px-5 pb-8 pt-6 text-primary-foreground">
          <div className="flex items-center gap-2">
            <BrandMark className="size-10" />
            <BrandName compact />
          </div>
          <div className="mt-6 flex size-16 items-center justify-center rounded-full bg-manga text-night">
            <KeyRound className="size-8" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-display text-[34px] font-extrabold leading-tight">Crie seu PIN</h1>
          <p className="mt-2 text-[18px] text-brand-soft">
            {provisional ? "O PIN que o suporte mandou era só para entrar agora. Escolha 6 números seus. " : ""}
            Da próxima vez, entre com {email ? <strong>{loginLabel(email)}</strong> : "seu e-mail"} e esses 6 números.
          </p>
        </section>
        <form onSubmit={save} className="flex flex-col gap-4 px-5 pb-8 pt-6" noValidate>
          <PinInput
            label="Novo PIN"
            value={pin}
            onChange={(value) => { setPin(value); setError(undefined); }}
            autoComplete="new-password"
            autoFocus
            hint="6 números que você vai lembrar. Não use 123456 nem números repetidos."
          />
          <PinInput label="Repita o PIN" value={pin2} onChange={(value) => { setPin2(value); setError(undefined); }} error={error} autoComplete="new-password" />
          <Button type="submit" sending={sending} icon={<KeyRound className="size-5" aria-hidden="true" />}>
            Salvar PIN
          </Button>
          {provisional ? null : (
            <Button variant="ghost" icon={<ArrowLeft className="size-5" aria-hidden="true" />} onClick={() => navigate({ to: after })}>
              Agora não
            </Button>
          )}
        </form>
      </div>
    </main>
  );
}
