// "Receber pelo app": a diarista faz o cadastro no Stripe para receber as faxinas pagas pelo app.
import { Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { FEE, formatMoney } from "@/lib/rules";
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

  if (state.ready) return <BalanceCard />;

  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="receber-titulo">
      <div className="flex items-start gap-3">
        <Wallet className="size-7 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h2 id="receber-titulo" className="text-[20px] font-extrabold leading-tight">Receber pelo app</h2>
          <p className="text-[15px] font-bold text-stone">
            A cliente paga pelo app e o dinheiro é seu depois da faxina, sem calote. O Lustrei fica com a partir de {FEE.minPct}%.
          </p>
        </div>
      </div>
      <WhenYouGetPaid />
      <Button variant="success" sending={busy} onClick={() => void start()}>
        {state.started ? "Terminar meu cadastro" : "Cadastrar minha conta"}
      </Button>
    </section>
  );
}

/** Quando o dinheiro chega: o prazo depende de como a cliente pagou. */
function WhenYouGetPaid() {
  return (
    <ul className="flex flex-col gap-1 rounded-2xl bg-mint p-3 text-[15px] font-bold">
      <li>
        <strong className="font-extrabold">Cliente pagou no Pix:</strong> o dinheiro fica disponível para você transferir 1 a 2 dias depois da faxina.
      </li>
      <li>
        <strong className="font-extrabold">Cliente pagou no cartão:</strong> o cartão só libera o dinheiro 30 dias depois que a cliente pagou. Até lá ele aparece como "a caminho".
      </li>
      <li>Passamos a sua parte 24 horas depois do fim da faxina, se a cliente não avisar que você faltou.</li>
    </ul>
  );
}

interface Balance {
  account: boolean;
  ready?: boolean;
  available: number;
  pending: number;
  upcoming: number;
  payouts: { amount: number; arrival: string; status: string }[];
}

const PAYOUT_STATUS: Record<string, string> = { paid: "caiu no banco", in_transit: "a caminho do banco", pending: "a caminho do banco", failed: "não deu certo", canceled: "cancelada" };

function BalanceCard() {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "sacar" | "painel">("");

  const load = async () => {
    const result = await callApi<Balance>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "receber_saldo" }) });
    if (result.ok) setBalance(result.data);
    else setError(result.error);
  };
  useEffect(() => void load(), []);

  const withdraw = async () => {
    if (!balance || !window.confirm(`Transferir ${formatMoney(balance.available)} para a sua conta no banco?`)) return;
    setBusy("sacar");
    const result = await callApi<{ amount: number; arrival: string }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "receber_sacar" }) });
    setBusy("");
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Pronto. ${formatMoney(result.data.amount)} chega no seu banco até ${new Date(result.data.arrival).toLocaleDateString("pt-BR")}.`);
    void load();
  };

  const openStripe = async () => {
    setBusy("painel");
    const result = await callApi<{ url: string }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "receber_painel" }) });
    setBusy("");
    if (result.ok) return void window.open(result.data.url, "_blank", "noopener");
    toast.error(result.error);
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="saldo-titulo">
      <div className="flex items-start gap-3">
        <Wallet className="size-7 shrink-0 text-primary" aria-hidden="true" />
        <h2 id="saldo-titulo" className="text-[20px] font-extrabold leading-tight">Seu dinheiro das faxinas</h2>
      </div>
      {error ? <p className="rounded-2xl bg-error-bg p-3 font-bold text-error-deep">{error}</p> : null}
      {!balance && !error ? <p className="text-stone">Carregando…</p> : null}
      {balance ? (
        <>
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-2xl bg-success-bg p-3">
              <dt className="text-[14px] font-bold text-success-deep">Pode transferir agora</dt>
              <dd className="text-[24px] font-extrabold">{formatMoney(balance.available)}</dd>
            </div>
            <div className="rounded-2xl bg-mist/40 p-3">
              <dt className="text-[14px] font-bold text-stone">A caminho</dt>
              <dd className="text-[24px] font-extrabold">{formatMoney(balance.pending)}</dd>
            </div>
            <div className="rounded-2xl bg-mist/40 p-3">
              <dt className="text-[14px] font-bold text-stone">De faxinas ainda por fazer</dt>
              <dd className="text-[24px] font-extrabold">{formatMoney(balance.upcoming)}</dd>
            </div>
          </dl>
          <Button variant="success" sending={busy === "sacar"} disabled={balance.available < 1 || busy !== ""} onClick={() => void withdraw()}>
            Transferir para o meu banco
          </Button>
          {balance.payouts.length ? (
            <ul className="flex flex-col gap-1 text-[15px] font-bold text-stone">
              {balance.payouts.map((item, index) => (
                <li key={index}>
                  {formatMoney(item.amount)} · {PAYOUT_STATUS[item.status] ?? item.status} · {new Date(item.arrival).toLocaleDateString("pt-BR")}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
      <WhenYouGetPaid />
      <button type="button" className="min-h-11 text-[15px] font-extrabold text-primary underline" disabled={busy !== ""} onClick={() => void openStripe()}>
        Ver extrato e conta do banco no Stripe
      </button>
    </section>
  );
}
