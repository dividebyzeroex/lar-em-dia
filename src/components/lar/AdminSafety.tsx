// Painel: pedidos de ajuda abertos das diaristas. Aparece no topo e só quando há algum.
import { Phone, Siren } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { adminCall } from "@/lib/admin";
import { onlyDigits } from "@/lib/model";
import { useAdminEvery, useAdminLive } from "@/lib/adminLive";

interface HelpRow {
  job_id: string;
  help_at: string;
  pro_name: string;
  pro_phone: string;
  client_name: string;
  client_phone: string;
  address: string;
  trusted_name: string | null;
  trusted_phone: string | null;
}

export function SafetyAdmin() {
  const [rows, setRows] = useState<HelpRow[]>([]);
  const [failed, setFailed] = useState(false);
  // Se a consulta falhar, o aviso que já estava na tela continua.
  const load = useCallback(async () => {
    const result = await adminCall<HelpRow[]>("admin_safety");
    setFailed(Boolean(result.error));
    if (!result.error) setRows(result.data ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(load);
  // Pedido de ajuda de diarista: continua conferindo a cada minuto, como antes.
  useAdminEvery(load, 60_000);

  const close = async (row: HelpRow) => {
    if (!window.confirm(`Você falou com ${row.pro_name} e está tudo bem?`)) return;
    const result = await adminCall<boolean>("admin_safety_ok", { p_job: row.job_id });
    if (result.error) return void toast.error(result.error);
    void load();
  };
  const call = (label: string, phone: string) => (
    <a href={`tel:+55${onlyDigits(phone)}`} className="flex min-h-12 items-center gap-2 text-[17px] font-extrabold text-primary underline underline-offset-4">
      <Phone className="size-5 shrink-0" aria-hidden="true" /> {label}
    </a>
  );

  return (
    <>
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-warning-bg px-4 py-2 text-[16px] font-bold text-warning">
          <span className="min-w-0 flex-1 basis-60">Não conseguimos conferir os pedidos de ajuda agora. Tentamos de novo a cada minuto.</span>
          <button type="button" onClick={() => void load()} className="min-h-11 font-extrabold underline underline-offset-4">
            Tentar já
          </button>
        </div>
      ) : null}
      {rows.map((row) => (
        <section key={row.job_id} className="flex flex-col gap-2 rounded-3xl border-4 border-error bg-card p-5" aria-label={`${row.pro_name} pediu ajuda`}>
          <h2 className="flex items-center gap-2 font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-error-deep">
            <Siren className="size-7 shrink-0" aria-hidden="true" /> {row.pro_name} pediu ajuda
          </h2>
          <p className="text-[17px]">
            {new Date(row.help_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · Casa de {row.client_name}
          </p>
          <p className="text-[17px] font-bold">{row.address || "Sem endereço anotado"}</p>
          {call(`Ligar para ${row.pro_name}`, row.pro_phone)}
          {row.trusted_phone ? call(`Ligar para ${row.trusted_name} (pessoa de confiança)`, row.trusted_phone) : null}
          {row.client_phone ? call(`Ligar para ${row.client_name} (cliente)`, row.client_phone) : null}
          <p className="text-[16px] text-stone">Ligue primeiro para ela. Se não atender ou houver perigo, ligue 190.</p>
          <Button variant="secondary" onClick={() => void close(row)}>
            Falei com ela, está tudo bem
          </Button>
        </section>
      ))}
    </>
  );
}
