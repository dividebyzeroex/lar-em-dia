// Quem está livre, em lista curta. O preço só aparece se a diarista confirmou.
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, ChevronRight, Loader2, Star } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useHoods } from "@/components/lar/PlaceFields";
import { IdentitySeal } from "@/components/lar/Identity";
import { Avatar } from "@/components/lar/ui";
import { SERVED_CITY } from "@/lib/coverage";
import { freePros, type FreeDay } from "@/lib/freePros";
import { countStep } from "@/lib/funnel";
import { getClientMemory } from "@/lib/market";
import { addDays, formatBRLShort, relativeDay, todayKey, type ServiceType } from "@/lib/model";
import { findHood, regionsOf } from "@/lib/places";
import { liveEnabled } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const FIRST = 4;
const MORE = 8;
const selectClass = "absolute inset-0 size-full cursor-pointer opacity-0";

/** Com place, a lista é só de um bairro (páginas /faxina/...). */
export function FreePros({ types, place, initial = "padrao" }: { types: ServiceType[]; place?: { name: string; title: string }; initial?: string }) {
  const navigate = useNavigate();
  const hoods = useHoods(liveEnabled && !place ? SERVED_CITY : "");
  const regions = useMemo(() => regionsOf(hoods), [hoods]);
  const [service, setService] = useState(initial);
  const [day, setDay] = useState("");
  const [hood, setHood] = useState(place?.name ?? "");
  const [needHood, setNeedHood] = useState(false);
  const [found, setFound] = useState<FreeDay | null | undefined>(undefined);
  const [busy, setBusy] = useState(true);
  const [cheap, setCheap] = useState(false);
  const [count, setCount] = useState(FIRST);
  const hoodField = useRef<HTMLSelectElement>(null);
  const top = useRef<HTMLElement>(null);

  // Bairro do último pedido feito neste celular.
  useEffect(() => {
    const known = findHood(hoods, getClientMemory()?.neighborhood ?? "");
    if (known) setHood((value) => value || known.name);
  }, [hoods]);

  useEffect(() => {
    let alive = true;
    setBusy(true);
    setCount(FIRST);
    void freePros(service, day, hood)
      .catch(() => null)
      .then((value) => {
        if (!alive) return;
        setFound(value);
        setBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [service, day, hood]);

  const days = useMemo(() => Array.from({ length: 21 }, (_, index) => addDays(todayKey(), index + 1)), []);
  if (!liveEnabled || found === null) return null;

  const date = day || found?.date || "";
  const sorted = cheap ? [...(found?.pros ?? [])].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity) || 0) : (found?.pros ?? []);
  const priced = sorted.filter((pro) => pro.price !== null).length;
  const rest = sorted.length - count;
  const when = date ? relativeDay(date).toLowerCase() : "";
  const howMany = found && found.total > 0 ? `${found.total} ${found.total === 1 ? "diarista livre" : "diaristas livres"} ${when}` : "";
  const missing = needHood && !hood;

  const ask = (slug: string) => {
    if (!hood) {
      setNeedHood(true);
      hoodField.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      hoodField.current?.focus({ preventScroll: true });
      return;
    }
    countStep("livres_escolheu");
    void navigate({ to: "/pedir", search: { tipo: service, diarista: slug, dia: date, bairro: hood } });
  };

  return (
    <section ref={top} className="mx-auto max-w-3xl scroll-mt-4 px-5 pt-9 sm:px-8" aria-labelledby="livres-title">
      <h2 id="livres-title" className={cn("font-display font-extrabold leading-tight", place ? "text-[32px]" : "text-[28px] tracking-[-0.015em]")}>{place?.title ?? (howMany || "Quem está livre")}</h2>
      {place && howMany ? <p className="mt-1 text-[18px] font-bold">{howMany}</p> : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {place ? null : (
          <Pick label="Seu bairro" value={hood || "Escolha o bairro"} strong={!hood} error={missing}>
            <select ref={hoodField} className={selectClass} value={hood} onChange={(event) => setHood(event.target.value)} aria-invalid={missing} aria-describedby={missing ? "livres-falta" : undefined}>
              <option value="">Toda São Paulo</option>
              {regions.map((region) => (
                <optgroup key={region} label={region}>
                  {hoods.filter((item) => item.region === region).map((item) => (
                    <option key={item.name} value={item.name}>{item.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Pick>
        )}
        <Pick label="Dia" value={date ? relativeDay(date) : "Dia"}>
          <select className={selectClass} value={date} onChange={(event) => setDay(event.target.value)}>
            {date ? null : <option value="">Escolha o dia</option>}
            {days.map((key) => (
              <option key={key} value={key}>{relativeDay(key)}</option>
            ))}
          </select>
        </Pick>
        <Pick label="Tipo de faxina" value={types.find((type) => type.id === service)?.name ?? "Faxina"}>
          <select className={selectClass} value={service} onChange={(event) => setService(event.target.value)}>
            {types.map((type) => (
              <option key={type.id} value={type.id}>{type.name}</option>
            ))}
          </select>
        </Pick>
        {priced > 1 ? (
          <button
            type="button"
            aria-pressed={cheap}
            onClick={() => setCheap((value) => !value)}
            className={cn("min-h-12 rounded-xl border-2 px-4 text-[17px] font-extrabold", cheap ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card text-brand-deep")}
          >
            Menor preço
          </button>
        ) : null}
      </div>
      {missing ? <p id="livres-falta" role="alert" className="mt-2 text-[17px] font-extrabold text-error-deep">Escolha o bairro para ver quem atende aí.</p> : null}

      <div className="mt-4" aria-busy={busy}>
        {found === undefined ? (
          <p className="flex min-h-40 items-center justify-center text-primary">
            <Loader2 className="size-9 animate-spin" aria-hidden="true" />
            <span className="sr-only">Procurando diaristas</span>
          </p>
        ) : found.total === 0 ? (
          <p role="status" className="rounded-[20px] bg-sol-tint p-4 text-[18px] font-bold">
            Ninguém livre {when ? `${when} ` : ""}nesta busca. Escolha outro dia.
          </p>
        ) : (
          <>
            <ul className={cn("card-lar divide-y-2 divide-mist", busy && "opacity-50")}>
              {sorted.slice(0, count).map((pro) => (
                <li key={pro.slug} className="flex items-center gap-3 p-3 pl-4">
                  <Link to="/$slug" params={{ slug: pro.slug }} aria-label={`Ver o perfil de ${pro.name}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-2xl">
                    <Avatar initial={pro.name.slice(0, 1)} name={pro.name} photo={pro.photo} size="sm" tone="turquoise" verified={pro.identity} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-0.5 text-[20px] font-extrabold leading-tight">
                        <span className="truncate">{pro.name}</span>
                        <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
                      </span>
                      {pro.price !== null ? (
                        <span className="block text-[16px] font-bold leading-snug">
                          a partir de <strong className="whitespace-nowrap font-extrabold text-primary">{formatBRLShort(pro.price)}</strong>
                        </span>
                      ) : (
                        <span className="block text-[16px] font-bold leading-snug text-stone">Preço a combinar</span>
                      )}
                      {pro.rating !== null || pro.jobsDone > 0 || pro.references > 0 ? (
                        <span className="flex flex-wrap items-center gap-x-3 text-[15px] font-bold text-stone">
                          {pro.rating !== null ? (
                            <span className="flex items-center gap-1">
                              <Star className="size-4 fill-sol text-sol" aria-hidden="true" /> {pro.rating.toFixed(1).replace(".", ",")} ({pro.reviewCount})
                            </span>
                          ) : null}
                          {pro.jobsDone > 0 ? <span>{pro.jobsDone} {pro.jobsDone === 1 ? "faxina" : "faxinas"}</span> : null}
                          {pro.references > 0 ? <span>{pro.references} {pro.references === 1 ? "referência" : "referências"}</span> : null}
                        </span>
                      ) : null}
                      {pro.identity ? <IdentitySeal className="mt-1" /> : null}
                    </span>
                  </Link>
                  <button type="button" onClick={() => ask(pro.slug)} aria-label={`Pedir para ${pro.name}`} className="min-h-12 shrink-0 rounded-2xl bg-primary px-4 text-[18px] min-[360px]:px-5 font-extrabold text-primary-foreground transition active:scale-[0.98]">
                    Pedir
                  </button>
                </li>
              ))}
              {rest > 0 || count > FIRST ? (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      if (rest > 0) return setCount(count + MORE);
                      setCount(FIRST);
                      top.current?.scrollIntoView({ block: "start" });
                    }}
                    className="flex min-h-14 w-full items-center justify-center gap-1.5 text-[18px] font-extrabold text-primary"
                  >
                    {rest > 0 ? `Ver mais ${Math.min(MORE, rest)}` : "Mostrar menos"}
                    <ChevronDown className={cn("size-5", rest <= 0 && "rotate-180")} aria-hidden="true" />
                  </button>
                </li>
              ) : null}
            </ul>
            <p className="mt-3 text-[16px] font-semibold text-foreground/80">Ela confirma o preço depois de ver o tamanho da casa. Você só fecha se gostar.</p>
            <Link
              to="/pedir"
              search={{ tipo: service, ...(date ? { dia: date } : {}), ...(hood ? { bairro: hood } : {}) }}
              onClick={() => countStep("livres_todas")}
              className="mt-4 flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-primary bg-card px-4 text-center text-[19px] font-extrabold leading-tight text-primary transition active:translate-y-[2px]"
            >
              Pedir preço para todas <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

/** Escolha em forma de etiqueta: mostra só o valor, e o campo do celular abre por cima. */
function Pick({ label, value, strong = false, error = false, children }: { label: string; value: string; strong?: boolean; error?: boolean; children: ReactNode }) {
  return (
    <label className={cn("relative inline-flex min-h-12 max-w-full items-center gap-1 rounded-xl border-2 bg-card pl-4 pr-3 text-[17px] font-extrabold text-brand-deep focus-within:outline-4 focus-within:outline-offset-2 focus-within:outline-sol", error ? "border-error" : strong ? "border-primary" : "border-mist")}>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="truncate">{value}</span>
      <ChevronDown className="size-5 shrink-0 text-primary" aria-hidden="true" />
      {children}
    </label>
  );
}
