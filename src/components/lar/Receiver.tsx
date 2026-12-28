// Faxina para outra pessoa: quem pede e paga está longe; quem recebe a diarista é a mãe, o pai, um parente.
import { publicOrigin } from "@/lib/host";
import { Check, Home, MessageCircle, Phone, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { setRequestReceiver, type RequestView } from "@/lib/market";
import { dayInfo, firstName, hour, isMobile, maskPhone, openExternal, phoneProblem, telLink, whatsappLink, type Job } from "@/lib/model";
import { cn } from "@/lib/utils";

export const RECEIVER_MAX = 40;

/** "Para mim" já vem marcado: quem pede para a própria casa não precisa responder nada. */
export function WhoFor({ other, onChange, team = false }: { other: boolean; onChange: (other: boolean) => void; team?: boolean }) {
  return (
    <fieldset className="card-lar p-4">
      <legend className="float-left mb-3 flex w-full items-center gap-2 text-[17px] font-extrabold">
        <Home className="size-5 text-primary" aria-hidden="true" /> A faxina é na casa de quem?
      </legend>
      <div className="clear-both grid grid-cols-2 gap-2">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={other === value}
            onClick={() => onChange(value)}
            className={cn("min-h-14 rounded-2xl border-2 px-2 text-[16px] font-extrabold leading-tight transition active:scale-[0.95]", other === value ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card")}
          >
            {other === value ? "✓ " : ""}
            {value ? "De outra pessoa" : team ? "Da cliente" : "Na minha"}
          </button>
        ))}
      </div>
      {other ? (
        <p className="mt-3 text-[16px] font-bold text-stone">
          {team ? "A cliente pede, paga e acompanha de longe." : "Para a casa dos seus pais, por exemplo. Você paga daqui e avisamos quando a diarista chegar e quando terminar."}
        </p>
      ) : null}
    </fieldset>
  );
}

export function ReceiverFields({ name, phone, onName, onPhone, nameError, phoneError }: { name: string; phone: string; onName: (value: string) => void; onPhone: (value: string) => void; nameError?: string | undefined; phoneError?: string | undefined }) {
  return (
    <>
      <div id="campo-recebe">
        <Field label="Nome de quem vai receber" error={nameError}>
          <input className={cn(inputClass, "min-h-12 text-[17px]")} value={name} onChange={(event) => onName(event.target.value)} autoComplete="off" maxLength={RECEIVER_MAX} placeholder="Ex.: Dona Maria" />
        </Field>
      </div>
      <div id="campo-recebeFone">
        <Field label="Telefone dessa pessoa (se tiver)" error={phoneError}>
          <input className={cn(inputClass, "min-h-12 text-[17px]")} value={phone} onChange={(event) => onPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="off" placeholder="Celular ou fixo, com DDD" />
        </Field>
        <p className="mt-2 text-[15px] font-bold text-stone">Só a diarista escolhida vê, para avisar que chegou. Conte para a pessoa que você passou o número.</p>
      </div>
    </>
  );
}

export const receiverNameProblem = (name: string) => (name.trim().length < 2 ? "Escreva o nome de quem vai receber." : "");
export const receiverPhoneProblem = (phone: string) => (phone.trim() ? phoneProblem(phone) : "");

/** Na tela do pedido: quem recebe, com o recado pronto para avisar a pessoa. */
export function ReceiverCard({ request, onSaved }: { request: RequestView; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const receiver = request.receiver ?? "";
  const receiverPhone = request.receiverPhone ?? "";
  const chosen = request.status === "aceito" && request.pro;

  const edit = () => {
    setName(receiver);
    setPhone(maskPhone(receiverPhone));
    setTried(false);
    setOpen(true);
  };
  const save = async (clear = false) => {
    setTried(true);
    if (!clear && (receiverNameProblem(name) || receiverPhoneProblem(phone))) return;
    setSaving(true);
    const result = await setRequestReceiver(request.id, clear ? null : { name, phone });
    setSaving(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Pronto! Salvamos quem vai receber.");
    setOpen(false);
    onSaved();
  };
  const text = chosen
    ? `Oi, ${receiver}! Marquei uma faxina aí na sua casa: ${dayInfo(request.date).long.toLowerCase()}, às ${hour(request.start)}. Quem vai é ${request.pro!.fullName}, diarista do Lustrei.${request.pro!.slug ? ` Veja quem é: ${publicOrigin()}/${request.pro!.slug}` : ""} Eu pago pelo Pix. Você não precisa pagar nada.`
    : "";

  return (
    <>
      {receiver ? (
        <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="recebe-titulo">
          <div className="flex items-start gap-3">
            <UserRound className="mt-1 size-6 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h2 id="recebe-titulo" className="break-words text-[18px] font-extrabold">{receiver} vai receber</h2>
              <p className="text-[16px] font-bold text-stone">{receiverPhone ? maskPhone(receiverPhone) : "Sem telefone. A diarista fala com você."}</p>
            </div>
            <button type="button" onClick={edit} aria-label="Mudar quem vai receber" className="min-h-11 shrink-0 px-2 text-[16px] font-extrabold text-primary underline underline-offset-4">
              Mudar
            </button>
          </div>
          {chosen && isMobile(receiverPhone) ? (
            <Button client variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(receiverPhone, text))}>
              Avisar quem vai
            </Button>
          ) : null}
        </section>
      ) : (
        <button type="button" onClick={edit} className="min-h-11 self-start text-left text-[16px] font-extrabold text-primary underline underline-offset-4">
          A faxina é na casa de outra pessoa?
        </button>
      )}
      <Sheet open={open} title="Quem vai receber a diarista?" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-4">
          <ReceiverFields name={name} phone={phone} onName={setName} onPhone={setPhone} nameError={(tried && receiverNameProblem(name)) || undefined} phoneError={(tried && receiverPhoneProblem(phone)) || undefined} />
          <Button client variant="success" sending={saving} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void save()}>
            Salvar
          </Button>
          {receiver ? (
            <button type="button" disabled={saving} onClick={() => void save(true)} className="min-h-11 text-[16px] font-extrabold text-primary underline underline-offset-4">
              Sou eu que vou receber
            </button>
          ) : null}
        </div>
      </Sheet>
    </>
  );
}

/** Para a diarista: quem abre a porta e quem paga. */
export function ReceiverInfo({ job, proName }: { job: Job; proName: string }) {
  if (!job.receiverName) return null;
  const payer = firstName(job.clientName);
  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="quem-recebe">
      <h2 id="quem-recebe" className="flex items-start gap-2 text-[19px] font-extrabold">
        <UserRound className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0 break-words">{job.receiverName} recebe você</span>
      </h2>
      {job.receiverPhone ? (
        <div className={cn("grid gap-3", isMobile(job.receiverPhone) && "grid-cols-2")}>
          <a href={telLink(job.receiverPhone)} aria-label={`Ligar para ${job.receiverName}`} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-mist bg-card text-[17px] font-extrabold text-primary">
            <Phone className="size-5" aria-hidden="true" /> Ligar
          </a>
          {isMobile(job.receiverPhone) ? (
            <Button variant="secondary" className="min-h-14 px-2 text-[17px]" aria-label={`WhatsApp de ${job.receiverName}`} icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(job.receiverPhone!, `Oi, ${job.receiverName}! Aqui é ${proName}, a diarista do Lustrei que ${payer} chamou.`))}>
              WhatsApp
            </Button>
          ) : null}
        </div>
      ) : null}
      <p className="text-[17px]">
        Quem pediu e paga é <strong>{job.clientName}</strong>, de longe. O Pix e qualquer mudança você combina com {payer}, não com {job.receiverName}.
      </p>
    </section>
  );
}
