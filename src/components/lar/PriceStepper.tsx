import { Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";

const STEP = 10;
/** Mais que isso por uma faxina é quase sempre um zero a mais. */
export const MAX_PRICE = 2000;
export const HIGH_PRICE = 800;

/** Preço em reais com botões de 10 em 10. Nunca deixa ficar abaixo do mínimo. */
export function PriceStepper({ value, min, label, onChange }: { value: number; min: number; label: string; onChange: (price: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = (next: number) => {
    const clean = Math.max(min, Math.min(MAX_PRICE, Math.round(next)));
    setDraft(String(clean));
    onChange(clean);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Diminuir ${STEP} reais em ${label}`}
          disabled={value <= min}
          onClick={() => commit(value - STEP)}
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl border-2 border-mist bg-card text-primary transition active:scale-[0.92] disabled:text-disabled"
        >
          <Minus className="size-6" aria-hidden="true" />
        </button>
        <label className="flex min-h-14 flex-1 items-center justify-center gap-1 rounded-2xl bg-brand-pale px-2 font-display text-[30px] font-extrabold text-brand-deep">
          <span aria-hidden="true">R$</span>
          <input
            value={draft}
            inputMode="numeric"
            aria-label={`${label} em reais`}
            onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 4))}
            onBlur={() => commit(Number(draft) || min)}
            onKeyDown={(event) => {
              if (event.key === "Enter") (event.target as HTMLInputElement).blur();
            }}
            className="w-[3.2ch] bg-transparent text-center outline-none"
          />
        </label>
        <button
          type="button"
          aria-label={`Aumentar ${STEP} reais em ${label}`}
          disabled={value >= MAX_PRICE}
          onClick={() => commit(value + STEP)}
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl border-2 border-mist bg-card text-primary transition active:scale-[0.92]"
        >
          <Plus className="size-6" aria-hidden="true" />
        </button>
      </div>
      {value > HIGH_PRICE ? (
        <p className="rounded-xl bg-sol-tint px-3 py-2 text-[15px] font-bold text-warning">R$ {value} é um valor alto para uma faxina. Confira se não sobrou um zero.</p>
      ) : null}
      <p className="text-[15px] font-bold text-stone">Mínimo do Lustrei: R$ {min}. Ninguém pode cobrar menos que isso.</p>
    </div>
  );
}
