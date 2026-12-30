// A diarista recebe pelo app? "on": o pagamento pelo app está ligado no painel. "ready": ela aceitou a taxa e tem chave Pix.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";

export interface AppPayState {
  on: boolean;
  ready: boolean;
  hasPix: boolean;
}

export function useAppPay(): [AppPayState | null, () => Promise<void>] {
  const [state, setState] = useState<AppPayState | null>(null);
  const load = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase.rpc("my_payout");
    const row = data as { on?: boolean; ready?: boolean; has_pix?: boolean } | null;
    if (row) setState({ on: row.on === true, ready: row.ready === true, hasPix: row.has_pix === true });
  }, []);
  useEffect(() => void load(), [load]);
  return [state, load];
}
