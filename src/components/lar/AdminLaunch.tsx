// Painel: pré-lançamento por cidade (meta de diaristas, lista de espera das clientes e abertura).
import { Check, MessageCircle, Rocket } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { SERVICE_TYPES, whatsappLink } from "@/lib/model";
import { callApi, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface Person {
  id: string;
  name: string;
  phone: string;
  neighborhood: string;
  service_id: string | null;
  source: string | null;
  created_at: string;
  notified_at: string | null;
}

interface Launch {
  city_key: string;
  city: string;
  status: "pre" | "aberto";
  goal: number;
  founder_days: number;
  opened_at: string | null;
  pros_complete: number;
  founders: number;
  waitlist: number;
  waitlist_notified: number;
  people: Person[];
}

const dateBR = (value: string) => new Date(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export function LaunchPanel() {
  const [rows, setRows] = useState<Launch[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = (await supabase?.rpc("admin_launches")) ?? { data: null, error: true };
    if (error || !Array.isArray(data)) return setFailed(true);
    setRows(data as Launch[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) return null;
  if (!rows) return null;
  if (rows.length === 0) return null;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="lancamento">
      <h2 id="lancamento" className="font-display text-[24px] font-extrabold">
        Lançamento por cidade
      </h2>
      {rows.map((row) => (
        <LaunchCard key={row.city_key} row={row} onChanged={load} />
      ))}
    </section>
  );
}

function LaunchCard({ row, onChanged }: { row: Launch; onChanged: () => Promise<void> }) {
  const [goal, setGoal] = useState(String(row.goal));
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const reached = row.pros_complete >= row.goal;
  const percent = Math.min(100, Math.round((row.pros_complete / Math.max(1, row.goal)) * 100));
  const open = row.status === "aberto";
  const site = window.location.origin;
  const people = showAll ? row.people : row.people.slice(0, 20);

  const saveGoal = async () => {
    const value = Number(goal);
    if (!Number.isInteger(value) || value < 1 || value > 10000) return toast.error("Meta de 1 a 10.000 diaristas.");
    setBusy("meta");
    const { error } = (await supabase?.rpc("admin_set_launch", { p_city: row.city, p_goal: value, p_founder_days: row.founder_days })) ?? { error: true };
    setBusy(null);
    if (error) return toast.error("Não deu certo. Tente de novo.");
    toast.success("Meta salva.");
    await onChanged();
  };

  const openCity = async () => {
    const warning = reached ? "" : `\n\nAtenção: a meta ainda não foi batida (${row.pros_complete} de ${row.goal}).`;
    if (!window.confirm(`Abrir ${row.city}?\n\nOs pedidos de faxina começam agora, as ${row.pros_complete} diaristas viram Fundadoras e ganham ${row.founder_days} dias grátis a partir de hoje. Não dá para desfazer.${warning}`)) return;
    setBusy("abrir");
    const { data, error } = (await supabase?.rpc("admin_open_launch", { p_city_key: row.city_key })) ?? { data: null, error: true };
    if (error) {
      setBusy(null);
      return toast.error("Não deu certo. Tente de novo.");
    }
    const result = data as { founders: number; trials: number; waitlist: number };
    const push = await callApi<{ sent?: number }>("/api/push", { method: "POST", body: JSON.stringify({ action: "notify", kind: "abertura", city: row.city_key }) });
    setBusy(null);
    toast.success(
      `${row.city} aberta! ${result.founders} Fundadoras, ${push.ok ? `${push.data.sent ?? 0} avisos no celular enviados` : "avisos no celular não saíram"}. Agora avise a lista de espera abaixo.`,
      { duration: 10000 },
    );
    await onChanged();
  };

  const notify = async (person: Person) => {
    const first = person.name.split(" ")[0];
    const message = `Oi, ${first}! Aqui é do Lustrei. Abrimos em ${row.city}! Já dá para pedir sua faxina e escolher a diarista: ${site}/pedir?origem=lista-espera`;
    window.open(whatsappLink(person.phone, message), "_blank", "noopener,noreferrer");
    await supabase?.rpc("admin_mark_waitlist", { p_id: person.id });
    await onChanged();
  };

  return (
    <div className="card-lar flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[20px] font-extrabold">{row.city}</p>
        <span className={cn("rounded-full px-3 py-1 text-[14px] font-extrabold", open ? "bg-success-bg text-success-deep" : "bg-sol-tint text-night")}>
          {open ? `Aberta em ${dateBR(row.opened_at!)}` : "Pré-lançamento"}
        </span>
      </div>

      {open ? (
        <p className="text-[16px] font-bold">
          {row.founders} Fundadoras · {row.waitlist_notified} de {row.waitlist} da lista de espera avisadas
        </p>
      ) : (
        <>
          <div>
            <div className="h-4 overflow-hidden rounded-full bg-mist" role="progressbar" aria-valuemin={0} aria-valuemax={row.goal} aria-valuenow={row.pros_complete} aria-label="Diaristas com cadastro completo">
              <div className={cn("h-full rounded-full", reached ? "bg-success" : "bg-primary")} style={{ width: `${percent}%` }} />
            </div>
            <p className="mt-2 text-[16px] font-bold">
              {row.pros_complete} de {row.goal} diaristas com cadastro completo · {row.waitlist} {row.waitlist === 1 ? "cliente" : "clientes"} na lista de espera
            </p>
          </div>
          <div className="flex items-end gap-2">
            <label className="flex flex-1 flex-col gap-1 text-[15px] font-bold text-stone">
              Meta de diaristas
              <input
                className="min-h-12 rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none"
                inputMode="numeric"
                value={goal}
                onChange={(event) => setGoal(event.target.value.replace(/\D/g, ""))}
              />
            </label>
            <button type="button" disabled={busy !== null || goal === String(row.goal)} onClick={() => void saveGoal()} className="min-h-12 rounded-full border-2 border-mist bg-card px-4 text-[16px] font-extrabold disabled:opacity-50">
              Salvar
            </button>
          </div>
          {reached ? <p className="rounded-2xl bg-success-bg p-3 text-[16px] font-extrabold text-success-deep">Meta batida! Quando quiser, abra a cidade.</p> : null}
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void openCity()}
            className={cn(
              "flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[17px] font-extrabold disabled:opacity-60",
              reached ? "bg-success text-primary-foreground" : "border-2 border-mist bg-card text-stone",
            )}
          >
            <Rocket className="size-5" aria-hidden="true" /> {busy === "abrir" ? "Abrindo…" : `Abrir ${row.city}`}
          </button>
        </>
      )}

      {row.people.length > 0 ? (
        <div className="border-t-2 border-mist pt-3">
          <p className="text-[16px] font-extrabold">Lista de espera das clientes</p>
          {!open ? <p className="text-[14px] text-stone">Os botões de aviso aparecem quando a cidade abrir.</p> : null}
          <ul className="mt-2 flex flex-col">
            {people.map((person) => (
              <li key={person.id} className="flex items-center gap-2 border-t-2 border-mist py-2 first:border-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-extrabold">{person.name}</p>
                  <p className="truncate text-[14px] font-semibold text-stone">
                    {[person.neighborhood, SERVICE_TYPES.find((type) => type.id === person.service_id)?.name, person.source, dateBR(person.created_at)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {open ? (
                  person.notified_at ? (
                    <span className="flex items-center gap-1 text-[14px] font-extrabold text-success">
                      <Check className="size-4" aria-hidden="true" /> Avisada
                    </span>
                  ) : (
                    <button type="button" onClick={() => void notify(person)} className="flex min-h-10 items-center gap-1 rounded-full bg-success px-3 text-[14px] font-extrabold text-primary-foreground">
                      <MessageCircle className="size-4" aria-hidden="true" /> Avisar
                    </button>
                  )
                ) : null}
              </li>
            ))}
          </ul>
          {row.people.length > 20 && !showAll ? (
            <button type="button" onClick={() => setShowAll(true)} className="mt-1 text-[15px] font-extrabold text-primary underline">
              Mostrar todas ({row.people.length})
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
