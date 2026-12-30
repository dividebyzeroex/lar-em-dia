// Painel: faltas e pagamentos das faxinas que já passaram (base para decidir sobre pagamento pelo app).
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

interface Stats {
  days: number;
  total: number;
  from_app: number;
  paid: number;
  unmarked: number;
  pro_absence: number;
  canceled: number;
  pro_confirmed_eve: number;
  pro_never_confirmed: number;
  client_confirmed_eve: number;
  client_said_done: number;
  client_said_no_show: number;
  done_not_paid: number;
}

const pct = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 100)}%` : "–");

export function JobStats() {
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = (await supabase?.rpc("admin_job_stats", { p_days: days })) ?? { data: null, error: true };
    if (error || !data) return setFailed(true);
    setFailed(false);
    setStats(data as Stats);
  }, [days]);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  if (!stats) return <p className="card-lar p-4 text-[17px] text-stone">{failed ? "Não conseguimos carregar as faltas e os pagamentos. Atualize a página." : "Carregando…"}</p>;
  const s = stats;
  const problems = s.pro_absence + s.client_said_no_show;
  const rows: { label: string; value: number; of?: number; alert?: boolean }[] = [
    { label: "Pagas (diarista marcou)", value: s.paid, of: s.total },
    { label: "Sem marcar pagamento", value: s.unmarked, of: s.total, alert: s.total > 0 && s.unmarked / s.total > 0.2 },
    { label: "Cliente disse que foi feita, mas não está paga", value: s.done_not_paid, alert: s.done_not_paid > 0 },
    { label: "Diarista avisou que não ia", value: s.pro_absence, of: s.total },
    { label: "Cliente disse que a diarista não veio", value: s.client_said_no_show, of: s.from_app, alert: s.client_said_no_show > 0 },
    { label: "Canceladas", value: s.canceled, of: s.total },
    { label: "Diarista confirmou na véspera", value: s.pro_confirmed_eve, of: s.total },
    { label: "Cliente confirmou na véspera", value: s.client_confirmed_eve, of: s.from_app },
  ];

  return (
    <section className="flex flex-col gap-3" aria-labelledby="faltas-pagamentos">
      <div className="flex items-end justify-between gap-2">
        <h2 id="faltas-pagamentos" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
          Faltas e pagamentos
        </h2>
        <div className="flex gap-1">
          {[7, 30, 90].map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={days === value}
              onClick={() => setDays(value)}
              className={cn("min-h-10 rounded-full px-3 text-[14px] font-extrabold", days === value ? "bg-primary text-primary-foreground" : "bg-mist text-foreground")}
            >
              {value} dias
            </button>
          ))}
        </div>
      </div>
      <div className="card-lar flex flex-col gap-1 p-4">
        <p className="text-[17px] font-bold">
          {s.total} faxinas nos últimos {s.days} dias ({s.from_app} pedidas pelo app). Problemas: {problems} ({pct(problems, s.total)}).
        </p>
        <p className="text-[14px] text-stone">Se faltas + "não veio" passarem de 10%, vale pensar em pagamento pelo app.</p>
        <ul className="mt-2 flex flex-col">
          {rows.map((row) => (
            <li key={row.label} className="flex items-center justify-between gap-3 border-t-2 border-mist py-2 first:border-0">
              <span className="text-[16px] font-semibold">{row.label}</span>
              <span className={cn("shrink-0 text-[17px] font-extrabold", row.alert ? "text-error-deep" : "")}>
                {row.value}
                {row.of !== undefined ? <span className="ml-1 text-[14px] font-bold text-stone">{pct(row.value, row.of)}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

interface InviteStats {
  invites: number;
  joined: number;
  top: { client_name: string; neighborhood: string; city: string; joined: number; pros: string[] }[];
}

/** Clientes que trouxeram diaristas pelo convite. */
export function ClientInvites() {
  const [stats, setStats] = useState<InviteStats | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = (await supabase?.rpc("admin_client_invites")) ?? { data: null, error: true };
    if (!error && data) setStats(data as InviteStats);
    else setFailed(true);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);
  if (!stats) return <p className="card-lar p-4 text-[17px] text-stone">{failed ? "Não conseguimos carregar os convites. Atualize a página." : "Carregando…"}</p>;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="convites-clientes">
      <h2 id="convites-clientes" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        Diaristas indicadas por clientes
      </h2>
      <div className="card-lar flex flex-col gap-1 p-4">
        <p className="text-[17px] font-bold">
          {stats.invites} {stats.invites === 1 ? "convite criado" : "convites criados"} · {stats.joined} {stats.joined === 1 ? "diarista entrou" : "diaristas entraram"}
        </p>
        {stats.top.length > 0 ? (
          <ul className="mt-2 flex flex-col">
            {stats.top.map((row, index) => (
              <li key={index} className="border-t-2 border-mist py-2 first:border-0">
                <p className="text-[16px] font-extrabold">
                  {row.client_name} <span className="font-semibold text-stone">· {[row.neighborhood, row.city].filter(Boolean).join(", ")}</span>
                </p>
                <p className="text-[15px] font-semibold text-stone">Trouxe: {row.pros.join(", ")}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-stone">Quando uma diarista entrar pelo convite de uma cliente, ela aparece aqui.</p>
        )}
      </div>
    </section>
  );
}
