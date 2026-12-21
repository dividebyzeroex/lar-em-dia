import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg className={cn("size-12", className)} viewBox="0 0 64 64" role="img" aria-label="Símbolo Lar em Dia">
      <circle cx="32" cy="32" r="32" fill="var(--card)" />
      <path d="M14 33 32 17l18 16v15a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" fill="var(--turquesa)" />
      <path d="M26 51V39h12v12" fill="var(--turquesa-clara)" />
      <circle cx="44" cy="18" r="6" fill="var(--sol)" />
      <circle cx="22" cy="28" r="3" fill="var(--card)" opacity=".85" />
    </svg>
  );
}

export function WelcomeIllustration({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 300 220" role="img" aria-label="Boas-vindas: porta aberta com sol e bolhas">
      <circle cx="238" cy="48" r="32" fill="var(--sol)" />
      <path d="M238 48m-32 0a32 32 0 0 1 32-32v64a32 32 0 0 1-32-32z" fill="var(--dourado)" />
      <rect x="66" y="46" width="138" height="154" rx="18" fill="var(--noite)" opacity=".16" transform="translate(8 8)" />
      <rect x="66" y="46" width="138" height="154" rx="18" fill="var(--card)" />
      <rect x="82" y="62" width="106" height="138" rx="12" fill="var(--manga)" />
      <path d="M135 62h53v138h-53z" fill="var(--manga-clara)" />
      <circle cx="168" cy="132" r="6" fill="var(--noite)" />
      <rect x="46" y="194" width="180" height="16" rx="8" fill="var(--noite)" opacity=".25" />
      <path d="M208 198c-4-34 6-58 26-70 0 30-8 52-26 70z" fill="var(--turquesa-clara)" />
      <rect x="202" y="190" width="34" height="20" rx="7" fill="var(--goiaba)" />
      <circle className="bubble-float" cx="38" cy="82" r="18" fill="var(--card)" opacity=".3" />
      <circle cx="32" cy="76" r="5" fill="var(--card)" opacity=".85" />
      <circle className="bubble-float-delayed" cx="264" cy="142" r="14" fill="var(--card)" opacity=".3" />
      <path d="M42 30l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" fill="var(--sol)" />
    </svg>
  );
}

export function JobDoneIllustration({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 320 220" role="img" aria-label="Faxina feita: balde com bolhas e confetes">
      <circle cx="160" cy="112" r="94" fill="var(--confirmado-fundo)" />
      <path d="M108 86h104l-14 112h-76z" fill="var(--goiaba)" />
      <path d="M160 86h52l-14 112h-38z" fill="var(--goiaba-escura)" />
      <rect x="98" y="74" width="124" height="20" rx="10" fill="var(--card)" stroke="var(--nevoa)" strokeWidth="3" />
      <path d="M118 74c0-30 84-30 84 0" fill="none" stroke="var(--turquesa)" strokeWidth="8" strokeLinecap="round" />
      <circle className="bubble-float" cx="126" cy="56" r="20" fill="var(--turquesa-clara)" opacity=".5" />
      <circle className="bubble-float-delayed" cx="166" cy="42" r="15" fill="var(--turquesa-clara)" opacity=".5" />
      <circle cx="188" cy="64" r="11" fill="var(--turquesa-clara)" opacity=".5" />
      <circle cx="120" cy="50" r="5" fill="var(--card)" />
      <path className="confetti-pop" d="M256 34l5 13 13 5-13 5-5 13-5-13-13-5 13-5z" fill="var(--sol)" />
      <path className="confetti-pop" d="M62 94l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="var(--manga)" />
      <path className="confetti-pop" d="M252 142l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="var(--turquesa)" />
      <rect className="confetti-pop" x="66" y="38" width="10" height="22" rx="5" fill="var(--goiaba)" transform="rotate(-24 71 49)" />
      <rect className="confetti-pop" x="238" y="92" width="10" height="22" rx="5" fill="var(--manga)" transform="rotate(28 243 103)" />
      <circle cx="78" cy="166" r="8" fill="var(--sol)" />
      <circle cx="270" cy="188" r="7" fill="var(--turquesa-clara)" />
    </svg>
  );
}

export function EmptyAgendaIllustration({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 280 190" role="img" aria-label="Agenda vazia: calendário tranquilo com planta">
      <rect width="280" height="190" rx="24" fill="var(--turquesa-brilho)" />
      <circle cx="230" cy="38" r="24" fill="var(--sol)" />
      <rect x="64" y="34" width="124" height="126" rx="16" fill="var(--noite)" opacity=".16" transform="translate(6 6)" />
      <rect x="64" y="34" width="124" height="126" rx="16" fill="var(--card)" />
      <path d="M64 50a16 16 0 0 1 16-16h92a16 16 0 0 1 16 16v16H64z" fill="var(--manga)" />
      <path d="M88 94h26M126 94h26M88 120h26M126 120h26" stroke="var(--nevoa)" strokeWidth="10" strokeLinecap="round" />
      <path d="M202 160c-4-34 6-58 28-70 0 30-10 54-28 70z" fill="var(--turquesa-clara)" />
      <path d="M210 160c8-26 26-40 50-40-10 22-26 36-50 40z" fill="var(--folha)" />
      <rect x="198" y="150" width="38" height="24" rx="8" fill="var(--sol)" />
      <circle className="bubble-float" cx="38" cy="72" r="16" fill="var(--card)" opacity=".3" />
      <circle cx="33" cy="67" r="4" fill="var(--card)" />
    </svg>
  );
}

export function ClientHomeIllustration({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 300 210" role="img" aria-label="Casa limpa com sol e bolhas de sabão">
      <circle cx="232" cy="44" r="30" fill="var(--sol)" />
      <path d="M48 98 140 30l92 68v86a10 10 0 0 1-10 10H58a10 10 0 0 1-10-10z" fill="var(--turquesa)" />
      <path d="M140 30l92 68v86a10 10 0 0 1-10 10h-82z" fill="var(--turquesa-profunda)" />
      <path d="M36 104 140 26l104 78" fill="none" stroke="var(--manga)" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="120" y="132" width="40" height="62" rx="8" fill="var(--sol)" />
      <rect x="70" y="116" width="28" height="28" rx="6" fill="var(--menta)" />
      <rect x="182" y="116" width="28" height="28" rx="6" fill="var(--menta)" />
      <circle className="bubble-float" cx="32" cy="54" r="18" fill="var(--turquesa-clara)" opacity=".35" />
      <circle cx="27" cy="49" r="5" fill="var(--card)" />
      <circle className="bubble-float-delayed" cx="264" cy="148" r="14" fill="var(--turquesa-clara)" opacity=".35" />
      <path d="M76 30l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" fill="var(--manga)" />
    </svg>
  );
}

export function SentIllustration({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 300 200" role="img" aria-label="Pedido enviado: avião de papel entre bolhas">
      <circle cx="150" cy="100" r="86" fill="var(--turquesa-palida)" />
      <circle cx="236" cy="40" r="22" fill="var(--sol)" />
      <path d="M74 104 226 48l-46 116-30-40z" fill="var(--turquesa)" />
      <path d="M150 124 226 48l-96 62z" fill="var(--turquesa-profunda)" />
      <path d="M150 124l-6 40 22-26z" fill="var(--turquesa-clara)" />
      <path d="M60 140c20-6 38-4 54 6" fill="none" stroke="var(--manga)" strokeWidth="6" strokeLinecap="round" strokeDasharray="2 12" />
      <circle className="bubble-float" cx="56" cy="62" r="16" fill="var(--turquesa-clara)" opacity=".45" />
      <circle cx="51" cy="57" r="4" fill="var(--card)" />
      <circle className="bubble-float-delayed" cx="246" cy="150" r="12" fill="var(--turquesa-clara)" opacity=".45" />
      <path className="confetti-pop" d="M96 30l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="var(--goiaba)" />
    </svg>
  );
}

export function WindowIllustration({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 420 360" role="img" aria-label="Janela limpa com sol, bolhas e uma planta">
      <circle cx="330" cy="70" r="46" fill="var(--sol)" />
      <path d="M330 70m-46 0a46 46 0 0 1 46-46v92a46 46 0 0 1-46-46z" fill="var(--dourado)" />
      <rect x="70" y="80" width="230" height="230" rx="28" fill="var(--noite)" opacity=".18" transform="translate(14 14)" />
      <rect x="70" y="80" width="230" height="230" rx="28" fill="var(--card)" />
      <rect x="92" y="102" width="88" height="88" rx="14" fill="var(--menta-clara)" />
      <rect x="190" y="102" width="88" height="88" rx="14" fill="var(--menta)" />
      <rect x="92" y="200" width="88" height="88" rx="14" fill="var(--menta)" />
      <rect x="190" y="200" width="88" height="88" rx="14" fill="var(--menta-clara)" />
      <path d="M104 120l30-8M104 134l52-14M202 216l30-8M202 230l52-14" stroke="var(--card)" strokeWidth="7" strokeLinecap="round" />
      <rect x="56" y="300" width="258" height="20" rx="10" fill="var(--manga)" />
      <path d="M286 300c-6-40 6-70 30-84-2 34-10 62-30 84z" fill="var(--turquesa-clara)" />
      <path d="M300 300c10-30 34-46 62-46-14 26-34 42-62 46z" fill="var(--folha)" />
      <rect x="276" y="292" width="40" height="34" rx="8" fill="var(--goiaba)" />
      <circle className="bubble-float" cx="56" cy="150" r="30" fill="var(--card)" opacity=".35" />
      <circle cx="46" cy="140" r="8" fill="var(--card)" opacity=".8" />
      <circle className="bubble-float-delayed" cx="36" cy="220" r="18" fill="var(--card)" opacity=".3" />
      <circle cx="370" cy="190" r="22" fill="var(--card)" opacity=".3" />
      <path d="M150 50l6 14 14 6-14 6-6 14-6-14-14-6 14-6z" fill="var(--sol)" />
    </svg>
  );
}
