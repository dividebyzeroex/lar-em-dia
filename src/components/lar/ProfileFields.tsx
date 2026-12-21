import { Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { onlyDigits, validSlug, type PixKeyType, type Slot } from "@/lib/model";
import { isDemoMode, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { Field, inputClass } from "./ui";

export function ChipToggle({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "min-h-12 rounded-full border-2 px-4 text-[17px] font-extrabold transition active:scale-[0.97]",
        selected ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card text-foreground",
      )}
    >
      {selected ? "✓ " : ""}
      {children}
    </button>
  );
}

export function NeighborhoodPicker({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const name = draft.trim().replace(/\s+/g, " ");
    if (!name || value.some((item) => item.toLowerCase() === name.toLowerCase()) || value.length >= 12) return;
    onChange([...value, name.slice(0, 40)]);
    setDraft("");
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[17px] font-bold">Bairros onde você atende</legend>
      {value.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {value.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => onChange(value.filter((entry) => entry !== item))}
              className="flex min-h-11 items-center gap-1 rounded-full bg-primary px-4 text-[16px] font-extrabold text-primary-foreground"
              aria-label={`Tirar ${item}`}
            >
              {item} <X className="size-4" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex gap-2">
        <input
          className={inputClass}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
          placeholder="Ex.: Vila Mariana"
          aria-label="Nome do bairro"
        />
        <button type="button" onClick={add} className="flex min-h-14 min-w-14 items-center justify-center rounded-2xl bg-brand-pale text-primary" aria-label="Adicionar bairro">
          <Plus className="size-6" aria-hidden="true" />
        </button>
      </div>
    </fieldset>
  );
}

/** Endereço do link (lustrei.com.br/maria-souza), conferindo se está livre. */
export function SlugField({ value, onChange, onValidity }: { value: string; onChange: (value: string) => void; onValidity: (ok: boolean) => void }) {
  const [state, setState] = useState<"idle" | "checking" | "free" | "taken" | "invalid">("idle");
  useEffect(() => {
    if (!value) {
      setState("idle");
      onValidity(false);
      return;
    }
    if (!validSlug(value)) {
      setState("invalid");
      onValidity(false);
      return;
    }
    if (isDemoMode() || !supabase) {
      setState("free");
      onValidity(true);
      return;
    }
    setState("checking");
    const timer = window.setTimeout(async () => {
      const { data } = await supabase!.rpc("slug_available", { p_slug: value });
      const free = data !== false;
      setState(free ? "free" : "taken");
      onValidity(free);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [value, onValidity]);
  const host = typeof window === "undefined" ? "lustrei.com.br" : window.location.host;
  return (
    <Field
      label="Endereço da sua página de avaliações"
      error={state === "taken" ? "Esse já é de outra pessoa. Tente outro." : state === "invalid" ? "Use de 3 a 40 letras sem acento, números ou hífen." : undefined}
    >
      <div className="flex items-center overflow-hidden rounded-2xl border-2 border-mist bg-card focus-within:border-primary">
        <span className="shrink-0 pl-4 text-[16px] font-bold text-stone">{host}/</span>
        <input
          className="min-h-14 w-full bg-transparent pr-4 text-[18px] font-normal focus:outline-none"
          value={value}
          onChange={(event) => onChange(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </div>
      {state === "free" ? <span className="text-[15px] font-bold text-success">Disponível ✓</span> : null}
      {state === "checking" ? <span className="text-[15px] font-bold text-stone">Conferindo…</span> : null}
    </Field>
  );
}

const PIX_TYPES: { value: PixKeyType; label: string; placeholder: string }[] = [
  { value: "celular", label: "Celular", placeholder: "(11) 91234-5678" },
  { value: "cpf", label: "CPF", placeholder: "000.000.000-00" },
  { value: "email", label: "E-mail", placeholder: "voce@email.com" },
  { value: "aleatoria", label: "Aleatória", placeholder: "Cole a chave aleatória" },
];

export function PixFields({
  type,
  value,
  city,
  error,
  onType,
  onValue,
  onCity,
}: {
  type: PixKeyType;
  value: string;
  city: string;
  error?: string | undefined;
  onType: (type: PixKeyType) => void;
  onValue: (value: string) => void;
  onCity: (value: string) => void;
}) {
  const current = PIX_TYPES.find((item) => item.value === type) ?? PIX_TYPES[0]!;
  return (
    <div className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-2 text-[17px] font-bold">Tipo da sua chave Pix</legend>
        <div className="grid grid-cols-2 gap-2">
          {PIX_TYPES.map((item) => (
            <ChipToggle key={item.value} selected={item.value === type} onClick={() => onType(item.value)}>
              {item.label}
            </ChipToggle>
          ))}
        </div>
      </fieldset>
      <Field label="Chave Pix" error={error} hint="O dinheiro das faxinas cai direto nesta chave.">
        <input
          className={inputClass}
          value={value}
          onChange={(event) => onValue(event.target.value)}
          placeholder={current.placeholder}
          inputMode={type === "cpf" || type === "celular" ? "numeric" : type === "email" ? "email" : "text"}
          autoCapitalize="none"
        />
      </Field>
      <Field label="Sua cidade" hint="Aparece no Pix. Use o nome da cidade do seu banco.">
        <input className={inputClass} value={city} onChange={(event) => onCity(event.target.value)} autoComplete="address-level2" />
      </Field>
    </div>
  );
}

const DAY_NAMES = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function WorkDaysPicker({ value, onChange }: { value: number[]; onChange: (value: number[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[17px] font-bold">Dias em que você trabalha</legend>
      <div className="grid grid-cols-4 gap-2">
        {DAY_NAMES.map((name, index) => {
          const on = value.includes(index);
          return (
            <ChipToggle key={name} selected={on} onClick={() => onChange(on ? value.filter((item) => item !== index) : [...value, index].sort())}>
              {name}
            </ChipToggle>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SlotsEditor({ value, onChange }: { value: Slot[]; onChange: (value: Slot[]) => void }) {
  const update = (index: number, patch: Partial<Slot>) => onChange(value.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)));
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-[17px] font-bold">Horários que o cliente pode escolher</legend>
      {value.map((slot, index) => (
        <div key={index} className="flex items-end gap-2 rounded-2xl border-2 border-mist bg-card p-3">
          <label className="flex flex-1 flex-col gap-1 text-[14px] font-bold text-stone">
            Chego
            <input type="time" className="min-h-12 rounded-xl border-2 border-mist px-2 text-[18px] text-foreground" value={slot.start} onChange={(event) => update(index, { start: event.target.value })} />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-[14px] font-bold text-stone">
            Saio
            <input type="time" className="min-h-12 rounded-xl border-2 border-mist px-2 text-[18px] text-foreground" value={slot.end} onChange={(event) => update(index, { end: event.target.value })} />
          </label>
          <button
            type="button"
            disabled={value.length <= 1}
            onClick={() => onChange(value.filter((_, i) => i !== index))}
            className="flex min-h-12 min-w-12 items-center justify-center rounded-xl text-error disabled:text-mist"
            aria-label="Tirar este horário"
          >
            <Trash2 className="size-5" aria-hidden="true" />
          </button>
        </div>
      ))}
      {value.length < 4 ? (
        <button
          type="button"
          onClick={() => onChange([...value, { start: "10:00", end: "16:00", label: "" }])}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-mist text-[16px] font-extrabold text-primary"
        >
          <Plus className="size-5" aria-hidden="true" /> Outro horário
        </button>
      ) : null}
    </fieldset>
  );
}

export function slotLabel(start: string): string {
  const h = Number(start.slice(0, 2));
  if (h < 9) return "Manhã cedo";
  if (h < 12) return "Manhã";
  return "Tarde";
}

export function cleanSlots(slots: Slot[]): Slot[] {
  return slots
    .filter((slot) => /^\d{2}:\d{2}$/.test(slot.start) && /^\d{2}:\d{2}$/.test(slot.end) && slot.end > slot.start)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((slot) => ({ ...slot, label: slotLabel(slot.start) }));
}

export function phoneDigitsOk(value: string): boolean {
  const d = onlyDigits(value);
  return d.length === 10 || d.length === 11;
}

const CITIES = [
  "São Paulo", "Rio de Janeiro", "Belo Horizonte", "Brasília", "Salvador", "Fortaleza", "Recife", "Curitiba", "Porto Alegre", "Manaus", "Belém", "Goiânia",
  "Campinas", "Guarulhos", "São Bernardo do Campo", "Santo André", "Osasco", "Niterói", "São Gonçalo", "Florianópolis", "Vitória", "Natal", "João Pessoa",
  "Maceió", "Teresina", "São Luís", "Campo Grande", "Cuiabá", "Aracaju", "Ribeirão Preto", "Sorocaba", "Uberlândia", "Contagem", "Joinville", "Londrina",
];

/** Cidade onde a diarista trabalha: é por ela que os pedidos do leilão chegam. */
export function CityField({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string | undefined }) {
  return (
    <Field label="Cidade onde você trabalha" error={error}>
      <input className={inputClass} value={value} onChange={(event) => onChange(event.target.value)} list="lustrei-cidades" autoComplete="address-level2" maxLength={60} placeholder="Ex.: São Paulo" />
      <datalist id="lustrei-cidades">
        {CITIES.map((city) => (
          <option key={city} value={city} />
        ))}
      </datalist>
      <span className="text-[15px] font-bold text-stone">Você recebe os pedidos de faxina desta cidade.</span>
    </Field>
  );
}
