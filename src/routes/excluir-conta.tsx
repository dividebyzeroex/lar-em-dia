// Página pública para excluir a conta sem abrir o aplicativo. A loja de apps exige este endereço.
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LogIn, Mail, MessageCircle, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { LegalPage } from "@/components/lar/LegalPage";
import { PIN_LENGTH, PinInput } from "@/components/lar/PinInput";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP } from "@/lib/config";
import { loginLabel, loginToEmail } from "@/lib/loginId";
import { whatsappLink } from "@/lib/model";
import { useStore } from "@/lib/store";
import { callApi, supabase } from "@/lib/supabase";
import { SITE_PAGES } from "@/lib/sitePages";
import { usePageMeta } from "@/lib/usePageMeta";

export const Route = createFileRoute("/excluir-conta")({ component: ExcluirConta });

const linkBox = "flex min-h-14 items-center justify-center gap-2 rounded-[18px] border-2 border-mist bg-card px-4 text-center text-[17px] font-extrabold text-primary";

function ExcluirConta() {
  usePageMeta(SITE_PAGES.excluir);
  const [login, setLogin] = useState<string | null | undefined>(supabase ? undefined : null);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setLogin(data.session?.user.email ?? null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setLogin(session?.user.email ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <LegalPage title="Excluir minha conta do Lustrei" updated={null}>
      <p>
        Vale para qualquer conta do Lustrei, do site e do aplicativo: cliente, diarista, empresa e parceiro. São dois passos: entre com o seu PIN e confirme. Você não precisa ter o
        aplicativo instalado.
      </p>
      <div className="card-lar mt-6 p-5">{login === undefined ? <p role="status">Carregando…</p> : login ? <Confirm login={login} /> : <SignIn />}</div>

      <h2>Não consegue entrar ou pediu faxina sem criar conta?</h2>
      <p>Peça a exclusão por mensagem, do e-mail ou do celular que está na sua conta. Respondemos e excluímos em até 15 dias.</p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <a className={linkBox} href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Excluir minha conta do Lustrei")}&body=${encodeURIComponent("Quero excluir a minha conta do Lustrei.\n\nMeu nome:\nMeu celular ou e-mail da conta:")}`}>
          <Mail className="size-5 shrink-0" aria-hidden="true" /> {SUPPORT_EMAIL}
        </a>
        {SUPPORT_WHATSAPP ? (
          <a className={linkBox} href={whatsappLink(SUPPORT_WHATSAPP, "Oi! Quero excluir a minha conta do Lustrei.")} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Pedir pelo WhatsApp
          </a>
        ) : null}
      </div>

      <h2>O que acontece quando você exclui</h2>
      <ul>
        <li>Pedidos abertos e faxinas marcadas são cancelados, e a outra pessoa é avisada. Se a diarista sai, o pedido da cliente volta para as outras diaristas.</li>
        <li>O plano da diarista ou da empresa é cancelado junto. Nada mais é cobrado.</li>
        <li>Prêmios de indicação e valores de parceiro que ainda não foram pagos se perdem. Se você tem algum valor a receber, fale com a gente antes.</li>
        <li>Não dá para voltar atrás. Para usar de novo, você cria outra conta.</li>
      </ul>

      <h2>O que apagamos</h2>
      <ul>
        <li>Na hora: nome, celular, e-mail, endereço, PIN, chave Pix, perfil, agenda, lista de clientes, pessoa de confiança e avaliações recebidas.</li>
        <li>Nos pedidos antigos da cliente: nome, celular, endereço e recados. Fica só o registro da faxina, sem dizer de quem era.</li>
        <li>Em até 30 dias: fotos da faxina e cópias técnicas de segurança.</li>
      </ul>

      <h2>O que fica guardado</h2>
      <ul>
        <li>Registros de cobrança e de devolução, pelo prazo que a lei manda (em geral, 5 anos).</li>
        <li>A data em que você aceitou os termos, pelo mesmo prazo, para nos defender em caso de processo.</li>
        <li>Denúncias feitas sobre você: nome, celular e o que foi contado, por 1 ano. As que você fez ficam sem o seu nome. Se uma diarista bloqueou você, o bloqueio do número continua.</li>
        <li>A diarista que já fez faxina para você pode ter o seu contato na lista de clientes dela. Peça a ela para apagar, ou fale com a gente.</li>
      </ul>

      <h2>Quer apagar só uma parte?</h2>
      <p>Você pode apagar fotos, endereços e outros dados sem excluir a conta. Mude no app ou no site, ou escreva para {SUPPORT_EMAIL}.</p>
    </LegalPage>
  );
}

function SignIn() {
  const [who, setWho] = useState("");
  const [pin, setPin] = useState("");
  const [sending, setSending] = useState(false);
  const [whoError, setWhoError] = useState<string>();
  const [pinError, setPinError] = useState<string>();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const email = loginToEmail(who);
    if (!email) return setWhoError("Confira o e-mail ou o celular com DDD.");
    if (pin.length !== PIN_LENGTH) return setPinError("O PIN tem 6 números.");
    if (!supabase) return toast.error("Não conseguimos entrar agora. Peça a exclusão por mensagem.");
    setSending(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password: pin });
    setSending(false);
    if (error) setPinError(error.status === 429 ? "Muitas tentativas. Espere alguns minutos e tente de novo." : "E-mail, celular ou PIN errado. Se não lembra o PIN, peça a exclusão por mensagem, logo abaixo.");
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
      <p className="font-display text-[24px] font-extrabold">1. Entre na conta que você quer excluir</p>
      <Field label="E-mail ou celular" error={whoError}>
        <input
          className={inputClass}
          value={who}
          autoComplete="username"
          onChange={(event) => {
            setWho(event.target.value);
            setWhoError(undefined);
          }}
        />
      </Field>
      <PinInput
        label="PIN"
        value={pin}
        onChange={(value) => {
          setPin(value);
          setPinError(undefined);
        }}
        error={pinError}
        autoComplete="current-password"
      />
      <Button type="submit" sending={sending} icon={<LogIn className="size-5" aria-hidden="true" />}>
        Entrar para excluir
      </Button>
    </form>
  );
}

function Confirm({ login }: { login: string }) {
  const navigate = useNavigate();
  const { signOut } = useStore();
  const [word, setWord] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (word.trim().toUpperCase() !== "EXCLUIR") return setError("Escreva EXCLUIR para confirmar.");
    setSending(true);
    const result = await callApi<{ ok: boolean }>("/api/conta", { method: "DELETE" });
    setSending(false);
    if (!result.ok) return setError(result.error);
    await signOut();
    toast.success("Conta excluída. Obrigado por ter usado o Lustrei.");
    void navigate({ to: "/" });
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
      <p className="font-display text-[24px] font-extrabold">2. Confirme a exclusão</p>
      <p>
        Você entrou com <strong className="break-all">{loginLabel(login)}</strong>. Esta conta e os dados dela serão apagados para sempre.
      </p>
      <Field label="Para confirmar, escreva EXCLUIR" error={error}>
        <input
          className={inputClass}
          value={word}
          autoComplete="off"
          autoCapitalize="characters"
          onChange={(event) => {
            setWord(event.target.value);
            setError(undefined);
          }}
        />
      </Field>
      <Button type="submit" variant="danger" sending={sending} icon={<Trash2 className="size-5" aria-hidden="true" />}>
        Excluir minha conta
      </Button>
      <Button variant="ghost" onClick={() => void signOut()}>
        Não é esta conta? Sair
      </Button>
    </form>
  );
}
