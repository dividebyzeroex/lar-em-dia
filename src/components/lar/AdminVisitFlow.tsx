// Painel: o caminho de uma visita só, em faixas, de cima para baixo. A largura é o tempo que a pessoa passou em cada tela.
// O pedido corre à esquerda, a express à direita e as páginas de entrada no meio, para ver as idas e voltas.
import { useEffect, useMemo, useRef, useState } from "react";
import { CHART } from "@/components/lar/Charts";

export interface VisitStep {
  s: string;
  at: string;
}
interface Stop {
  key: number;
  id: string;
  label: string;
  at: number;
  /** Quanto tempo ficou nesta tela, em milissegundos. */
  stay: number;
  notes: string[];
}

const ORDER = new Set(["tipo", "detalhes", "quando", "dados", "enviado", "livres_escolheu", "livres_todas", "pedido_aberto"]);
const DONE = new Set(["enviado", "express_fechou", "pedido_aberto"]);
const FIELD: Record<string, string> = { campo_nome: "nome", campo_whatsapp: "WhatsApp", campo_email: "e-mail", campo_endereco: "rua", campo_cep: "CEP" };
const MOST = 25;

const laneOf = (id: string) => (ORDER.has(id) ? 0 : id.startsWith("express_") ? 0.52 : 0.24);
const colorOf = (id: string) => (DONE.has(id) ? "#187a43" : ORDER.has(id) ? CHART.teal : id.startsWith("express_") ? CHART.violet : CHART.rest);

export function stayText(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min${seconds % 60 && minutes < 5 ? ` ${seconds % 60} s` : ""}` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Telas viram paradas; campos e perguntas ficam anotados na tela onde aconteceram. */
export function stopsOf(steps: VisitStep[], label: (id: string) => string, end: number): Stop[] {
  const stops: Stop[] = [];
  const fields = new Map<Stop, Set<string>>();
  const questions = new Map<Stop, number>();
  const seen = new Set<string>();
  const open = (id: string, at: number) => {
    const name = label(id);
    const stop: Stop = { key: stops.length, id, label: seen.has(id) ? `Voltou: ${name.charAt(0).toLowerCase()}${name.slice(1)}` : name, at, stay: 0, notes: [] };
    seen.add(id);
    stops.push(stop);
    return stop;
  };
  for (const { s, at } of steps) {
    const time = Date.parse(at);
    const inside = s.startsWith("pergunta_") || s in FIELD;
    const stop = inside ? (stops.at(-1) ?? open(s in FIELD ? "dados" : "detalhes", time)) : open(s, time);
    if (s in FIELD) fields.set(stop, (fields.get(stop) ?? new Set<string>()).add(FIELD[s]!));
    else if (inside) questions.set(stop, (questions.get(stop) ?? 0) + 1);
  }
  stops.forEach((stop, index) => {
    stop.stay = Math.max(0, (stops[index + 1]?.at ?? end) - stop.at);
    const asked = questions.get(stop);
    const filled = fields.get(stop);
    if (asked) stop.notes.push(asked === 1 ? "Respondeu 1 pergunta" : `Respondeu ${asked} perguntas`);
    if (filled) stop.notes.push(`Preencheu: ${[...filled].join(", ")}`);
  });
  return stops;
}

const BAR = 14;
const TOP = 48;
const NOTE = 22;
const FLOW = 84;
const FALL = 46;
const wide = (text: string, size = 7.9) => text.length * size;

export function VisitFlow({ steps, label, now, live }: { steps: VisitStep[]; label: (id: string) => string; now: number; live: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(0);
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => entry && setFull(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const width = Math.min(full, 620);
  // Parada: conta até o último sinal, porque depois disso ela pode ter saído.
  const end = live ? now : Date.parse(steps.at(-1)?.at ?? "") || now;
  const all = useMemo(() => stopsOf(steps, label, end), [steps, label, end]);
  const stops = all.slice(-MOST);
  const longest = Math.max(1, ...stops.map((stop) => stop.stay));
  const last = stops.at(-1);
  const done = last ? DONE.has(last.id) : false;

  let y = TOP;
  const placed = stops.map((stop) => {
    // Raiz quadrada: 10 minutos numa tela não somem com as de 5 segundos.
    const w = 16 + Math.sqrt(stop.stay / longest) * Math.max(20, width * 0.42);
    const x = Math.min(laneOf(stop.id) * width, width - w);
    const at = y;
    y += BAR + stop.notes.length * NOTE + FLOW;
    return { stop, x, w, y: at };
  });
  const tail = placed.at(-1);
  const height = tail ? tail.y + BAR + tail.stop.notes.length * NOTE + (live || done ? 12 : FALL + 10) : 0;
  const halo = { paintOrder: "stroke", stroke: "#ffffff", strokeWidth: 4, strokeLinejoin: "round" } as const;
  const fit = (x: number, text: string, size?: number) => Math.max(0, Math.min(x, width - wide(text, size)));

  return (
    <div ref={box} className="min-w-0">
      {all.length > MOST ? <p className="mb-3 text-[15px] font-bold text-stone">Mais {all.length - MOST} passos antes destes.</p> : null}
      {width > 0 ? (
        <svg width={width} height={height} role="list" aria-label="Caminho desta visita, da primeira tela à última" className="block overflow-visible">
          <defs>
            <linearGradient id="visita-saida" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={CHART.rose} stopOpacity="0.6" />
              <stop offset="1" stopColor={CHART.rose} stopOpacity="0" />
            </linearGradient>
          </defs>
          {placed.slice(1).map((to, index) => {
            const from = placed[index]!;
            const y0 = from.y + BAR;
            const mid = (y0 + to.y) / 2;
            return <path key={to.stop.key} d={`M${from.x},${y0} C${from.x},${mid} ${to.x},${mid} ${to.x},${to.y} L${to.x + to.w},${to.y} C${to.x + to.w},${mid} ${from.x + from.w},${mid} ${from.x + from.w},${y0} Z`} fill={colorOf(to.stop.id)} opacity="0.28" />;
          })}
          {tail && !live && !done ? <rect x={tail.x} y={tail.y + BAR} width={tail.w} height={FALL + tail.stop.notes.length * NOTE} fill="url(#visita-saida)" /> : null}
          {placed.map(({ stop, x, w, y: top }) => {
            const here = stop === last;
            const time = here && live ? `está aqui há ${stayText(stop.stay)}` : here && !done ? `parou aqui, depois de ${stayText(stop.stay)}` : here ? "terminou aqui" : stayText(stop.stay);
            return (
              <g key={stop.key} role="listitem" aria-label={[stop.label, time, ...stop.notes].join(". ")}>
                <text x={fit(x, stop.label, 8.6)} y={top - 25} fontSize="16" fontWeight="800" fill={CHART.ink} style={halo}>{stop.label}</text>
                <text x={fit(x, time)} y={top - 7} fontSize="14" fontWeight="700" fill={here && !live && !done ? "#a3222f" : CHART.soft} style={halo}>{time}</text>
                <rect x={x} y={top} width={w} height={BAR} rx="3" fill={colorOf(stop.id)} />
                {here && live ? (
                  <circle cx={x + w} cy={top + BAR / 2} r="9" fill={CHART.orange} stroke="#ffffff" strokeWidth="3" className="motion-safe:animate-pulse" />
                ) : null}
                {stop.notes.map((note, line) => <text key={note} x={fit(x, note)} y={top + BAR + 17 + line * NOTE} fontSize="14" fontWeight="700" fill={CHART.ink} style={halo}>{note}</text>)}
              </g>
            );
          })}
        </svg>
      ) : (
        <div className="h-80" />
      )}
    </div>
  );
}
