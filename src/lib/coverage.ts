// Onde o Lustrei funciona.
// Pedidos de clientes: só na cidade de São Paulo. Cadastro de diaristas: também nas cidades que vão abrir depois.
// Para abrir os PEDIDOS em outra cidade: mudar aqui e em served_city() no banco.
// Para abrir só o CADASTRO em outra cidade: PRO_CITIES aqui e em api/_cadastro.ts, e uma linha em "launches" no banco.
import { placeKey } from "./places";

export const SERVED_CITY = "São Paulo";
export const ONLY_HERE = "Por enquanto, só na cidade de São Paulo.";

/** Cidades onde a diarista já pode se cadastrar. */
export const PRO_CITIES = [SERVED_CITY, "Caçapava", "São José dos Campos", "Campinas"];
const SOON = PRO_CITIES.slice(1);
/** "Caçapava, São José dos Campos e Campinas" */
export const SOON_CITIES = `${SOON.slice(0, -1).join(", ")} e ${SOON.at(-1)}`;

export function isServedCity(city: string): boolean {
  return placeKey(city) === placeKey(SERVED_CITY);
}

export function isProCity(city: string): boolean {
  return PRO_CITIES.some((item) => placeKey(item) === placeKey(city));
}

/** A diarista já se cadastra aqui, mas os pedidos de clientes ainda não abriram. */
export function isSoonCity(city: string): boolean {
  return isProCity(city) && !isServedCity(city);
}
