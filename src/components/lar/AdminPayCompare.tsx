// Painel: os pedidos com o pagamento pelo app ligado e desligado, lado a lado, e quem parou no pagamento.
import { MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { adminCall, dateBR, dateTimeBR } from "@/lib/admin";
import { whatsappLink } from "@/lib/model";
import { formatMoney } from "@/lib/rules";

interface Side {
  /** Pedidos já encerrados. Os abertos ficam em waiting. */
  requests: number;
  priced: number;
  closed: number;
  opened: number;
  paid: number;
  waiting: number;
}
interface Data {
  on: Side;
  off: Side;
  mixed: number;
  changes: { on: boolean; at: string }[];
  stopped: { id: string; client: string; phone: string | null; date: string; price: number; method: "pix" | "card"; at: string; open: boolean; express: boolean }[];
}

/** Pedidos com preço em cada lado antes de comparar. */
const ENOUGH = 10;
const pct = (part: number, total: number) => (total > 0 ? ` (${Math.round((part / total) * 100)}%)` : "");

export function PayCompareAdmin() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await adminCall<Data>("admin_pay_compare");
    setError(result.error ? "Não deu para abrir o quadro. Se a query dele ainda não foi rodada no Supabase, é isso que falta." : "");
    if (result.data) setData(result.data);
  }, []);
  useEffect(() => void load(), [load]);

  if (error) return <p className="rounded-2xl bg-error-bg p-4 font-bold text-error-deep">{error}</p>;
  if (!data) return <p className="p-4 font-semibold text-stone">Carregando…</p>;

  const { on, off } = data;
  const ready = on.priced >= ENOUGH && off.priced >= ENOUGH;
  const missing = [on.priced < ENOUGH ? `${ENOUGH - on.priced} com a chave ligada` : "", off.priced < ENOUGH ? `${ENOUGH - off.priced} com ela desligada` : ""].filter(Boolean).join(" e ");
  const now = data.changes[0];
  const rows: [string, string, string][] = [
    ["Pedidos encerrados", String(on.requests), String(off.requests)],
    ["Receberam preço", `${on.priced}${pct(on.priced, on.requests)}`, `${off.priced}${pct(off.priced, off.requests)}`],
    ["Abriram o pagamento", String(on.opened), "não tem"],
    ["Pagaram no app", String(on.paid), "não tem"],
    ["Fecharam a faxina", `${on.closed}${pct(on.closed, on.priced)}`, `${off.closed}${pct(off.closed, off.priced)}`],
  ];

  return (
    <section className="flex flex-col gap-4" aria-label="Pagamento: ligado x desligado">
      <div className="card-lar p-4">
        <p className="text-[19px] font-extrabold leading-snug">
          {ready
            ? `De cada 100 clientes com preço, fecham ${Math.round((on.closed / on.priced) * 100)} com a chave ligada e ${Math.round((off.closed / off.priced) * 100)} com ela desligada.`
            : `Ainda não dá para comparar. Faltam pedidos com preço: ${missing}.`}
        </p>
        <p className="mt-1 text-[16px] text-stone">{ready ? "Com poucos pedidos, só uma diferença grande quer dizer alguma coisa." : `Com menos de ${ENOUGH} de cada lado, a diferença é quase sorte.`}</p>
        {now ? <p className="mt-2 text-[16px] font-bold">Agora a chave está {now.on ? "ligada" : "desligada"}, desde {dateTimeBR(now.at)}.</p> : null}
      </div>

      <div className="card-lar p-4">
        <table className="w-full text-left text-[16px]">
          <thead>
            <tr className="border-b-2 border-mist">
              <th scope="col" className="py-2 pr-2"><span className="sr-only">Etapa</span></th>
              <th scope="col" className="py-2 pr-2 font-extrabold">Ligado</th>
              <th scope="col" className="py-2 font-extrabold">Desligado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, a, b]) => (
              <tr key={label} className="border-b border-mist last:border-0">
                <th scope="row" className="py-3 pr-2 font-semibold">{label}</th>
                <td className="py-3 pr-2 font-extrabold">{a}</td>
                <td className="py-3 font-extrabold">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-[15px] text-stone">
          Conta a posição da chave quando a cliente fez o pedido, normal ou express. A porcentagem de “Fecharam” é sobre quem recebeu preço.
          {on.waiting + off.waiting > 0 ? ` Ainda abertos, fora da conta: ${on.waiting + off.waiting}.` : ""}
          {data.mixed > 0 ? ` A chave mudou no meio, fora da conta: ${data.mixed}.` : ""}
        </p>
      </div>

      <h3 className="font-display text-[20px] font-extrabold">Pararam no pagamento{data.stopped.length > 0 ? `: ${data.stopped.length}` : ""}</h3>
      {data.stopped.length === 0 ? <p className="rounded-2xl bg-card p-4 font-semibold text-stone">Ninguém. A cliente entra aqui 30 minutos depois de abrir o pagamento e não pagar.</p> : null}
      {data.stopped.map((row) => (
        <div key={row.id} className="card-lar flex flex-col gap-1 p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[18px] font-extrabold">{row.client || "Cliente"}</p>
            <p className="shrink-0 text-[20px] font-extrabold">{formatMoney(Number(row.price))}</p>
          </div>
          <p className="text-[15px] font-semibold text-stone">
            {row.express ? "Express" : "Faxina"} de {dateBR(row.date)}. Abriu o {row.method === "card" ? "cartão" : "Pix"} em {dateTimeBR(row.at)}. {row.open ? "Ainda pode pagar." : "O pedido já encerrou."}
          </p>
          {row.phone ? (
            <a
              className="flex min-h-11 items-center gap-2 font-extrabold text-primary"
              target="_blank"
              rel="noreferrer"
              href={whatsappLink(row.phone, `Oi${row.client ? `, ${row.client}` : ""}! Aqui é do Lustrei. Vi que você escolheu a diarista, mas não terminou o pagamento. Aconteceu alguma coisa? A sua resposta ajuda a gente a melhorar.`)}
            >
              <MessageCircle className="size-5" aria-hidden="true" /> Perguntar o motivo
            </a>
          ) : null}
        </div>
      ))}
    </section>
  );
}
