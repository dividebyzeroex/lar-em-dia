// Detalhes do pedido: o que a faxina inclui e o que a cliente contou.
import { Check, ClipboardCheck, StickyNote, X } from "lucide-react";
import { answered, knownIncludes, toggleAnswer, type Answers, type ServiceGuide, type ServiceQuestion } from "@/lib/serviceDetails";
import { cn } from "@/lib/utils";

export function IncludedList({ guide, className }: { guide: ServiceGuide; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <p className="text-[15px] font-extrabold text-success-deep">Está incluído</p>
      <ul className="flex flex-col gap-1.5">
        {guide.includes.map((item) => (
          <li key={item} className="flex items-start gap-2 text-[16px] font-bold leading-snug">
            <Check className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" /> {item}
          </li>
        ))}
      </ul>
      {guide.excludes.length > 0 ? (
        <>
          <p className="mt-1.5 text-[15px] font-extrabold text-stone">Não inclui</p>
          <ul className="flex flex-col gap-1.5">
            {guide.excludes.map((item) => (
              <li key={item} className="flex items-start gap-2 text-[16px] font-semibold leading-snug text-stone">
                <X className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> {item}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

/** O mesmo combinado que a cliente viu, para a diarista dar o preço sabendo o que se espera. */
export function ExpectedWork({ serviceId }: { serviceId: string }) {
  const items = knownIncludes(serviceId);
  if (items.length === 0) return null;
  return (
    <div className="border-t-2 border-mist pt-4">
      <h3 className="mb-3 flex items-center gap-2 text-[19px] font-extrabold">
        <ClipboardCheck className="size-5 text-primary" aria-hidden="true" /> O que fazer
      </h3>
      <ul className="flex flex-col gap-1.5">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2 text-[16px] font-bold leading-snug">
            <Check className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" /> {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Observações do pedido. Linhas "Lugar: Casa com escada" viram uma lista fácil de ler. */
export function RequestNotes({ notes, title = "O que a cliente contou" }: { notes: string; title?: string }) {
  const lines = notes.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <div className="rounded-2xl bg-sol-tint p-4">
      <p className="mb-2 flex items-center gap-2 text-[16px] font-extrabold text-warning">
        <StickyNote className="size-5 shrink-0" aria-hidden="true" /> {title}
      </p>
      <ul className="flex flex-col gap-1">
        {lines.map((line, index) => {
          const match = lines.length > 1 || line.startsWith("Recado: ") ? /^([^:]{3,20}): (.+)$/.exec(line) : null;
          return (
            <li key={`${index}-${line}`} className="break-words text-[16px] font-semibold leading-snug">
              {match ? (
                <>
                  <span className="font-extrabold">{match[1]}:</span> {match[2]}
                </>
              ) : (
                line
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function QuestionField({ question, answers, onChange, error }: { question: ServiceQuestion; answers: Answers; onChange: (value: Answers) => void; error?: string | undefined }) {
  const current = answered(question, answers);
  return (
    <fieldset id={`campo-${question.id}`} className={cn("card-lar scroll-mt-24 p-4", error && "border-2 border-error")}>
      <legend className="sr-only">{question.label}</legend>
      <p className="text-[17px] font-extrabold" aria-hidden="true">
        {question.label}
      </p>
      {question.multi ? <p className="text-[14px] font-bold text-stone">Pode marcar mais de um.</p> : null}
      <div className="mt-2 grid grid-cols-2 gap-2">
        {question.options.map((option) => {
          const active = current.includes(option);
          return (
            <button
              key={option}
              type="button"
              role={question.multi ? "checkbox" : "radio"}
              aria-checked={active}
              onClick={() => onChange(toggleAnswer(question, answers, option))}
              className={cn(
                "flex min-h-12 items-center gap-2 rounded-2xl border-2 px-3 py-2 text-left text-[15px] font-extrabold leading-tight transition active:scale-[0.96]",
                active ? "gap-1 border-primary bg-brand-pale px-2.5 text-brand-deep" : "border-mist bg-card",
              )}
            >
              {active ? <Check className="size-4 shrink-0 text-primary" aria-hidden="true" /> : null}
              {option}
            </button>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[15px] font-bold text-error-deep">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

/** A diarista não leva produtos: a cliente precisa ter em casa. */
export function SuppliesNote() {
  return (
    <p className="rounded-2xl bg-sol-tint px-4 py-3 text-[16px] font-extrabold text-warning">
      Tenha em casa os produtos de limpeza, vassoura, rodo e balde. A diarista não leva.
    </p>
  );
}
