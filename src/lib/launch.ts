import { useEffect, useState } from "react";
// Pré-lançamento: cidades onde as diaristas já se cadastram, mas os pedidos ainda não abriram.
import { currentOrigin } from "./origin";
import { isWholeCity } from "./places";
import { loadAppSettings } from "./settings";
import { liveEnabled, supabase } from "./supabase";

export interface PrelaunchCity {
  city: string;
  goal: number;
  count: number;
  founderDays: number;
  /** Bairros que já aceitam pedidos antes da abertura (modo piloto). */
  pilot: string[];
}

const norm = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

let cache: Promise<PrelaunchCity[]> | null = null;

/** Cidades em pré-lançamento. Vazio na demonstração ou se o banco não responder. */
export function prelaunchCities(): Promise<PrelaunchCity[]> {
  if (!liveEnabled || !supabase) return Promise.resolve([]);
  cache ??= Promise.resolve(supabase.rpc("prelaunch_cities")).then(({ data, error }) => {
    if (error || !Array.isArray(data)) {
      cache = null;
      return [];
    }
    return (data as Record<string, unknown>[]).map((row) => ({
      city: String(row.city),
      goal: Number(row.goal ?? 0),
      count: Number(row.count ?? 0),
      founderDays: Number(row.founder_days ?? 30),
      pilot: Array.isArray(row.pilot) ? row.pilot.map(String) : [],
    }));
  });
  return cache;
}

export function findPrelaunch(cities: PrelaunchCity[], city: string): PrelaunchCity | null {
  const key = norm(city);
  return key ? (cities.find((item) => norm(item.city) === key) ?? null) : null;
}

/** A cidade está em pré-lançamento e este bairro ainda não aceita pedidos? */
export function notOpenYet(cities: PrelaunchCity[], city: string, neighborhood: string): boolean {
  const found = findPrelaunch(cities, city);
  return Boolean(found && !inPilot(found, neighborhood));
}

export function inPilot(city: PrelaunchCity, neighborhood: string): boolean {
  if (isWholeCity(city.pilot)) return true;
  const key = norm(neighborhood);
  return key !== "" && city.pilot.some((name) => norm(name) === key);
}

export type WaitlistResult = { ok: true; open: boolean } | { ok: false; error: string };

export async function joinWaitlist(input: { name: string; phone: string; city: string; neighborhood: string; serviceId?: string }): Promise<WaitlistResult> {
  if (!supabase) return { ok: false, error: "Não conseguimos agora. Tente de novo." };
  const { data, error } = await supabase.rpc("join_waitlist", {
    p_name: input.name,
    p_phone: input.phone,
    p_city: input.city,
    p_neighborhood: input.neighborhood,
    p_service: input.serviceId ?? null,
    p_source: currentOrigin(),
  });
  if (error) return { ok: false, error: "Não conseguimos guardar. Confira a internet e tente de novo." };
  return { ok: true, open: Boolean((data as { open?: boolean } | null)?.open) };
}

/** Dias grátis que valem hoje para quem se cadastra. No lançamento valem os da Fundadora; vazio até saber, para nunca mostrar dois números. */
export function useTrialDays(): number | null {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    void Promise.all([prelaunchCities(), loadAppSettings()]).then(([list, settings]) => setDays(Math.max(settings.trialDays, list[0]?.founderDays ?? 0)));
  }, []);
  return days;
}

/** Faixa para as páginas de divulgação: "Seja Diarista Fundadora em ...". */
export function useFounderCampaign(): PrelaunchCity | null {
  const [city, setCity] = useState<PrelaunchCity | null>(null);
  useEffect(() => {
    void prelaunchCities().then((list) => setCity(list[0] ?? null));
  }, []);
  return city;
}
