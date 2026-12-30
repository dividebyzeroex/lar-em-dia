// Na tela do preço: quanto a diarista recebe, com a taxa do Lustrei e o acréscimo do dia.
import { useAppPay } from "@/lib/appPay";
import { formatMoney, quote } from "@/lib/rules";

export function PayoutLine({ price, date, ownClient, premium = false }: { price: number; date: string; ownClient: boolean; premium?: boolean }) {
  const [state] = useAppPay();
  if (!state) return null;
  // Quem não ligou o "Receber pelo app" recebe direto da cliente, sem taxa.
  if (!state.ready) return <p className="text-[16px] font-bold text-stone">A cliente paga esse valor direto para você, no Pix, depois da faxina.</p>;
  const q = quote({ lance: price, date, ownClient, premium });
  const bonus = q.proReceives - price * (1 - q.feePct / 100);
  return (
    <p className="rounded-2xl bg-mint p-3 text-[16px] font-bold text-primary">
      Você recebe <strong className="font-extrabold">{formatMoney(q.proReceives)}</strong>
      {bonus > 0.004 ? `, já com ${formatMoney(bonus)} a mais pela procura nesse dia` : ""}. A cliente paga no app e a taxa do Lustrei é {q.feePct}%
      {ownClient ? ", a menor, porque a cliente é sua" : ""}. Fazemos o seu Pix em até 3 dias depois da faxina. Se ela pagar no cartão, cerca de 30 dias depois que ela pagou.
    </p>
  );
}
