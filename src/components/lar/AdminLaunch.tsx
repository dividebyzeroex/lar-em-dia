// Painel: pré-lançamento por cidade (meta de diaristas, lista de espera das clientes e abertura).
import { publicOrigin } from "@/lib/host";
import { Check, MapPin, MessageCircle, Plus, Rocket, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { NeighborhoodSelect, useHoods } from "@/components/lar/PlaceFields";
import { isServedCity } from "@/lib/coverage";
import { adminCall } from "@/lib/admin";
import { SERVICE_TYPES, whatsappLink } from "@/lib/model";
import { findHood, isWholeCity, placeKey, WHOLE_CITY } from "@/lib/places";
import { callApi, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

interface Person {
  id: string;
  name: string;
  phone: string;
  neighborhood: string;
  service_id: string | null;
  source: string | null;
  created_at: string;
  notified_at: string | null;
  /** O bairro dela já aceita pedidos (piloto). */
  ready: boolean;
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
  /** Bairros que já aceitam pedidos antes da abertura, com quantas diaristas atendem cada um. */
  pilot: { name: string; pros: number }[];
  people: Person[];
}

const dateBR = (value: string) => new Date(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

export function LaunchPanel() {
  const [rows, setRows] = useState<Launch[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = (await supabase?.rpc("admin_launches")) ?? { data: null, error: true };
    if (error || !Array.isArray(data)) return setFailed(true);
    setFailed(false);
    setRows((data as Launch[]).map((row) => ({ ...row, pilot: row.pilot ?? [] })));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(load);

  if (!rows || rows.length === 0) {
    return <p className="card-lar p-4 text-[17px] text-stone">{failed ? "Não conseguimos carregar os lançamentos. Atualize a página." : rows ? "Nenhuma cidade em lançamento." : "Carregando…"}</p>;
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="lancamento">
      <h2 id="lancamento" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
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
  // Cidade só com o cadastro de diaristas: os pedidos dependem de uma mudança no site.
  const served = isServedCity(row.city);
  const site = publicOrigin();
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
    if (!window.confirm(`Fazer a abertura oficial de ${row.city}?\n\n${isWholeCity(row.pilot.map((item) => item.name)) ? "Os pedidos já estão abertos: isto começa a contar o mês grátis de quem ainda não respondeu a nenhum pedido. As" : "Os pedidos de faxina começam agora, as"} ${row.pros_complete} diaristas viram Fundadoras. Quem ainda não começou os ${row.founder_days} dias grátis começa hoje. Não dá para desfazer.${warning}`)) return;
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
    const message = `Oi, ${first}! Aqui é do Lustrei. ${open ? `Abrimos em ${row.city}` : `Já atendemos ${person.neighborhood || row.city}`}! Já dá para pedir sua faxina e escolher a diarista: ${site}/pedir?origem=lista-espera`;
    window.open(whatsappLink(person.phone, message), "_blank", "noopener,noreferrer");
    await supabase?.rpc("admin_mark_waitlist", { p_id: person.id });
    await onChanged();
  };

  return (
    <div className="card-lar flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[20px] font-extrabold">{row.city}</p>
        <span className={cn("rounded-full px-3 py-1 text-[14px] font-extrabold", open ? "bg-success-bg text-success-deep" : "bg-sol-tint text-night")}>
          {open ? `Aberta em ${dateBR(row.opened_at!)}` : served ? "Pré-lançamento" : "Só cadastro"}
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
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-[15px] font-bold text-stone">
              Meta de diaristas
              <input
                className="min-h-12 w-full min-w-0 rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none"
                inputMode="numeric"
                value={goal}
                onChange={(event) => setGoal(event.target.value.replace(/\D/g, ""))}
              />
            </label>
            <button type="button" disabled={busy !== null || goal === String(row.goal)} onClick={() => void saveGoal()} className="min-h-12 rounded-[16px] border-2 border-mist bg-card px-4 text-[16px] font-extrabold disabled:opacity-50">
              Salvar
            </button>
          </div>
          {served ? (
            <PilotAreas row={row} onChanged={onChanged} />
          ) : (
            <p className="rounded-2xl bg-brand-pale p-4 text-[16px] font-bold">
              Só as diaristas se cadastram aqui. Os pedidos de clientes estão fechados e os dias grátis delas ainda não contam.
            </p>
          )}
          {reached ? <p className="rounded-2xl bg-success-bg p-3 text-[16px] font-extrabold text-success-deep">{served ? "Meta batida! Quando quiser, abra a cidade." : "Meta batida! Já dá para preparar a abertura dos pedidos no site."}</p> : null}
          {served ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void openCity()}
            className={cn(
              "flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[17px] font-extrabold disabled:opacity-60",
              reached ? "bg-brand text-white" : "border-2 border-mist bg-card text-stone",
            )}
          >
            <Rocket className="size-5" aria-hidden="true" /> {busy === "abrir" ? "Abrindo…" : `Abertura oficial de ${row.city}`}
          </button>
          ) : null}
        </>
      )}

      {row.people.length > 0 ? (
        <div className="border-t-2 border-mist pt-3">
          <p className="text-[16px] font-extrabold">Lista de espera das clientes</p>
          {!open ? <p className="text-[14px] text-stone">O botão de aviso aparece para quem mora em bairro do piloto. Os outros aparecem quando a cidade abrir.</p> : null}
          <ul className="mt-2 flex flex-col">
            {people.map((person) => (
              <li key={person.id} className="flex items-center gap-2 border-t-2 border-mist py-2 first:border-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-extrabold">{person.name}</p>
                  <p className="truncate text-[14px] font-semibold text-stone">
                    {[person.neighborhood, SERVICE_TYPES.find((type) => type.id === person.service_id)?.name, person.source, dateBR(person.created_at)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {open || person.ready ? (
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

/** Modo piloto: a cidade segue em pré-lançamento, mas estes bairros já aceitam pedidos. */
function PilotAreas({ row, onChanged }: { row: Launch; onChanged: () => Promise<void> }) {
  const hoods = useHoods(row.city);
  const [area, setArea] = useState("");
  const [busy, setBusy] = useState(false);
  const names = row.pilot.map((item) => item.name);
  const picked = findHood(hoods, area);

  const save = async (next: string[], done: string) => {
    setBusy(true);
    const result = await adminCall<string[]>("admin_set_pilot", { p_city_key: row.city_key, p_neighborhoods: next });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    toast.success(done);
    setArea("");
    await onChanged();
  };

  const add = () => {
    if (!picked) return void toast.error("Escolha o bairro da lista.");
    if (names.some((name) => placeKey(name) === placeKey(picked.name))) return void toast("Esse bairro já está no piloto.");
    void save([...names, picked.name], `${picked.name} já aceita pedidos.`);
  };

  const remove = (name: string) => {
    if (!window.confirm(`Parar de aceitar pedidos em ${name}? Os pedidos que já chegaram continuam valendo. Novas clientes vão para a lista de espera.`)) return;
    void save(names.filter((item) => item !== name), `${name} saiu do piloto.`);
  };

  const openAll = () => {
    if (!window.confirm(`Aceitar pedidos em todos os bairros de ${row.city}? Todas as diaristas da cidade veem os pedidos. O mês grátis não começa e ninguém é cobrado.`)) return;
    void save([WHOLE_CITY], `${row.city} toda já aceita pedidos.`);
  };

  const closeAll = () => {
    if (!window.confirm(`Parar de aceitar pedidos em ${row.city} toda? Novas clientes vão para a lista de espera até você escolher os bairros. Os pedidos que já chegaram continuam valendo.`)) return;
    void save([], "Agora escolha os bairros que aceitam pedidos.");
  };

  if (isWholeCity(names)) {
    const pros = row.pilot[0]!.pros;
    return (
      <div className="flex flex-col gap-3 rounded-2xl bg-brand-pale p-4">
        <p className="flex items-center gap-2 text-[17px] font-extrabold">
          <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" /> {row.city} toda já aceita pedidos
        </p>
        <p className="text-[15px] font-semibold text-stone">
          {pros === 1 ? "1 diarista vê" : `${pros} diaristas veem`} os pedidos de todos os bairros. O mês grátis de cada uma começa quando ela responde ao primeiro pedido ou fecha a primeira faxina.
        </p>
        <button type="button" disabled={busy} onClick={closeAll} className="min-h-12 rounded-[16px] border-2 border-mist bg-card px-4 text-[16px] font-extrabold text-stone disabled:opacity-50">
          Escolher só alguns bairros
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-brand-pale p-4">
      <div>
        <p className="text-[17px] font-extrabold">Piloto: bairros que já aceitam pedidos</p>
        <p className="text-[15px] font-semibold text-stone">
          {names.length > 0
            ? "Os outros bairros vão para a lista de espera. O mês grátis não começa e ninguém é cobrado."
            : "Nenhum bairro ligado: toda cliente vai para a lista de espera. Escolha bairros para começar pequeno, sem abrir a cidade."}
        </p>
      </div>
      {row.pilot.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {row.pilot.map((item) => (
            <li key={item.name} className="flex items-center gap-2 rounded-2xl bg-card py-1 pl-3 pr-1">
              <MapPin className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-extrabold">{item.name}</span>
                <span className={cn("block text-[14px] font-bold", item.pros === 0 ? "text-error-deep" : "text-stone")}>
                  {item.pros === 0 ? "Nenhuma diarista atende" : `${item.pros} ${item.pros === 1 ? "diarista atende" : "diaristas atendem"}`}
                </span>
              </span>
              <button type="button" disabled={busy} onClick={() => remove(item.name)} aria-label={`Tirar ${item.name} do piloto`} className="flex size-12 shrink-0 items-center justify-center rounded-full text-stone disabled:opacity-50">
                <X className="size-5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <NeighborhoodSelect city={row.city} value={area} onChange={setArea} label="Adicionar bairro" inputClassName="min-h-12 text-[17px]" />
      <button type="button" disabled={busy || !picked} onClick={add} className="flex min-h-12 items-center justify-center gap-2 rounded-[16px] bg-primary px-4 text-[16px] font-extrabold text-primary-foreground disabled:opacity-50">
        <Plus className="size-5" aria-hidden="true" /> Adicionar ao piloto
      </button>
      <button type="button" disabled={busy} onClick={openAll} className="min-h-12 rounded-[16px] border-2 border-primary bg-card px-4 text-[16px] font-extrabold text-primary disabled:opacity-50">
        Aceitar na cidade toda
      </button>
    </div>
  );
}
