// Painel: o caminho de uma visita só, em faixas, de cima para baixo. A largura é o tempo que a pessoa passou em cada tela.
// O pedido corre à esquerda, a express à direita e as páginas de entrada no meio, para ver as idas e voltas.
import { useEffect, useMemo, useRef, useState } from "react";
import { CHART } from "@/components/lar/Charts";
import { isGesture, readGestures, stayText, type Note, type VisitStep } from "@/lib/gestures";

interface Stop {
  key: number;
  id: string;
  label: string;
  at: number;
  /** Quanto tempo ficou nesta tela, em milissegundos. */
  stay: number;
  notes: Note[];
  /** Gestos que não couberam. */
  hidden: number;
  /** Em que ponto do tempo desta tela houve cada gesto, de 0 a 1. */
  marks: number[];
  /** Saiu da página e ainda não voltou. */
  gone: boolean;
}

const ORDER = new Set(["tipo", "detalhes", "quando", "dados", "enviado", "livres_escolheu", "livres_todas", "pedido_aberto"]);
const DONE = new Set(["express_reservou", "enviado", "express_fechou", "pedido_aberto"]);
const MOST = 25;
const LINES = 12;

const laneOf = (id: string) => (ORDER.has(id) ? 0 : id.startsWith("express_") ? 0.52 : 0.24);
const colorOf = (id: string) => (DONE.has(id) ? "#187a43" : ORDER.has(id) ? CHART.teal : id.startsWith("express_") ? CHART.violet : CHART.rest);

/** Telas viram paradas; os gestos ficam anotados na tela onde aconteceram. */
function stopsOf(steps: VisitStep[], label: (id: string) => string, end: number, live: boolean): Stop[] {
  const groups: { id: string; at: number; items: { s: string; at: number }[] }[] = [];
  for (const { s, at } of steps) {
    const time = Date.parse(at);
    const current = groups.at(-1);
    if (!isGesture(s)) {
      if (current?.id !== s) groups.push({ id: s, at: time, items: [] });
    } else if (current) current.items.push({ s, at: time });
    else groups.push({ id: s.startsWith("pergunta_") ? "detalhes" : "dados", at: time, items: [{ s, at: time }] });
  }
  const seen = new Set<string>();
  return groups.map(({ id, at, items }, index) => {
    const last = index === groups.length - 1;
    const until = Math.max(at, groups[index + 1]?.at ?? end);
    const { notes, away, gone } = readGestures(items, at, until, last && live);
    const name = label(id);
    const back = seen.has(id);
    seen.add(id);
    const left = gone && last ? (items.filter((item) => item.s === "m:saiu_aba").at(-1)?.at ?? until) : until;
    const span = Math.max(1, until - at);
    return {
      key: index,
      id,
      label: back ? `Voltou: ${name.charAt(0).toLowerCase()}${name.slice(1)}` : name,
      at,
      stay: Math.max(0, left - at - (gone && last ? 0 : away)),
      notes: notes.slice(-LINES),
      hidden: Math.max(0, notes.length - LINES),
      marks: items.map((item) => Math.min(1, Math.max(0, (item.at - at) / span))),
      gone: gone && last,
    };
  });
}

const clock = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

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
  const all = useMemo(() => stopsOf(steps, label, end, live), [steps, label, end, live]);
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
    const tall = (stop.notes.length + (stop.hidden ? 1 : 0)) * NOTE;
    y += BAR + tall + FLOW;
    return { stop, x, w, y: at, tall };
  });
  const tail = placed.at(-1);
  const height = tail ? tail.y + BAR + tail.tall + (live || done ? 12 : FALL + 10) : 0;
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
          {tail && !live && !done ? <rect x={tail.x} y={tail.y + BAR} width={tail.w} height={FALL + tail.tall} fill="url(#visita-saida)" /> : null}
          {placed.map(({ stop, x, w, y: top }) => {
            const here = stop === last;
            const written = stop.notes.map((note) => (note.after < 0 ? note.text : `${clock(note.after)}  ${note.text}`));
            // Todas começam no mesmo ponto, onde cabe a mais comprida.
            const edge = Math.min(x, ...written.map((text) => fit(x, text, 7.7)));
            const time = here && live && stop.gone ? `saiu da página, ficou ${stayText(stop.stay)}` : here && live ? `está aqui há ${stayText(stop.stay)}` : here && !done ? `parou aqui, depois de ${stayText(stop.stay)}` : here ? "terminou aqui" : stayText(stop.stay);
            return (
              <g key={stop.key} role="listitem" aria-label={[stop.label, time, ...stop.notes.map((note) => note.text)].join(". ")}>
                <text x={fit(x, stop.label, 8.6)} y={top - 25} fontSize="16" fontWeight="800" fill={CHART.ink} style={halo}>{stop.label}</text>
                <text x={fit(x, time)} y={top - 7} fontSize="14" fontWeight="700" fill={here && !live && !done ? "#a3222f" : CHART.soft} style={halo}>{time}</text>
                <rect x={x} y={top} width={w} height={BAR} rx="3" fill={colorOf(stop.id)} />
                {w > 24 ? stop.marks.map((mark, index) => <rect key={index} x={x + 3 + mark * (w - 8)} y={top + 3} width="2" height={BAR - 6} rx="1" fill="#ffffff" opacity="0.85" />) : null}
                {here && live && !stop.gone ? (
                  <circle cx={x + w} cy={top + BAR / 2} r="9" fill={CHART.orange} stroke="#ffffff" strokeWidth="3" className="motion-safe:animate-pulse" />
                ) : null}
                {stop.hidden ? <text x={edge} y={top + BAR + 17} fontSize="14" fontWeight="700" fill={CHART.soft} style={halo}>Mais {stop.hidden} gestos antes</text> : null}
                {stop.notes.map((note, line) => {
                  return (
                    <text key={line} x={edge} y={top + BAR + 17 + (line + (stop.hidden ? 1 : 0)) * NOTE} fontSize="14" fontWeight="700" fill={note.tone === "erro" ? "#a3222f" : note.tone === "parada" ? CHART.soft : CHART.ink} style={halo}>
                      {written[line]}
                    </text>
                  );
                })}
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
