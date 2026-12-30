// Painel: a jornada da cliente em um diagrama de Sankey, de cima para baixo. A largura de cada faixa é
// o número de visitas. O que sai para baixo e some, em vermelho, é onde o caminho morre.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CHART } from "@/components/lar/Charts";
import { adminCall, dateBR } from "@/lib/admin";
import { useAdminLive } from "@/lib/adminLive";
import { cn } from "@/lib/utils";

interface Journey {
  since: string;
  exact_from: string;
  paths: { path: string; n: number }[];
  before: Record<string, number>;
  requests: { sent: number; priced: number; chosen: number; done: number; coming: number; open_unpriced: number; open_priced: number };
  express_jobs: { closed: number; done: number; coming: number };
  express: { on: boolean; searches: number; accepted: number; closed: number; home: number; /** Buscas em que alguém aceitou e que ainda esperam a cliente. */ open_offers: number; /** Buscas ainda procurando, sem aceite. */ open_called: number; /** Quantas propostas chegaram. */ offers: number; days: { day: string; opened: number; called: number }[] };
}

type Kind = "origem" | "porta" | "pedido" | "express" | "area" | "fim";
interface NodeDef {
  label: string;
  row: number;
  /** Onde a faixa começa, da esquerda (0) para a direita (1). */
  lane: number;
  kind: Kind;
  /** Como se chama quem parou aqui. */
  lost?: string;
}

const NODES: Record<string, NodeDef> = {
  google: { label: "Google", row: 0, lane: 0, kind: "origem" },
  redes: { label: "Redes", row: 0, lane: 0, kind: "origem" },
  whatsapp: { label: "Whats", row: 0, lane: 0, kind: "origem" },
  muse: { label: "Muse", row: 0, lane: 0, kind: "origem" },
  outro: { label: "Outros", row: 0, lane: 0, kind: "origem" },
  direto: { label: "Direto", row: 0, lane: 0, kind: "origem" },
  antes: { label: "Antes", row: 0, lane: 0, kind: "origem" },
  inicial: { label: "Página inicial", row: 1, lane: 0, kind: "porta" },
  pagina: { label: "Bairro ou perfil", row: 1, lane: 0.6, kind: "porta" },
  express_abriu: { label: "Abriu a express", row: 2, lane: 0.42, kind: "express" },
  diarista: { label: "Diaristas", row: 2, lane: 0.72, kind: "area" },
  areas: { label: "Outras", row: 2, lane: 0.88, kind: "area" },
  tipo: { label: "Começou o pedido", row: 3, lane: 0, kind: "pedido" },
  express_contato: { label: "Chegou ao contato", row: 3, lane: 0.52, kind: "express" },
  detalhes: { label: "Montou a casa", row: 4, lane: 0, kind: "pedido" },
  express_chamou: { label: "Chamou diaristas", row: 4, lane: 0.55, kind: "express" },
  quando: { label: "Chegou ao dia", row: 5, lane: 0, kind: "pedido" },
  express_aceitou: { label: "Recebeu proposta", row: 5, lane: 0.55, kind: "express", lost: "sem fechar" },
  dados: { label: "Chegou aos dados", row: 6, lane: 0, kind: "pedido" },
  enviado: { label: "Enviou o pedido", row: 7, lane: 0, kind: "pedido" },
  express_fechou: { label: "Fechou na express", row: 7, lane: 0.5, kind: "express" },
  equipe: { label: "Fora do site", row: 6, lane: 0.6, kind: "origem" },
  preco: { label: "Recebeu preço", row: 8, lane: 0, kind: "pedido", lost: "sem preço" },
  marcada: { label: "Faxina marcada", row: 9, lane: 0, kind: "fim" },
  feita: { label: "Faxina feita", row: 10, lane: 0, kind: "fim" },
};
const ORDER = Object.keys(NODES);
const COLOR: Record<Kind, string> = { origem: CHART.rest, porta: CHART.teal, pedido: CHART.teal, express: CHART.violet, area: CHART.rest, fim: "#187a43" };
const PEDIDO = ["tipo", "detalhes", "quando", "dados", "enviado"];
const EXPRESS = ["express_abriu", "express_contato", "express_chamou", "express_aceitou", "express_fechou"];

interface Edge {
  from: string;
  to: string;
  n: number;
}
interface Flow {
  edges: Edge[];
  /** Total que passou por cada ponto. */
  value: Record<string, number>;
  /** Quem não seguiu para nenhum outro ponto. */
  lost: Record<string, number>;
  /** Ainda em andamento: não é perda. */
  waiting: Record<string, number>;
  /** Visitas que foram direto para a área de diarista, a conta ou a de empresas: não são clientes procurando faxina. */
  aside: number;
}

/** Um caminho por visita, sem idas e voltas: porta de entrada, express (se abriu) e pedido (se foi por ele). */
export function tidyPath(raw: string): string[] {
  const [first = "direto", ...steps] = raw.split(">");
  const origin = first === "link" ? "outro" : first;
  const door = steps.find((step) => step === "inicial" || step === "pagina");
  const express = EXPRESS.filter((step) => steps.includes(step)).at(-1);
  const order = PEDIDO.filter((step) => steps.includes(step)).at(-1);
  const orderFirst = steps.findIndex((step) => PEDIDO.includes(step));
  const expressFirst = steps.findIndex((step) => EXPRESS.includes(step));
  const out = [origin, ...(door ? [door] : [])];
  // Quem foi do pedido para a express aparece na express; quem foi da express para o pedido aparece nos dois.
  // As visitas vão só até chamar: quem aceitou e quem fechou vêm das buscas de verdade, mesmo com a tela fechada.
  if (express) out.push(...EXPRESS.slice(0, Math.min(EXPRESS.indexOf(express), 2) + 1).filter((step) => step !== "express_contato" || steps.includes(step)));
  if (order && (!express || (orderFirst > expressFirst && express !== "express_fechou"))) {
    if (express) out.splice(out.indexOf("express_abriu") + 1);
    out.push(...PEDIDO.slice(0, PEDIDO.indexOf(order) + 1));
  }
  if (!express && !order && steps.includes("area_diarista")) out.push("diarista");
  else if (!express && !order && steps.some((step) => step.startsWith("area_"))) out.push("areas");
  return out;
}

export function buildFlow(data: Journey): Flow {
  const sums = new Map<string, number>();
  const add = (from: string, to: string, n: number) => n > 0 && sums.set(`${from}>${to}`, (sums.get(`${from}>${to}`) ?? 0) + n);
  const value: Record<string, number> = {};
  // Cada caminho guardado conta quem CHEGOU até ali; o fim da visita é o total menos quem continuou.
  const reached = new Map(data.paths.map((item) => [item.path, item.n]));
  const ended = new Map(reached);
  let aside = 0;
  for (const [path, n] of reached) {
    const parent = path.slice(0, path.lastIndexOf(">"));
    if (ended.has(parent)) ended.set(parent, ended.get(parent)! - n);
  }
  for (const [path, n] of ended) {
    if (n <= 0) continue;
    const steps = tidyPath(path);
    // Nem passou por uma página de cliente: aparece no gráfico, mas não entra na conta de clientes.
    if (steps[1] === "diarista" || steps[1] === "areas") aside += n;
    value[steps[0]!] = (value[steps[0]!] ?? 0) + n;
    steps.slice(1).forEach((step, index) => add(steps[index]!, step, n));
  }
  // Antes de 30/12 só havia o total de cada tela: vale a ordem normal das telas.
  const old = (chain: string[]) => {
    const totals = chain.map((step) => data.before[step] ?? 0);
    for (let i = totals.length - 2; i >= 0; i -= 1) totals[i] = Math.max(totals[i]!, totals[i + 1]!);
    return totals;
  };
  const oldOrder = old(PEDIDO);
  // A tela de contato entrou no meio do dia 29/12: naquele dia ela não serve de medida.
  const calls = ["express_abriu", "express_chamou"];
  const oldExpress = old(calls);
  const home = Math.max(data.before.inicial ?? 0, oldOrder[0]!);
  if (home + oldExpress[0]! > 0) {
    value.antes = home + oldExpress[0]!;
    add("antes", "inicial", home);
    PEDIDO.forEach((step, i) => add(i ? PEDIDO[i - 1]! : "inicial", step, oldOrder[i]!));
    // Em 29/12 quase todas chegaram à express direto das redes, sem passar pela página inicial.
    calls.forEach((step, i) => add(i ? calls[i - 1]! : "antes", step, oldExpress[i]!));
  }
  const incoming = (id: string) => [...sums].filter(([key]) => key.endsWith(`>${id}`)).reduce((sum, [, n]) => sum + n, 0);
  // Do pedido em diante, os números vêm dos pedidos de verdade.
  const { requests, express, express_jobs: jobs } = data;
  const visits = incoming("enviado");
  const outside = Math.max(0, requests.sent - visits);
  if (outside > 0) {
    value.equipe = outside;
    add("equipe", "enviado", outside);
  }
  add("enviado", "preco", requests.priced);
  add("preco", "marcada", requests.chosen);
  // Da busca em diante, a express também vem do banco. Nunca mais do que as visitas que chamaram.
  const called = incoming("express_chamou");
  const accepted = Math.min(called, express.accepted);
  const closed = Math.min(accepted, Math.max(jobs.closed, 0));
  add("express_chamou", "express_aceitou", accepted);
  add("express_aceitou", "express_fechou", closed);
  add("express_fechou", "marcada", closed);
  add("marcada", "feita", requests.done + Math.min(jobs.done, closed));

  const edges = [...sums].map(([key, n]): Edge => {
    const [from = "", to = ""] = key.split(">");
    return { from, to, n };
  });
  const lost: Record<string, number> = {};
  const waiting: Record<string, number> = { express_chamou: express.open_called, express_aceitou: express.open_offers, enviado: requests.open_unpriced, preco: requests.open_priced, marcada: requests.coming + Math.min(jobs.coming, closed) };
  for (const id of ORDER) {
    const into = edges.filter((edge) => edge.to === id).reduce((sum, edge) => sum + edge.n, 0);
    if (into > 0) value[id] = into;
    const out = edges.filter((edge) => edge.from === id).reduce((sum, edge) => sum + edge.n, 0);
    if (!value[id] || id === "feita" || id === "areas" || id === "diarista") continue;
    const rest = Math.max(0, value[id]! - out);
    waiting[id] = Math.min(rest, waiting[id] ?? 0);
    lost[id] = rest - waiting[id]!;
  }
  return { edges, value, lost, waiting, aside };
}

const BAR = 14;
const ROW = 122;
const TOP = 62;
const GAP = 12;
const FALL = 44;
const wide = (label: string) => label.length * 7.6 + 4;

interface Placed {
  id: string;
  x: number;
  y: number;
  w: number;
  /** Onde começa o nome. */
  text: number;
}

function layout(flow: Flow, width: number) {
  const ids = ORDER.filter((id) => (flow.value[id] ?? 0) > 0);
  const rows = [...new Set(ids.map((id) => NODES[id]!.row))].sort((a, b) => a - b);
  // A mesma escala para tudo. Diminui até cada linha caber com os nomes.
  const biggest = Math.max(1, ...rows.map((row) => ids.filter((id) => NODES[id]!.row === row).reduce((sum, id) => sum + flow.value[id]!, 0)));
  let scale = width / biggest;
  const size = (id: string, by: number) => Math.max(3, flow.value[id]! * by);
  const fits = (by: number) => rows.every((row) => {
    const list = ids.filter((id) => NODES[id]!.row === row);
    if (row === 0) return list.reduce((sum, id) => sum + size(id, by) + 3, -3) <= width;
    return list.length < 2 || list.reduce((sum, id) => sum + Math.max(size(id, by), wide(NODES[id]!.label)) + GAP, -GAP) <= width;
  });
  const least = scale * 0.35;
  while (scale > least && !fits(scale)) scale *= 0.97;
  const place = new Map<string, Placed>();
  rows.forEach((row, index) => {
    const list = ids.filter((id) => NODES[id]!.row === row);
    if (row === 0) {
      // Origens lado a lado; os nomes se afastam sozinhos e um fio liga cada um à sua faixa.
      let at = 0;
      const free: number[] = [];
      let used = 0;
      list.forEach((id, i) => {
        free[i] = Math.max(at, used);
        used = free[i]! + wide(NODES[id]!.label) + 8;
        place.set(id, { id, x: at, y: TOP, w: size(id, scale), text: 0 });
        at += size(id, scale) + 3;
      });
      let edge = width;
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const text = Math.max(0, Math.min(free[i]!, edge - wide(NODES[list[i]!]!.label)));
        place.get(list[i]!)!.text = text;
        edge = text - 8;
      }
      return;
    }
    const spans = list.map((id) => Math.max(size(id, scale), wide(NODES[id]!.label)));
    let next = 0;
    const xs = list.map((id, i) => {
      const x = Math.max(NODES[id]!.lane * width, next);
      next = x + spans[i]! + GAP;
      return x;
    });
    // Passou da borda: puxa para a esquerda, sem encostar no vizinho.
    let limit = width;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      xs[i] = Math.max(0, Math.min(xs[i]!, limit - spans[i]!));
      limit = xs[i]! - GAP;
    }
    list.forEach((id, i) => place.set(id, { id, x: xs[i]!, y: TOP + index * ROW, w: size(id, scale), text: xs[i]! }));
  });
  const outAt = new Map<string, number>();
  const inAt = new Map<string, number>();
  const thick = (n: number) => Math.max(2, n * scale);
  const ribbons = [...flow.edges]
    .filter((edge) => place.has(edge.from) && place.has(edge.to))
    .sort((a, b) => place.get(a.to)!.x - place.get(b.to)!.x || place.get(a.from)!.x - place.get(b.from)!.x)
    .map((edge) => {
      const from = place.get(edge.from)!;
      const w = Math.min(thick(edge.n), from.w);
      const x0 = from.x + (outAt.get(edge.from) ?? 0);
      outAt.set(edge.from, (outAt.get(edge.from) ?? 0) + w);
      return { edge, w, x0, x1: 0 };
    });
  [...ribbons].sort((a, b) => a.x0 - b.x0).forEach((item) => {
    const to = place.get(item.edge.to)!;
    item.x1 = to.x + (inAt.get(item.edge.to) ?? 0);
    inAt.set(item.edge.to, (inAt.get(item.edge.to) ?? 0) + item.w);
  });
  const falls = [...place.values()].filter((node) => (flow.lost[node.id] ?? 0) > 0).map((node) => {
    const w = Math.min(thick(flow.lost[node.id]!), node.w);
    return { node, w, x: node.x + node.w - w };
  });
  return { place, ribbons, falls, height: TOP + (rows.length - 1) * ROW + BAR + (falls.some((fall) => fall.node.y === TOP + (rows.length - 1) * ROW) ? FALL : 10) };
}

const visits = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "visita" : "visitas"}`;
const share = (part: number, total: number) => `${total > 0 ? Math.round((part / total) * 100) : 0}%`;
/** Do pedido enviado em diante, cada unidade é um pedido, não uma visita. */
const amount = (id: string, n: number) => (NODES[id]!.row >= 7 ? `${n.toLocaleString("pt-BR")} ${n === 1 ? "pedido" : "pedidos"}` : visits(n));

function Sankey({ flow, selected, onSelect }: { flow: Flow; selected: string | null; onSelect: (id: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const plan = useMemo(() => (width > 0 ? layout(flow, Math.min(width, 860)) : null), [flow, width]);
  const near = (edge: Edge) => !selected || edge.from === selected || edge.to === selected;
  return (
    <div ref={box} className="min-w-0">
      {plan ? (
        <svg width={Math.min(width, 860)} height={plan.height} role="group" aria-label="Diagrama da jornada da cliente, da origem da visita até a faxina feita" className="mx-auto block overflow-visible">
          <defs>
            <linearGradient id="jornada-saida" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={CHART.rose} stopOpacity="0.6" />
              <stop offset="1" stopColor={CHART.rose} stopOpacity="0" />
            </linearGradient>
          </defs>
          {plan.ribbons.map(({ edge, w, x0, x1 }) => {
            const y0 = plan.place.get(edge.from)!.y + BAR;
            const y1 = plan.place.get(edge.to)!.y;
            const mid = (y0 + y1) / 2;
            const kind = NODES[edge.to]!.kind;
            return (
              <path
                key={`${edge.from}>${edge.to}`}
                d={`M${x0},${y0} C${x0},${mid} ${x1},${mid} ${x1},${y1} L${x1 + w},${y1} C${x1 + w},${mid} ${x0 + w},${mid} ${x0 + w},${y0} Z`}
                fill={COLOR[kind]}
                opacity={near(edge) ? 0.32 : 0.1}
              />
            );
          })}
          {plan.falls.map(({ node, w, x }) => (
            <rect key={node.id} x={x} y={node.y + BAR} width={w} height={FALL} fill="url(#jornada-saida)" opacity={!selected || selected === node.id ? 1 : 0.3} />
          ))}
          {[...plan.place.values()].map(({ id, x, y, w, text }) => {
            const def = NODES[id]!;
            const lost = flow.lost[id] ?? 0;
            const waiting = flow.waiting[id] ?? 0;
            const total = flow.value[id]!;
            const halo = { paintOrder: "stroke", stroke: "#ffffff", strokeWidth: 4, strokeLinejoin: "round" } as const;
            const exit = plan.falls.find((fall) => fall.node.id === id);
            const notes = [lost > 0 ? `${lost} ${lost === 1 ? "saiu" : "saíram"} (${share(lost, total)})` : "", waiting > 0 ? `${waiting} em andamento` : ""].filter(Boolean);
            const lostText = notes.join(", ");
            // O texto da saída fica embaixo da faixa que some, sem passar da borda. O que está em andamento vai na linha de baixo.
            const longest = Math.max(0, ...notes.map(wide));
            const lostX = Math.max(0, Math.min(Math.max(x, exit ? exit.x + exit.w / 2 - longest / 2 : x), Math.min(width, 860) - longest));
            return (
              <g key={id} role="button" tabIndex={0} aria-pressed={selected === id} aria-label={`${def.label}: ${amount(id, total)}${lostText ? `. ${lostText}` : ""}`} onClick={() => onSelect(selected === id ? null : id)} onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && (event.preventDefault(), onSelect(selected === id ? null : id))} className="cursor-pointer focus:outline-none focus-visible:[&>rect:last-of-type]:stroke-[3]">
                <rect x={text - 4} y={y - 58} width={wide(def.label) + 6} height={58} fill="transparent" />
                {def.row === 0 ? <line x1={text + 4} y1={y - 19} x2={x + Math.min(w / 2, 8)} y2={y - 2} stroke={CHART.rest} strokeWidth="1.5" /> : null}
                <text x={text} y={def.row === 0 ? y - 41 : y - 25} fontSize="15" fontWeight="700" fill={CHART.ink} style={halo}>{def.label}</text>
                <text x={text} y={def.row === 0 ? y - 23 : y - 7} fontSize="17" fontWeight="800" fill={CHART.ink} style={halo}>{total.toLocaleString("pt-BR")}</text>
                <rect x={x} y={y} width={w} height={BAR} rx="3" fill={COLOR[def.kind]} stroke={CHART.ink} strokeWidth={selected === id ? 2 : 0} />
                {notes.map((note, line) => <text key={note} x={lostX} y={y + BAR + 25 + line * 18} fontSize="14" fontWeight="700" fill={CHART.ink} style={halo}>{note}</text>)}
              </g>
            );
          })}
        </svg>
      ) : (
        <div className="h-96" />
      )}
    </div>
  );
}

function Detail({ flow, id }: { flow: Flow; id: string }) {
  const list = (edges: Edge[], side: "from" | "to") => edges.sort((a, b) => b.n - a.n).map((edge) => `${NODES[edge[side]]!.label} (${edge.n})`).join(", ");
  const from = list(flow.edges.filter((edge) => edge.to === id), "from");
  const to = list(flow.edges.filter((edge) => edge.from === id), "to");
  const lost = flow.lost[id] ?? 0;
  return (
    <div className="rounded-2xl bg-brand-pale p-4 text-[16px]" role="status">
      <p className="text-[18px] font-extrabold">
        {NODES[id]!.label}: {amount(id, flow.value[id]!)}
      </p>
      {from ? <p><strong>Vieram de:</strong> {from}</p> : null}
      {to ? <p><strong>Foram para:</strong> {to}</p> : null}
      {lost > 0 ? <p><strong>Pararam aqui:</strong> {lost} ({share(lost, flow.value[id]!)})</p> : null}
    </div>
  );
}

/** Em uma frase: quantas entram, quantas pedem e onde o pedido perde mais gente. */
function Summary({ flow }: { flow: Flow }) {
  const total = ORDER.filter((id) => NODES[id]!.row === 0).reduce((sum, id) => sum + (flow.value[id] ?? 0), 0) - flow.aside;
  const opened = flow.value.tipo ?? 0;
  const sent = flow.edges.filter((edge) => edge.to === "enviado" && edge.from !== "equipe").reduce((sum, edge) => sum + edge.n, 0) + (flow.value.express_fechou ?? 0);
  const worst = PEDIDO.slice(0, -1).reduce((top, id) => ((flow.lost[id] ?? 0) > (flow.lost[top] ?? 0) ? id : top), "tipo");
  if (total === 0) return null;
  return (
    <p className="text-[18px] font-bold leading-snug">
      De {visits(total)}, {opened} {opened === 1 ? "abriu" : "abriram"} o pedido e {sent} {sent === 1 ? "chegou" : "chegaram"} até o fim.
      {(flow.lost[worst] ?? 0) > 0 ? ` Dentro do pedido, a maior perda é em “${NODES[worst]!.label}”: ${flow.lost[worst]} de ${flow.value[worst]} pararam ali.` : ""}
    </p>
  );
}

function ExpressUse({ data, flow }: { data: Journey; flow: Flow }) {
  const { express } = data;
  const opened = express.days.reduce((sum, day) => sum + day.opened, 0);
  const top = Math.max(1, ...express.days.map((day) => day.opened));
  const verdict = !express.on
    ? "A express está desligada."
    : opened === 0
      ? "Ninguém abriu a express neste período."
      : express.searches === 0
        ? `Está sendo aberta, mas ainda não usada: ${visits(opened)} e nenhuma busca.`
        : `Está sendo usada: ${visits(opened)} e ${express.searches} ${express.searches === 1 ? "busca" : "buscas"}.`;
  const steps: [string, number][] = [
    ["Abriram a página", opened],
    ["Chamaram diaristas", express.searches],
    [`Receberam proposta (${express.offers} no total)`, express.accepted],
    ["Fecharam a faxina", express.closed],
  ];
  return (
    <section className="card-lar flex flex-col gap-4 p-5" aria-labelledby="express-uso">
      <h2 id="express-uso" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] leading-tight">A Faxina express está sendo usada?</h2>
      <p className="text-[18px] font-bold">{verdict}</p>
      <ol className="flex flex-col gap-3">
        {steps.map(([label, n]) => (
          <li key={label}>
            <p className="flex items-baseline justify-between gap-3 text-[17px] font-bold">
              <span>{label}</span>
              <span className="font-display text-[20px] font-extrabold">{n}</span>
            </p>
            <span className="mt-1 block h-3 overflow-hidden rounded-full bg-mist" aria-hidden="true">
              <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (n / Math.max(1, opened)) * 100)}%`, background: CHART.violet }} />
            </span>
          </li>
        ))}
      </ol>
      {express.home > 0 ? <p className="text-[16px]">De cada 100 visitas à página inicial, {Math.round((opened / express.home) * 100)} abriram a express desde 29/12.</p> : null}
      {express.days.length > 1 ? (
        <div>
          <p className="text-[16px] font-bold">Visitas à express por dia</p>
          <ul className="mt-2 flex h-32 items-end gap-0.5">
            {express.days.map((day, index) => (
              <li key={day.day} className="flex h-full min-w-0 max-w-12 flex-1 flex-col items-center justify-end" title={`${dateBR(day.day)}: ${day.opened} abriram, ${day.called} chamaram`}>
                <span className="text-[14px] font-bold">{express.days.length <= 14 && day.opened > 0 ? day.opened : ""}</span>
                <span className="w-full rounded-t-[4px]" style={{ height: `${(day.opened / top) * 80}px`, minHeight: day.opened ? 3 : 1, background: day.opened ? CHART.violet : CHART.grid }} />
                <span className="h-5 whitespace-nowrap text-[12px] text-stone">{express.days.length <= 7 || index % 7 === 0 ? day.day.slice(8) + "/" + day.day.slice(5, 7) : ""}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {(flow.value.express_abriu ?? 0) > 0 && express.searches === 0 ? <p className="text-[15px] text-stone">As buscas começam das 7h às 21h30. Fora disso, quem abre só vê a opção de fazer um pedido normal.</p> : null}
    </section>
  );
}

export function JourneyAdmin({ days }: { days: number }) {
  const [data, setData] = useState<Journey | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const load = useCallback(async () => {
    const result = await adminCall<Journey>("admin_journey", { p_days: days });
    setError(result.error ?? "");
    if (result.data) setData(result.data);
  }, [days]);
  useEffect(() => void load(), [load]);
  useAdminLive(load);
  const flow = useMemo(() => (data ? buildFlow(data) : null), [data]);
  const estimated = Boolean(data && (data.before.inicial ?? 0) > 0);
  const active = selected && flow?.value[selected] ? selected : null;

  return (
    <>
      {error ? <p role="alert" className="text-[16px] font-bold text-error-deep">{error}</p> : null}
      {!data || !flow ? (
        error ? null : <p className="text-[17px] text-stone">Carregando…</p>
      ) : (
        <>
          <section className="card-lar flex min-w-0 flex-col gap-4 p-5" aria-labelledby="jornada">
            <h2 id="jornada" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] leading-tight">Onde a jornada nasce e onde morre</h2>
            <Summary flow={flow} />
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[15px] font-bold">
              {([["Pedido normal", CHART.teal], ["Express", CHART.violet], ["Saiu aqui", CHART.rose], ["Faxina", COLOR.fim]] as const).map(([label, color]) => (
                <li key={label} className="flex items-center gap-1.5">
                  <span className="size-3 rounded-[4px]" style={{ background: color }} aria-hidden="true" /> {label}
                </li>
              ))}
            </ul>
            {active ? <Detail flow={flow} id={active} /> : <p className="text-[15px] text-stone">Toque em um ponto para ver de onde veio e para onde foi.</p>}
            {Object.keys(flow.value).length === 0 ? <p className="text-[17px]">Ainda não há visitas neste período.</p> : <Sankey flow={flow} selected={active} onSelect={setSelected} />}
            {estimated ? (
              <p className="rounded-2xl bg-sol-tint p-3 text-[15px] font-bold">
                “Antes” são as visitas sem origem medida, até o começo da tarde de 29/12, quando o site só contava o total de cada tela. Para elas, o caminho segue a ordem normal das telas. Daí em diante é o caminho real de cada visita.
              </p>
            ) : null}
            <details className="border-t border-mist pt-2">
              <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-extrabold text-primary">Ver em tabela</summary>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[15px]">
                  <thead className="text-[14px] text-stone">
                    <tr>{["Ponto", "Chegaram", "Seguiram", "Saíram"].map((cell) => <th key={cell} scope="col" className="py-1 pr-3 font-bold">{cell}</th>)}</tr>
                  </thead>
                  <tbody>
                    {ORDER.filter((id) => flow.value[id]).map((id) => (
                      <tr key={id} className="border-t border-mist">
                        <td className="py-1.5 pr-3 font-bold">{NODES[id]!.label}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{flow.value[id]}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{flow.value[id]! - (flow.lost[id] ?? 0) - (flow.waiting[id] ?? 0)}</td>
                        <td className={cn("py-1.5 pr-3 tabular-nums", (flow.lost[id] ?? 0) > 0 && "font-extrabold")}>{flow.lost[id] ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <p className="text-[15px] text-stone">
              Desde {dateBR(data.since)}. Conta visitas, não pessoas: quem volta outro dia conta de novo. {flow.aside > 0 ? `A frase do alto não conta ${visits(flow.aside)} que foram direto para a área de diarista, a conta ou a de empresas. ` : ""}“Outras” são as que foram para a tela de entrar na conta ou para a de empresas, e ali também há diaristas. Diarista que só abre a página inicial e sai ainda conta como saída dali. Do pedido enviado em diante, e da busca em diante na express, os números são os de verdade, não os das telas. “Fora do site” são pedidos sem visita medida, como os feitos pela equipe. As suas visitas não contam no navegador em que você abre o painel.
            </p>
          </section>
          <ExpressUse data={data} flow={flow} />
        </>
      )}
    </>
  );
}
