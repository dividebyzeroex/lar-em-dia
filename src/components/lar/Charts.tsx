// Gráficos do painel, feitos em SVG: linha, colunas, rosca, medidor, funil, meta e faixa de preço.
// Regras: um eixo só, texto sempre na cor do texto, valor ao tocar e tabela para quem prefere ler.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Cores fixas por assunto, conferidas para quem não distingue cores. A mesma coisa tem sempre a mesma cor. */
export const CHART = { teal: "#009085", orange: "#e0701a", violet: "#6a5acd", gold: "#c99700", rose: "#d6465a", rest: "#9fb0ad", grid: "#d5e6e2", ink: "#10302d", soft: "#4e6461" } as const;

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Largura real do gráfico: o texto não encolhe junto com o desenho. */
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** 0 → 1 uma vez, quando o gráfico aparece na tela. É a única animação do painel de números. */
export function useReveal(ms = 900): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(() => (reduced() ? 1 : 0));
  useEffect(() => {
    const node = ref.current;
    if (!node || reduced()) return setT(1);
    let frame = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const step = (now: number) => {
          const p = Math.min(1, (now - start) / ms);
          setT(1 - (1 - p) ** 3);
          if (p < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      },
      { threshold: 0.2 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [ms]);
  return [ref, t];
}

/** Topo do eixo num número redondo, com 2 a 4 divisões inteiras. */
function scaleOf(max: number): { top: number; ticks: number[] } {
  const raw = Math.max(1, max);
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [0.25, 0.5, 1, 2, 2.5, 5, 10].map((k) => k * power).find((s) => s >= 1 && Number.isInteger(s) && raw / s <= 4) ?? Math.ceil(raw / 4);
  const top = Math.ceil(raw / step) * step;
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}

export function ChartCard({ title, note, legend, table, className, children }: { title: string; note?: ReactNode; legend?: { color: string; label: string }[]; table?: { head: string[]; rows: (string | number)[][] }; className?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("card-lar flex min-w-0 flex-col p-5", className)}>
      <h3 id={id} className="font-display text-[20px] font-extrabold leading-tight">
        {title}
      </h3>
      {note ? <p className="mt-0.5 text-[15px] text-stone">{note}</p> : null}
      {legend ? (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5 text-[14px] font-bold text-stone">
              <span className="size-3 rounded-[4px]" style={{ background: item.color }} aria-hidden="true" /> {item.label}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 flex min-w-0 flex-1 flex-col justify-center">{children}</div>
      {table ? (
        <details className="mt-3 border-t border-mist pt-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-extrabold text-primary">Ver em tabela</summary>
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-left text-[15px]">
              <thead className="text-[13px] text-stone">
                <tr>
                  {table.head.map((cell) => (
                    <th key={cell} scope="col" className="py-1 pr-3 font-bold">
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, index) => (
                  <tr key={index} className="border-t border-mist">
                    {row.map((cell, at) => (
                      <td key={at} className={cn("py-1.5 pr-3 tabular-nums", at === 0 && "font-bold")}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </section>
  );
}

function Tip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 76), Math.max(76, width - 76));
  return (
    <div role="status" className="pointer-events-none absolute top-0 z-10 w-max max-w-[180px] -translate-x-1/2 rounded-xl bg-night px-3 py-2 text-[14px] font-bold leading-snug text-white shadow-float" style={{ left }}>
      {children}
    </div>
  );
}

export interface Series {
  label: string;
  color: string;
  values: number[];
}

/** Setas do teclado, toque e mouse escolhem o ponto. */
function usePick(count: number) {
  const [at, setAt] = useState<number | null>(null);
  return {
    at: at !== null && at < count ? at : null,
    setAt,
    keys: (event: React.KeyboardEvent) => {
      const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (event.key === "Escape") return setAt(null);
      if (!move) return;
      event.preventDefault();
      setAt((now) => Math.min(count - 1, Math.max(0, (now ?? (move > 0 ? -1 : count)) + move)));
    },
  };
}

/** Rótulos do eixo de baixo sem encavalar: sempre o primeiro e o último. */
function shownLabels(count: number, slot: number, size = 44): Set<number> {
  const every = Math.max(1, Math.ceil(size / Math.max(1, slot)));
  const set = new Set<number>();
  for (let i = count - 1; i >= 0; i -= every) set.add(i);
  return set;
}

export function LineChart({ labels, series, height = 190, dark = false, name }: { labels: string[]; series: Series; height?: number; dark?: boolean; name: string }) {
  const [box, width] = useWidth();
  const [reveal, t] = useReveal(1100);
  const pick = usePick(labels.length);
  const clip = useId();
  const { top, ticks } = scaleOf(Math.max(...series.values));
  const pad = { l: 34, r: 14, t: 14, b: 26 };
  const w = Math.max(0, width - pad.l - pad.r);
  const h = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (labels.length > 1 ? (i / (labels.length - 1)) * w : w / 2);
  const y = (value: number) => pad.t + h - (value / top) * h;
  const path = series.values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(value).toFixed(1)}`).join("");
  const last = labels.length - 1;
  const show = shownLabels(labels.length, w / Math.max(1, last), 60);
  const text = dark ? "#b9d3cf" : CHART.soft;
  const surface = dark ? CHART.ink : "#ffffff";
  const pickAt = (event: React.PointerEvent) => {
    const rect = event.currentTarget.getBoundingClientRect();
    pick.setAt(Math.min(last, Math.max(0, Math.round(((event.clientX - rect.left - pad.l) / Math.max(1, w)) * last))));
  };
  return (
    <div ref={reveal}>
      <div ref={box} className="relative" style={{ height }}>
        {width > 0 ? (
          <svg width={width} height={height} role="img" aria-label={name} tabIndex={0} onKeyDown={pick.keys} onBlur={() => pick.setAt(null)} onPointerMove={pickAt} onPointerDown={pickAt} onPointerLeave={(event) => event.pointerType === "mouse" && pick.setAt(null)} className="touch-pan-y rounded-lg focus-visible:outline-3 focus-visible:outline-sol">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={pad.l} x2={width - pad.r} y1={y(tick)} y2={y(tick)} stroke={dark ? "#2a4b47" : CHART.grid} />
                <text x={pad.l - 8} y={y(tick) + 4} textAnchor="end" fontSize="12" fontWeight="700" fill={text}>
                  {tick}
                </text>
              </g>
            ))}
            <clipPath id={clip}>
              <rect x="0" y="0" width={pad.l + w * t + 1} height={height} />
            </clipPath>
            <g clipPath={`url(#${clip})`}>
              <path d={`${path}L${x(last)},${y(0)}L${x(0)},${y(0)}Z`} fill={series.color} opacity={dark ? 0.16 : 0.1} />
              <path d={path} fill="none" stroke={series.color} strokeWidth={dark ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" />
            </g>
            {pick.at !== null ? <line x1={x(pick.at)} x2={x(pick.at)} y1={pad.t} y2={pad.t + h} stroke={text} /> : null}
            {t >= 1 ? <circle cx={x(pick.at ?? last)} cy={y(series.values[pick.at ?? last]!)} r="6" fill={series.color} stroke={surface} strokeWidth="2" /> : null}
            {labels.map((label, i) =>
              show.has(i) ? (
                <text key={i} x={x(i)} y={height - 6} textAnchor={i === last ? "end" : i === 0 ? "start" : "middle"} fontSize="12" fontWeight="700" fill={text}>
                  {label}
                </text>
              ) : null,
            )}
          </svg>
        ) : null}
        {pick.at !== null ? (
          <Tip x={x(pick.at)} width={width}>
            {labels[pick.at]}: {series.values[pick.at]} {series.label}
          </Tip>
        ) : null}
      </div>
    </div>
  );
}

/** Colunas lado a lado. Com uma série só, o valor vai em cima de cada coluna. */
export function ColumnChart({ labels, series, height = 200, name, extra }: { labels: string[]; series: Series[]; height?: number; name: string; extra?: (index: number) => string }) {
  const [box, width] = useWidth();
  const [reveal, t] = useReveal();
  const pick = usePick(labels.length);
  const { top, ticks } = scaleOf(Math.max(...series.flatMap((item) => item.values)));
  const single = series.length === 1;
  const pad = { l: single ? 4 : 30, r: 4, t: 22, b: 26 };
  const w = Math.max(0, width - pad.l - pad.r);
  const h = height - pad.t - pad.b;
  const slot = w / Math.max(1, labels.length);
  const bar = Math.max(2, Math.min(24, (slot * 0.72 - 2 * (series.length - 1)) / series.length));
  const group = bar * series.length + 2 * (series.length - 1);
  const show = shownLabels(labels.length, slot);
  const column = (left: number, size: number) => {
    const r = Math.min(4, bar / 2, size);
    const base = pad.t + h;
    return `M${left},${base}V${base - size + r}Q${left},${base - size} ${left + r},${base - size}H${left + bar - r}Q${left + bar},${base - size} ${left + bar},${base - size + r}V${base}Z`;
  };
  return (
    <div ref={reveal}>
      <div ref={box} className="relative" style={{ height }} onPointerLeave={(event) => event.pointerType === "mouse" && pick.setAt(null)}>
        {width > 0 ? (
          <svg width={width} height={height} role="img" aria-label={name} tabIndex={0} onKeyDown={pick.keys} onBlur={() => pick.setAt(null)} className="rounded-lg focus-visible:outline-3 focus-visible:outline-sol">
            {(single ? [0] : ticks).map((tick) => (
              <g key={tick}>
                <line x1={pad.l} x2={width - pad.r} y1={pad.t + h - (tick / top) * h} y2={pad.t + h - (tick / top) * h} stroke={CHART.grid} />
                {single ? null : (
                  <text x={pad.l - 8} y={pad.t + h - (tick / top) * h + 4} textAnchor="end" fontSize="12" fontWeight="700" fill={CHART.soft}>
                    {tick}
                  </text>
                )}
              </g>
            ))}
            {labels.map((label, i) => {
              const left = pad.l + slot * i + (slot - group) / 2;
              return (
                <g key={i} opacity={pick.at === null || pick.at === i ? 1 : 0.45}>
                  {series.map((item, k) => {
                    const size = (item.values[i]! / top) * h * t;
                    return size > 0 ? <path key={item.label} d={column(left + k * (bar + 2), size)} fill={item.color} /> : null;
                  })}
                  {single && slot >= 22 ? (
                    <text x={left + bar / 2} y={pad.t + h - (series[0]!.values[i]! / top) * h * t - 7} textAnchor="middle" fontSize="14" fontWeight="800" fill={CHART.ink}>
                      {series[0]!.values[i]}
                    </text>
                  ) : null}
                  {show.has(i) ? (
                    <text x={pad.l + slot * (i + 0.5)} y={height - 6} textAnchor="middle" fontSize="12" fontWeight="700" fill={CHART.soft}>
                      {label}
                    </text>
                  ) : null}
                  <rect x={pad.l + slot * i} y="0" width={slot} height={height} fill="transparent" onPointerEnter={() => pick.setAt(i)} onPointerDown={() => pick.setAt(i)} />
                </g>
              );
            })}
          </svg>
        ) : null}
        {pick.at !== null && !(single && !extra) ? (
          <Tip x={pad.l + slot * (pick.at + 0.5)} width={width}>
            <span className="block">{labels[pick.at]}</span>
            {series.map((item) => (
              <span key={item.label} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-[3px]" style={{ background: item.color }} aria-hidden="true" /> {item.values[pick.at!]} {item.label}
              </span>
            ))}
            {extra ? <span className="block">{extra(pick.at)}</span> : null}
          </Tip>
        ) : null}
      </div>
    </div>
  );
}

const polar = (cx: number, cy: number, r: number, turn: number): [number, number] => [cx + r * Math.sin(turn * 2 * Math.PI), cy - r * Math.cos(turn * 2 * Math.PI)];

function ring(cx: number, cy: number, outer: number, inner: number, from: number, to: number): string {
  const end = Math.min(to, from + 0.9999);
  const large = end - from > 0.5 ? 1 : 0;
  const [a, b] = polar(cx, cy, outer, from);
  const [c, d] = polar(cx, cy, outer, end);
  const [e, f] = polar(cx, cy, inner, end);
  const [g, i] = polar(cx, cy, inner, from);
  return `M${a},${b}A${outer},${outer} 0 ${large} 1 ${c},${d}L${e},${f}A${inner},${inner} 0 ${large} 0 ${g},${i}Z`;
}

/** Medidor em meia-lua, com a marca da meta. `value` e `goal` de 0 a 100. */
export function Gauge({ label, value, goal, note }: { label: string; value: number | null; goal: number; note: string }) {
  const [reveal, t] = useReveal(1200);
  const now = (value ?? 0) * t;
  const reached = value !== null && value >= goal;
  // Meia volta: 0% à esquerda, 100% à direita.
  const turn = (percent: number) => -0.25 + (Math.min(100, percent) / 100) * 0.5;
  const color = reached ? "#187a43" : CHART.teal;
  const [px, py] = polar(100, 100, 77, turn(now));
  const [gx1, gy1] = polar(100, 100, 89, turn(goal));
  const [gx2, gy2] = polar(100, 100, 102, turn(goal));
  return (
    <div ref={reveal} className="flex min-w-0 items-center gap-4 sm:flex-col sm:gap-1 sm:text-center">
      <svg viewBox="-4 -5 208 113" className="w-[128px] shrink-0 sm:w-full sm:max-w-[230px]" role="img" aria-label={`${label}: ${value === null ? "sem dados" : `${value}%`}. Meta de ${goal}%.`}>
        <path d={ring(100, 100, 86, 68, -0.25, 0.25)} fill={CHART.grid} />
        {now > 0 ? <path d={ring(100, 100, 86, 68, -0.25, turn(now))} fill={color} /> : null}
        <line x1={gx1} y1={gy1} x2={gx2} y2={gy2} stroke={CHART.ink} strokeWidth="3" strokeLinecap="round" />
        {value !== null ? <circle cx={px} cy={py} r="11" fill={color} stroke="#ffffff" strokeWidth="4" /> : null}
        <text x="100" y="98" textAnchor="middle" fontSize="38" fontWeight="800" fill={CHART.ink} className="font-display">
          {value === null ? "–" : `${Math.round(now)}%`}
        </text>
      </svg>
      <div className="min-w-0">
        <p className="text-[16px] font-extrabold leading-snug">{label}</p>
        <p className="text-[14px] text-stone">{note}</p>
        <p className={cn("mt-1 text-[14px] font-extrabold", reached ? "text-success-deep" : "text-stone")}>{reached ? `Meta de ${goal}% batida` : `Meta: ${goal}%`}</p>
      </div>
    </div>
  );
}

export interface Slice {
  label: string;
  value: number;
  color: string;
}

/** Rosca com a lista ao lado. Tocar numa parte ou no nome destaca as duas. */
export function Donut({ slices, unit, name }: { slices: Slice[]; unit: string; name: string }) {
  const [reveal, t] = useReveal(1000);
  const [at, setAt] = useState<number | null>(null);
  const shown = slices.filter((slice) => slice.value > 0);
  const total = shown.reduce((sum, slice) => sum + slice.value, 0);
  const focus = at !== null ? shown[at] : undefined;
  let from = 0;
  return (
    <div ref={reveal} className="flex flex-wrap items-center justify-center gap-x-6 gap-y-4" onPointerLeave={(event) => event.pointerType === "mouse" && setAt(null)}>
      <svg viewBox="0 0 200 200" className="w-[190px] shrink-0" role="img" aria-label={name}>
        {total === 0 ? <path d={ring(100, 100, 94, 64, 0, 1)} fill={CHART.grid} /> : null}
        {shown.map((slice, i) => {
          const start = from;
          from += slice.value / total;
          return (
            <path
              key={slice.label}
              d={ring(100, 100, at === i ? 98 : 94, 64, start * t, from * t)}
              fill={slice.color}
              stroke="#ffffff"
              strokeWidth={shown.length > 1 ? 2 : 0}
              opacity={at === null || at === i ? 1 : 0.4}
              onPointerEnter={() => setAt(i)}
              onPointerDown={() => setAt(i)}
            />
          );
        })}
        <text x="100" y="102" textAnchor="middle" fontSize="42" fontWeight="800" fill={CHART.ink} className="font-display">
          {focus ? focus.value : Math.round(total * t)}
        </text>
        <text x="100" y="124" textAnchor="middle" fontSize="14" fontWeight="700" fill={CHART.soft}>
          {focus ? `${Math.round((focus.value / total) * 100)}% do total` : unit}
        </text>
      </svg>
      <ul className="flex min-w-[190px] flex-1 flex-col">
        {shown.map((slice, i) => (
          <li key={slice.label} className="border-t border-mist first:border-0">
            <button type="button" onFocus={() => setAt(i)} onBlur={() => setAt(null)} onPointerEnter={() => setAt(i)} onClick={() => setAt(i)} className="flex min-h-11 w-full items-center gap-2 text-left text-[15px]">
              <span className="size-3.5 shrink-0 rounded-[4px]" style={{ background: slice.color }} aria-hidden="true" />
              <span className="min-w-0 flex-1 font-bold leading-snug">{slice.label}</span>
              <span className="font-display text-[18px] font-extrabold tabular-nums">{slice.value}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Funil: cada etapa em barra centralizada, com quanto passou da anterior. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const [reveal, t] = useReveal();
  const max = Math.max(1, steps[0]?.value ?? 0);
  const shades = ["#0a5f5a", "#0b7f78", "#2ba394", "#62bdb0"];
  return (
    <div ref={reveal}>
      <ol className="flex flex-col gap-3">
        {steps.map((step, i) => {
          const before = i > 0 ? steps[i - 1]!.value : 0;
          return (
            <li key={step.label}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[16px] font-extrabold">{step.label}</span>
                <span className="shrink-0 text-[14px] text-stone">
                  {i > 0 && before > 0 && step.value > 0 ? <span className="whitespace-nowrap">{Math.round((step.value / before) * 100)}% seguiram</span> : null}
                  <span className="ml-1 font-display text-[20px] font-extrabold text-foreground">{step.value}</span>
                </span>
              </div>
              <div className="mt-1 flex h-5 justify-center rounded-md bg-foam" aria-hidden="true">
                <span className="block h-full rounded-md" style={{ width: `${(step.value / max) * 100 * t}%`, background: shades[i % shades.length] }} />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Quanto falta para a meta de cada cidade. */
export function GoalBars({ rows }: { rows: { label: string; note: string; value: number; goal: number }[] }) {
  const [reveal, t] = useReveal();
  return (
    <div ref={reveal}>
      <ul className="flex flex-col gap-4">
        {rows.map((row) => {
          const reached = row.value >= row.goal;
          return (
            <li key={row.label}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-[16px] font-extrabold leading-snug">
                  {row.label} <span className="block text-[14px] font-normal text-stone">{row.note}</span>
                </span>
                <span className="shrink-0 text-[15px] font-bold text-stone">
                  <span className="font-display text-[22px] font-extrabold text-foreground">{row.value}</span> de {row.goal}
                </span>
              </div>
              <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-mist" aria-hidden="true">
                <span className={cn("block h-full rounded-full", reached ? "bg-success" : "bg-primary")} style={{ width: `${Math.min(1, row.value / Math.max(1, row.goal)) * 100 * t}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Do menor ao maior preço, com a média e o preço mínimo de hoje. */
export function RangeBars({ rows, money }: { rows: { label: string; count: number; low: number; avg: number; high: number; floor: number }[]; money: (value: number) => string }) {
  const [reveal, t] = useReveal();
  const top = scaleOf(Math.max(...rows.map((row) => Math.max(row.high, row.floor)))).top;
  const at = (value: number) => `${(value / top) * 100}%`;
  return (
    <div ref={reveal}>
      <ul className="flex flex-col gap-5">
        {rows.map((row) => (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[16px] font-extrabold leading-snug">
                {row.label}
                <span className="ml-1.5 text-[14px] font-normal text-stone">{row.count === 1 ? "1 proposta" : `${row.count} propostas`}</span>
              </span>
              <span className="shrink-0 text-[14px] text-stone">
                média <span className="font-display text-[20px] font-extrabold text-foreground">{money(row.avg)}</span>
              </span>
            </div>
            <div className="relative mt-2 h-4" aria-hidden="true">
              <span className="absolute inset-x-0 top-1/2 h-px bg-mist" />
              <span className="absolute top-1 h-2 rounded-full bg-primary/35" style={{ left: at(row.low), width: `${(((row.high - row.low) / top) * 100 * t).toFixed(2)}%` }} />
              <span className="absolute top-0 h-4 w-0 border-l-2 border-dashed border-stone" style={{ left: at(row.floor) }} />
              <span className="absolute top-0 size-4 -translate-x-1/2 rounded-full border-2 border-card bg-primary" style={{ left: at(row.low + (row.avg - row.low) * t) }} />
            </div>
            <p className="mt-1 text-[14px] text-stone">
              {row.low === row.high ? money(row.low) : `de ${money(row.low)} a ${money(row.high)}`} · mínimo hoje {money(row.floor)}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
