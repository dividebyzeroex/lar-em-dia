import { Link } from "@tanstack/react-router";
import { MapPin } from "lucide-react";
import { BrandName, SpeechButton } from "@/components/lar/ui";
import { ONLY_HERE, SERVED_CITY, SOON_CITIES } from "@/lib/coverage";
import { cn } from "@/lib/utils";

const enterClass = "flex min-h-11 items-center text-[17px] font-semibold underline decoration-2 underline-offset-[5px]";

/** Onde o Lustrei atende, em letra branca: amarelo sobre o verde não dava leitura. */
export function OnlyHere({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-[18px] font-extrabold leading-snug", className)}>
      <MapPin className="mt-0.5 size-5 shrink-0 text-foreground" aria-hidden="true" /> {ONLY_HERE}
    </p>
  );
}

/** Para diaristas: onde já há pedidos e onde só o cadastro abriu. */
export function WhereForPros({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-[18px] font-extrabold leading-snug", className)}>
      <MapPin className="mt-0.5 size-5 shrink-0 text-foreground" aria-hidden="true" />
      <span>
        Pedidos em {SERVED_CITY}. Cadastro aberto também em {SOON_CITIES}, onde os pedidos começam em breve.
      </span>
    </p>
  );
}

/** Topo das páginas públicas: marca, botão Ouvir e Entrar grande. */
export function SiteTop({ enterTo, onEnter }: { enterTo: "/entrar" | "/demo" | "/meu-negocio" | "/parceiro"; onEnter?: () => void }) {
  return (
    <nav className="flex items-center justify-between gap-2" aria-label="Principal">
      <Link to="/" className="flex min-w-0 items-center gap-2" aria-label="Lustrei, página inicial">
        <BrandName compact />
      </Link>
      <div className="flex items-center gap-4">
        <SpeechButton quiet />
        {onEnter ? (
          <button type="button" onClick={onEnter} className={enterClass}>
            Entrar
          </button>
        ) : (
          <Link to={enterTo} className={enterClass}>
            Entrar
          </Link>
        )}
      </div>
    </nav>
  );
}
