// Página inicial: quem está livre. O preço só aparece se a diarista confirmou.
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, Loader2, Sparkles, Star } from "lucide-react";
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

const selectClass = "min-h-14 w-full appearance-none rounded-2xl border-2 border-mist bg-card pl-4 pr-10 text-[18px] font-extrabold focus:border-primary focus:outline-none";
const FIRST = 4;

/** Com place, a lista é só de um bairro (páginas /faxina/...). */
export function FreePros({ types, place }: { types: ServiceType[]; place?: { name: string; title: string } }) {
  const navigate = useNavigate();
  const hoods = useHoods(liveEnabled && !place ? SERVED_CITY : "");
  const regions = useMemo(() => regionsOf(hoods), [hoods]);
  const [service, setService] = useState("padrao");
  const [day, setDay] = useState("");
  const [hood, setHood] = useState(place?.name ?? "");
  const [needHood, setNeedHood] = useState(false);
  const [found, setFound] = useState<FreeDay | null | undefined>(undefined);
  const [busy, setBusy] = useState(true);
  const [cheap, setCheap] = useState(false);
  const [all, setAll] = useState(false);
  const hoodField = useRef<HTMLSelectElement>(null);

  // Bairro do último pedido feito neste celular.
  useEffect(() => {
    const known = findHood(hoods, getClientMemory()?.neighborhood ?? "");
    if (known) setHood((value) => value || known.name);
  }, [hoods]);

  useEffect(() => {
    let alive = true;
    setBusy(true);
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
  const shown = all ? sorted : sorted.slice(0, FIRST);
  const when = date ? relativeDay(date).toLowerCase() : "";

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
    <section className="mx-auto max-w-3xl px-5 pt-8 sm:px-8" aria-labelledby="livres-title">
      <h2 id="livres-title" className="font-display text-[32px] font-extrabold leading-tight">{place?.title ?? "Quem está livre"}</h2>
      <div className={cn("mt-4 grid gap-3", place ? "grid-cols-2" : "sm:grid-cols-3")}>
        <Pick label="Faxina">
          <select className={selectClass} value={service} onChange={(event) => setService(event.target.value)}>
            {types.map((type) => (
              <option key={type.id} value={type.id}>{type.name}</option>
            ))}
          </select>
        </Pick>
        {place ? null : <Pick label="Seu bairro" error={needHood && !hood ? "Escolha o bairro para ver quem atende aí." : ""}>
          <select
            ref={hoodField}
            className={cn(selectClass, needHood && !hood && "border-error")}
            value={hood}
            onChange={(event) => setHood(event.target.value)}
            aria-invalid={needHood && !hood}
          >
            <option value="">Toda São Paulo</option>
            {regions.map((region) => (
              <optgroup key={region} label={region}>
                {hoods.filter((item) => item.region === region).map((item) => (
                  <option key={item.name} value={item.name}>{item.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Pick>}
        <Pick label="Dia">
          <select className={selectClass} value={date} onChange={(event) => setDay(event.target.value)}>
            {date ? null : <option value="">Escolha o dia</option>}
            {days.map((key) => (
              <option key={key} value={key}>{relativeDay(key)}</option>
            ))}
          </select>
        </Pick>
      </div>

      <div className="mt-4" aria-live="polite" aria-busy={busy}>
        {found === undefined ? (
          <p className="flex min-h-40 items-center justify-center text-primary">
            <Loader2 className="size-9 animate-spin" aria-hidden="true" />
            <span className="sr-only">Procurando diaristas</span>
          </p>
        ) : found.total === 0 ? (
          <p className="rounded-[20px] bg-sol-tint p-4 text-[18px] font-bold">
            Ninguém com o dia livre {when ? `${when} ` : ""}nesta busca. Escolha outro dia.
          </p>
        ) : (
          <>
            <p className={cn("text-[19px] font-bold", busy && "opacity-50")}>
              <strong className="font-extrabold">
                {found.total} {found.total === 1 ? "diarista livre" : "diaristas livres"} {when}
              </strong>
              {found.from !== null ? `, a partir de ${formatBRLShort(found.from)}` : ""}.
            </p>
            {priced > 1 ? (
              <div className="mt-3 flex gap-2" role="group" aria-label="Ordem da lista">
                {([[false, "Sugeridas"], [true, "Menor preço"]] as const).map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={cheap === value}
                    onClick={() => setCheap(value)}
                    className={cn("min-h-12 rounded-full border-2 px-5 text-[16px] font-extrabold", cheap === value ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
            <ul className={cn("mt-3 grid gap-3 sm:grid-cols-2", busy && "opacity-50")}>
              {shown.map((pro) => (
                <li key={pro.slug} className="card-lar flex flex-col gap-3 p-4">
                  <div className="flex items-center gap-3">
                    <Avatar initial={pro.name.slice(0, 1)} name={pro.name} size="sm" tone="turquoise" verified={pro.identity} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[20px] font-extrabold leading-tight">{pro.name}</p>
                      <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-bold text-stone">
                        {pro.rating !== null ? (
                          <span className="flex items-center gap-1">
                            <Star className="size-4 fill-sol text-sol" aria-hidden="true" /> {pro.rating.toFixed(1).replace(".", ",")} ({pro.reviewCount})
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <Sparkles className="size-4" aria-hidden="true" /> Nova no Lustrei
                          </span>
                        )}
                        {pro.jobsDone > 0 ? <span>· {pro.jobsDone} {pro.jobsDone === 1 ? "faxina" : "faxinas"}</span> : null}
                        {pro.references > 0 ? <span>· {pro.references} {pro.references === 1 ? "referência" : "referências"}</span> : null}
                      </p>
                      {pro.identity ? <IdentitySeal className="mt-1" /> : null}
                    </div>
                    <p className="shrink-0 text-right">
                      {pro.price !== null ? (
                        <>
                          <span className="block text-[14px] font-bold text-stone">a partir de</span>
                          <span className="block font-display text-[24px] font-extrabold leading-tight text-primary">{formatBRLShort(pro.price)}</span>
                        </>
                      ) : (
                        <span className="block text-[15px] font-extrabold leading-tight text-stone">Preço a<br />combinar</span>
                      )}
                    </p>
                  </div>
                  <div className="mt-auto flex gap-2">
                    <button type="button" onClick={() => ask(pro.slug)} className="min-h-14 min-w-0 flex-1 truncate rounded-[18px] bg-primary px-3 text-[18px] font-extrabold text-primary-foreground transition active:scale-[0.98]">
                      Pedir para {pro.name}
                    </button>
                    <Link to="/$slug" params={{ slug: pro.slug }} aria-label={`Ver o perfil de ${pro.name}`} className="flex min-h-14 items-center rounded-[18px] border-2 border-mist px-4 text-[16px] font-extrabold text-primary">
                      Perfil
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
            {!all && sorted.length > FIRST ? (
              <button type="button" onClick={() => setAll(true)} className="mt-2 flex min-h-14 w-full items-center justify-center rounded-[18px] text-[18px] font-extrabold text-primary underline underline-offset-4">
                Ver mais {sorted.length - FIRST}
              </button>
            ) : null}
            <p className="mt-2 text-[16px] font-semibold text-foreground/75">Ela confirma o dia e o preço final depois de ver o tamanho da casa. Você só fecha se gostar.</p>
          </>
        )}
        {found && found.total > 0 ? (
          <Link
            to="/pedir"
            search={{ tipo: service, ...(date ? { dia: date } : {}), ...(hood ? { bairro: hood } : {}) }}
            onClick={() => countStep("livres_todas")}
            className="mt-4 flex min-h-16 items-center justify-center gap-2 rounded-[18px] bg-manga px-4 text-center text-[20px] font-extrabold leading-tight text-night shadow-[0_4px_0_var(--manga-escura)] transition active:translate-y-[2px]"
          >
            Pedir preço para todas <ArrowRight className="size-6 shrink-0" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function Pick({ label, error = "", children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[17px] font-bold">
      {label}
      <span className="relative">
        {children}
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-primary" aria-hidden="true" />
      </span>
      {error ? <span role="alert" className="text-[16px] font-extrabold text-error-deep">{error}</span> : null}
    </label>
  );
}
