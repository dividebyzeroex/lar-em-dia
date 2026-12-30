// O preço de uma faxina do Lustrei para a diarista: quanto a cliente paga e quanto ela recebe, já sem a taxa.
import { useCallback, useEffect, useState } from "react";
import { quote, type Quote } from "./rules";
import { supabase } from "./supabase";

export interface AppPayState {
  /** Pagamento pela aplicação ligado no painel. */
  on: boolean;
  hasPix: boolean;
}

let known: AppPayState | null = null;

export function useAppPay(): [AppPayState | null, () => Promise<void>] {
  const [state, setState] = useState<AppPayState | null>(known);
  const load = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.rpc("my_payout");
    const row = data as { on?: boolean; has_pix?: boolean } | null;
    if (!row) return;
    known = { on: row.on === true, hasPix: row.has_pix === true };
    setState(known);
  }, []);
  useEffect(() => void load(), [load]);
  return [state, load];
}

export interface Split {
  lance: number;
  date: string;
  /** Quando a cliente pediu: o acréscimo do dia conta daí, e o preço não muda depois. */
  asked?: string | undefined;
  ownClient?: boolean;
  premium?: boolean;
}

export function split(input: Split): Quote {
  const asked = input.asked ? new Date(input.asked) : new Date();
  return quote({ lance: input.lance, date: input.date, ownClient: input.ownClient === true, premium: input.premium === true, now: Number.isNaN(asked.getTime()) ? new Date() : asked });
}
