// O que a cliente já contou, guardado só enquanto a aba estiver aberta. A página inicial começa e /pedir continua.
import type { HouseDetails } from "./model";

export const DRAFT_KEY = "lustrei-rascunho-pedido";

export function draftHouse(): HouseDetails | null {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "null") as { house?: HouseDetails; other?: boolean } | null;
    return saved?.house && !saved.other && saved.house.bathrooms > 0 ? saved.house : null;
  } catch {
    return null;
  }
}

export function saveDraftHouse(house: HouseDetails): void {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "null") as object | null;
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...saved, house }));
  } catch {
    // Sem armazenamento: /pedir mostra a casa de novo.
  }
}
