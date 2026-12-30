// Painel: referências de clientes antigas. A equipe confere as suspeitas, publica ou tira do perfil.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR } from "@/lib/admin";
import { firstName, whatsappLink } from "@/lib/model";
import { WORKED } from "@/lib/references";
import { useAdminLive } from "@/lib/adminLive";

interface ReferenceRow {
  id: string;
  status: "publicada" | "revisar" | "guardada" | "retirada";
  reason: string;
  name: string;
  neighborhood: string;
  phone: string;
  worked: string;
  tags: string[];
  quote: string;
  answered_at: string;
  pro_name: string;
}

const STATUS: Record<ReferenceRow["status"], string> = { publicada: "No perfil", revisar: "Conferir antes de publicar", guardada: "Não recomendou (só a equipe vê)", retirada: "Fora do perfil" };
const REASON: Record<string, string> = {
  outra_diarista: "O WhatsApp é de outra diarista do Lustrei.",
  muitas_diaristas: "O mesmo WhatsApp já respondeu para outras diaristas.",
  muitas_juntas: "Muitas respostas em menos de uma hora.",
};

export function ReferencesAdmin() {
  const [rows, setRows] = useState<ReferenceRow[] | null>(null);
  const load = useCallback(async () => {
    const result = await adminCall<ReferenceRow[]>("admin_references");
    setRows((now) => result.data ?? now ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(load);

  const set = async (row: ReferenceRow, publish: boolean) => {
    if (!publish && !window.confirm(`Deixar a referência de ${row.name} fora do perfil de ${row.pro_name}?`)) return;
    const result = await adminCall<boolean>("admin_reference_set", { p_id: row.id, p_publish: publish });
    if (result.error) return void toast.error(result.error);
    toast.success(publish ? "Publicada no perfil." : "Fora do perfil.");
    void load();
  };
  const link = "flex min-h-11 items-center text-[16px] font-extrabold underline underline-offset-4";

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-referencias">
      <h2 id="adm-referencias" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        Referências de clientes antigas
      </h2>
      <p className="text-[16px] text-stone">Quem recomenda aparece no perfil da diarista na hora. As suspeitas esperam você conferir pelo WhatsApp.</p>
      {rows === null ? <p className="text-stone">Carregando…</p> : rows.length === 0 ? <p className="card-lar p-4 text-[17px] text-stone">Nenhuma resposta ainda.</p> : null}
      {(rows ?? []).map((row) => (
        <article key={row.id} className="card-lar flex flex-col gap-1 p-4">
          <h3 className="text-[18px] font-extrabold">
            {row.name} sobre {row.pro_name}
          </h3>
          <p className={`text-[16px] font-bold ${row.status === "revisar" ? "text-warning" : row.status === "guardada" ? "text-error" : "text-stone"}`}>
            {STATUS[row.status]} · {dateBR(row.answered_at)}
          </p>
          {row.reason ? <p className="text-[16px]">{REASON[row.reason] ?? row.reason}</p> : null}
          <p className="text-[16px]">
            {[WORKED.find((item) => item.id === row.worked)?.label, row.neighborhood, ...row.tags].filter(Boolean).join(" · ")}
          </p>
          {row.quote ? <p className="text-[16px]">“{row.quote}”</p> : null}
          <div className="flex flex-wrap gap-x-5">
            <a
              className={`${link} text-primary`}
              href={whatsappLink(row.phone, `Oi, ${firstName(row.name)}! Aqui é a equipe do Lustrei. Recebemos a sua referência sobre ${row.pro_name}. Pode confirmar que a resposta é sua?`)}
              target="_blank"
              rel="noreferrer"
            >
              Conferir pelo WhatsApp
            </a>
            {row.status === "revisar" || row.status === "retirada" ? (
              <button type="button" onClick={() => void set(row, true)} className={`${link} text-success-deep`}>
                Publicar
              </button>
            ) : null}
            {row.status === "publicada" || row.status === "revisar" ? (
              <button type="button" onClick={() => void set(row, false)} className={`${link} text-error`}>
                {row.status === "revisar" ? "Não publicar" : "Tirar do perfil"}
              </button>
            ) : null}
          </div>
        </article>
      ))}
    </section>
  );
}
