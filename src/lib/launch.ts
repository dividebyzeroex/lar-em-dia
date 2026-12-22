import { useEffect, useState } from "react";
// Pré-lançamento: cidades onde as diaristas já se cadastram, mas os pedidos ainda não abriram.
import { currentOrigin } from "./origin";
import { liveEnabled, supabase } from "./supabase";

export interface PrelaunchCity {
  city: string;
  goal: number;
  count: number;
  founderDays: number;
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
    }));
  });
  return cache;
}

export function findPrelaunch(cities: PrelaunchCity[], city: string): PrelaunchCity | null {
  const key = norm(city);
  return key ? (cities.find((item) => norm(item.city) === key) ?? null) : null;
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

/** Faixa para as páginas de divulgação: "Seja Diarista Fundadora em ...". */
export function useFounderCampaign(): PrelaunchCity | null {
  const [city, setCity] = useState<PrelaunchCity | null>(null);
  useEffect(() => {
    void prelaunchCities().then((list) => setCity(list[0] ?? null));
  }, []);
  return city;
}
