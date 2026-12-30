// Campos de cidade, bairro e CEP: a pessoa escolhe da lista, sem chance de escrever errado.
import { Check, Loader2, MapPin, Plus, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  findCity,
  findHood,
  loadCities,
  lookupCep,
  maskCep,
  neighborhoodsOf,
  placeKey,
  regionsOf,
  searchCities,
  searchHoods,
  WHOLE_CITY,
  type CepInfo,
  type City,
  type Hood,
} from "@/lib/places";
import { guessHoods, matchedAlias } from "@/lib/hoodGuess";
import { isProCity, isServedCity, isSoonCity, PRO_CITIES, SERVED_CITY } from "@/lib/coverage";
import { cn } from "@/lib/utils";
import { inputClass } from "./ui";

const labelClass = "text-[17px] font-bold text-foreground";
const optionClass =
  "flex min-h-12 w-full items-center gap-2 border-b border-mist px-4 text-left text-[17px] font-bold last:border-b-0 active:bg-brand-pale";

// A maior região (Sul de Campinas) tem 194 bairros. Mesmo limite em api/_cadastro.ts.
const MAX_HOODS = 300;

function useCities(): City[] {
  const [cities, setCities] = useState<City[]>([]);
  useEffect(() => {
    let alive = true;
    void loadCities().then((list) => alive && setCities(list));
    return () => {
      alive = false;
    };
  }, []);
  return cities;
}

export function useHoods(city: string): Hood[] {
  const [hoods, setHoods] = useState<Hood[]>([]);
  useEffect(() => {
    let alive = true;
    setHoods([]);
    if (city) void neighborhoodsOf(city).then((list) => alive && setHoods(list));
    return () => {
      alive = false;
    };
  }, [city]);
  return hoods;
}

interface CityPickerProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  help?: string;
  error?: string | undefined;
  placeholder?: string;
  inputClassName?: string;
}

/** Cidade do cadastro ou do pedido. Hoje é sempre São Paulo; dado antigo de outra cidade aparece com o aviso. */
export function CityPicker({ value, onChange, label = "Cidade", error }: CityPickerProps) {
  const served = isServedCity(value);
  useEffect(() => {
    if (!value) onChange(SERVED_CITY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="flex flex-col gap-2" role="group" aria-label={label}>
      <span className={labelClass}>{label}</span>
      {served || !value ? (
        <>
          <p className="flex min-h-12 items-center gap-2 rounded-2xl bg-brand-pale px-4 text-[17px] font-extrabold text-brand-deep">
            <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1">{SERVED_CITY}</span>
            <Check className="size-5 shrink-0 text-primary" aria-hidden="true" />
          </p>
          <span className="text-[15px] font-bold text-stone">Por enquanto, o Lustrei atende só a cidade de São Paulo.</span>
        </>
      ) : (
        <div className={cn("flex flex-col gap-3 rounded-2xl border-2 p-4", error ? "border-error" : "border-mist")} role="alert">
          <p className="text-[17px] font-bold">
            <strong>{value}</strong>: ainda não atendemos aí. Por enquanto, o Lustrei funciona só na cidade de São Paulo.
          </p>
          <button type="button" onClick={() => onChange(SERVED_CITY)} className="min-h-12 rounded-2xl border-2 border-primary px-4 text-[17px] font-extrabold text-primary">
            Usar São Paulo
          </button>
        </div>
      )}
    </div>
  );
}

/** Cidade onde a diarista trabalha: ela escolhe entre as que já aceitam cadastro. Cidade antiga, fora da lista, continua aparecendo. */
export function ProCityPicker({ value, onChange, label, error }: { value: string; onChange: (value: string) => void; label: string; error?: string | undefined }) {
  const options = value && !isProCity(value) ? [value, ...PRO_CITIES] : PRO_CITIES;
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-label={label}>
      <span className={labelClass}>{label}</span>
      {options.map((city) => {
        const on = placeKey(city) === placeKey(value);
        return (
          <button
            key={city}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(city)}
            className={cn("flex min-h-14 items-center gap-3 rounded-2xl border-2 px-4 py-2 text-left", on ? "border-primary bg-brand-pale" : "border-mist bg-card")}
          >
            <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-[18px] font-extrabold">{city}</span>
              <span className="block text-[15px] font-bold text-stone">{isServedCity(city) ? "Já recebe pedidos" : isSoonCity(city) ? "Pedidos em breve" : "Ainda não atendemos"}</span>
            </span>
            {on ? <Check className="size-6 shrink-0 text-primary" aria-hidden="true" /> : null}
          </button>
        );
      })}
      {isSoonCity(value) ? (
        <p className="rounded-2xl bg-sol-tint p-3 text-[16px] font-bold text-night" role="status">
          Em {value}, estamos reunindo as diaristas. Os pedidos ainda não começaram. Seus dias grátis só contam quando você responder ao primeiro pedido.
        </p>
      ) : null}
      {error ? <span className="text-[17px] font-bold text-error">{error}</span> : null}
    </div>
  );
}

/** Qualquer cidade do Brasil, da lista oficial (só no painel). onChange recebe o nome oficial, ou "" enquanto não escolheu. */
export function AnyCityPicker({
  value,
  onChange,
  label = "Cidade",
  help,
  error,
  placeholder = "Ex.: São Paulo",
  inputClassName,
}: CityPickerProps) {
  const id = useId();
  const cities = useCities();
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(false);
  const closer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (value && placeKey(value) !== placeKey(text)) setText(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Valor antigo escrito de outro jeito ("Sao paulo"): troca pelo nome oficial.
  useEffect(() => {
    if (!value || cities.length === 0) return;
    const found = findCity(cities, value);
    if (found && found.name !== value) {
      setText(found.name);
      onChange(found.name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cities]);

  const exact = findCity(cities, text);
  const options = open && !(exact && placeKey(exact.name) === placeKey(text)) ? searchCities(cities, text) : [];
  const invalid = !open && text.trim().length > 0 && cities.length > 0 && !exact;

  const pick = (city: City) => {
    window.clearTimeout(closer.current);
    setText(city.name);
    onChange(city.name);
    setOpen(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          className={cn(inputClass, inputClassName)}
          value={text}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            setOpen(true);
            const found = findCity(cities, next);
            onChange(found ? found.name : "");
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            closer.current = window.setTimeout(() => {
              setOpen(false);
              if (exact) setText(exact.name);
            }, 150);
          }}
          autoComplete="off"
          maxLength={60}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={options.length > 0}
          aria-autocomplete="list"
        />
        {exact && !open ? <Check className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-primary" aria-hidden="true" /> : null}
      </div>
      {options.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border-2 border-mist bg-card shadow-sm" role="listbox">
          {options.map((city) => (
            <button key={`${city.name}-${city.uf}`} type="button" role="option" aria-selected={false} className={optionClass} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(city)}>
              <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="flex-1">{city.name}</span>
              <span className="text-[15px] text-stone">{city.uf}</span>
            </button>
          ))}
        </div>
      ) : null}
      {error ? <span className="text-[17px] font-bold text-error">{error}</span> : invalid ? <span className="text-[17px] font-bold text-error">Escolha a cidade na lista.</span> : null}
      {help && !error && !invalid ? <span className="text-[15px] font-bold text-stone">{help}</span> : null}
    </div>
  );
}

/** Bairros onde a diarista atende: busca na lista, regiões de uma vez ou a cidade toda. */
export function NeighborhoodPicker({ city, value, onChange }: { city: string; value: string[]; onChange: (value: string[]) => void }) {
  const id = useId();
  const hoods = useHoods(city);
  const [text, setText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const whole = value.some((item) => placeKey(item) === placeKey(WHOLE_CITY));
  const chosen = value.filter((item) => placeKey(item) !== placeKey(WHOLE_CITY));
  const example = isServedCity(city) || hoods.length === 0 ? "Vila Mariana" : (hoods.find((hood) => placeKey(hood.name) === "centro") ?? hoods[0]!).name;
  const chosenKeys = useMemo(() => new Set(chosen.map(placeKey)), [chosen]);
  const regions = regionsOf(hoods);
  const options = searchHoods(hoods, text).filter((hood) => !chosenKeys.has(placeKey(hood.name)));
  const typed = text.trim().replace(/\s+/g, " ");
  const exact = findHood(hoods, typed);
  const canAddTyped = typed.length >= 2 && !exact && !chosenKeys.has(placeKey(typed));

  const add = (name: string) => {
    if (chosenKeys.has(placeKey(name)) || chosen.length >= MAX_HOODS) return;
    onChange([...chosen, name.slice(0, 60)]);
    setText("");
  };
  const remove = (name: string) => onChange(chosen.filter((item) => item !== name));
  const toggleRegion = (region: string) => {
    const names = hoods.filter((hood) => hood.region === region).map((hood) => hood.name);
    const all = names.every((name) => chosenKeys.has(placeKey(name)));
    if (all) onChange(chosen.filter((item) => !names.some((name) => placeKey(name) === placeKey(item))));
    else onChange([...chosen, ...names.filter((name) => !chosenKeys.has(placeKey(name)))].slice(0, MAX_HOODS));
  };

  const shown = showAll ? chosen : chosen.slice(0, 12);

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        aria-pressed={whole}
        onClick={() => onChange(whole ? chosen : [WHOLE_CITY])}
        className={cn(
          "flex min-h-14 items-center gap-3 rounded-2xl border-2 px-4 text-left text-[17px] font-extrabold",
          whole ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card",
        )}
      >
        <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg border-2", whole ? "border-primary-foreground" : "border-mist")}>
          {whole ? <Check className="size-5" aria-hidden="true" /> : null}
        </span>
        Atendo {city ? `${city} toda` : "a cidade toda"}
      </button>

      {whole ? null : (
        <>
          {regions.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className={labelClass}>Marque uma região inteira</p>
              <div className="flex flex-wrap gap-2">
                {regions.map((region) => {
                  const names = hoods.filter((hood) => hood.region === region);
                  const count = names.filter((hood) => chosenKeys.has(placeKey(hood.name))).length;
                  const all = count === names.length;
                  return (
                    <button
                      key={region}
                      type="button"
                      aria-pressed={all}
                      onClick={() => toggleRegion(region)}
                      className={cn(
                        "min-h-12 rounded-full border-2 px-4 text-[16px] font-extrabold",
                        all ? "border-primary bg-primary text-primary-foreground" : count > 0 ? "border-primary bg-brand-pale" : "border-mist bg-card",
                      )}
                    >
                      {all ? "✓ " : ""}
                      {region}
                      {count > 0 && !all ? ` (${count})` : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <label htmlFor={id} className={labelClass}>
              {regions.length > 0 ? "Ou procure bairro por bairro" : "Escreva o bairro"}
            </label>
            <input
              id={id}
              className={inputClass}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (exact) add(exact.name);
                else if (options[0]) add(options[0].name);
                else if (canAddTyped && hoods.length === 0) add(typed);
              }}
              autoComplete="off"
              placeholder={`Ex.: ${example}`}
              enterKeyHint="done"
            />
            {options.length > 0 || canAddTyped ? (
              <div className="overflow-hidden rounded-2xl border-2 border-mist bg-card shadow-sm">
                {options.map((hood) => (
                  <button key={hood.name} type="button" className={optionClass} onClick={() => add(hood.name)}>
                    <Plus className="size-5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="flex-1">{hood.name}</span>
                    {hood.region ? <span className="text-[14px] text-stone">{hood.region}</span> : null}
                  </button>
                ))}
                {canAddTyped ? (
                  <button type="button" className={cn(optionClass, "text-stone")} onClick={() => add(typed)}>
                    <Plus className="size-5 shrink-0" aria-hidden="true" />
                    <span className="flex-1">
                      {hoods.length > 0 ? "Não achei. Adicionar " : "Adicionar "}“{typed}”
                    </span>
                  </button>
                ) : null}
              </div>
            ) : null}
            {canAddTyped && hoods.length > 0 ? (
              <span className="text-[15px] font-bold text-stone">Confira se o nome não está na lista acima. Bairro novo a equipe do Lustrei confere.</span>
            ) : null}
          </div>

          {chosen.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className={labelClass}>
                {chosen.length === 1 ? "1 bairro escolhido" : `${chosen.length} bairros escolhidos`}
                <span className="font-semibold text-stone"> · toque para tirar</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {shown.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => remove(item)}
                    className="flex min-h-11 items-center gap-1 rounded-full bg-primary px-4 text-[16px] font-extrabold text-primary-foreground"
                    aria-label={`Tirar ${item}`}
                  >
                    {item} <X className="size-4" aria-hidden="true" />
                  </button>
                ))}
                {chosen.length > shown.length ? (
                  <button type="button" onClick={() => setShowAll(true)} className="min-h-11 rounded-full border-2 border-mist px-4 text-[16px] font-extrabold">
                    Ver todos ({chosen.length})
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/** Bairro da cliente: sugere da lista enquanto digita. */
export function NeighborhoodSelect({
  city,
  value,
  onChange,
  error,
  label = "Bairro",
  inputClassName,
  quiet = false,
}: {
  city: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  label?: string;
  inputClassName?: string;
  /** A tela já ajuda quem escreveu um bairro fora da lista. */
  quiet?: boolean;
}) {
  const id = useId();
  const hoods = useHoods(city);
  const [open, setOpen] = useState(false);
  const closer = useRef<number | undefined>(undefined);
  const exact = findHood(hoods, value);
  const options = open && !(exact && placeKey(exact.name) === placeKey(value)) ? guessHoods(hoods, value, 6) : [];
  const unknown = !quiet && !open && hoods.length > 0 && value.trim().length >= 2 && !exact;

  // Escrito de outro jeito ("jardins"): troca pelo nome da lista.
  useEffect(() => {
    if (exact && exact.name !== value && !open) onChange(exact.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exact?.name, open]);

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          className={cn(inputClass, inputClassName)}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            closer.current = window.setTimeout(() => setOpen(false), 150);
          }}
          autoComplete="off"
          maxLength={60}
          placeholder={city ? "Comece a escrever" : "Escolha a cidade antes"}
        />
        {exact && !open ? <Check className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-primary" aria-hidden="true" /> : null}
      </div>
      {options.length > 0 ? (
        <div className="overflow-hidden rounded-2xl border-2 border-mist bg-card shadow-sm" role="listbox">
          {options.map((hood) => (
            <button
              key={hood.name}
              type="button"
              role="option"
              aria-selected={false}
              className={optionClass}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                window.clearTimeout(closer.current);
                onChange(hood.name);
                setOpen(false);
              }}
            >
              <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {hood.name}
                {matchedAlias(hood, value) ? <span className="block text-[14px] font-medium text-stone">Inclui {matchedAlias(hood, value)}</span> : null}
              </span>
              {hood.region ? <span className="text-[14px] text-stone">{hood.region}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <span className="text-[17px] font-bold text-error">{error}</span>
      ) : unknown ? (
        <span className="text-[15px] font-bold text-warning">Não achamos esse bairro na lista. Confira o nome ou escolha o mais perto.</span>
      ) : null}
    </div>
  );
}

/** CEP: preenche cidade, bairro e rua com os nomes dos Correios. */
export function CepField({ onFound, inputClassName }: { onFound: (info: CepInfo) => void; inputClassName?: string }) {
  const id = useId();
  const [cep, setCep] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "found" | "missing">("idle");
  const [found, setFound] = useState<CepInfo | null>(null);

  const latest = useRef("");
  const change = async (raw: string) => {
    const masked = maskCep(raw);
    latest.current = masked;
    setCep(masked);
    if (masked.replace(/\D/g, "").length !== 8) {
      setState("idle");
      return;
    }
    setState("loading");
    const info = await lookupCep(masked);
    // Ela já digitou outro CEP enquanto este era buscado.
    if (latest.current !== masked) return;
    if (!info) {
      setState("missing");
      return;
    }
    setFound(info);
    setState("found");
    onFound(info);
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className={labelClass}>
        CEP
      </label>
      <div className="relative">
        <input
          id={id}
          className={cn(inputClass, inputClassName)}
          value={cep}
          onChange={(event) => void change(event.target.value)}
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="00000-000"
        />
        {state === "loading" ? <Loader2 className="absolute right-4 top-1/2 size-5 -translate-y-1/2 animate-spin text-stone" aria-hidden="true" /> : null}
      </div>
      {state === "found" && found ? (
        <span className="text-[15px] font-bold text-primary">
          ✓ {[found.street, found.neighborhood, found.city].filter(Boolean).join(", ")}
        </span>
      ) : state === "missing" ? (
        <span className="text-[15px] font-bold text-warning">Não achamos esse CEP. Preencha a cidade e o bairro abaixo.</span>
      ) : (
        <span className="text-[15px] font-bold text-stone">Com o CEP, a cidade e o bairro saem certinhos. Não sabe? Preencha abaixo.</span>
      )}
    </div>
  );
}
