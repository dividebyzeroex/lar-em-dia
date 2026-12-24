// Endereço da faxina: campo usado ao escolher a diarista e cartão para quem já marcou sem endereço.
import { MapPin } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { addressProblem } from "@/lib/address";
import { setRequestAddress } from "@/lib/market";
import { cn } from "@/lib/utils";

export function AddressField({ value, onChange, error, neighborhood }: { value: string; onChange: (value: string) => void; error?: string | undefined; neighborhood: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Field label="Endereço da faxina" error={error}>
        <input
          className={cn(inputClass, "min-h-12 text-[17px]")}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="street-address"
          maxLength={200}
          placeholder="Rua, número, apto"
        />
      </Field>
      <p className="text-[15px] font-bold text-stone">{neighborhood ? `Bairro: ${neighborhood}. ` : ""}Se for prédio, ponha o apto e o bloco.</p>
    </div>
  );
}

/** Faxina marcada sem endereço: a cliente informa e entra na agenda da diarista. */
export function MissingAddressCard({ requestId, pro, neighborhood, initial, receiver = "", onSaved }: { requestId: string; receiver?: string | undefined; pro: string; neighborhood: string; initial: string; onSaved: () => void }) {
  const [value, setValue] = useState(initial);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setTried(true);
    if (addressProblem(value)) return;
    setSaving(true);
    const result = await setRequestAddress(requestId, value, Boolean(receiver));
    setSaving(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Pronto! ${pro} já vê o endereço.`);
    onSaved();
  };

  return (
    <section className="card-lar flex flex-col gap-3 border-2 border-warning p-4" aria-labelledby="falta-endereco">
      <h2 id="falta-endereco" className="flex items-center gap-2 text-[20px] font-extrabold">
        <MapPin className="size-6 shrink-0 text-warning" aria-hidden="true" /> Falta o endereço
      </h2>
      <p className="text-[16px]">{pro} precisa dele para chegar. Só ela vê.</p>
      <AddressField value={value} onChange={setValue} neighborhood={neighborhood} error={tried ? addressProblem(value) || undefined : undefined} />
      <Button client variant="success" sending={saving} onClick={() => void save()}>
        Salvar endereço
      </Button>
    </section>
  );
}
