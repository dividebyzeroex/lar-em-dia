// Painel: a visão financeira do Lustrei, buscada direto no Stripe (últimos 30 dias).
import { useCallback, useEffect, useState } from "react";
import { formatMoney } from "@/lib/rules";
import { callApi } from "@/lib/supabase";

interface Finance {
  since: string;
  groups: { label: string; count: number; gross: number; fees: number; refunded: number }[];
  gross: number;
  fees: number;
  refunded: number;
  toPros: number;
  net: number;
  owedToPros: number;
  heldForFaxinas: number;
  balance: { available: number; pending: number };
  payouts: { amount: number; arrival: string; status: string }[];
}

const STATUS: Record<string, string> = { paid: "caiu no banco", in_transit: "a caminho", pending: "a caminho", failed: "falhou", canceled: "cancelado" };
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

function Tile({ label, value, tone = "" }: { label: string; value: number; tone?: string }) {
  return (
    <div className={`rounded-2xl p-3 ${tone || "bg-mist/40"}`}>
      <p className="text-[14px] font-bold text-stone">{label}</p>
      <p className="text-[22px] font-extrabold">{formatMoney(value)}</p>
    </div>
  );
}

export function FinanceAdmin() {
  const [data, setData] = useState<Finance | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    const result = await callApi<Finance>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "financeiro" }) });
    setBusy(false);
    if (result.ok) {
      setData(result.data);
      setError("");
    } else setError(result.error);
  }, []);
  useEffect(() => void load(), [load]);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[16px] font-bold text-stone">
        Números buscados agora no Stripe, dos últimos 30 dias. Só entra o que tem a marca do Lustrei, porque a mesma conta Stripe recebe de outro negócio.
      </p>
      <button type="button" className="min-h-11 self-start rounded-[16px] border-2 border-mist px-4 text-[15px] font-extrabold" disabled={busy} onClick={() => void load()}>
        {busy ? "Buscando…" : "Atualizar"}
      </button>
      {error ? <p className="rounded-2xl bg-error-bg p-3 font-bold text-error-deep">{error}</p> : null}
      {data ? (
        <>
          <h3 className="text-[18px] font-extrabold">Desde {day(data.since)}</h3>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
            <Tile label="Recebido das clientes e diaristas" value={data.gross} />
            <Tile label="Taxas do Stripe" value={data.fees} />
            <Tile label="Devolvido" value={data.refunded} />
            <Tile label="Pix que você fez para as diaristas" value={data.toPros} />
            <Tile label="Fica com o Lustrei" value={data.net} tone="bg-success-bg" />
          </div>
          {data.groups.length ? (
            <table className="w-full text-left text-[15px]">
              <thead>
                <tr className="text-stone">
                  <th className="py-1">De onde veio</th>
                  <th className="py-1">Qtde.</th>
                  <th className="py-1">Recebido</th>
                  <th className="py-1">Taxa Stripe</th>
                </tr>
              </thead>
              <tbody>
                {data.groups.map((group) => (
                  <tr key={group.label} className="border-t border-mist font-bold">
                    <td className="py-1">{group.label}</td>
                    <td className="py-1">{group.count}</td>
                    <td className="py-1">{formatMoney(group.gross)}</td>
                    <td className="py-1">{formatMoney(group.fees)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-stone">Nenhum recebimento do Lustrei nesses 30 dias.</p>
          )}
          <h3 className="text-[18px] font-extrabold">Faxinas pagas no app, ainda sem o Pix da diarista</h3>
          <div className="grid grid-cols-2 gap-2">
            <Tile label="Pago pelas clientes" value={data.heldForFaxinas} />
            <Tile label="Parte das diaristas a passar" value={data.owedToPros} tone="bg-sol-tint" />
          </div>
          <h3 className="text-[18px] font-extrabold">Saldo da conta Stripe (inclui o outro negócio)</h3>
          <div className="grid grid-cols-2 gap-2">
            <Tile label="Disponível" value={data.balance.available} />
            <Tile label="A liberar" value={data.balance.pending} />
          </div>
          {data.payouts.length ? (
            <ul className="flex flex-col gap-1 text-[15px] font-bold text-stone">
              {data.payouts.map((item, index) => (
                <li key={index}>
                  Repasse para o seu banco: {formatMoney(item.amount)} · {STATUS[item.status] ?? item.status} · {day(item.arrival)}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
