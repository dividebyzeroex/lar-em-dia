// O dia da faxina em quatro passos: a caminho, na casa, pronta e paga.
import { Check } from "lucide-react";
import type { Job } from "@/lib/model";
import { cn } from "@/lib/utils";

const STEPS = ["A caminho", "Na casa", "Pronta", "Paga"];

export function JobTrail({ job, className }: { job: Job; className?: string }) {
  const done = job.status === "paga" ? 4 : job.arrivedAt ? 2 : job.etaAt ? 1 : 0;
  return (
    <ol className={cn("grid grid-cols-4 gap-1.5", className)} aria-label="Em que pé está a faxina">
      {STEPS.map((step, index) => (
        <li key={step} className={cn("border-t-[6px] pt-1.5 text-[14px] font-semibold leading-tight tracking-[-0.01em]", index < done ? "border-foreground" : "border-foreground/25 opacity-80")}>
          {step}
          {index < done ? <Check className="ml-1 inline size-4" strokeWidth={3} aria-label="feito" /> : null}
        </li>
      ))}
    </ol>
  );
}
