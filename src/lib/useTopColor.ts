import { useEffect } from "react";

/**
 * Cor atrás da barra do navegador (Safari do iPhone pinta a barra de status com o fundo da página,
 * não com o theme-color). Páginas com topo colorido usam a cor do topo; ao sair, volta ao normal.
 */
export function useTopColor(color: "cliente" | "diarista" | "night"): void {
  useEffect(() => {
    const value = { cliente: "#ffcb45", diarista: "#0b7f78", night: "var(--color-night)" }[color];
    const html = document.documentElement;
    const body = document.body;
    html.style.backgroundColor = value;
    body.style.backgroundColor = value;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previous = meta?.getAttribute("content") ?? null;
    meta?.setAttribute("content", { cliente: "#FFCB45", diarista: "#0B7F78", night: getComputedStyle(html).getPropertyValue("--noite").trim() || "#0F2A2A" }[color]);
    return () => {
      html.style.backgroundColor = "";
      body.style.backgroundColor = "";
      if (meta && previous) meta.setAttribute("content", previous);
    };
  }, [color]);
}
