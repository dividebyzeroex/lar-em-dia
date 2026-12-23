// Contato do pedido: a cliente vê para onde vão os avisos e corrige sozinha se errou o número ou o e-mail.
import { Mail, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { cleanEmail, emailProblem, emailSuggestion } from "@/lib/email";
import { getRequestContact, setRequestContact, type RequestContact } from "@/lib/market";
import { maskPhone, mobileProblem } from "@/lib/model";
import { cn } from "@/lib/utils";

/** Campo de e-mail com o conserto de um toque para "gmial.com" e parecidos. */
export function EmailField({ value, onChange, error, label = "Seu e-mail" }: { value: string; onChange: (value: string) => void; error?: string | undefined; label?: string }) {
  const suggestion = emailSuggestion(value);
  return (
    <div className="flex flex-col gap-2">
      <Field label={label} error={error}>
        <input
          className={cn(inputClass, "min-h-12 text-[17px]")}
          type="email"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={120}
          placeholder="nome@gmail.com"
        />
      </Field>
      {suggestion ? (
        <button type="button" onClick={() => onChange(suggestion)} className="min-h-11 rounded-2xl bg-sol-tint px-4 py-2 text-left text-[16px] font-bold text-warning">
          Você quis dizer <span className="break-all font-extrabold underline underline-offset-4">{suggestion}</span>?
        </button>
      ) : null}
    </div>
  );
}

export function ContactCard({ requestId, waiting }: { requestId: string; waiting: boolean }) {
  const [contact, setContact] = useState<RequestContact | null>(null);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getRequestContact(requestId).then(setContact);
  }, [requestId]);

  if (!contact) return null;

  const start = () => {
    setPhone(maskPhone(contact.phone));
    setEmail(contact.email);
    setTried(false);
    setOpen(true);
  };

  const save = async () => {
    setTried(true);
    if (mobileProblem(phone) || emailProblem(email)) return;
    setSaving(true);
    const result = await setRequestContact(requestId, phone, email);
    setSaving(false);
    if (!result.ok) return void toast.error(result.error);
    setContact({ phone, email: cleanEmail(email) });
    setOpen(false);
    toast.success("Contato corrigido.");
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="contato-titulo">
      <h2 id="contato-titulo" className="text-[18px] font-extrabold">
        {!contact.email ? "Onde avisamos você?" : waiting ? "Avisamos neste e-mail quando chegar orçamento" : "Seu contato"}
      </h2>
      {contact.email ? (
        <p className="flex items-center gap-2 text-[17px] font-bold">
          <Mail className="size-5 shrink-0 text-primary" aria-hidden="true" /> <span className="min-w-0 break-all">{contact.email}</span>
        </p>
      ) : (
        <p className="text-[16px] text-stone">Deixe seu e-mail e avisamos sobre este pedido, mesmo com esta tela fechada.</p>
      )}
      <p className="flex items-center gap-2 text-[17px] font-bold">
        <MessageCircle className="size-5 shrink-0 text-success" aria-hidden="true" /> {maskPhone(contact.phone)}
      </p>
      <Button client variant="secondary" onClick={start}>
        {contact.email ? "Está errado? Corrigir" : "Deixar meu e-mail"}
      </Button>
      <Sheet open={open} title="Seu contato" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-4">
          <Field label="Seu celular (WhatsApp)" error={tried ? mobileProblem(phone) || undefined : undefined}>
            <input className={cn(inputClass, "min-h-12 text-[17px]")} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" />
          </Field>
          <EmailField value={email} onChange={setEmail} error={tried ? emailProblem(email) || undefined : undefined} />
          <Button client variant="success" sending={saving} onClick={() => void save()}>
            Salvar contato
          </Button>
        </div>
      </Sheet>
    </section>
  );
}
