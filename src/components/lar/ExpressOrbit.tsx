// Os nomes das diaristas girando como elétrons em volta de um núcleo. Quem aceita vai para o centro.
// Desenho em canvas, sem filtros: leve no celular. Com "reduzir movimento", fica parado.
import { useEffect, useRef } from "react";
import type { ExpressName } from "@/lib/express";

const TILT = [Math.PI / 2, Math.PI / 6, -Math.PI / 6];
const COLORS = ["#5ff0d0", "#ffcb45", "#ff9446"];
const TAU = Math.PI * 2;

interface Props {
  pros: ExpressName[];
  /** Quem está no centro (slug). */
  winner?: string | null;
  searching?: boolean;
  heavy?: boolean;
  /** Sem os nomes, para caber em cima do formulário. */
  small?: boolean;
  /** Onde fica o núcleo, de cima para baixo (0 a 1). */
  center?: number;
  className?: string;
}

export function ExpressOrbit(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const redraw = useRef<() => void>(() => undefined);

  useEffect(() => {
    const el = canvas.current;
    const x = el?.getContext("2d");
    if (!el || !x) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0;
    let H = 0;
    let turn = 2.2;
    let speed = 0.35;
    let wave = 0;
    let pull = 0;
    let shown: string | null = null;
    let last = 0;
    let frame = 0;

    const at = (orbit: number, angle: number, cx: number, cy: number, R: number): [number, number, number] => {
      const u = Math.cos(angle) * (orbit ? R * 1.02 : R * 1.12);
      const v = Math.sin(angle) * R * 0.36;
      const c = Math.cos(TILT[orbit]!);
      const s = Math.sin(TILT[orbit]!);
      return [cx + u * c - v * s, cy + u * s + v * c, Math.sin(angle)];
    };
    const dot = (X: number, Y: number, r: number, color: string, alpha: number) => {
      x.globalAlpha = alpha;
      x.fillStyle = color;
      x.beginPath();
      x.arc(X, Y, Math.max(0, r), 0, TAU);
      x.fill();
      x.globalAlpha = 1;
    };
    const glow = (X: number, Y: number, r: number, color: string, alpha: number) => {
      const g = x.createRadialGradient(X, Y, 0, X, Y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, `${color}00`);
      x.globalAlpha = alpha;
      x.fillStyle = g;
      x.beginPath();
      x.arc(X, Y, r, 0, TAU);
      x.fill();
      x.globalAlpha = 1;
    };
    const label = (name: string, X: number, Y: number, size: number, color: string, alpha: number, max?: number) => {
      x.font = `600 ${size}px Outfit, "Nunito Sans", sans-serif`;
      x.textAlign = "center";
      x.globalAlpha = alpha;
      x.fillStyle = color;
      x.fillText(name, X, Y, max);
      x.globalAlpha = 1;
    };

    const draw = () => {
      const { pros, winner = null, searching = false, heavy = false, small = false, center = 0.36 } = latest.current;
      if (winner !== shown) {
        shown = winner;
        pull = calm && winner ? 1 : 0;
      }
      x.clearRect(0, 0, W, H);
      const cx = W / 2;
      const cy = H * (small ? 0.5 : center);
      const R = small ? Math.min(W * 0.3, H * 0.4) : Math.min(W * 0.42, H * 0.25);
      const dim = winner ? 1 - pull * 0.8 : 1;
      glow(cx, cy, small ? H / 2 : R * 1.7, heavy ? "#7a3a10" : "#0f5a50", 0.55);
      if (searching) {
        for (let k = 0; k < 3; k += 1) {
          const q = (wave * 0.38 + k / 3) % 1;
          x.globalAlpha = (1 - q) * 0.4;
          x.strokeStyle = "#5ff0d0";
          x.lineWidth = 1.5;
          x.beginPath();
          x.arc(cx, cy, 24 + q * R * 1.35, 0, TAU);
          x.stroke();
        }
        x.globalAlpha = 1;
      }
      for (let o = 0; o < 3; o += 1) {
        x.save();
        x.translate(cx, cy);
        x.rotate(TILT[o]!);
        x.globalAlpha = 0.2 * dim;
        x.strokeStyle = COLORS[o]!;
        x.lineWidth = 1.2;
        x.beginPath();
        x.ellipse(0, 0, o ? R * 1.02 : R * 1.12, R * 0.36, 0, 0, TAU);
        x.stroke();
        x.restore();
      }
      const electrons = pros
        .slice(0, 9)
        .map((pro, i) => {
          const o = i % 3;
          const angle = turn * (1 + o * 0.13) * (o === 1 ? -1 : 1) + Math.floor(i / 3) * (TAU / 3) + o * 0.7;
          return { pro, o, angle, p: at(o, angle, cx, cy, R) };
        })
        .sort((a, b) => a.p[2] - b.p[2]);
      let cored = false;
      const core = () => {
        cored = true;
        if (winner) return;
        glow(cx, cy, 44 + Math.sin(turn * 4) * 4, "#5ff0d0", 0.8);
        dot(cx, cy, 9, "#eafffa", 1);
      };
      for (const e of electrons) {
        if (e.pro.slug === winner) continue;
        const [X, Y, z] = e.p;
        if (!cored && z > 0) core();
        const near = (z + 1) / 2;
        const color = COLORS[e.o]!;
        const alpha = (0.35 + 0.65 * near) * dim;
        for (let k = 1; k < 16; k += 1) {
          const q = at(e.o, e.angle - (e.o === 1 ? -1 : 1) * k * 0.035, cx, cy, R);
          dot(q[0], q[1], (2.4 + 2.6 * near) * (1 - k / 20), color, alpha * (1 - k / 16) * 0.6);
        }
        glow(X, Y, 10 + 10 * near, color, alpha * 0.7);
        dot(X, Y, 2.6 + 2.4 * near, "#ffffff", alpha);
        if (!small) {
          const size = 14 + 6 * near;
          x.font = `600 ${size}px Outfit, "Nunito Sans", sans-serif`;
          const half = x.measureText(e.pro.name).width / 2;
          label(e.pro.name, Math.max(half + 8, Math.min(W - half - 8, X)), Y - 12 - 6 * near, size, "#f3fffc", alpha);
        }
      }
      if (!cored) core();
      const chosen = winner ? electrons.find((e) => e.pro.slug === winner) : undefined;
      if (chosen) {
        const k = 1 - (1 - pull) ** 3;
        const X = chosen.p[0] + (cx - chosen.p[0]) * k;
        const Y = chosen.p[1] + (cy - chosen.p[1]) * k;
        const r = 6 + R * (small ? 0.62 : 0.5) * k;
        const color = COLORS[chosen.o]!;
        glow(X, Y, small ? H / 2 : r * 1.75, color, 0.45);
        dot(X, Y, r, color, 1);
        x.textBaseline = "middle";
        label(chosen.pro.name, X, Y + 2, Math.max(8, r * 0.5), "#04211c", k, r * 1.75);
        x.textBaseline = "alphabetic";
      }
    };

    const fit = () => {
      const box = el.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      W = box.width;
      H = box.height;
      el.width = Math.round(W * ratio);
      el.height = Math.round(H * ratio);
      x.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    };
    const loop = (now: number) => {
      const step = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { searching, winner } = latest.current;
      speed += ((searching ? 1.05 : winner ? 0.18 : 0.35) - speed) * step * 2.5;
      turn += step * speed;
      wave += step;
      if (winner && winner === shown) pull = Math.min(1, pull + step * 1.5);
      draw();
      frame = requestAnimationFrame(loop);
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(el);
    fit();
    redraw.current = calm ? draw : () => undefined;
    if (!calm) frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
    };
  }, []);

  // Sem animação, o desenho muda só quando a tela muda.
  useEffect(() => redraw.current());

  return <canvas ref={canvas} aria-hidden="true" className={props.className} />;
}
