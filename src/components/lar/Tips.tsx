// Dicas da tela Hoje: uma de cada vez, para a tela não virar uma lista de avisos.
import { Link } from "@tanstack/react-router";
import { CalendarPlus, ChevronRight, Rocket } from "lucide-react";
import type { ReactNode } from "react";
import type { LaunchInfo } from "@/lib/model";
import { isWholeCity } from "@/lib/places";

/** Mostra só o primeiro filho que tiver algo a dizer; os outros esperam a vez. */
export function OneTip({ children }: { children: ReactNode }) {
  return <div className="empty:hidden [&>*:not(:first-child)]:hidden">{children}</div>;
}

/** Para quem ainda não anotou nenhuma cliente: a agenda serve também para as que ela já tem. */
export function OwnClientsNudge() {
  return (
    <Link to="/diarista/nova" className="flex items-center gap-3 rounded-3xl border-2 border-primary bg-card p-4">
      <CalendarPlus className="size-8 shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1">
        <span className="block text-[18px] font-extrabold">Anote suas clientes fixas</span>
        <span className="block text-[16px] font-bold text-stone">Agenda e cobrança por Pix, sempre grátis</span>
      </span>
      <ChevronRight className="size-6 text-stone" aria-hidden="true" />
    </Link>
  );
}

export function LaunchNudge({ launch }: { launch: LaunchInfo }) {
  const started = launch.pilot.length > 0;
  const title = !launch.position
    ? "Termine seu cadastro para entrar na lista"
    : isWholeCity(launch.pilot)
      ? `Os pedidos já começaram em toda ${launch.city}`
      : started
        ? "Os pedidos já começaram em alguns bairros"
        : `O Lustrei abre em ${launch.city} em breve`;
  return (
    <Link to={launch.position ? "/diarista/indicar" : "/diarista/cadastro"} className="flex items-center gap-3 rounded-3xl border-2 border-primary bg-card p-4">
      <Rocket className="size-8 shrink-0 text-primary" aria-hidden="true" />
      <span className="flex-1">
        <span className="block text-[18px] font-extrabold">{title}</span>
        <span className="block text-[16px] font-bold text-stone">{launch.position ? "Chame uma colega e ganhe prêmio" : "Toque para terminar"}</span>
      </span>
      <ChevronRight className="size-6 text-stone" aria-hidden="true" />
    </Link>
  );
}
