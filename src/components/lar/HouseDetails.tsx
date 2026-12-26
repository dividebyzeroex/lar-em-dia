import { Bath, BedDouble, Check, CookingPot, Minus, Plus, Refrigerator, Sofa, Sparkles, SquareDashed, Trees, UtensilsCrossed, Wind, type LucideIcon } from "lucide-react";
import { CLEANING_EXTRAS, HOUSE_COUNTS, extraLabels, houseSummary, type HouseDetails } from "@/lib/model";
import { cn } from "@/lib/utils";

const COUNT_ICONS: Record<(typeof HOUSE_COUNTS)[number]["key"], LucideIcon> = { bedrooms: BedDouble, livingRooms: Sofa, bathrooms: Bath };
const EXTRA_ICONS: Record<string, LucideIcon> = {
  louca: UtensilsCrossed,
  geladeira: Refrigerator,
  forno: CookingPot,
  fogao: CookingPot,
  janelas: SquareDashed,
  varanda: Wind,
  area_externa: Trees,
};

/** Cliente conta os cômodos e marca o que mais quer limpo. */
export function HousePicker({
  value,
  onChange,
  bathroomsOnly = false,
  title = "Como é a casa?",
  extras,
  error,
  part,
}: {
  value: HouseDetails;
  onChange: (value: HouseDetails) => void;
  title?: string;
  /** Faxina só de cozinha e banheiros. */
  bathroomsOnly?: boolean;
  /** Extras que fazem sentido nesta faxina. Sem a lista, mostra todos. */
  extras?: string[];
  error?: string | undefined;
  /** Uma pergunta por tela: só a contagem ou só os extras, sem título (ele já está na tela). */
  part?: "comodos" | "extras";
}) {
  const counts = bathroomsOnly ? HOUSE_COUNTS.filter((item) => item.key === "bathrooms") : HOUSE_COUNTS;
  const offered = extras ? CLEANING_EXTRAS.filter((item) => extras.includes(item.id)) : CLEANING_EXTRAS;
  const toggle = (id: string) =>
    onChange({ ...value, extras: value.extras.includes(id) ? value.extras.filter((item) => item !== id) : [...value.extras, id] });
  return (
    <div className="flex flex-col gap-5">
      {part !== "extras" ? (
      <fieldset className={cn("card-lar flex flex-col gap-1 p-4", part && "py-2", error && "border-2 border-error")}>
        <legend className="sr-only">{title}</legend>
        {part ? null : <p className="mb-1 text-[17px] font-extrabold">{bathroomsOnly ? "Quantos banheiros?" : title}</p>}
        {counts.map((item) => {
          const Icon = COUNT_ICONS[item.key];
          const n = value[item.key];
          return (
            <div key={item.key} className="flex min-h-14 items-center gap-3 border-b border-mist/70 last:border-0">
              <Icon className="size-6 shrink-0 text-primary" aria-hidden="true" />
              <span className="flex-1 text-[17px] font-bold">{item.label}</span>
              <button
                type="button"
                onClick={() => onChange({ ...value, [item.key]: Math.max(item.min, n - 1) })}
                disabled={n <= item.min}
                aria-label={`Menos ${item.one}`}
                className="flex size-11 items-center justify-center rounded-full border-2 border-mist bg-card text-primary transition active:scale-90 disabled:text-mist"
              >
                <Minus className="size-5" aria-hidden="true" />
              </button>
              <span className="w-8 text-center font-display text-[24px] font-extrabold" aria-live="polite" aria-label={`${n} ${n === 1 ? item.one : item.many}`}>
                {n}
              </span>
              <button
                type="button"
                onClick={() => onChange({ ...value, [item.key]: Math.min(item.max, n + 1) })}
                disabled={n >= item.max}
                aria-label={`Mais ${item.one}`}
                className="flex size-11 items-center justify-center rounded-full border-2 border-primary bg-brand-pale text-primary transition active:scale-90 disabled:border-mist disabled:bg-card disabled:text-mist"
              >
                <Plus className="size-5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
        <p className="pt-2 text-[14px] font-bold text-stone">Conte também o banheiro das suítes. A cozinha já está incluída.</p>
        {error && !part ? (
          <p role="alert" className="pt-1 text-[15px] font-bold text-error-deep">
            {error}
          </p>
        ) : null}
      </fieldset>
      ) : null}

      {offered.length > 0 && part !== "comodos" ? (
      <fieldset>
        <legend className={part ? "sr-only" : "mb-1 flex items-center gap-2 text-[16px] font-extrabold"}>
          <Sparkles className="size-5 text-primary" aria-hidden="true" /> Quer acrescentar algo?
        </legend>
        {part ? null : <p className="mb-2 text-[14px] font-bold text-stone">Só marque se precisar. Pode mudar o preço.</p>}
        <div className="grid grid-cols-2 gap-2">
          {offered.map((item) => {
            const Icon = EXTRA_ICONS[item.id] ?? Sparkles;
            const active = value.extras.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                role="checkbox"
                aria-checked={active}
                onClick={() => toggle(item.id)}
                className={cn(
                  "flex min-h-14 items-center gap-2 rounded-2xl border-2 px-3 text-left text-[15px] font-extrabold leading-tight transition active:scale-[0.96]",
                  active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card text-foreground",
                )}
              >
                {active ? <Check className="size-5 shrink-0 text-primary" aria-hidden="true" /> : <Icon className="size-5 shrink-0 text-stone" aria-hidden="true" />}
                {item.label}
              </button>
            );
          })}
        </div>
      </fieldset>
      ) : null}
    </div>
  );
}

/** O que a diarista (e a cliente) leem sobre a casa. */
export function HouseSummary({ house, size, rooms, compact = false }: { house: HouseDetails | null | undefined; size?: string; rooms?: number; compact?: boolean }) {
  if (!house) {
    return size ? <p className="text-[16px] font-bold">Casa {size.toLowerCase()}{rooms ? ` · ${rooms} cômodos` : ""}</p> : null;
  }
  const extras = extraLabels(house);
  if (compact) {
    return (
      <p className="text-[15px] font-bold text-foreground">
        {houseSummary(house)}
        {extras.length > 0 ? <span className="text-primary"> · +{extras.length} {extras.length === 1 ? "extra" : "extras"}</span> : null}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        {HOUSE_COUNTS.map((item) => {
          const Icon = COUNT_ICONS[item.key];
          const n = house[item.key];
          return (
            <div key={item.key} className="flex flex-col items-center rounded-2xl bg-brand-pale px-2 py-3 text-brand-deep">
              <Icon className="size-6" aria-hidden="true" />
              <span className="font-display text-[24px] font-extrabold leading-none">{n}</span>
              <span className="text-[13px] font-extrabold">{n === 1 ? item.one : item.many}</span>
            </div>
          );
        })}
      </div>
      <div>
        <p className="mb-2 text-[15px] font-extrabold text-stone">Também quer limpo:</p>
        {extras.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {CLEANING_EXTRAS.filter((item) => house.extras.includes(item.id)).map((item) => {
              const Icon = EXTRA_ICONS[item.id] ?? Sparkles;
              return (
                <li key={item.id} className="flex items-center gap-1.5 rounded-full bg-manga/25 px-3 py-1.5 text-[15px] font-extrabold text-night">
                  <Icon className="size-4" aria-hidden="true" /> {item.label}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[15px] font-bold">Só a faxina normal, sem extras.</p>
        )}
      </div>
    </div>
  );
}
