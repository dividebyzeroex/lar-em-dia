// As fotos das diaristas girando em três órbitas, sem desenhar as órbitas. Quem aceita vai para o centro.
// Sem foto, só a primeira letra do nome num círculo colorido. O nome fica sempre embaixo.
// Desenho em canvas, sem filtros: leve no celular. Com "reduzir movimento", fica parado.
import { useEffect, useRef } from "react";
import type { ExpressName } from "@/lib/express";

const TILT = [Math.PI / 2, Math.PI / 6, -Math.PI / 6];
const COLORS = ["#5ff0d0", "#ffcb45", "#ff9446", "#ff9a9f", "#cfeee8"];
const FONT = 'Outfit, "Nunito Sans", sans-serif';
const TAU = Math.PI * 2;

/** A mesma pessoa tem sempre a mesma cor, em qualquer tela. */
const colorOf = (slug: string): string => COLORS[[...slug].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % COLORS.length]!;

interface Props {
  pros: ExpressName[];
  /** Quem está no centro (slug). */
  winner?: string | null;
  /** Procurando: giram mais rápido. */
  searching?: boolean;
  heavy?: boolean;
  /** Sem os nomes, para caber em cima do formulário. */
  small?: boolean;
  /** Onde fica o centro, de cima para baixo (0 a 1). */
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
    let pull = 0;
    let shown: string | null = null;
    let last = 0;
    let frame = 0;

    const photos = new Map<string, HTMLImageElement>();
    /** A foto pronta para desenhar, ou null enquanto carrega e quando não abre. */
    const photoOf = (pro: ExpressName): HTMLImageElement | null => {
      if (!pro.photo) return null;
      let image = photos.get(pro.photo);
      if (!image) {
        image = new Image();
        image.decoding = "async";
        image.onload = () => calm && draw();
        image.src = pro.photo;
        photos.set(pro.photo, image);
      }
      return image.complete && image.naturalWidth > 0 ? image : null;
    };
    const at = (orbit: number, angle: number, cx: number, cy: number, R: number): [number, number, number] => {
      const u = Math.cos(angle) * R * (orbit ? 1 : 1.08);
      const v = Math.sin(angle) * R * 0.46;
      const c = Math.cos(TILT[orbit]!);
      const s = Math.sin(TILT[orbit]!);
      return [cx + u * c - v * s, cy + u * s + v * c, Math.sin(angle)];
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
    const ring = (X: number, Y: number, r: number, color: string, width: number, alpha: number) => {
      x.globalAlpha = alpha;
      x.strokeStyle = color;
      x.lineWidth = width;
      x.beginPath();
      x.arc(X, Y, r, 0, TAU);
      x.stroke();
      x.globalAlpha = 1;
    };
    const face = (pro: ExpressName, color: string, X: number, Y: number, r: number, alpha: number) => {
      const image = photoOf(pro);
      // Fundo da página por trás: quem está atrás não aparece através de quem está na frente.
      x.fillStyle = "#050d0d";
      x.beginPath();
      x.arc(X, Y, r, 0, TAU);
      x.fill();
      x.save();
      x.globalAlpha = alpha;
      x.beginPath();
      x.arc(X, Y, r, 0, TAU);
      x.clip();
      if (image) {
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        x.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, X - r, Y - r, r * 2, r * 2);
      } else {
        x.fillStyle = color;
        x.fillRect(X - r, Y - r, r * 2, r * 2);
        x.fillStyle = "#04211c";
        x.font = `600 ${r}px ${FONT}`;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(pro.name.slice(0, 1).toUpperCase(), X, Y + r * 0.06);
      }
      x.restore();
      ring(X, Y, r + 1, "#050d0d", 3, 1);
    };

    const draw = () => {
      const { pros, winner = null, heavy = false, small = false, center = 0.36 } = latest.current;
      if (winner !== shown) {
        shown = winner;
        pull = calm && winner ? 1 : 0;
      }
      x.clearRect(0, 0, W, H);
      const cx = W / 2;
      const cy = H * (small ? 0.5 : center);
      const R = small ? Math.min(W * 0.3, H * 0.4) : Math.min(W * 0.39, H * 0.25);
      const dim = winner ? 1 - pull * 0.78 : 1;
      glow(cx, cy, small ? H / 2 : R * 1.9, heavy ? "#7a3a10" : "#0f5a50", 0.5);
      const list = pros
        .slice(0, 9)
        .map((pro, i) => {
          const o = i % 3;
          const angle = turn * (1 + o * 0.13) * (o === 1 ? -1 : 1) + Math.floor(i / 3) * (TAU / 3) + o * 0.7;
          return { pro, color: colorOf(pro.slug), p: at(o, angle, cx, cy, R) };
        })
        .sort((a, b) => a.p[2] - b.p[2]);
      const sizeAt = (z: number) => R * (0.115 + 0.1 * ((z + 1) / 2));
      for (const item of list) {
        if (item.pro.slug === winner) continue;
        const [X, Y, z] = item.p;
        const near = (z + 1) / 2;
        const r = sizeAt(z);
        const alpha = (0.42 + 0.58 * near) * dim;
        face(item.pro, item.color, X, Y, r, alpha);
        if (small) continue;
        x.font = `500 ${12 + 4 * near}px ${FONT}`;
        x.textAlign = "center";
        x.fillStyle = "#f3fffc";
        x.globalAlpha = alpha;
        const half = x.measureText(item.pro.name).width / 2;
        x.fillText(item.pro.name, Math.max(half + 6, Math.min(W - half - 6, X)), Y + r + 15 + 3 * near);
        x.globalAlpha = 1;
      }
      const chosen = winner ? list.find((item) => item.pro.slug === winner) : undefined;
      if (chosen) {
        const k = 1 - (1 - pull) ** 3;
        const X = chosen.p[0] + (cx - chosen.p[0]) * k;
        const Y = chosen.p[1] + (cy - chosen.p[1]) * k;
        const from = sizeAt(chosen.p[2]);
        const r = from + (R * (small ? 0.72 : 0.6) - from) * k;
        glow(X, Y, small ? H / 2 : r * 1.8, "#5ff0d0", 0.4 * k);
        face(chosen.pro, chosen.color, X, Y, r, 1);
        ring(X, Y, r + 4, "#5ff0d0", 4, k);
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
