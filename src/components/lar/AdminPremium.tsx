// Painel: quem pediu para entrar na faxina premium. A equipe confere o atestado ao vivo (nada é guardado), marca a taxa e aprova.
import { Gem } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR } from "@/lib/admin";
import { useAdminLive } from "@/lib/adminLive";
import { firstName, whatsappLink } from "@/lib/model";
import { PREMIUM_REFERENCES } from "@/lib/premium";
import { cn } from "@/lib/utils";

interface PremiumRow {
  id: string;
  name: string;
  phone: string;
  slug: string | null;
  requested_at: string;
  experience: string[] | null;
  years: string;
  note: string;
  identity_at: string | null;
  references: number;
  rating: number | null;
  certificate_at: string | null;
  fee_paid_at: string | null;
  approved_at: string | null;
  refused_at: string | null;
  refused_reason: string;
}

const pill = (ok: boolean) => cn("rounded-full px-2.5 py-0.5 text-[14px] font-extrabold", ok ? "bg-success-bg text-success-deep" : "bg-sol-tint text-warning");
const button = "min-h-11 rounded-full border-2 border-mist px-4 text-[15px] font-extrabold";

const ask = (row: PremiumRow) =>
  `Oi, ${firstName(row.name)}! Aqui é a equipe do Lustrei. Recebemos seu pedido para a faxina premium. Vamos fazer uma chamada de vídeo rápida para você mostrar o atestado de antecedentes (é grátis no site da Polícia Civil, a SSP). Não precisa mandar foto do documento. Qual horário é bom para você?`;

export function PremiumAdmin() {
  const [rows, setRows] = useState<PremiumRow[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await adminCall<PremiumRow[]>("admin_premium");
    setError(result.error ?? "");
    if (result.data) setRows(result.data);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  const set = async (row: PremiumRow, what: "atestado" | "taxa" | "aprovar" | "recusar", on: boolean) => {
    let reason = "";
    if (what === "recusar" && on) {
      reason = window.prompt(`Por que não entra agora? ${firstName(row.name)} vai ler.`) ?? "";
      if (!reason.trim()) return;
    }
    if (what === "aprovar" && !on && !window.confirm(`Tirar ${row.name} do Premium?`)) return;
    const result = await adminCall<boolean>("admin_premium_set", { p_id: row.id, p_what: what, p_on: on, p_reason: reason });
    if (result.error) return void toast.error(result.error);
    toast.success("Salvo.");
    void load();
  };

  const waiting = (rows ?? []).filter((row) => !row.approved_at && !row.refused_at).length;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[16px] font-bold text-stone">
        Diaristas que pediram para entrar na faxina premium. Para aprovar: identidade conferida, atestado de antecedentes visto em chamada de vídeo, e pelo menos {PREMIUM_REFERENCES} referências publicadas de casas de alto padrão. A taxa de entrada, marque quando receber.
      </p>
      {error ? <p className="rounded-2xl bg-error-bg p-3 font-bold text-error-deep">{error}</p> : null}
      {rows === null ? <p className="text-stone">Carregando…</p> : null}
      {rows && rows.length === 0 ? <p className="text-stone">Ninguém pediu ainda.</p> : null}
      {rows && rows.length > 0 ? <p className="text-[16px] font-extrabold">{waiting === 1 ? "1 pedido esperando" : `${waiting} pedidos esperando`}</p> : null}
      {(rows ?? []).map((row) => (
        <article key={row.id} className="card-lar flex flex-col gap-2 p-4">
          <div className="flex items-center gap-2">
            <Gem className="size-5 text-primary" aria-hidden="true" />
            <h3 className="flex-1 text-[18px] font-extrabold">{row.name}</h3>
            <span className={pill(Boolean(row.approved_at))}>{row.approved_at ? "No Premium" : row.refused_at ? "Recusada" : "Esperando"}</span>
          </div>
          <p className="text-[15px] font-bold text-stone">
            Pediu em {dateBR(row.requested_at)} · {row.years}
            {row.rating ? ` · nota ${String(row.rating).replace(".", ",")}` : " · sem nota ainda"}
          </p>
          <p className="text-[15px]">{(row.experience ?? []).join(", ")}</p>
          {row.note ? <p className="text-[15px] italic">“{row.note}”</p> : null}
          <div className="flex flex-wrap gap-1.5">
            <span className={pill(Boolean(row.identity_at))}>Identidade {row.identity_at ? "conferida" : "não conferida"}</span>
            <span className={pill(Boolean(row.certificate_at))}>Atestado {row.certificate_at ? "visto" : "não visto"}</span>
            <span className={pill(row.references >= PREMIUM_REFERENCES)}>{row.references} {row.references === 1 ? "referência" : "referências"}</span>
            <span className={pill(Boolean(row.fee_paid_at))}>Taxa {row.fee_paid_at ? "paga" : "não paga"}</span>
          </div>
          {row.refused_at && row.refused_reason ? <p className="text-[15px] font-bold text-error-deep">Motivo: {row.refused_reason}</p> : null}
          <div className="flex flex-wrap gap-2">
            <a className={cn(button, "flex items-center")} href={whatsappLink(row.phone, ask(row))} target="_blank" rel="noreferrer">
              Chamar no WhatsApp
            </a>
            <button type="button" className={button} onClick={() => void set(row, "atestado", !row.certificate_at)}>
              {row.certificate_at ? "Desmarcar atestado" : "Vi o atestado"}
            </button>
            <button type="button" className={button} onClick={() => void set(row, "taxa", !row.fee_paid_at)}>
              {row.fee_paid_at ? "Desmarcar taxa" : "Taxa paga"}
            </button>
            {row.approved_at ? (
              <button type="button" className={cn(button, "text-error")} onClick={() => void set(row, "aprovar", false)}>
                Tirar do Premium
              </button>
            ) : (
              <>
                <button type="button" className={cn(button, "border-success text-success")} onClick={() => void set(row, "aprovar", true)}>
                  Aprovar
                </button>
                {row.refused_at ? null : (
                  <button type="button" className={cn(button, "text-error")} onClick={() => void set(row, "recusar", true)}>
                    Recusar
                  </button>
                )}
              </>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
