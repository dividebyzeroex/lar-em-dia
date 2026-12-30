// "Receber pelo app": a diarista liga, a cliente paga antes no app e o Lustrei faz o Pix para ela depois da faxina.
import { Link } from "@tanstack/react-router";
import { Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { useAppPay } from "@/lib/appPay";
import { errorMessage } from "@/lib/market";
import { DEMAND, FEE, formatMoney, quote } from "@/lib/rules";
import { supabase } from "@/lib/supabase";

const EXAMPLE = 200;

export function ReceiveCard() {
  const [state, reload] = useAppPay();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (state && window.location.hash === "#receber") document.getElementById("receber")?.scrollIntoView();
  }, [state]);

  // O pagamento pelo app está desligado no painel: não mostra nada.
  if (!state?.on) return null;

  const change = async (on: boolean) => {
    if (!on && !window.confirm("Desligar? As próximas clientes voltam a pagar direto para você, no Pix. O que já foi pago no app continua certo.")) return;
    setBusy(true);
    const { error } = await supabase!.rpc("set_app_pay", { p_on: on });
    setBusy(false);
    if (error) return void toast.error(errorMessage(error.message));
    toast.success(on ? "Ligado. As próximas clientes pagam no app." : "Desligado. As clientes pagam direto para você.");
    void reload();
  };

  const normal = quote({ lance: EXAMPLE, date: "2099-01-07" });
  return (
    <section id="receber" className="card-lar flex scroll-mt-24 flex-col gap-3 p-4" aria-labelledby="receber-titulo">
      <div className="flex items-start gap-3">
        <Wallet className="size-7 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h2 id="receber-titulo" className="text-[20px] font-extrabold leading-tight">
            {state.ready ? "Você recebe pelo app" : "Quer receber pelo app?"}
          </h2>
          <p className="text-[16px] font-bold text-stone">
            {state.ready ? "A cliente paga antes, e o Lustrei faz o Pix para você depois da faxina." : "A cliente paga antes da faxina. Você não precisa cobrar ninguém."}
          </p>
        </div>
      </div>
      <ul className="flex flex-col gap-2 rounded-2xl bg-mint p-3 text-[16px] font-bold">
        <li>
          <strong className="font-extrabold">Taxa de {FEE.basePct}%.</strong> Na faxina de {formatMoney(EXAMPLE)}, você recebe {formatMoney(normal.proReceives)}. Se a cliente veio pela sua página, a taxa é {FEE.ownClientPct}%.
        </li>
        <li>
          <strong className="font-extrabold">Dia de muita procura paga mais.</strong> Hoje, amanhã e fim de semana, a cliente paga de {DEMAND.tomorrowPct}% a {DEMAND.todayPct}% a mais, e metade disso é sua.
        </li>
        <li>
          <strong className="font-extrabold">Pagou no Pix:</strong> você recebe em até 3 dias depois da faxina.
        </li>
        <li>
          <strong className="font-extrabold">Pagou no cartão:</strong> você recebe cerca de 30 dias depois que ela pagou.
        </li>
        <li>
          <strong className="font-extrabold">Ela desistiu em cima da hora:</strong> você recebe uma parte, porque reservou o dia.
        </li>
        <li>O Pix vai para a chave do seu perfil. A mensalidade do plano continua igual.</li>
      </ul>
      {state.ready ? (
        <button type="button" disabled={busy} onClick={() => void change(false)} className="min-h-11 text-[16px] font-extrabold text-primary underline underline-offset-4">
          Desligar e receber direto da cliente
        </button>
      ) : state.hasPix ? (
        <>
          <Button variant="success" sending={busy} onClick={() => void change(true)}>
            Aceito a taxa e quero ligar
          </Button>
          <p className="text-[15px] font-bold text-stone">
            Se não ligar, nada muda: a cliente paga direto para você, no Pix, sem taxa. Ao ligar, você aceita as regras dos <Link to="/termos" className="underline">termos</Link>.
          </p>
        </>
      ) : (
        <Link to="/diarista/perfil" className="flex min-h-14 items-center justify-center rounded-[18px] bg-primary px-5 text-[18px] font-extrabold text-primary-foreground">
          Cadastrar minha chave Pix primeiro
        </Link>
      )}
    </section>
  );
}
