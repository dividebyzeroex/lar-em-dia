// Endereço da faxina: campo usado ao escolher a diarista e cartão para quem já marcou sem endereço.
import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { addressProblem, joinAddress, NO_HOUSE_NUMBER, splitAddress, type AddressParts as Parts } from "@/lib/address";
import { setRequestAddress } from "@/lib/market";
import { cn } from "@/lib/utils";

/** Rua, número e complemento, cada um no seu campo. Por fora continua um texto só: "Rua Alvorada, 750, apto 3". */
export function AddressParts({ value, onChange, error, flat = false, auto = true }: { value: string; onChange: (value: string) => void; error?: string | undefined; /** Apartamento: o complemento é preciso. */ flat?: boolean; /** Deixa o celular preencher. */ auto?: boolean }) {
  const [parts, setParts] = useState(() => splitAddress(value));
  const sent = useRef(value);

  // Mudou por fora (CEP, conta, outra casa): refaz os campos.
  useEffect(() => {
    if (value === sent.current) return;
    sent.current = value;
    setParts(splitAddress(value));
  }, [value]);

  const change = (patch: Partial<Parts>) => {
    const next = { ...parts, ...patch };
    setParts(next);
    sent.current = joinAddress(next);
    onChange(sent.current);
  };
  // O celular às vezes preenche tudo no campo da rua: separa ao sair dele.
  const tidy = () => {
    if (parts.number) return;
    const found = splitAddress(parts.street);
    if (found.number) change({ ...found, complement: [found.complement, parts.complement].filter(Boolean).join(", ") });
  };

  const input = cn(inputClass, "min-h-12 text-[17px]");
  const none = parts.number.toLowerCase() === NO_HOUSE_NUMBER;
  return (
    <div className="flex flex-col gap-3">
      <Field label="Rua">
        <input className={input} value={parts.street} onChange={(event) => change({ street: event.target.value })} onBlur={tidy} autoComplete={auto ? "address-line1" : "off"} maxLength={110} placeholder="Ex.: Rua das Flores" />
      </Field>
      <div className="grid grid-cols-[2fr_3fr] items-start gap-3">
        <div className="flex flex-col gap-1">
          <Field label="Número">
            <input className={input} value={parts.number} onChange={(event) => change({ number: event.target.value })} autoComplete="off" maxLength={10} placeholder="Ex.: 120" />
          </Field>
          <button type="button" aria-pressed={none} onClick={() => change({ number: none ? "" : NO_HOUSE_NUMBER })} className={cn("min-h-11 text-left text-[15px] font-extrabold", none ? "text-brand-deep" : "text-primary underline underline-offset-4")}>
            {none ? "✓ Sem número" : "Sem número"}
          </button>
        </div>
        <Field label={flat ? "Apto e bloco" : "Complemento"}>
          <input className={input} value={parts.complement} onChange={(event) => change({ complement: event.target.value })} autoComplete={auto ? "address-line2" : "off"} maxLength={70} placeholder={flat ? "Apto 12, bloco B" : "Apto, bloco, fundos"} />
        </Field>
      </div>
      {error ? <p role="alert" className="text-[17px] font-bold text-error">{error}</p> : null}
    </div>
  );
}

export function AddressField({ value, onChange, error, neighborhood }: { value: string; onChange: (value: string) => void; error?: string | undefined; neighborhood: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[17px] font-bold">Endereço da faxina</p>
      <AddressParts value={value} onChange={onChange} error={error} />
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
