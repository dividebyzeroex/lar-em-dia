// Onde o Lustrei atende. Hoje, só a cidade de São Paulo.
// Para abrir outra cidade: acrescentar aqui, em api/cadastro.ts e em served_city() no banco.
import { placeKey } from "./places";

export const SERVED_CITY = "São Paulo";
export const ONLY_HERE = "Por enquanto, só na cidade de São Paulo.";

export function isServedCity(city: string): boolean {
  return placeKey(city) === placeKey(SERVED_CITY);
}
