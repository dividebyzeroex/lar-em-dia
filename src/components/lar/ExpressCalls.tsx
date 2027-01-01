// Buscas de faxina express abertas agora para esta diarista. Confere sozinho a cada 15 segundos.
import { Link } from "@tanstack/react-router";
import { ChevronRight, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { expressCalls, homeText, whenText, type ExpressCall } from "@/lib/express";
import { formatBRLShort } from "@/lib/model";
import { formatMoney } from "@/lib/rules";

const stateText = (call: ExpressCall): string => {
  // Busca só com nome e WhatsApp: sem preço nem tamanho da casa.
  if (!call.neighborhood) return call.mine?.status === "ativa" ? "Você disse que pode ir. Esperando a cliente" : "Bairro e preço no WhatsApp. Toque para dizer se pode ir";
  if (call.fixed) return `Já paga: você recebe ${formatMoney(call.fixed.gets)}. A primeira que aceitar fica`;
  if (call.mine?.status === "venceu") return "Ainda pode ir? Toque para confirmar o seu preço";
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
        <Link key={call.id} to="/diarista/express/$id" params={{ id: call.id }} className="flex min-h-[86px] items-center gap-3 rounded-[22px] bg-sol p-4 transition active:scale-[0.97]">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-night text-white">
            <Zap className="size-7" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[22px] font-bold leading-tight tracking-[-0.02em]">Faxina {whenText(call.date)}, em {call.neighborhood || "São Paulo"}</span>
            <span className="block text-[16px] font-medium">{stateText(call)}</span>
          </span>
          <ChevronRight className="size-7 shrink-0" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}
