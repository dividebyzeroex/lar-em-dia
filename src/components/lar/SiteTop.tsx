import { Link } from "@tanstack/react-router";
import { MapPin } from "lucide-react";
import { BrandMark } from "@/components/lar/illustrations";
import { BrandName, SpeechButton } from "@/components/lar/ui";
import { ONLY_HERE, SERVED_CITY, SOON_CITIES } from "@/lib/coverage";
import { cn } from "@/lib/utils";

const enterClass = "flex min-h-12 items-center rounded-full bg-card px-5 text-[17px] font-extrabold text-primary shadow-[0_3px_0_rgba(0,0,0,0.15)]";

/** Onde o Lustrei atende, em letra branca: amarelo sobre o verde não dava leitura. */
export function OnlyHere({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-[18px] font-extrabold leading-snug text-white", className)}>
      <MapPin className="mt-0.5 size-5 shrink-0 text-sol" aria-hidden="true" /> {ONLY_HERE}
    </p>
  );
}

/** Para diaristas: onde já há pedidos e onde só o cadastro abriu. */
export function WhereForPros({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-[18px] font-extrabold leading-snug text-white", className)}>
      <MapPin className="mt-0.5 size-5 shrink-0 text-sol" aria-hidden="true" />
      <span>
        Pedidos em {SERVED_CITY}. Cadastro aberto também em {SOON_CITIES}, onde os pedidos começam em breve.
      </span>
    </p>
  );
}

/** Topo das páginas públicas: marca, botão Ouvir e Entrar grande. */
export function SiteTop({ enterTo, onEnter, quiet = false }: { /** Botão Ouvir discreto, para topo escuro. */ quiet?: boolean; enterTo: "/entrar" | "/demo" | "/meu-negocio" | "/parceiro"; onEnter?: () => void }) {
  return (
    <nav className="flex items-center justify-between gap-2" aria-label="Principal">
      <Link to="/" className="flex min-w-0 items-center gap-2" aria-label="Lustrei, página inicial">
        <BrandMark />
        <span className="hidden min-[400px]:block">
          <BrandName />
        </span>
      </Link>
      <div className="flex items-center gap-2">
        <SpeechButton quiet={quiet} />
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

/** Foto de uma tela do app, dentro de uma moldura de celular. */
export function PhoneShot({ src, alt, height, className }: { src: string; alt: string; height: number; className?: string }) {
  return (
    <figure className={className}>
      <div className="mx-auto w-full max-w-[260px] overflow-hidden rounded-[28px] border-[6px] border-night bg-background shadow-float">
        <img src={src} alt={alt} width={600} height={height} loading="lazy" decoding="async" className="block h-auto w-full" />
      </div>
      <figcaption className="mt-2 text-center text-[15px] font-bold text-stone">Tela de exemplo</figcaption>
    </figure>
  );
}
