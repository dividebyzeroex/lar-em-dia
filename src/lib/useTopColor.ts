import { useEffect } from "react";

/**
 * Cor atrás da barra do navegador (Safari do iPhone pinta a barra de status com o fundo da página,
 * não com o theme-color). Páginas com topo colorido usam a cor do topo; ao sair, volta ao normal.
 */
export function useTopColor(color: "primary" | "night"): void {
  useEffect(() => {
    const value = { primary: "var(--hero-verde)", night: "var(--color-night)" }[color];
    const html = document.documentElement;
    const body = document.body;
    html.style.backgroundColor = value;
    body.style.backgroundColor = value;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute("content") ?? null;
    meta?.setAttribute("content", { primary: "#0f5a50", night: getComputedStyle(html).getPropertyValue("--noite").trim() || "#0b211e" }[color]);
    return () => {
      html.style.backgroundColor = "";
      body.style.backgroundColor = "";
      if (meta && previous) meta.setAttribute("content", previous);
    };
  }, [color]);
}
