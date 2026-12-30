// As duas contas lado a lado: quanto a cliente paga e quanto a diarista recebe.
import { useAppPay, split, type Split } from "@/lib/appPay";
import { formatMoney } from "@/lib/rules";

export function TwoPrices({ client, pro }: { client: number; pro: number }) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      <div className="rounded-2xl bg-mist/60 p-3">
        <dt className="text-[16px] font-bold text-stone">A cliente paga</dt>
        <dd className="text-[24px] font-extrabold leading-tight">{formatMoney(client)}</dd>
      </div>
      <div className="rounded-2xl bg-success-bg p-3 text-success-deep">
        <dt className="text-[16px] font-bold">Você recebe</dt>
        <dd className="text-[28px] font-extrabold leading-tight">{formatMoney(pro)}</dd>
      </div>
    </dl>
  );
}

export function PayoutLine({ price, date, asked, ownClient = false, premium = false }: { price: number; date: string; asked?: string; ownClient?: boolean; premium?: boolean }) {
  const [state] = useAppPay();
  if (!state) return null;
  if (!state.on) return <p className="text-[16px] font-bold text-stone">A cliente paga esse valor direto para você, no Pix, depois da faxina.</p>;
  const q = split({ lance: price, date, asked, ownClient, premium } satisfies Split);
  return (
    <div className="flex flex-col gap-2">
      <TwoPrices client={q.clientPays} pro={q.proReceives} />
      <p className="text-[16px] leading-snug">
        A taxa do Lustrei é {q.feePct}%{ownClient ? ", a menor, porque a cliente é sua" : ""}.
        {q.demandPct > 0 ? ` Neste dia a cliente paga ${q.demandPct}% a mais, e metade disso é sua.` : ""} Se ela pagar no Pix, fazemos o seu em até 3 dias úteis depois da faxina. Se pagar no cartão, cerca de 30 dias depois do pagamento. Você não cobra nada da cliente.
      </p>
    </div>
  );
}

/** Só o que ela recebe, para listas. Sem o pagamento pela aplicação, é o valor inteiro. */
export function useProGets(): (input: Split) => number {
  const [state] = useAppPay();
  return (input) => (state?.on ? split(input).proReceives : input.lance);
}
