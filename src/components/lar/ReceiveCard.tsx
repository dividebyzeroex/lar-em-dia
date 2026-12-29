// "Receber pelo app": a diarista faz o cadastro no Stripe para receber as faxinas pagas pelo app.
import { Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { FEE } from "@/lib/rules";
import { callApi, supabase } from "@/lib/supabase";

interface Payout {
  on: boolean;
  ready: boolean;
  started: boolean;
}

export function ReceiveCard() {
  const [state, setState] = useState<Payout | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void supabase.rpc("my_payout").then(async ({ data, error }) => {
      if (error || !data) return;
      const payout = data as Payout;
      setState(payout);
      // Voltou do cadastro no Stripe: confere se já pode receber.
      if (payout.on && payout.started && !payout.ready) {
        const check = await callApi<{ ready?: boolean }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "receber_conferir" }) });
        if (check.ok && check.data.ready) setState({ ...payout, ready: true });
      }
    });
  }, []);

  // A cobrança pelo app ainda está desligada no banco: não mostra nada.
  if (!state?.on) return null;

  const start = async () => {
    setBusy(true);
    const result = await callApi<{ url?: string }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "receber" }) });
    if (result.ok && result.data.url) return void window.location.assign(result.data.url);
    setBusy(false);
    toast.error(result.ok ? "Não deu para abrir agora. Tente de novo." : result.error);
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="receber-titulo">
      <div className="flex items-start gap-3">
        <Wallet className="size-7 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h2 id="receber-titulo" className="text-[20px] font-extrabold leading-tight">{state.ready ? "Você já recebe pelo app" : "Receber pelo app"}</h2>
          <p className="text-[15px] font-bold text-stone">
            {state.ready
              ? "As faxinas pagas pelo app caem na sua conta depois de cada faxina."
              : `A cliente paga pelo app e o dinheiro cai na sua conta depois da faxina, sem calote. O Lustrei fica com a partir de ${FEE.minPct}%.`}
          </p>
        </div>
      </div>
      {state.ready ? null : (
        <Button variant="success" sending={busy} onClick={() => void start()}>
          {state.started ? "Terminar meu cadastro" : "Cadastrar minha conta"}
        </Button>
      )}
    </section>
  );
}
