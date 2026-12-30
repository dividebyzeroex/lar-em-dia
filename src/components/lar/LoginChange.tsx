// Trocar o e-mail ou o celular de entrada. E-mail: código. Celular: mensagem pelo WhatsApp do número novo.
import { KeyRound, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PIN_LENGTH, PinInput } from "@/components/lar/PinInput";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { loginLabel, loginToEmail } from "@/lib/loginId";
import { onlyDigits, whatsappLink } from "@/lib/model";
import { callApi, supabase } from "@/lib/supabase";

interface Pending {
  id: string;
  kind: "email" | "celular";
  login: string;
  code?: string | null;
}

export const callLogin = <T,>(body: Record<string, unknown>) => callApi<T>("/api/conta", { method: "POST", body: JSON.stringify({ tipo: "login", ...body }) });

export function LoginCard() {
  const [login, setLogin] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [open, setOpen] = useState(false);

  // Pergunta ao servidor: a equipe pode ter confirmado enquanto o app estava aberto.
  const load = useCallback(async () => {
    if (!supabase) return;
    const [{ data: user }, { data: change }] = await Promise.all([supabase.auth.getUser(), supabase.rpc("my_login_change")]);
    if (user.user?.email) setLogin(user.user.email);
    setPending((change as Pending | null) ?? null);
  }, []);
  useEffect(() => {
    void load();
    const back = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);

  if (!login) return null;
  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-label="Como você entra">
      <div>
        <h2 className="font-display text-[22px] font-bold">Como você entra</h2>
        <p className="break-words text-[18px] font-extrabold">{loginLabel(login)}</p>
      </div>
      {pending ? <p className="rounded-2xl bg-sol-tint p-4 text-[16px] font-bold">Falta confirmar: {loginLabel(pending.login)}. Até lá, entre como sempre.</p> : null}
      <Button variant="secondary" icon={<KeyRound className="size-5" aria-hidden="true" />} onClick={() => setOpen(true)}>
        {pending ? "Continuar a troca" : "Quero trocar"}
      </Button>
      <LoginSheet
        open={open}
        current={login}
        pending={pending}
        onPending={setPending}
        onClose={() => {
          setOpen(false);
          void load();
        }}
      />
    </section>
  );
}

function LoginSheet({ open, current, pending, onPending, onClose }: { open: boolean; current: string; pending: Pending | null; onPending: (pending: Pending | null) => void; onClose: () => void }) {
  const [wanted, setWanted] = useState("");
  const [pin, setPin] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setWanted("");
    setPin("");
    setCode("");
    setError(undefined);
  };
  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const ask = async (event: FormEvent) => {
    event.preventDefault();
    const login = loginToEmail(wanted);
    if (!login) return setError("Confira o e-mail, ou o celular com DDD.");
    if (login === current.toLowerCase()) return setError("Você já entra com esse.");
    if (pin.length !== PIN_LENGTH) return setError("Digite o seu PIN de 6 números.");
    setBusy(true);
    setError(undefined);
    const result = await callLogin<Pending>({ acao: "pedir", novo: wanted, pin });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    reset();
    onPending(result.data);
  };

  const check = async (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6) return setError("O código tem 6 números.");
    setBusy(true);
    setError(undefined);
    const result = await callLogin<{ login: string }>({ acao: "conferir", id: pending!.id, codigo: code });
    if (!result.ok) {
      setBusy(false);
      return setError(result.error);
    }
    // Quem estava com a conta aberta em outro aparelho precisa entrar de novo, já com o login novo.
    await supabase?.auth.signOut({ scope: "others" }).catch(() => undefined);
    await supabase?.auth.refreshSession().catch(() => undefined);
    setBusy(false);
    toast.success(`Pronto! Agora você entra com ${loginLabel(result.data.login)} e o mesmo PIN.`);
    onPending(null);
    reset();
    onClose();
  };

  const giveUp = async () => {
    setBusy(true);
    const result = await callLogin({ acao: "desistir", id: pending!.id });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    reset();
    onPending(null);
  };

  const errorText = error ? <p role="alert" className="text-[16px] font-bold text-error-deep">{error}</p> : null;
  const giveUpButton = (
    <Button variant="ghost" disabled={busy} onClick={() => void giveUp()}>
      Usar outro e-mail ou celular
    </Button>
  );

  return (
    <Sheet open={open} title={!pending ? "Trocar e-mail ou celular" : pending.kind === "email" ? "Digite o código" : "Confirme pelo WhatsApp"} onClose={close}>
      {!pending ? (
        <form onSubmit={ask} className="flex flex-col gap-4" noValidate>
          <Field label="Novo e-mail ou celular">
            <input
              className={inputClass}
              value={wanted}
              onChange={(event) => {
                setWanted(event.target.value);
                setError(undefined);
              }}
              autoCapitalize="none"
              autoComplete="off"
              inputMode="email"
              maxLength={200}
              placeholder="voce@email.com ou (11) 91234-5678"
            />
          </Field>
          <PinInput
            label="Seu PIN de hoje"
            value={pin}
            onChange={(value) => {
              setPin(value);
              setError(undefined);
            }}
            autoComplete="current-password"
          />
          {errorText}
          <Button type="submit" sending={busy}>
            Continuar
          </Button>
          <p className="text-[15px] text-stone">O PIN continua o mesmo. Se você também tem conta de cliente, a troca vale para as duas.</p>
        </form>
      ) : pending.kind === "email" ? (
        <form onSubmit={check} className="flex flex-col gap-4" noValidate>
          <p className="text-[17px]">
            Mandamos 6 números para <strong className="break-words">{pending.login}</strong>. Se não achar, olhe no spam. O código vale 30 minutos.
          </p>
          <Field label="Código do e-mail">
            <input
              className={`${inputClass} text-center font-display text-[30px] tracking-[0.35em]`}
              value={code}
              onChange={(event) => {
                setCode(onlyDigits(event.target.value).slice(0, 6));
                setError(undefined);
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
            />
          </Field>
          {errorText}
          <Button type="submit" variant="success" sending={busy}>
            Confirmar
          </Button>
          {giveUpButton}
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-[17px]">
            Toque no botão verde e mande a mensagem <strong>pelo WhatsApp do {loginLabel(pending.login)}</strong>. Assim a equipe sabe que o número é seu.
          </p>
          <p className="rounded-2xl bg-mint p-4 text-center font-display text-[32px] font-extrabold tracking-[0.25em] text-brand-deep">{pending.code}</p>
          <a
            href={whatsappLink(SUPPORT_WHATSAPP, `Oi! Quero entrar no Lustrei com este celular, ${loginLabel(pending.login)}. Meu código é ${pending.code}.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-14 items-center justify-center gap-2 rounded-full bg-success px-5 text-[18px] font-extrabold text-white"
          >
            <MessageCircle className="size-6" aria-hidden="true" /> Mandar no WhatsApp
          </a>
          <p className="text-[16px] font-bold text-stone">Até a equipe confirmar, continue entrando com {loginLabel(current)}. O pedido vale 2 dias.</p>
          {errorText}
          {giveUpButton}
        </div>
      )}
    </Sheet>
  );
}
