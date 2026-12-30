// Painel: conversar no WhatsApp. A cor diz com quem, igual no resto do Lustrei: amarelo é a cliente, turquesa é a diarista.
import { MessageCircle } from "lucide-react";
import type { ReactNode } from "react";
import { whatsappLink } from "@/lib/model";
import { cn } from "@/lib/utils";

export function Talk({ who, phone, text, children, className }: { who: "cliente" | "diarista"; phone: string; text: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={whatsappLink(phone, text)}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("flex min-h-12 min-w-0 flex-auto items-center justify-center gap-2 rounded-[16px] px-4 text-center text-[17px] font-bold leading-tight", who === "cliente" ? "bg-sol text-night" : "bg-brand text-white", className)}
    >
      <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> <span className="min-w-0 break-words">{children}</span>
    </a>
  );
}

/** O que as duas cores querem dizer. */
export function TalkLegend() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-stone">
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-full bg-sol" aria-hidden="true" /> cliente
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded-full bg-brand" aria-hidden="true" /> diarista
      </span>
    </p>
  );
}
