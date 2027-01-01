// O começo do pedido: o tipo de faxina, a casa montada com + e -, e o preço que acompanha.
import { ChevronRight, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { Pill } from "@/components/lar/Scene";
import { CATEGORIES, categoryOf, DEFAULT_HOUSE, formatBRLShort, HOUSE_COUNTS, isCleaning, type HouseDetails, type ServiceType } from "@/lib/model";
import { usePriceGuide } from "@/lib/priceGuide";
import { serviceGuide } from "@/lib/serviceDetails";

const MAIN = ["padrao", "pesada", "rapida"];
const short = (name: string): string => {
  const word = name.replace(/^Faxina /, "");
  return word.charAt(0).toUpperCase() + word.slice(1);
};

/** A casa que aparece antes de ela mexer: 2 quartos e 1 banheiro. */
export const shownHouse = (house: HouseDetails): HouseDetails => (house.bathrooms > 0 && house.bedrooms + house.livingRooms > 0 ? house : { ...DEFAULT_HOUSE, extras: house.extras });

export function HouseStart({ types, tipo, onTipo, house, onHouse, cta, onGo, note }: { types: ServiceType[]; tipo: string; onTipo: (id: string) => void; house: HouseDetails; onHouse: (house: HouseDetails) => void; cta: string; onGo: () => void; note?: string }) {
  const estimate = usePriceGuide();
  const [open, setOpen] = useState(false);
  const type = types.find((item) => item.id === tipo) ?? types[0]!;
  const guide = serviceGuide(type);
  // Serviços além da limpeza, na ordem dos grupos. Nenhum ligado no painel: a tela fica só com a faxina, como sempre.
  const cleaning = types.filter((item) => isCleaning(item.id));
  const trades = CATEGORIES.flatMap((category) => (category.cleaning ? [] : types.filter((item) => categoryOf(item.id).id === category.id)));
  const trade = !isCleaning(type.id);
  const mixed = cleaning.length > 0 && trades.length > 0;
  const main = MAIN.flatMap((id) => cleaning.filter((item) => item.id === id));
  const others = cleaning.filter((item) => !main.includes(item));
  const chosenOther = others.find((item) => item.id === type.id);
  const shown = shownHouse(house);
  const counts = HOUSE_COUNTS.filter((item) => (guide.rooms === "all" ? item.key !== "livingRooms" : guide.rooms === "bathrooms" ? item.key === "bathrooms" : false));
  const price = guide.rooms === "none" ? { label: "a partir de", value: formatBRLShort(type.minPrice) } : estimate(type, guide.rooms === "bathrooms" ? 0 : shown.bedrooms, shown.bathrooms);

  return (
    <>
      {trades.length > 0 ? (
        <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="O que você precisa">
          {mixed ? (
            <Pill on={!trade} onClick={() => (setOpen(false), trade && onTipo((main[0] ?? cleaning[0]!).id))}>
              Faxina
            </Pill>
          ) : null}
          {trades.map((item) => (
            <Pill key={item.id} on={item.id === type.id} onClick={() => (setOpen(false), onTipo(item.id))}>
              {item.name}
            </Pill>
          ))}
        </div>
      ) : null}
      {mixed && !trade ? <p className="mb-2 text-[17px] font-bold">Qual faxina?</p> : null}
      {trade ? null : (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tipo de faxina">
          {main.map((item) => (
            <Pill key={item.id} on={item.id === type.id} onClick={() => (setOpen(false), onTipo(item.id))}>
              {short(item.name)}
            </Pill>
          ))}
          {others.length > 0 ? (
            <Pill on={Boolean(chosenOther) && !open} onClick={() => setOpen((value) => !value)}>
              {chosenOther && !open ? short(chosenOther.name) : "Outras"}
            </Pill>
          ) : null}
        </div>
      )}
      {open ? (
        <ul className="mt-3">
          {others.map((item) => (
            <li key={item.id} className="border-b-2 border-foreground/20">
              <button type="button" onClick={() => (setOpen(false), onTipo(item.id))} className="flex min-h-[62px] w-full items-center gap-3 py-2 text-left">
                <span className="min-w-0 flex-1">
                  <span className="block text-[21px] font-bold leading-tight">{item.name}</span>
                  <span className="block text-[16px] leading-snug">{item.description}</span>
                </span>
                <span className="whitespace-nowrap text-[21px] font-bold">{formatBRLShort(item.minPrice)}</span>
                <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {type.description ? <p className="mt-3 text-[16px] leading-snug">{type.description}</p> : null}
          {counts.map((item) => {
            const n = shown[item.key];
            const set = (value: number) => onHouse({ ...shown, [item.key]: value });
            return (
              <div key={item.key} className="flex items-center justify-between gap-3 border-b-2 border-foreground/20 py-2.5">
                <strong className="text-[27px] font-bold leading-tight tracking-[-0.02em]" aria-live="polite">
                  {n} {n === 1 ? item.one : item.many}
                </strong>
                <span className="flex gap-2">
                  <Round label={`Menos ${item.one}`} disabled={n <= item.min} onClick={() => set(n - 1)}>
                    <Minus className="size-6" strokeWidth={3} aria-hidden="true" />
                  </Round>
                  <Round label={`Mais ${item.one}`} disabled={n >= item.max} onClick={() => set(n + 1)}>
                    <Plus className="size-6" strokeWidth={3} aria-hidden="true" />
                  </Round>
                </span>
              </div>
            );
          })}
        </>
      )}
      <div className="sticky bottom-0 z-10 mt-1 flex items-center justify-between gap-3.5 bg-foam pb-[max(14px,env(safe-area-inset-bottom))] pt-3 lg:static">
        <p className="leading-none" aria-live="polite">
          <span className="block text-[15px] font-medium">{price.label}</span>
          <strong className="mt-1 block whitespace-nowrap text-[28px] font-bold tracking-[-0.035em] lg:text-[38px]">{price.value}</strong>
        </p>
        <button type="button" onClick={onGo} className="min-h-[60px] max-w-[230px] flex-1 rounded-[18px] bg-primary px-3.5 text-[20px] font-bold text-primary-foreground transition active:scale-[0.98] max-[400px]:text-[18px]">
          {cta}
        </button>
      </div>
      <p className="text-[16px] leading-snug">{note ?? (trade
        ? `${type.hours === 1 ? "Cerca de 1 hora" : `Umas ${type.hours} horas`}. O profissional confirma o preço depois de saber o que você precisa. Pedir é grátis, só na cidade de São Paulo.`
        : `Umas ${type.hours} horas. Cada diarista confirma o preço dela, e casa maior pode custar mais. Pedir é grátis, só na cidade de São Paulo.`)}</p>
    </>
  );
}

export function Round({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="flex size-[52px] items-center justify-center rounded-full bg-primary text-primary-foreground transition active:scale-[0.88] disabled:opacity-25">
      {children}
    </button>
  );
}
