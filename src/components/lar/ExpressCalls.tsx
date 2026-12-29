// Buscas de faxina express abertas agora para esta diarista. Confere sozinho a cada 15 segundos.
import { Link } from "@tanstack/react-router";
import { ChevronRight, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { expressCalls, homeText, whenText, type ExpressCall } from "@/lib/express";
import { formatBRLShort } from "@/lib/model";

const stateText = (call: ExpressCall): string => {
  if (call.mine?.status === "rever") return "A casa é maior: confirme o valor";
  if (call.mine?.status === "ativa") return `Você aceitou por ${formatBRLShort(call.mine.price)}. Esperando a cliente`;
  return `${homeText(call.bedrooms, call.bathrooms)}. Toque para aceitar`;
};

export function ExpressCalls() {
  const [calls, setCalls] = useState<ExpressCall[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.visibilityState === "visible") void expressCalls().then((list) => alive && setCalls(list));
    };
    load();
    const timer = window.setInterval(load, 15_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  if (calls.length === 0) return null;
  return (
    <div className="flex flex-col gap-3" role="status">
      {calls.map((call) => (
        <Link key={call.id} to="/diarista/express/$id" params={{ id: call.id }} className="flex min-h-[86px] items-center gap-3 rounded-[22px] bg-night p-4 text-primary-foreground shadow-float transition active:scale-[0.97]">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sol text-night">
            <Zap className="size-7" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[19px] font-extrabold leading-tight">Para {whenText(call.date)}, em {call.neighborhood}</span>
            <span className="block text-[16px] font-semibold text-brand-soft">{stateText(call)}</span>
          </span>
          <ChevronRight className="size-7 shrink-0" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}
