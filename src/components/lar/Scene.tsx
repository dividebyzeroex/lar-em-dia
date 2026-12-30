// A cena das telas principais: título, a casa em cima da linha do chão e o que a pessoa faz.
// No celular vem tudo em coluna; no computador, a casa ocupa a metade direita.
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { BrandName } from "@/components/lar/ui";
import { cn } from "@/lib/utils";

export const sceneLink = "flex min-h-11 items-center text-[17px] font-semibold underline decoration-2 underline-offset-[5px]";

interface Props {
  title: ReactNode;
  text?: ReactNode;
  /** A casa (House). */
  stage?: ReactNode;
  /** Atalhos à direita da marca. */
  links?: ReactNode;
  /** Avisos entre a marca e o título. */
  notices?: ReactNode;
  children?: ReactNode;
  /** Turquesa: o pedido está com as diaristas. */
  working?: boolean;
  /** Página inicial: título maior. */
  big?: boolean;
  live?: boolean;
  className?: string;
}

export function Scene({ title, text, stage, links, notices, children, working = false, big = false, live = false, className }: Props) {
  return (
    <div className={cn(working ? "lado-diarista" : "lado-cliente", "overflow-x-clip bg-foam transition-colors duration-700", className)}>
      <div className="mx-auto grid min-h-[100svh] max-w-[1240px] grid-cols-[minmax(0,1fr)] content-start px-5 pb-[max(20px,env(safe-area-inset-bottom))] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-[auto_auto_1fr] lg:gap-x-14 lg:px-10 lg:pb-12">
        <nav className="flex min-h-[64px] items-center justify-between gap-4 lg:col-span-2" aria-label="Principal">
          <Link to="/" className="flex min-h-11 items-center" aria-label="Lustrei, página inicial">
            <BrandName compact />
          </Link>
          <span className="flex items-center gap-5">{links}</span>
        </nav>
        <header className="lg:col-start-1 lg:pt-[clamp(8px,4vh,48px)]">
          {notices}
          <h1
            {...(live ? { role: "status" } : {})}
            className={cn("font-display font-bold tracking-[-0.03em]", big ? "text-[clamp(32px,9vw,76px)] lg:text-[clamp(48px,5.4vw,78px)]" : "text-[clamp(31px,8.4vw,60px)] lg:text-[clamp(42px,4.4vw,62px)]", "leading-none lg:leading-none")}
          >
            {title}
          </h1>
          {text ? <p className="mt-2.5 max-w-[36ch] text-[19px] font-medium leading-snug">{text}</p> : null}
        </header>
        {stage ? <div className="cena mt-3 lg:col-start-2 lg:row-span-2 lg:row-start-2 lg:sticky lg:top-6 lg:mt-0 lg:self-start">{stage}</div> : null}
        <div className="pt-6 lg:col-start-1 lg:max-w-[520px]">{children}</div>
      </div>
    </div>
  );
}

/** Opção em forma de pílula. */
export function Pill({ on, children, className, ...props }: { on: boolean; children: ReactNode; className?: string; onClick: () => void; "aria-label"?: string }) {
  return (
    <button type="button" aria-pressed={on} className={cn("min-h-[46px] rounded-full border-2 border-foreground px-[13px] text-[17px] font-semibold transition active:scale-[0.96] max-[400px]:px-[11px]", on && "bg-foreground text-foam", className)} {...props}>
      {children}
    </button>
  );
}
