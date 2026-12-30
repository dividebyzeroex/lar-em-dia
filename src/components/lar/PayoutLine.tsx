// Na tela do lance: quanto a diarista recebe, com a taxa do Lustrei e o acréscimo do dia.
import { useEffect, useState } from "react";
import { formatMoney, quote } from "@/lib/rules";
import { supabase } from "@/lib/supabase";

export function PayoutLine({ price, date, ownClient, premium = false }: { price: number; date: string; ownClient: boolean; premium?: boolean }) {
  // Só para quem já recebe pelo app; as outras seguem recebendo direto da cliente, como hoje.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!supabase) return;
    void supabase.rpc("my_payout").then(({ data }) => {
      const payout = data as { on?: boolean; ready?: boolean } | null;
      setReady(Boolean(payout?.on && payout?.ready));
    });
  }, []);
  const q = quote({ lance: price, date, ownClient, premium });
  const bonus = q.proReceives - price * (1 - q.feePct / 100);
  if (!ready) return null;
  return (
    <p className="rounded-2xl bg-mint p-3 text-[16px] font-bold text-primary">
      Você recebe <strong className="font-extrabold">{formatMoney(q.proReceives)}</strong>
      {bonus > 0.004 ? `, já com ${formatMoney(bonus)} a mais porque a procura para esse dia é maior` : ""}. A cliente paga pelo app e o Lustrei fica com {q.feePct}%
      {ownClient ? ", a menor taxa, porque a cliente é sua" : ""}. Se ela pagar no Pix, você pode transferir 1 a 2 dias depois da faxina; no cartão, 30 dias depois que ela pagou.
    </p>
  );
}
