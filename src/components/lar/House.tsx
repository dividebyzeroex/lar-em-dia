// A casa do pedido, em corte. A cliente monta, a diarista recebe, e no fim ela brilha.
// O desenho muda no próprio SVG (sem recriar tudo), para os cômodos andarem e o novo aparecer.
import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";

const jan = (x: number, y: number, w = 26, h = 28): string => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#fff"/><rect x="${x+3}" y="${y+3}" width="${w-6}" height="${h-6}" rx="1" fill="#bfeaf2"/><path d="M${x+w/2} ${y+2}v${h-4}M${x+2} ${y+h/2}h${w-4}" stroke="#fff" stroke-width="2.5"/>`;
const CORES: [string, string, string][] = [['#ffd9dc','#0b7f78','#ff8791'],['#d8f1ec','#ff9446','#ffcb45'],['#ffe6cf','#10302d','#8fe0d3'],['#e8e2fa','#ff8791','#fff3cc'],['#fff0c4','#0b7f78','#ff9446']];
const quarto = (i: number): string => {
  const [p, c, m] = CORES[i % 5]!;
  return `<rect width="124" height="96" fill="${p}"/><rect y="86" width="124" height="10" fill="#c98f5e"/>${jan(14,14)}
<rect x="72" y="18" width="22" height="17" rx="2" fill="${m}"/><circle cx="83" cy="26" r="4" fill="#fff"/>
<path d="M14 88V52a4 4 0 0 1 8 0v36zM104 88V66a4 4 0 0 1 8 0v22z" fill="#8a5a34"/><rect x="18" y="68" width="90" height="14" rx="3" fill="#fff"/><rect x="24" y="59" width="26" height="12" rx="6" fill="#fff"/><path d="M46 62h48a12 12 0 0 1 12 12v8H46z" fill="${c}"/><path d="M46 62h9v20h-9z" fill="${m}"/>`;
};
const banheiro = (i: number): string => `<rect width="124" height="96" fill="${i%2?'#d6ecfa':'#c9f1e9'}"/><path d="M0 50h124v36H0z" fill="#fff" opacity=".75"/><path d="M0 62h124M0 74h124M16 50v36M32 50v36M48 50v36M64 50v36M80 50v36M96 50v36M112 50v36" stroke="${i%2?'#b5d9ef':'#a9e2d7'}" stroke-width="1.4"/><rect y="86" width="124" height="10" fill="#7fb8ad"/>
<circle cx="98" cy="28" r="13" fill="#fff"/><circle cx="98" cy="28" r="10" fill="#bfeaf2"/><path d="M85 52h26l-4 10h-18z" fill="#fff"/><path d="M94 62h8v24h-8z" fill="#fff"/><path d="M98 52v-6h6" stroke="#6b8a86" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M12 60V24a7 7 0 0 1 14 0v4" fill="none" stroke="#6b8a86" stroke-width="3" stroke-linecap="round"/><path d="M6 60h66v6a18 18 0 0 1-18 18H24A18 18 0 0 1 6 66z" fill="#fff" stroke="#0b7f78" stroke-width="2.5"/><g fill="#fff" stroke="#bfeaf2" stroke-width="1.5"><circle cx="30" cy="57" r="7"/><circle cx="42" cy="55" r="9"/><circle cx="55" cy="58" r="6"/></g>`;
const cozinha = `<rect width="124" height="96" fill="#fff0c4"/><rect y="86" width="124" height="10" fill="#e0a86f"/><path d="M42 12h70v20H42z" fill="#ff9446"/><path d="M65 12v20M89 12v20" stroke="#e57a2b" stroke-width="2"/>
<rect x="8" y="26" width="28" height="60" rx="4" fill="#fff"/><path d="M8 48h28" stroke="#cfe3df" stroke-width="2"/><path d="M31 34v8M31 54v12" stroke="#6b8a86" stroke-width="3" stroke-linecap="round"/><rect x="14" y="33" width="8" height="8" rx="1" fill="#ff8791"/>
<rect x="42" y="58" width="70" height="28" fill="#0b7f78"/><rect x="40" y="54" width="74" height="6" rx="2" fill="#fff"/><rect x="46" y="64" width="26" height="18" rx="2" fill="#10302d"/><rect x="49" y="67" width="20" height="8" rx="1" fill="#ffcb45"/><path d="M90 62v22" stroke="#096660" stroke-width="2"/>
<path d="M48 42h22v9a3 3 0 0 1-3 3H51a3 3 0 0 1-3-3z" fill="#d94f5c"/><path d="M44 43h30" stroke="#d94f5c" stroke-width="4" stroke-linecap="round"/><path d="M88 54V42M88 42c0-6 6-6 6-10M100 54c-7 0-7-10 0-10s7 10 0 10z" stroke="#6b8a86" stroke-width="3" fill="none" stroke-linecap="round"/>`;
const sala = `<rect width="124" height="96" fill="#d8f1ec"/><rect y="86" width="124" height="10" fill="#c98f5e"/><rect x="30" y="14" width="34" height="24" rx="2" fill="#fff"/><path d="M33 35l9-11 7 7 5-5 7 9z" fill="#0b7f78"/><circle cx="54" cy="21" r="3" fill="#ffcb45"/>
<path d="M98 86V34" stroke="#10302d" stroke-width="3"/><path d="M88 34l5-16h10l5 16z" fill="#ffcb45"/><path d="M90 86h16" stroke="#10302d" stroke-width="4" stroke-linecap="round"/>
<rect x="16" y="48" width="66" height="30" rx="9" fill="#ff8791"/><rect x="8" y="58" width="16" height="24" rx="7" fill="#f26a76"/><rect x="74" y="58" width="16" height="24" rx="7" fill="#f26a76"/><rect x="20" y="66" width="58" height="14" rx="4" fill="#f26a76"/><path d="M16 82v5M82 82v5" stroke="#8a5a34" stroke-width="4"/><rect x="30" y="54" width="15" height="14" rx="3" fill="#fff" transform="rotate(-10 37 61)"/>
`;
const GATO = `<path d="M52 66c-1-9 4-13 10-13 7 0 10 5 9 13z" fill="#10302d"/><circle cx="55" cy="50" r="6.500" fill="#10302d"/><path d="M49 48l1-7 5 3zM61 48l-1-7-5 3z" fill="#10302d"/><path d="M71 64c7 2 9-4 6-9" stroke="#10302d" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="53" cy="49.500" r="1.100" fill="#ffcb45"/><circle cx="57.500" cy="49.500" r="1.100" fill="#ffcb45"/>`;
const CACHORRO = `<path d="M52 86V66a8 8 0 0 1 8-8h16a8 8 0 0 1 8 8v20h-7v-9H59v9z" fill="#c9742b"/><path d="M53 64c-6-1-8-6-7-11" stroke="#c9742b" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="72" y="42" width="21" height="19" rx="8" fill="#c9742b"/><path d="M74 42c-6 1-7 9-4 14 5 0 7-5 7-10z" fill="#7a4212"/><circle cx="83" cy="49" r="1.800" fill="#10302d"/><circle cx="92" cy="52" r="2.600" fill="#10302d"/>`;
const caixa = `<path d="M4 0h38l4-24H0z" fill="#2f7fd1"/><path d="M-2-24h50l-7-8H5z" fill="#5aa3ea"/><path d="M3-9h40M2-16h42" stroke="#2567ab" stroke-width="2"/><path d="M8 0v6M36 0v6" stroke="#10302d" stroke-width="4"/>`;
const varal = (w: number): string => `<path d="M8 0v-46M${w-8} 0v-46" stroke="#8a5a34" stroke-width="5" stroke-linecap="round"/><path d="M8-42q${w/2-8} 10 ${w-16} 0" fill="none" stroke="#10302d" stroke-width="2"/><path d="M24-38l9-3 5 5 6-4 9 4-3 9-5-2v13H29v-13l-4 2z" fill="#ff8791"/><path d="M64-34h22v21H64z" fill="#fff"/><path d="M64-26h22M64-20h22" stroke="#8fe0d3" stroke-width="3"/>${w>150?'<path d="M104-35h18l3 24h-9l-3-14-3 14h-9z" fill="#0b7f78"/>':''}`;

const CW = 130;
const CH = 102;
const MOST = 16;
const SVG = "http://www.w3.org/2000/svg";
const STARS: [number, number][] = [[0.12, 0.2], [0.86, 0.12], [0.5, 0.42], [0.2, 0.78], [0.9, 0.7], [0.62, 0.06]];

export interface HouseShape {
  bedrooms: number;
  bathrooms: number;
  livingRooms?: number;
}

interface Props {
  house: HouseShape;
  /** Só cozinha e banheiros entram nesta faxina: o resto aparece apagado. */
  bathroomsOnly?: boolean;
  /** "Cachorro", "Gato". */
  pets?: string[];
  /** A casa brilha uma vez. */
  shine?: boolean;
  className?: string;
}

const label = (house: HouseShape): string => `Casa com ${house.bedrooms} ${house.bedrooms === 1 ? "quarto" : "quartos"} e ${house.bathrooms} ${house.bathrooms === 1 ? "banheiro" : "banheiros"}`;

/** A casa em cima da linha do chão. A altura vem de quem usa (className). */
export function House({ house, bathroomsOnly = false, pets = [], shine = false, className }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const alive = useRef(new Map<string, SVGGElement>());
  const clip = `casa${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const { bedrooms, bathrooms, livingRooms = 1 } = house;
  const pet = pets.filter((item) => item === "Gato" || item === "Cachorro").join(",");

  useEffect(() => {
    const el = svg.current;
    const frame = box.current;
    if (!el || !frame) return;
    const world = el.querySelector<SVGGElement>(".mundo")!;
    const rooms = el.querySelector<SVGGElement>(".salas")!;

    const draw = () => {
      if (!frame.clientWidth || !frame.clientHeight) return;
      const view = Math.round((480 * frame.clientHeight) / frame.clientWidth);
      el.setAttribute("viewBox", `0 0 480 ${view}`);
      const list: [string, string][] = [["coz", cozinha]];
      const add = (id: string, n: number, art: (i: number) => string) => {
        for (let i = 0; i < n && list.length < MOST; i += 1) list.push([`${id}${i}`, art(i)]);
      };
      add("sala", livingRooms, () => sala);
      add("ban", bathrooms, banheiro);
      add("qua", bedrooms, quarto);
      const n = list.length;
      const cols = n <= 4 ? 2 : n <= 9 ? 3 : 4;
      const floors = Math.ceil(n / cols);
      const rest = n % cols;
      const W = cols * CW + 6;
      const H = floors * CH + 6;
      const scale = Math.min(1.5, 452 / W, (view - 42) / H);
      world.style.transform = `translate(${240 - (W * scale) / 2}px,${view}px) scale(${scale})`;

      const first = alive.current.size === 0;
      const ids = new Set(list.map(([id]) => id));
      for (const [id, node] of alive.current) {
        if (ids.has(id)) continue;
        node.remove();
        alive.current.delete(id);
      }
      list.forEach(([id, art], i) => {
        let node = alive.current.get(id);
        if (!node) {
          node = document.createElementNS(SVG, "g");
          node.setAttribute("class", first ? "comodo" : "comodo novo");
          node.innerHTML = `<g>${art}<g class="bicho"></g></g>`;
          rooms.append(node);
          alive.current.set(id, node);
        }
        node.style.transform = `translate(${6 + (i % cols) * CW}px,${-H + 6 + (floors - 1 - Math.floor(i / cols)) * CH}px)`;
        node.classList.toggle("fora", bathroomsOnly && /^(sala|qua)/.test(id));
        const animal = id === "sala0" && pet.includes("Gato") ? GATO : id === "coz" && pet.includes("Cachorro") ? CACHORRO : "";
        const slot = node.querySelector(".bicho")!;
        if (slot.getAttribute("data-a") !== String(animal.length)) {
          slot.setAttribute("data-a", String(animal.length));
          slot.innerHTML = animal;
        }
      });

      const full = rest ? floors - 1 : floors;
      const place = (name: string, w: number, h: number) =>
        el.querySelectorAll(name).forEach((rect) => {
          rect.setAttribute("x", "0");
          rect.setAttribute("y", String(-h));
          rect.setAttribute("width", String(w));
          rect.setAttribute("height", String(h));
        });
      place(".c0", W, full * CH + 6);
      place(".c1", rest ? rest * CW + 6 : 0, H);
      const free = rest ? W - (rest * CW + 6) : 0;
      el.querySelector(".laje")!.innerHTML = rest
        ? `<g transform="translate(${rest * CW + 6} ${-(full * CH + 6)})">${varal(free)}</g><g transform="translate(24 ${-H - 5})">${caixa}</g>`
        : `<g transform="translate(${W - 70} ${-H - 5})">${caixa}</g><path d="M34 ${-H}v-30M22 ${-H - 26}h24M26 ${-H - 18}h16" stroke="#10302d" stroke-width="3" stroke-linecap="round"/>`;
      el.querySelector(".estrelas")!.innerHTML = STARS.map(([x, y], i) => `<g transform="translate(${W * x} ${-H * (1 - y)})"><path class="estrela" style="--i:${i}" d="M0-20Q3-3 20 0 3 3 0 20-3 3-20 0-3-3 0-20z" fill="#fff" stroke="#10302d" stroke-width="2"/></g>`).join("");
    };
    draw();
    const watcher = new ResizeObserver(draw);
    watcher.observe(frame);
    return () => watcher.disconnect();
  }, [bedrooms, bathrooms, livingRooms, bathroomsOnly, pet]);

  return (
    <div ref={box} className={cn("palco relative", className)}>
      <svg ref={svg} viewBox="0 0 480 300" role="img" aria-label={label(house)} className={cn("casa absolute inset-0 size-full overflow-visible", shine && "brilha")}>
        <defs>
          <clipPath id={clip}>
            <rect className="c0" rx="4" />
            <rect className="c1" rx="4" />
          </clipPath>
        </defs>
        <g className="mundo">
          <g className="laje" />
          <rect className="casca c0" rx="6" />
          <rect className="casca c1" rx="6" />
          <g className="salas" />
          <g clipPath={`url(#${clip})`}>
            <path className="lustro" d="M-40-520h70l-90 620h-70z" fill="#fff" />
          </g>
          <g className="estrelas" />
        </g>
      </svg>
    </div>
  );
}
