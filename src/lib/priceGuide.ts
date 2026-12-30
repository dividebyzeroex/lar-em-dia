// Quanto as diaristas costumam pedir por uma casa daquele tamanho. Sem preços bastantes, vale o "a partir de".
import { useEffect, useState } from "react";
import type { ServiceType } from "./model";
import { liveEnabled, supabase } from "./supabase";

interface Row {
  s: string;
  q: number;
  b: number;
  lo: number;
  hi: number;
}

let cache: Promise<Row[]> | null = null;
function load(): Promise<Row[]> {
  if (!liveEnabled || !supabase) return Promise.resolve([]);
  cache ??= Promise.resolve(supabase.rpc("price_guide")).then(
    ({ data, error }) => (error || !Array.isArray(data) ? [] : (data as Row[])),
    () => [],
  );
  return cache;
}

export interface Estimate {
  /** "costuma custar" ou "a partir de". */
  label: string;
  value: string;
}

export function usePriceGuide(): (type: ServiceType, bedrooms: number, bathrooms: number) => Estimate {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    let alive = true;
    void load().then((list) => alive && setRows(list));
    return () => {
      alive = false;
    };
  }, []);
  return (type, bedrooms, bathrooms) => {
    const row = rows.find((item) => item.s === type.id && item.q === bedrooms && item.b === bathrooms);
    if (!row) return { label: "a partir de", value: `R$ ${type.minPrice}` };
    return { label: "costuma custar", value: row.hi > row.lo ? `R$ ${row.lo} a ${row.hi}` : `R$ ${row.lo}` };
  };
}
