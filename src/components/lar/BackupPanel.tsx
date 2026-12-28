// Destaque da página inicial: se a diarista não for, a gente acha outra.
import { cn } from "@/lib/utils";

/** Escudo com o avental da próxima diarista: saiu uma, entra outra. */
function ShieldArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 240 270" aria-hidden="true">
      <path d="M120 6 226 42v92c0 66-44 108-106 130C58 242 14 200 14 134V42z" fill="var(--turquesa-clara)" />
      <path d="M120 6v258C58 242 14 200 14 134V42z" fill="#fff" opacity=".14" />
      <g transform="translate(120 34)">
        <path d="M-24 58C-20 32-10 18 0 16 10 18 20 32 24 58" fill="none" stroke="var(--noite)" strokeWidth="7" strokeLinecap="round" />
        <path d="M-25 50h50a6 6 0 0 1 6 5c2 22 11 34 28 41a7 7 0 0 1 4 6l3 72a9 9 0 0 1-9 9H-57a9 9 0 0 1-9-9l3-72a7 7 0 0 1 4-6c17-7 26-19 28-41a6 6 0 0 1 6-5z" fill="var(--sol)" />
        <path d="m-26 122 19 19 35-38" fill="none" stroke="var(--noite)" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function BackupPanel({ className }: { className?: string }) {
  return (
    <section className={cn("relative overflow-hidden rounded-[18px] bg-brand-deep text-primary-foreground", className)} aria-labelledby="garantia-title">
      <ShieldArt className="absolute -right-[30px] top-1/2 w-[138px] -translate-y-1/2 min-[380px]:-right-[38px] min-[380px]:w-[180px] sm:right-10 sm:w-[176px]" />
      <div className="relative w-[61%] py-7 pl-5 min-[380px]:w-[58%] sm:w-[66%] sm:py-12 sm:pl-9">
        <h2 id="garantia-title" className="font-display text-[clamp(24px,7.2vw,40px)] font-extrabold leading-[1.06] tracking-[-0.02em]">Se a diarista não for, a gente acha outra</h2>
        <p className="mt-3 text-[17px] font-semibold leading-snug text-brand-soft">Se ninguém puder no mesmo dia, você escolhe outro. Só paga depois da faxina.</p>
      </div>
    </section>
  );
}
