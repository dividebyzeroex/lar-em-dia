// O bairro que ela escreveu não está na lista: em vez de um erro, as opções para tocar. Sem nada parecido, escolhe pela região.
import { ChevronLeft, MapPin } from "lucide-react";
import { useState } from "react";
import { guessHoods, matchedAlias } from "@/lib/hoodGuess";
import { regionsOf, type Hood } from "@/lib/places";
import { cn } from "@/lib/utils";

const row = "flex min-h-[54px] w-full items-center gap-3 border-b border-mist px-4 py-2 text-left text-[18px] font-bold last:border-b-0 active:bg-brand-pale";

export function HoodHelp({ hoods, text, onPick }: { hoods: Hood[]; text: string; onPick: (name: string) => void }) {
  const guesses = guessHoods(hoods, text);
  const [byRegion, setByRegion] = useState(guesses.length === 0);
  const [region, setRegion] = useState("");
  const list = (items: Hood[]) => (
    <div className="overflow-hidden rounded-[18px] bg-card" role="listbox" aria-label="Bairros">
      {items.map((hood) => {
        const alias = matchedAlias(hood, text);
        return (
          <button key={hood.name} type="button" role="option" aria-selected={false} className={row} onClick={() => onPick(hood.name)}>
            <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              {hood.name}
              {alias && !byRegion ? <span className="block text-[15px] font-medium">Inclui {alias}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
  if (!byRegion) {
    return (
      <div className="grid gap-3" role="status">
        <p className="text-[18px] font-bold leading-snug">{guesses.length === 1 ? "É este?" : "Qual destes?"} Toque para escolher.</p>
        {list(guesses)}
        <button type="button" onClick={() => setByRegion(true)} className="min-h-11 justify-self-start text-[17px] font-semibold underline decoration-2 underline-offset-[5px]">
          Não é nenhum destes
        </button>
      </div>
    );
  }
  return (
    <div className="grid gap-3" role="status">
      <p className="text-[18px] leading-snug">
        <strong className="font-bold">{region ? `${region}: toque no bairro mais perto.` : "Não achamos esse nome. Em que região fica?"}</strong>
        {region ? "" : " Atendemos só a cidade de São Paulo."}
      </p>
      {region ? (
        <>
          <button type="button" onClick={() => setRegion("")} className="flex min-h-11 items-center gap-1 justify-self-start text-[17px] font-semibold underline decoration-2 underline-offset-[5px]">
            <ChevronLeft className="size-5" aria-hidden="true" /> Outra região
          </button>
          {list(hoods.filter((hood) => hood.region === region))}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {regionsOf(hoods).map((item) => (
            <button key={item} type="button" onClick={() => setRegion(item)} className={cn("min-h-[54px] rounded-[18px] bg-card px-3 text-[18px] font-bold")}>
              {item}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
