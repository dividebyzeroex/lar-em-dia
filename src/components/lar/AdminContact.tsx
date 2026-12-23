// Painel: corrige o WhatsApp e o e-mail de um pedido quando a cliente avisa por outro meio.
import { Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmailField } from "@/components/lar/ContactCard";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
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
      <button type="button" onClick={() => void start()} className="flex min-h-11 items-center gap-1 rounded-full border-2 border-mist bg-card px-3 text-[15px] font-extrabold text-primary">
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
