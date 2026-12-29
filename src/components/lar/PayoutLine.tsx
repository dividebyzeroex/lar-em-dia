// Na tela do lance: quanto a diarista recebe, com a taxa do Lustrei e o acréscimo do dia.
import { formatMoney, quote } from "@/lib/rules";

export function PayoutLine({ price, date, ownClient, premium = false }: { price: number; date: string; ownClient: boolean; premium?: boolean }) {
  const q = quote({ lance: price, date, ownClient, premium });
  const bonus = q.proReceives - price * (1 - q.feePct / 100);
  return (
    <p className="rounded-2xl bg-mint p-3 text-[16px] font-bold text-primary">
      Você recebe <strong className="font-extrabold">{formatMoney(q.proReceives)}</strong>
      {bonus > 0.004 ? `, já com ${formatMoney(bonus)} a mais porque a procura para esse dia é maior` : ""}. A cliente paga pelo app e o Lustrei fica com {q.feePct}%
      {ownClient ? ", a menor taxa, porque a cliente é sua" : ""}. O dinheiro cai na sua conta depois da faxina.
    </p>
  );
}
