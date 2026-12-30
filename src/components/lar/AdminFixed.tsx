// Painel: diaristas fixas (convites, planos ativos e encerrados).
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR } from "@/lib/admin";
import { everyTextStart } from "@/lib/fixed";
import { firstName, formatBRLShort, hour, whatsappLink } from "@/lib/model";
import { useAdminLive } from "@/lib/adminLive";

interface FixedRow {
  id: string;
  status: "convite" | "ativa" | "recusada" | "vencida" | "encerrada";
  client: string;
  client_phone: string;
  pro: string;
  pro_phone: string;
  every: number;
  date: string;
  start: string;
  value: number;
  neighborhood: string;
  ended_by: string | null;
  next: string | null;
  missing: number;
}

const STATUS: Record<FixedRow["status"], string> = { convite: "Esperando a diarista responder", ativa: "Ativa", recusada: "A diarista não pôde", vencida: "Convite sem resposta", encerrada: "Encerrada" };

export function FixedAdmin() {
  const [rows, setRows] = useState<FixedRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const result = await adminCall<FixedRow[]>("admin_fixed_plans");
    setError(result.error);
    if (!result.error) setRows(result.data ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(load);

  if (!rows || rows.length === 0) {
    return <p className="card-lar p-4 text-[17px] text-stone">{error ? `Não conseguimos carregar. ${error}` : rows ? "Nenhuma diarista fixa ainda. Quando uma cliente convidar a diarista para vir sempre, aparece aqui." : "Carregando…"}</p>;
  }
  const end = async (row: FixedRow) => {
    if (!window.confirm(`Encerrar as faxinas fixas de ${row.client} com ${row.pro}? ${row.status === "ativa" ? "As faxinas de hoje e de amanhã continuam, e as duas são avisadas." : ""}`)) return;
    const result = await adminCall<boolean>("admin_fixed_end", { p_plan: row.id });
    if (result.error) return void toast.error(result.error);
    toast.success("Encerrado.");
    void load();
  };
  const link = "flex min-h-11 items-center text-[16px] font-extrabold text-primary underline underline-offset-4";

  return (
    <section className="flex flex-col gap-3" aria-labelledby="fixas-admin">
      <h2 id="fixas-admin" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        Diaristas fixas
      </h2>
      <p className="text-[16px] text-stone">Ativas: {rows.filter((row) => row.status === "ativa").length}. Esperando resposta: {rows.filter((row) => row.status === "convite").length}.</p>
      {rows.map((row) => {
        const live = row.status === "ativa" || row.status === "convite";
        return (
          <article key={row.id} className="card-lar flex flex-col gap-1 p-4">
            <h3 className="text-[18px] font-extrabold">
              {row.client} com {row.pro}
            </h3>
            <p className="text-[16px]">
              {everyTextStart(row.every)}, às {hour(row.start.slice(0, 5))}, {formatBRLShort(Number(row.value))} · {row.neighborhood}
            </p>
            <p className="text-[16px] font-bold text-stone">
              {STATUS[row.status]}
              {row.ended_by ? ` por ${row.ended_by}` : ""}
              {row.next ? ` · próxima ${dateBR(row.next)}` : row.status === "convite" ? ` · primeiro dia ${dateBR(row.date)}` : ""}
            </p>
            {row.missing > 0 && row.status === "ativa" ? <p className="text-[16px] font-bold text-warning">{row.missing === 1 ? "1 data" : `${row.missing} datas`} em que a diarista não pode.</p> : null}
            {live ? (
              <div className="flex flex-wrap gap-x-5">
                <a className={link} href={whatsappLink(row.client_phone, `Oi, ${firstName(row.client)}! Aqui é do Lustrei.`)} target="_blank" rel="noopener noreferrer">
                  WhatsApp da cliente
                </a>
                <a className={link} href={whatsappLink(row.pro_phone, `Oi, ${firstName(row.pro)}! Aqui é do Lustrei.`)} target="_blank" rel="noopener noreferrer">
                  WhatsApp da diarista
                </a>
                <button type="button" className="min-h-11 text-[16px] font-extrabold text-error-deep underline underline-offset-4" onClick={() => void end(row)}>
                  Encerrar
                </button>
              </div>
            ) : null}
          </article>
        );
      })}
    </section>
  );
}
