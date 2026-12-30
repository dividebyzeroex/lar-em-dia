// Pedaços das telas da cliente: moldura, seções, escolhas e o cartão de reputação da diarista.
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Award, CalendarCheck2, Check, Home, Sparkles, Star } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar, BrandName, SampleBadge } from "@/components/lar/ui";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { IdentitySeal, PremiumSeal } from "@/components/lar/Identity";
import { referencesText, whatsappLink, type ProCard } from "@/lib/model";
import { useTopColor } from "@/lib/useTopColor";
import { cn } from "@/lib/utils";

/** `working`: o pedido está com as diaristas. A tela fica turquesa, a cor delas. */
export function Shell({ children, demo, working = false }: { children: ReactNode; demo: boolean; working?: boolean }) {
  useTopColor(working ? "diarista" : "cliente");
  return (
    <main className={cn(working ? "lado-diarista" : "lado-cliente", "min-h-screen overflow-x-clip bg-foam transition-colors duration-700")}>
      <div className="relative mx-auto flex min-h-screen w-full max-w-[560px] flex-col">
        <header className="vt-header relative z-10 flex items-center justify-between gap-3 px-5 pt-3">
          <Link to="/" className="flex items-center gap-2" aria-label="Conheça o Lustrei">
            <BrandName compact />
          </Link>
          <div className="flex items-center gap-2">
            {demo ? <SampleBadge dark /> : null}
            {SUPPORT_WHATSAPP ? (
              <a
                href={whatsappLink(SUPPORT_WHATSAPP, "Oi! Preciso de ajuda para pedir faxina no Lustrei.")}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 items-center gap-1.5 text-[17px] font-bold underline decoration-2 underline-offset-[5px]"
              >
                Ajuda
              </a>
            ) : null}
          </div>
        </header>
        {children}
      </div>
    </main>
  );
}

export function StepTop({ title, subtitle, onBack }: { title: string; subtitle: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-1 px-2 pt-1">
      <button type="button" onClick={onBack} className="flex min-h-12 min-w-12 items-center justify-center rounded-full text-primary" aria-label="Voltar">
        <ArrowLeft className="size-6" aria-hidden="true" />
      </button>
      <div>
        <p className="text-[15px] font-bold text-stone">{subtitle}</p>
        <p className="text-[19px] font-bold leading-tight">{title}</p>
      </div>
    </div>
  );
}

export function Section({ title, note, icon: Icon = CalendarCheck2, children }: { title: string; note?: string | undefined; icon?: typeof CalendarCheck2; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 px-5 pb-8 pt-5">
      <h2 className="flex items-center gap-2 font-display text-[26px] font-extrabold">
        <Icon className="size-6 text-primary" aria-hidden="true" />
        {title}
      </h2>
      {children}
      {note ? <p className="text-[15px] font-bold text-stone">{note}</p> : null}
    </section>
  );
}

export function ChoiceRow({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (value: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 flex items-center gap-2 text-[16px] font-extrabold">
        <Home className="size-5 text-primary" aria-hidden="true" />
        {label}
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {options.map((option) => {
          const active = option === value;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option)}
              className={cn("min-h-12 rounded-2xl border-2 px-2 text-[15px] font-extrabold leading-tight transition active:scale-[0.95]", active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card text-foreground")}
            >
              {active ? "✓ " : ""}
              {option}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function StatusLine({ tone, children }: { tone: "wait" | "ok"; children: ReactNode }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl p-4 text-left text-[16px] font-extrabold", tone === "ok" ? "bg-success-bg text-success-deep" : "bg-card text-foreground shadow-card")} aria-live="polite">
      {tone === "ok" ? <Check className="confetti-pop size-6 shrink-0" aria-hidden="true" /> : <span className="soft-pulse block size-3 shrink-0 rounded-full bg-manga" aria-hidden="true" />}
      <span>{children}</span>
    </div>
  );
}

/** O título de cada momento do pedido, com o que vem logo abaixo. */
export function Celebration({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h1 className="font-display text-[clamp(30px,8.6vw,42px)] font-bold leading-[1.02] tracking-[-0.03em]" role="status">
        {title}
      </h1>
      <p className="text-[19px] font-medium leading-snug">{text}</p>
      {children ? <div className="flex w-full flex-col gap-3">{children}</div> : null}
    </div>
  );
}

/** Nota, faxinas feitas e tempo de casa: o que pesa junto com o preço. */
export function ProSummary({ pro, light = false }: { pro: ProCard; light?: boolean }) {
  const isNew = pro.reviewCount === 0;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar initial={pro.name.slice(0, 1)} name={pro.fullName} photo={pro.photo} size={pro.photo ? "md" : "sm"} verified={Boolean(pro.identityAt)} />
      <div className="min-w-0">
        <p className={cn("truncate text-[19px] font-extrabold leading-tight", light && "text-primary-foreground")}>{pro.fullName}</p>
        <p className={cn("flex flex-wrap items-center gap-x-2 text-[15px] font-bold", light ? "text-brand-soft" : "text-stone")}>
          {isNew ? (
            <span className="flex items-center gap-1">
              <Sparkles className="size-4" aria-hidden="true" /> Nova no Lustrei
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <Star className="size-4 fill-current text-foreground" aria-hidden="true" />
              {pro.rating?.toFixed(1).replace(".", ",")} ({pro.reviewCount})
            </span>
          )}
          {pro.jobsDone > 0 ? <span>{pro.jobsDone} {pro.jobsDone === 1 ? "faxina" : "faxinas"}</span> : null}
          {pro.founder ? <FounderSeal light={light} /> : null}
        </p>
        {pro.identityAt || pro.premium ? (
          <span className="my-0.5 flex flex-wrap gap-1">
            {pro.premium ? <PremiumSeal light={light} /> : null}
            {pro.identityAt ? <IdentitySeal light={light} /> : null}
          </span>
        ) : null}
        {pro.references ? (
          <p className={cn("text-[15px] font-bold", light ? "text-primary-foreground" : "text-foreground")}>{referencesText(pro.references)}</p>
        ) : null}
      </div>
    </div>
  );
}

/** Selo de Diarista Fundadora: chegou antes de o Lustrei abrir na cidade. */
export function FounderSeal({ light = false }: { light?: boolean }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-extrabold", light ? "bg-sol text-night" : "bg-sol-tint text-night")}
      title="Chegou antes de o Lustrei abrir na cidade"
    >
      <Award className="size-3.5" aria-hidden="true" /> Fundadora
    </span>
  );
}
