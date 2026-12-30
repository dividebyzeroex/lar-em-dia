// As diaristas livres girando em volta da casa enquanto ela procura, sem desenhar as órbitas.
// Sem foto, só a primeira letra do nome num círculo colorido. O nome fica sempre embaixo.
// Desenho em canvas, sem filtros: leve no celular. Com "reduzir movimento", fica parado.
import { useEffect, useRef } from "react";
import { faceColor } from "@/components/lar/ui";
import type { ExpressName } from "@/lib/express";

const TILT = [Math.PI / 2, Math.PI / 6, -Math.PI / 6];
const FONT = "Gabarito, system-ui, sans-serif";
const TAU = Math.PI * 2;

/** O fundo da tela, por trás de cada foto. */
const BACK = "#0b7f78";

interface Props {
  pros: ExpressName[];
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
      x.fillStyle = BACK;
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
        x.fillStyle = "#10302d";
        x.font = `700 ${r}px ${FONT}`;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(pro.name.slice(0, 1).toUpperCase(), X, Y + r * 0.06);
      }
      x.restore();
      ring(X, Y, r + 1, BACK, 3, 1);
    };

    const draw = () => {
      const { pros } = latest.current;
      x.clearRect(0, 0, W, H);
      const cx = W / 2;
      const cy = H * 0.47;
      const R = Math.min(W * 0.42, H * 0.38);
      const list = pros
        .slice(0, 9)
        .map((pro, i) => {
          const o = i % 3;
          const angle = turn * (1 + o * 0.13) * (o === 1 ? -1 : 1) + Math.floor(i / 3) * (TAU / 3) + o * 0.7;
          return { pro, color: faceColor(pro.name), p: at(o, angle, cx, cy, R) };
        })
        .sort((a, b) => a.p[2] - b.p[2]);
      const sizeAt = (z: number) => R * (0.115 + 0.1 * ((z + 1) / 2));
      for (const item of list) {
        const [X, Y, z] = item.p;
        const near = (z + 1) / 2;
        const r = sizeAt(z);
        const alpha = 0.45 + 0.55 * near;
        face(item.pro, item.color, X, Y, r, alpha);
        x.font = `600 ${13 + 4 * near}px ${FONT}`;
        x.textAlign = "center";
        x.fillStyle = "#ffffff";
        x.globalAlpha = alpha;
        const half = x.measureText(item.pro.name).width / 2;
        x.fillText(item.pro.name, Math.max(half + 6, Math.min(W - half - 6, X)), Y + r + 15 + 3 * near);
        x.globalAlpha = 1;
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
      turn += step * 0.8;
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
