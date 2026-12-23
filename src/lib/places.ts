// Cidades (lista oficial do IBGE) e bairros (lista do Lustrei), para escolher sem erro de digitação.
import { isDemoMode, supabase } from "./supabase";

export interface City {
  name: string;
  uf: string;
}

export interface Hood {
  name: string;
  region: string;
  aliases: string[];
}

/** Marca de quem atende a cidade inteira, guardada na lista de bairros. */
export const WHOLE_CITY = "Cidade toda";

/** A lista de bairros vale para a cidade inteira? */
export function isWholeCity(neighborhoods: string[]): boolean {
  return neighborhoods.some((item) => placeKey(item) === placeKey(WHOLE_CITY));
}

export const placeKey = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

let citiesCache: Promise<City[]> | null = null;

export function loadCities(): Promise<City[]> {
  citiesCache ??= fetch("/data/municipios.json")
    .then((response) => (response.ok ? (response.json() as Promise<[string, string][]>) : []))
    .then((rows) => rows.map(([name, uf]) => ({ name, uf })))
    .catch(() => {
      citiesCache = null;
      return [];
    });
  return citiesCache;
}

/** As cidades que combinam com o que foi digitado: primeiro as que começam igual. */
export function searchCities(list: City[], query: string, limit = 6): City[] {
  const key = placeKey(query);
  if (key.length < 2) return [];
  const starts: City[] = [];
  const words: City[] = [];
  const inside: City[] = [];
  for (const city of list) {
    const name = placeKey(city.name);
    if (name.startsWith(key)) starts.push(city);
    else if (name.includes(` ${key}`)) words.push(city);
    else if (name.includes(key)) inside.push(city);
  }
  // Mesmo nome em mais de um estado: São Paulo (SP) antes.
  starts.sort((a, b) => a.name.length - b.name.length || Number(b.uf === "SP") - Number(a.uf === "SP"));
  return [...starts, ...words, ...inside].slice(0, limit);
}

export function findCity(list: City[], text: string): City | null {
  const key = placeKey(text);
  if (!key) return null;
  return list.find((city) => placeKey(city.name) === key && city.uf === "SP") ?? list.find((city) => placeKey(city.name) === key) ?? null;
}

const hoodCache = new Map<string, Promise<Hood[]>>();

export function neighborhoodsOf(city: string): Promise<Hood[]> {
  const key = placeKey(city);
  if (!key || !supabase || isDemoMode()) return Promise.resolve([]);
  let found = hoodCache.get(key);
  if (!found) {
    found = Promise.resolve(supabase.rpc("neighborhoods_of", { p_city: city })).then(({ data, error }) => {
      if (error) {
        hoodCache.delete(key);
        return [];
      }
      const items = (data as { items?: unknown } | null)?.items;
      return Array.isArray(items) ? (items as Hood[]) : [];
    });
    hoodCache.set(key, found);
  }
  return found;
}

export function findHood(list: Hood[], text: string): Hood | null {
  const key = placeKey(text);
  if (!key) return null;
  return list.find((hood) => placeKey(hood.name) === key || hood.aliases.some((alias) => placeKey(alias) === key)) ?? null;
}

export function searchHoods(list: Hood[], query: string, limit = 8): Hood[] {
  const key = placeKey(query);
  if (key.length < 2) return [];
  const score = (hood: Hood): number => {
    const name = placeKey(hood.name);
    const aliases = hood.aliases.map(placeKey);
    if (name.startsWith(key)) return 0;
    if (name.includes(` ${key}`)) return 1;
    if (aliases.some((alias) => alias.startsWith(key))) return 2;
    if (name.includes(key) || aliases.some((alias) => alias.includes(key))) return 3;
    return 9;
  };
  return list
    .map((hood) => ({ hood, rank: score(hood) }))
    .filter((item) => item.rank < 9)
    .sort((a, b) => a.rank - b.rank || a.hood.name.localeCompare(b.hood.name, "pt-BR"))
    .slice(0, limit)
    .map((item) => item.hood);
}

export function regionsOf(list: Hood[]): string[] {
  return [...new Set(list.map((hood) => hood.region).filter(Boolean))];
}

export interface CepInfo {
  city: string;
  uf: string;
  neighborhood: string;
  street: string;
}

/** Endereço pelo CEP (ViaCEP; se falhar, BrasilAPI). */
export async function lookupCep(cep: string): Promise<CepInfo | null> {
  const digits = cep.replace(/\D/g, "");
  if (digits.length !== 8) return null;
  try {
    const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
    if (response.ok) {
      const data = (await response.json()) as { erro?: unknown; localidade?: string; uf?: string; bairro?: string; logradouro?: string };
      if (!data.erro && data.localidade) {
        return { city: data.localidade, uf: data.uf ?? "", neighborhood: data.bairro ?? "", street: data.logradouro ?? "" };
      }
      if (data.erro) return null;
    }
  } catch {
    // tenta o outro serviço
  }
  try {
    const response = await fetch(`https://brasilapi.com.br/api/cep/v2/${digits}`);
    if (!response.ok) return null;
    const data = (await response.json()) as { city?: string; state?: string; neighborhood?: string; street?: string };
    return data.city ? { city: data.city, uf: data.state ?? "", neighborhood: data.neighborhood ?? "", street: data.street ?? "" } : null;
  } catch {
    return null;
  }
}

export function maskCep(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

/** Resumo curto de onde a diarista atende (para a página dela e listas). */
export function areaSummary(neighborhoods: string[], city: string, extraCities: string[] = [], max = 5): string {
  const whole = neighborhoods.some((item) => placeKey(item) === placeKey(WHOLE_CITY));
  const hoods = neighborhoods.filter((item) => placeKey(item) !== placeKey(WHOLE_CITY));
  const main = whole || hoods.length === 0 ? city : `${hoods.slice(0, max).join(", ")}${hoods.length > max ? ` e mais ${hoods.length - max} bairros` : ""} — ${city}`;
  const extra = extraCities.length > 0 ? ` · também ${extraCities.join(", ")}` : "";
  return `${whole ? `${city} (cidade toda)` : main}${extra}`;
}
