// "Como você recebe": a cliente paga pela aplicação e o Lustrei faz o Pix para a diarista depois da faxina.
import { Link } from "@tanstack/react-router";
import { Wallet } from "lucide-react";
import { useEffect } from "react";
import { TwoPrices } from "@/components/lar/PayoutLine";
import { split, useAppPay } from "@/lib/appPay";
import { DEMAND, FEE } from "@/lib/rules";

const EXAMPLE = split({ lance: 200, date: "2099-01-07" });

export function ReceiveCard() {
  const [state] = useAppPay();
  useEffect(() => {
    if (state && window.location.hash === "#receber") document.getElementById("receber")?.scrollIntoView();
  }, [state]);
  if (!state) return null;
  // Desligado no painel: a cliente paga direto para ela.
  if (!state.on) {
    return (
      <section id="receber" className="card-lar flex scroll-mt-24 flex-col gap-3 p-4" aria-labelledby="receber-titulo">
        <div className="flex items-start gap-3">
          <Wallet className="size-7 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h2 id="receber-titulo" className="text-[20px] font-extrabold leading-tight">Como você recebe</h2>
            <p className="text-[16px]">A cliente paga direto para você, no Pix, depois da faxina. O Lustrei não fica com nada desse valor. No fim, toque em “Terminei, cobrar” para mostrar o seu Pix.</p>
          </div>
        </div>
        {state.hasPix ? null : (
          <Link to="/diarista/perfil" className="flex min-h-14 items-center justify-center rounded-[18px] bg-primary px-5 text-[18px] font-extrabold text-primary-foreground">
            Cadastrar minha chave Pix
          </Link>
        )}
      </section>
    );
  }
  return (
    <section id="receber" className="card-lar flex scroll-mt-24 flex-col gap-3 p-4" aria-labelledby="receber-titulo">
      <div className="flex items-start gap-3">
        <Wallet className="size-7 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h2 id="receber-titulo" className="text-[20px] font-extrabold leading-tight">Como você recebe</h2>
          <p className="text-[16px]">A cliente paga ao Lustrei antes da faxina. Depois da faxina, fazemos o seu Pix. Exemplo:</p>
        </div>
      </div>
      <TwoPrices client={EXAMPLE.clientPays} pro={EXAMPLE.proReceives} />
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[16px]">
        <li>
          <strong className="font-extrabold">Taxa de {FEE.basePct}%.</strong> Se a cliente pediu pela sua página, {FEE.ownClientPct}%. Você sempre vê o que recebe antes de mandar o preço.
        </li>
        <li>
          <strong className="font-extrabold">Cliente pagou no Pix:</strong> você recebe em até 3 dias úteis depois da faxina.
        </li>
        <li>
          <strong className="font-extrabold">Cliente pagou no cartão:</strong> você recebe cerca de 30 dias depois que ela pagou, quando o cartão libera o dinheiro. A data aparece na faxina.
        </li>
        <li>
          O dinheiro vai por Pix para a chave do seu perfil.
        </li>
        <li>
          Pedido para o mesmo dia, para o dia seguinte ou fim de semana: a cliente paga de {DEMAND.tomorrowPct}% a {DEMAND.todayPct}% a mais, e metade é sua.
        </li>
        <li>Se ela desistir em cima da hora, você recebe uma parte.</li>
        <li>
          <strong className="font-extrabold">Não cobre nada por fora.</strong> A cliente já pagou o valor final. Cobrar de novo segura o seu Pix e pode suspender a sua conta.
        </li>
        <li>As clientes que você mesma anota na agenda continuam pagando direto para você, sem taxa.</li>
      </ul>
      {state.hasPix ? null : (
        <Link to="/diarista/perfil" className="flex min-h-14 items-center justify-center rounded-[18px] bg-primary px-5 text-[18px] font-extrabold text-primary-foreground">
          Cadastrar minha chave Pix
        </Link>
      )}
    </section>
  );
}
