// Painel: corrige o WhatsApp, o e-mail e o endereço de um pedido quando a cliente avisa por outro meio.
import { MapPin, Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AddressField } from "@/components/lar/AddressCard";
import { EmailField } from "@/components/lar/ContactCard";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { addressProblem, cleanAddress } from "@/lib/address";
import { adminCall } from "@/lib/admin";
import { cleanEmail, emailProblem } from "@/lib/email";
import { maskPhone, mobileProblem } from "@/lib/model";
import { cn } from "@/lib/utils";

export function FixContact({ row, onSaved }: { row: { id: string; name: string; phone: string; status: string }; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  // Muitos pedidos chegaram sem e-mail: aqui ele pode ficar em branco.
  const badEmail = email.trim() ? emailProblem(email) : "";

  const start = async () => {
    const result = await adminCall<{ phone: string; email: string }>("admin_request_contact", { p_id: row.id });
    if (result.error || !result.data) return void toast.error(result.error ?? "Não encontrado.");
    setPhone(maskPhone(result.data.phone));
    setEmail(result.data.email);
    setTried(false);
    setOpen(true);
  };

  const save = async () => {
    setTried(true);
    if (mobileProblem(phone) || badEmail) return;
    setSaving(true);
    const result = await adminCall<boolean>("admin_set_request_contact", { p_id: row.id, p_phone: phone, p_email: cleanEmail(email) });
    setSaving(false);
    if (result.error) return void toast.error(result.error);
    toast.success("Contato corrigido");
    setOpen(false);
    onSaved();
  };

  return (
    <>
      <button type="button" onClick={() => void start()} className="flex min-h-11 items-center gap-1 rounded-[16px] border-2 border-mist bg-card px-3 text-[15px] font-extrabold text-primary">
        <Pencil className="size-4" aria-hidden="true" /> Corrigir contato
      </button>
      <Sheet open={open} title={`Contato de ${row.name}`} onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-4">
          <Field label="WhatsApp" error={tried ? mobileProblem(phone) || undefined : undefined}>
            <input className={cn(inputClass, "min-h-12 text-[17px]")} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" />
          </Field>
          <EmailField label="E-mail (se tiver)" value={email} onChange={setEmail} error={tried ? badEmail || undefined : undefined} />
          <p className="text-[15px] font-bold text-stone">
            {row.status === "aceito" ? "A diarista escolhida passa a ver o número novo." : "Vale para este pedido."} Com um e-mail novo, a cliente recebe na hora o link do pedido.
          </p>
          <Button variant="success" sending={saving} onClick={() => void save()}>
            Salvar contato
          </Button>
        </div>
      </Sheet>
    </>
  );
}

/** Endereço do pedido: aparece para a equipe e pode ser informado ou corrigido por ela. */
export function RequestAddress({ row, editable, onSaved }: { row: { id: string; name: string; address: string; neighborhood: string; status: string }; editable: boolean; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const missing = Boolean(addressProblem(row.address));

  const save = async () => {
    setTried(true);
    if (addressProblem(value)) return;
    setSaving(true);
    const result = await adminCall<boolean>("admin_set_request_address", { p_id: row.id, p_address: cleanAddress(value) });
    setSaving(false);
    if (result.error) return void toast.error(result.error);
    toast.success(row.status === "aceito" ? "Endereço salvo. A diarista já vê na agenda." : "Endereço salvo");
    setOpen(false);
    onSaved();
  };

  if (!row.address && !editable) return null;
  const alert = missing && editable && row.status === "aceito";
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] font-bold", alert && "rounded-2xl bg-sol-tint p-3 text-warning")}>
      <span className="flex min-w-0 items-center gap-1">
        <MapPin className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">{alert ? `Faxina marcada sem endereço completo${row.address ? `: ${row.address}` : ""}` : row.address || "Sem endereço ainda"}</span>
      </span>
      {editable ? (
        <button
          type="button"
          onClick={() => {
            setValue(row.address);
            setTried(false);
            setOpen(true);
          }}
          className="min-h-11 font-extrabold text-primary underline underline-offset-4"
        >
          {row.address ? "Corrigir endereço" : "Pôr endereço"}
        </button>
      ) : null}
      <Sheet open={open} title={`Endereço de ${row.name}`} onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-4 text-foreground">
          <AddressField value={value} onChange={setValue} neighborhood={row.neighborhood} error={tried ? addressProblem(value) || undefined : undefined} />
          <p className="text-[15px] font-bold text-stone">{row.status === "aceito" ? "Entra na agenda da diarista, e ela recebe um e-mail." : "Só a diarista escolhida vai ver."}</p>
          <Button variant="success" sending={saving} onClick={() => void save()}>
            Salvar endereço
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
