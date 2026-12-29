// Painel: denúncias de clientes e diaristas. As novas ficam no topo; as resolvidas, em Pessoas.
import { Flag, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { adminCall } from "@/lib/admin";
import { reasonLabel } from "@/lib/flag";
import { firstName, whatsappLink } from "@/lib/model";
import { useAdminEvery, useAdminLive } from "@/lib/adminLive";

interface ReportRow {
  id: string;
  created_at: string;
  reporter_side: "diarista" | "cliente" | "visitante";
  reporter_name: string;
  reporter_phone: string;
  target_side: "diarista" | "cliente";
  target_pro: string | null;
  target_name: string;
  target_phone: string;
  target_slug: string | null;
  target_suspended: boolean;
  target_phone_blocked: boolean;
  reason: string;
  note: string;
  outcome: string;
  others: number;
  request_path: string | null;
}

const linkClass = "flex min-h-12 items-center gap-2 text-[16px] font-extrabold text-primary underline underline-offset-4";

export function ReportsAdmin({ solved = false }: { solved?: boolean }) {
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    const result = await adminCall<ReportRow[]>("admin_reports", { p_solved: solved });
    setLoaded(true);
    setFailed(Boolean(result.error));
    if (!result.error) setRows(result.data ?? []);
  }, [solved]);
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(load);
  // Denúncias abertas: continua conferindo a cada 2 minutos, como antes.
  useAdminEvery(load, solved ? 0 : 120_000);

  if (rows.length === 0 && solved) {
    return <p className="card-lar p-4 text-[17px] text-stone">{!loaded ? "Carregando…" : failed ? "Não conseguimos carregar as denúncias. Atualize a página." : "Nenhuma denúncia resolvida ainda."}</p>;
  }
  if (rows.length === 0) {
    return failed ? (
      <p role="alert" className="rounded-2xl bg-warning-bg px-4 py-3 text-[16px] font-bold text-warning">
        Não conseguimos conferir as denúncias novas agora. Tentamos de novo a cada 2 minutos.
      </p>
    ) : null;
  }
  if (solved) {
    return (
      <details className="card-lar p-5" open>
        <summary className="cursor-pointer text-[19px] font-extrabold">Denúncias resolvidas ({rows.length})</summary>
        <ul className="mt-3 flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id} className="border-t-2 border-mist pt-3 text-[16px]">
              <strong>{row.target_name || "Sem nome"}</strong> ({row.target_side}) · {reasonLabel(row.reason)} · {new Date(row.created_at).toLocaleDateString("pt-BR")}
              {row.note ? <p className="whitespace-pre-line">“{row.note}”</p> : null}
              <p className="text-stone">{row.outcome || "Sem anotação"}</p>
            </li>
          ))}
        </ul>
      </details>
    );
  }
  return (
    <section className="flex flex-col gap-4" aria-label="Denúncias novas">
      {rows.map((row) => (
        <ReportCard key={row.id} row={row} onDone={() => void load()} />
      ))}
    </section>
  );
}

function ReportCard({ row, onDone }: { row: ReportRow; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const target = row.target_name || "Pessoa sem nome";
  const done = async (outcome: string) => {
    const result = await adminCall<boolean>("admin_report_done", { p_id: row.id, p_outcome: outcome });
    if (result.error) return void toast.error(result.error);
    onDone();
  };
  const close = () => {
    const outcome = window.prompt("O que você decidiu? (fica anotado só aqui)", "Conversei e avisei");
    if (outcome === null) return;
    void done(outcome);
  };
  const stop = async () => {
    const pro = row.target_side === "diarista";
    const question = pro
      ? `Suspender ${target}? A página sai do ar, os preços em aberto são retirados e ela não recebe mais pedidos.`
      : `Bloquear o celular de ${target}? Esse número não faz mais pedidos no Lustrei.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    const reason = `Denúncia: ${reasonLabel(row.reason)}`;
    const result = pro ? await adminCall<boolean>("admin_block_pro", { p_id: row.target_pro, p_reason: reason }) : await adminCall<boolean>("admin_block_phone", { p_phone: row.target_phone, p_reason: reason });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    toast.success(pro ? "Diarista suspensa." : "Celular bloqueado.");
    await done(pro ? "Diarista suspensa" : "Celular bloqueado");
  };
  const stopped = row.target_side === "diarista" ? row.target_suspended : row.target_phone_blocked;
  const canStop = !stopped && (row.target_side === "diarista" ? Boolean(row.target_pro) : row.target_phone !== "");

  return (
    <article className="flex flex-col gap-2 rounded-3xl border-4 border-sol bg-card p-5">
      <h2 className="flex items-center gap-2 font-display text-[23px] font-extrabold leading-tight">
        <Flag className="size-6 shrink-0 text-error" aria-hidden="true" /> Denúncia sobre {target}
      </h2>
      <p className="text-[17px] font-bold">
        {reasonLabel(row.reason)} · {row.target_side === "diarista" ? "diarista" : "cliente"}
        {row.others > 0 ? ` · outras denúncias: ${row.others}` : ""}
      </p>
      {row.note ? <p className="whitespace-pre-line rounded-2xl bg-foam p-3 text-[17px]">“{row.note}”</p> : <p className="text-[16px] text-stone">Sem relato escrito.</p>}
      <p className="text-[16px] text-stone">
        De {row.reporter_side === "visitante" ? "alguém sem conta, na página da diarista" : `${row.reporter_name || "alguém sem nome"} (${row.reporter_side})`} ·{" "}
        {new Date(row.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
      </p>
      <div className="flex flex-wrap gap-x-5">
        {row.reporter_phone ? (
          <a className={linkClass} target="_blank" rel="noopener noreferrer" href={whatsappLink(row.reporter_phone, `Oi ${firstName(row.reporter_name)}! Aqui é do Lustrei. Recebemos a sua denúncia e quero entender melhor o que aconteceu.`)}>
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Falar com quem denunciou
          </a>
        ) : null}
        {row.target_phone ? (
          <a className={linkClass} target="_blank" rel="noopener noreferrer" href={whatsappLink(row.target_phone, `Oi ${firstName(row.target_name)}! Aqui é do Lustrei. Preciso falar com você sobre o nosso código de conduta: https://lustrei.com.br/codigo-de-conduta`)}>
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Falar com {firstName(target)}
          </a>
        ) : null}
        {row.request_path ? (
          <a className={linkClass} target="_blank" rel="noopener noreferrer" href={row.request_path}>
            Ver o pedido
          </a>
        ) : null}
        {row.target_slug ? (
          <a className={linkClass} target="_blank" rel="noopener noreferrer" href={`/${row.target_slug}`}>
            Ver a página
          </a>
        ) : null}
      </div>
      {stopped ? <p className="text-[16px] font-bold">{row.target_side === "diarista" ? "Esta diarista já está suspensa." : "Este celular já está bloqueado."}</p> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="secondary" onClick={close}>
          Marcar como resolvida
        </Button>
        {canStop ? (
          <Button variant="ghost" className="text-error" sending={busy} onClick={() => void stop()}>
            {row.target_side === "diarista" ? "Suspender diarista" : "Bloquear celular"}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
