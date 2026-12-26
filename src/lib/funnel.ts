// Conta quantas pessoas chegam a cada passo do pedido. Só o total do dia: nada diz quem é a pessoa.
import { isDemoMarket } from "@/lib/market";
import { supabase } from "@/lib/supabase";

const KEY = "lustrei-passos";

/** Cada passo conta uma vez por visita. Se a conta falhar, o pedido segue normal. */
export function countStep(step: string): void {
  if (!supabase || isDemoMarket()) return;
  try {
    const seen = (window.sessionStorage.getItem(KEY) ?? "").split(",");
    if (seen.includes(step)) return;
    window.sessionStorage.setItem(KEY, [...seen, step].filter(Boolean).join(","));
  } catch {
    return; // Sem armazenamento não dá para saber se já contou.
  }
  void supabase.rpc("count_step", { p_step: step }).then(
    () => undefined,
    () => undefined,
  );
}
