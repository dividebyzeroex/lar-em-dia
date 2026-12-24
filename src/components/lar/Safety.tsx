// Segurança da diarista: escolher quem acompanha (Eu), avisar que saiu bem e pedir ajuda (dia da faxina).
import { Link } from "@tanstack/react-router";
import { Check, HandHelping, MessageCircle, ShieldCheck, Siren } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { hour, maskPhone, mobileProblem, openExternal, todayKey, whatsappLink, type Job } from "@/lib/model";
import { askHelp, helpOver, leftWell, removeTrusted, safetyLink, setTrusted, useSafety, type TrustedContact } from "@/lib/safety";
import { useStore } from "@/lib/store";

const clock = (iso: string) => hour(new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));

const inviteText = (contact: TrustedContact): string =>
  `Oi, ${contact.name}! Escolhi você para acompanhar as minhas faxinas. Neste link você vê o bairro, o horário e se eu cheguei e saí bem: ${safetyLink(contact.code)} Se quiser receber avisos por e-mail, é só escrever o seu lá. Guarde este link e não passe para ninguém.`;

export function TrustedCard() {
  const { loaded, contact } = useSafety();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // O cartão aparece depois da página: rola até ele quando o link veio com #seguranca.
    if (loaded && window.location.hash === "#seguranca") document.getElementById("seguranca")?.scrollIntoView({ block: "start" });
  }, [loaded]);
  if (!loaded) return null;

  const save = async () => {
    if (name.trim().length < 2) return setError("Escreva o nome da pessoa.");
    const problem = mobileProblem(phone);
    if (problem) return setError(problem);
    setError("");
    setBusy(true);
    const result = await setTrusted(name, maskPhone(phone));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setEditing(false);
    toast.success("Pronto! Agora mande o link para essa pessoa.");
  };
  const remove = async () => {
    if (!contact || !window.confirm(`Tirar ${contact.name}? O link dela para de funcionar.`)) return;
    const result = await removeTrusted();
    if (!result.ok) return void toast.error(result.error);
    setEditing(false);
  };

  return (
    <section id="seguranca" className="card-lar flex scroll-mt-28 flex-col gap-3 p-5" aria-labelledby="seguranca-title">
      <h2 id="seguranca-title" className="flex items-center gap-2 font-display text-[26px] font-bold">
        <ShieldCheck className="size-6 shrink-0 text-primary" aria-hidden="true" /> Quem acompanha você
      </h2>
      {contact && !editing ? (
        <>
          <p className="flex items-start gap-2 rounded-2xl bg-success-bg p-4 text-[17px] font-bold text-success-deep">
            <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <span>
              {contact.name} pode acompanhar as suas faxinas do dia. {contact.emailOn ? "Os avisos por e-mail estão ligados." : "Falta mandar o link, se ainda não mandou."}
            </span>
          </p>
          <Button icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(contact.phone, inviteText(contact)))}>
            Mandar o link no WhatsApp
          </Button>
          <div className="flex flex-wrap justify-between gap-x-5">
            <button
              type="button"
              onClick={() => {
                setName(contact.name);
                setPhone(contact.phone);
                setEditing(true);
              }}
              className="min-h-12 text-[17px] font-extrabold text-primary underline underline-offset-4"
            >
              Trocar a pessoa
            </button>
            <button type="button" onClick={() => void remove()} className="min-h-12 text-[17px] font-extrabold text-error underline underline-offset-4">
              Tirar
            </button>
          </div>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <p className="text-[17px]">Escolha alguém de confiança. Por um link, essa pessoa vê o bairro, o horário e se você chegou e saiu bem.</p>
          <Field label="Nome">
            <input className={inputClass} value={name} maxLength={40} placeholder="Ex.: Minha filha Bia" autoComplete="off" onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="WhatsApp" error={error || undefined}>
            <input className={inputClass} value={phone} inputMode="tel" autoComplete="off" placeholder="(11) 91234-5678" onChange={(event) => { setPhone(maskPhone(event.target.value)); setError(""); }} />
          </Field>
          <Button type="submit" sending={busy}>
            Salvar
          </Button>
          {contact ? (
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Deixar como está
            </Button>
          ) : null}
        </form>
      )}
      <p className="text-[15px] font-semibold text-stone">O nome da cliente não aparece. O endereço só aparece se você pedir ajuda.</p>
    </section>
  );
}

/** Dia da faxina: "Saí bem" e "Preciso de ajuda". */
export function SafetyBar({ job }: { job: Job }) {
  const { mode, data } = useStore();
  const { loaded, contact, jobs } = useSafety();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (mode !== "live" || !loaded || job.date !== todayKey() || job.status === "cancelada" || job.status === "falta") return null;
  const state = jobs[job.id] ?? { leftAt: null, helpAt: null };
  const started = Boolean(job.arrivedAt) || job.status === "paga";

  const left = async () => {
    setBusy(true);
    const result = await leftWell(job.id);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(contact ? `Pronto! ${contact.name} vê que você saiu bem.` : "Pronto!");
  };

  const place = [job.address, job.neighborhood].filter(Boolean).join(", ");
  const text = `Preciso de ajuda. Estou fazendo uma faxina${place ? ` em ${place}` : ""}. Me ligue agora: ${data.profile?.phone ?? ""}`;
  const callHelp = () => {
    // O WhatsApp abre no próprio toque, para o celular não bloquear; o aviso segue junto.
    void askHelp(job.id).then((result) => {
      if (!result.ok) toast.error("O aviso do Lustrei não saiu. Ligue 190 ou mande a mensagem pelo WhatsApp.");
    });
    openExternal(whatsappLink(contact?.phone ?? SUPPORT_WHATSAPP, text));
  };
  const over = async () => {
    setBusy(true);
    const result = await helpOver(job.id);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    setOpen(false);
    toast.success("Que bom! Avisamos que está tudo bem.");
  };
  const callLink = "flex min-h-14 items-center justify-center gap-2 rounded-[18px] px-4 text-[18px] font-extrabold";

  return (
    <section className="mt-3 flex flex-col gap-3 rounded-3xl bg-card p-4 text-foreground shadow-card" aria-label="Sua segurança">
      {state.helpAt ? (
        <>
          <p className="rounded-2xl bg-error-bg p-3 text-[17px] font-extrabold text-error-deep">Você pediu ajuda às {clock(state.helpAt)}. Em perigo, ligue 190.</p>
          <Button variant="success" sending={busy} onClick={() => void over()}>
            Está tudo bem agora
          </Button>
        </>
      ) : state.leftAt ? (
        <p className="flex items-center gap-2 text-[17px] font-bold text-success-deep">
          <Check className="size-5 shrink-0" aria-hidden="true" /> Você marcou que saiu bem às {clock(state.leftAt)}.
        </p>
      ) : contact ? (
        started ? (
          <Button variant="success" sending={busy} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void left()}>
            Saí bem, avisar {contact.name}
          </Button>
        ) : (
          <p className="flex items-center gap-2 text-[17px] font-bold">
            <ShieldCheck className="size-5 shrink-0 text-primary" aria-hidden="true" /> {contact.name} vai ver quando você chegar.
          </p>
        )
      ) : (
        <Link to="/diarista/eu" hash="seguranca" className="flex min-h-12 items-center gap-2 text-[17px] font-extrabold text-primary underline underline-offset-4">
          <ShieldCheck className="size-5 shrink-0" aria-hidden="true" /> Escolher quem acompanha você
        </Link>
      )}
      {!state.leftAt || state.helpAt ? (
        <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 items-center justify-center gap-2 rounded-[18px] border-2 border-error px-4 text-[17px] font-extrabold text-error">
          <HandHelping className="size-5" aria-hidden="true" /> Preciso de ajuda
        </button>
      ) : null}

      <Sheet open={open} title="Preciso de ajuda" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-3">
          <a href="tel:190" className={`${callLink} bg-error text-primary-foreground`}>
            <Siren className="size-6" aria-hidden="true" /> Ligar 190 (polícia)
          </a>
          <Button variant="primary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={callHelp}>
            {contact ? `Avisar ${contact.name} e o Lustrei` : "Avisar a equipe do Lustrei"}
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <a href="tel:192" className={`${callLink} border-2 border-mist`}>
              192 SAMU
            </a>
            <a href="tel:180" className={`${callLink} border-2 border-mist`}>
              180 Mulher
            </a>
          </div>
          <p className="text-[16px] font-semibold text-stone">
            Ao avisar, {contact ? `${contact.name} e a nossa equipe veem` : "a nossa equipe vê"} o endereço desta faxina. O Lustrei não é serviço de emergência e pode demorar para responder. Em perigo, ligue 190 primeiro.
          </p>
        </div>
      </Sheet>
    </section>
  );
}
