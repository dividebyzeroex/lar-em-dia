import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useState } from "react";
import { inputClass } from "@/components/lar/ui";

export const PIN_LENGTH = 6;

export function onlyPin(value: string) {
  return value.replace(/\D/g, "").slice(0, PIN_LENGTH);
}

/** PINs fáceis de adivinhar: todos iguais ou em sequência. */
export function weakPin(pin: string) {
  if (/^(\d)\1+$/.test(pin)) return true;
  const up = "0123456789012345";
  const down = "9876543210987654";
  return up.includes(pin) || down.includes(pin);
}

interface PinInputProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  autoComplete: "current-password" | "new-password";
  autoFocus?: boolean;
}

export const PinInput = forwardRef<HTMLInputElement, PinInputProps>(function PinInput(
  { value, onChange, label, error, hint, autoComplete, autoFocus },
  ref,
) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="flex flex-col gap-2 text-[17px] font-bold text-foreground">
      <label htmlFor={`pin-${label}`}>{label}</label>
      <div className="relative">
        <input
          id={`pin-${label}`}
          ref={ref}
          className={`${inputClass} pr-16 text-center font-display text-[30px] tracking-[0.45em]`}
          type={visible ? "text" : "password"}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={autoComplete}
          placeholder="••••••"
          value={value}
          autoFocus={autoFocus}
          onChange={(event) => onChange(onlyPin(event.target.value))}
          aria-invalid={Boolean(error)}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          className="absolute inset-y-0 right-1 flex w-14 items-center justify-center rounded-2xl text-[#4e6461]"
          aria-label={visible ? "Esconder PIN" : "Mostrar PIN"}
        >
          {visible ? <EyeOff className="size-6" aria-hidden="true" /> : <Eye className="size-6" aria-hidden="true" />}
        </button>
      </div>
      {error ? <span className="text-[17px] font-bold text-error">{error}</span> : null}
      {hint && !error ? <span className="text-[16px] font-normal text-stone">{hint}</span> : null}
    </div>
  );
});
