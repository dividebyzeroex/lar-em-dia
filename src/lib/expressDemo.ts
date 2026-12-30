// Só na versão de teste: a busca é de mentira. Nenhuma diarista é chamada, nada é gravado e nada é cobrado.
import type { ExpressRef, ExpressService, ExpressView } from "./express";
import { isPreviewHost } from "./host";

export const demoExpress = isPreviewHost;
export const DEMO_STOP = "Esta é a versão de teste: o pedido para aqui, sem cobrança.";
let view: ExpressView | null = null;
let began = 0;

const pro = (name: string) => ({ name, fullName: name, slug: name.toLowerCase(), photo: null, neighborhoods: [], rating: null, reviewCount: 0, jobsDone: 0, since: "2026-12-24", lastReview: null });

export function demoStart(service: ExpressService, neighborhood: string, date: string, house: { bedrooms: number; bathrooms: number }): ExpressRef {
  began = Date.now();
  const names = ["Ana", "Bia", "Carla", "Dora", "Eva", "Lia"].map((name) => ({ name, slug: name.toLowerCase(), photo: null }));
  view = { status: "buscando", service, neighborhood, date, email: "", phone: "", bedrooms: house.bedrooms, bathrooms: house.bathrooms, createdAt: new Date().toISOString(), called: names.length, pros: names, offers: [], lapsed: [], renew: false };
  return { id: "00000000-0000-4000-8000-000000000000", token: "00000000-0000-4000-8000-000000000000" };
}

/** A primeira "aceita" em 25 segundos e a segunda em 45. */
export function demoStatus(): ExpressView | null {
  if (!view) return null;
  const { bedrooms, bathrooms } = view;
  const offer = (name: string, price: number, arrive: string) => ({ id: name, price, arrive, status: "ativa" as const, bedrooms, bathrooms, pro: pro(name), app: { pix: price, card: price + 10, demand: 0 } });
  const after = Date.now() - began;
  return { ...view, offers: [...(after > 25_000 ? [offer("Ana", 240, "09:00")] : []), ...(after > 45_000 ? [offer("Bia", 260, "13:00")] : [])] };
}

export function demoReach(phone: string): void {
  if (view) view = { ...view, phone };
}
