import { AdminPhoto } from "@/components/lar/ProfilePhoto";
import { ChevronDown, MapPin, MessageCircle, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { LoginForce } from "@/components/lar/AdminLogin";
import { NewClientPanel, useRequestFor } from "@/components/lar/AdminNewClient";
import { NewProPanel } from "@/components/lar/AdminNewPro";
import { isPhoneLogin, loginLabel, loginLink, loginToEmail } from "@/lib/loginId";
import { adminCall, adminError, dateTimeBR } from "@/lib/admin";
import { formatBRL, onlyDigits, whatsappLink } from "@/lib/model";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

type Situation = "suspensa" | "pagante" | "teste" | "teste_acabou" | "atrasada" | "cancelou" | "incompleto";

interface ProRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  city: string;
  slug: string | null;
  created_at: string;
  trial_ends_at: string;
  paid_until: string | null;
  guarantee_status: "aguardando" | "recebeu_pedido" | "devolvido" | "erro" | null;
  guarantee_end: string | null;
  channel: string;
  situation: Situation;
  jobs_done: number;
  jobs_done_lustrei: number;
  jobs_upcoming: number;
  received: number;
  answers_30d: number;
  last_answer: string | null;
  blocked_at: string | null;
  blocked_reason: string | null;
}

interface Hood {
  name: string;
  total: number;
  abertos: number;
  fechados: number;
  perdidos: number;
}
interface Place extends Hood {
  city: string;
  pros: number;
  neighborhoods: Hood[];
}

const SITUATION: Record<Situation, { label: string; tone: string }> = {
  suspensa: { label: "Suspensa", tone: "bg-error text-primary-foreground" },
  pagante: { label: "Pagante", tone: "bg-success-bg text-success-deep" },
  teste: { label: "Em teste", tone: "bg-brand-pale text-brand-deep" },
  teste_acabou: { label: "Teste acabou", tone: "bg-mist text-foreground" },
  atrasada: { label: "Pagamento atrasado", tone: "bg-warning-bg text-warning" },
  cancelou: { label: "Cancelou", tone: "bg-error-bg text-error-deep" },
  incompleto: { label: "Cadastro incompleto", tone: "bg-mist text-stone" },
};
const GUARANTEE: Record<NonNullable<ProRow["guarantee_status"]>, (end: string | null) => string> = {
  aguardando: (end) => (end ? `em curso até ${dateBR(end)}` : "em curso"),
  recebeu_pedido: () => "recebeu pedido",
  devolvido: () => "devolvemos a mensalidade",
  erro: () => "falhou a devolução: ver no Stripe",
};
const FILTERS: (Situation | "todas")[] = ["todas", "pagante", "teste", "atrasada", "teste_acabou", "cancelou", "incompleto", "suspensa"];

const dateBR = (value: string) => new Date(value.length === 10 ? `${value}T12:00:00` : value).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
const daysLeft = (value: string) => Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 86_400_000));

function planText(row: ProRow): string {
  if (row.situation === "teste") {
    const left = daysLeft(row.trial_ends_at);
    return left <= 1 ? "Teste acaba hoje" : `Teste acaba em ${left} dias`;
  }
  if (row.situation === "pagante" && row.paid_until) return `Pago até ${dateBR(row.paid_until)}`;
  if (row.situation === "teste_acabou") return `Teste acabou em ${dateBR(row.trial_ends_at)}`;
  return "";
}

export function ProsList() {
  const [rows, setRows] = useState<ProRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Situation | "todas">("todas");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const load = () =>
    void supabase?.rpc("admin_pros").then(({ data, error }) => {
      if (error) return setFailed(true);
      setFailed(false);
      setRows((data as ProRow[]) ?? []);
    });
  useEffect(load, []);
  useAdminLive(load);

  const counts = useMemo(() => {
    const result: Record<string, number> = { todas: rows?.length ?? 0 };
    for (const row of rows ?? []) result[row.situation] = (result[row.situation] ?? 0) + 1;
    return result;
  }, [rows]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter(
      (row) =>
        (filter === "todas" || row.situation === filter) &&
        (!q || `${row.name} ${row.city} ${row.phone} ${row.email ?? ""}`.toLowerCase().includes(q)),
    );
  }, [rows, filter, query]);

  const totalDone = (rows ?? []).reduce((sum, row) => sum + row.jobs_done, 0);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="lista-diaristas">
      <h2 id="lista-diaristas" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Suas diaristas</h2>
      <NewProPanel onCreated={load} />
      {failed ? <p className="text-[17px]">Não conseguimos carregar a lista.</p> : null}
      {rows === null && !failed ? <p className="text-[17px] text-stone">Carregando…</p> : null}
      {rows ? (
        <>
          <p className="text-[17px] text-stone">
            {rows.length} {rows.length === 1 ? "cadastro" : "cadastros"} · {totalDone} {totalDone === 1 ? "faxina feita" : "faxinas feitas"} no total
          </p>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            {FILTERS.filter((key) => key === "todas" || counts[key]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "min-h-11 shrink-0 rounded-full border-2 px-4 text-[16px] font-semibold",
                  filter === key ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card",
                )}
              >
                {key === "todas" ? "Todas" : SITUATION[key].label} ({counts[key] ?? 0})
              </button>
            ))}
          </div>
          <label className="flex min-h-12 items-center gap-2 rounded-2xl border-2 border-mist bg-card px-3 focus-within:border-primary">
            <Search className="size-5 text-stone" aria-hidden="true" />
            <input
              className="min-h-12 w-full bg-transparent text-[17px] focus:outline-none"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nome, cidade, telefone ou e-mail"
              aria-label="Buscar diarista"
            />
          </label>
          {shown.length === 0 ? <p className="text-[17px] text-stone">Nenhuma diarista nesse filtro.</p> : null}
          <ul className="card-lar overflow-hidden">
            {shown.map((row) => {
              const expanded = open === row.id;
              const info = SITUATION[row.situation];
              return (
                <li key={row.id} className={cn("border-t-2 border-mist p-4 first:border-0", expanded && "bg-brand-pale/40")}>
                  <button type="button" onClick={() => setOpen(expanded ? null : row.id)} aria-expanded={expanded} className="flex w-full items-start gap-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[19px] font-extrabold">{row.name || "(sem nome ainda)"}</span>
                      <span className="block text-[15px] font-bold text-stone">
                        {row.city || "sem cidade"} · desde {dateBR(row.created_at)}
                      </span>
                      <span className="mt-2 flex flex-wrap items-center gap-2">
                        <span className={cn("rounded-xl px-3 py-1 text-[14px] font-extrabold", info.tone)}>{info.label}</span>
                        {planText(row) ? <span className="text-[14px] font-bold text-stone">{planText(row)}</span> : null}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-display text-[28px] font-extrabold leading-none text-primary">{row.jobs_done}</span>
                      <span className="block text-[13px] font-bold text-stone">{row.jobs_done === 1 ? "faxina feita" : "faxinas feitas"}</span>
                    </span>
                    <ChevronDown className={cn("mt-1 size-5 shrink-0 text-stone transition", expanded && "rotate-180")} aria-hidden="true" />
                  </button>
                  {expanded ? (
                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-mist pt-3 text-[15px] sm:grid-cols-4">
                      <AdminPhoto side="diarista" user={row.id} name={row.name} />
                      <Info label="Pelo Lustrei" value={String(row.jobs_done_lustrei)} />
                      <Info label="Marcadas" value={String(row.jobs_upcoming)} />
                      <Info label="Recebido (pago)" value={formatBRL(Number(row.received))} />
                      <Info label="Respostas (30 dias)" value={String(row.answers_30d)} />
                      <Info label="Última resposta" value={row.last_answer ? dateBR(row.last_answer) : "nunca"} />
                      <Info label="Veio por" value={row.channel} />
                      {row.guarantee_status ? <Info label="Garantia 1º mês" value={GUARANTEE[row.guarantee_status](row.guarantee_end)} /> : null}
                      <Info label="Entra com" value={row.email ? loginLabel(row.email) : "—"} wide />
                      <Info label="Celular" value={row.phone || "—"} />
                      {row.slug ? <Info label="Página" value={`/${row.slug}`} /> : null}
                      {row.phone ? (
                        <a
                          href={whatsappLink(row.phone, `Oi ${row.name.split(" ")[0] ?? ""}! Aqui é do Lustrei.`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="col-span-2 mt-1 flex min-h-12 items-center justify-center gap-2 rounded-[16px] bg-brand text-[17px] font-bold text-white sm:col-span-4"
                        >
                          <MessageCircle className="size-5" aria-hidden="true" /> Chamar no WhatsApp
                        </a>
                      ) : null}
                      <TermsHistory userId={row.id} />
                      <LoginForce user={row.id} name={row.name.split(" ")[0] || "Ela"} onDone={load} />
                      <ProActions row={row} onDone={load} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function ProActions({ row, onDone }: { row: ProRow; onDone: () => void }) {
  const [days, setDays] = useState("30");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<{ error: { message: string } | null; data?: unknown }>, ok: (data: unknown) => string) => {
    setBusy(true);
    const { data, error } = await fn();
    setBusy(false);
    if (error) return void toast.error(adminError(error.message));
    toast.success(ok(data));
    onDone();
  };
  const first = row.name.split(" ")[0] || "a diarista";
  return (
    <div className="col-span-2 mt-2 flex flex-col gap-3 rounded-2xl bg-foam p-3 sm:col-span-4">
      <p className="text-[15px] font-extrabold">Ações</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[15px] font-bold">
          Dar
          <input
            className="min-h-11 w-20 rounded-xl border-2 border-mist bg-card px-2 text-center text-[16px] font-extrabold"
            inputMode="numeric"
            value={days}
            onChange={(event) => setDays(event.target.value.replace(/\D/g, "").slice(0, 3))}
            aria-label="Dias grátis"
          />
          dias grátis
        </label>
        <button
          type="button"
          disabled={busy || !Number(days)}
          onClick={() =>
            void run(
              async () => (await supabase!.rpc("admin_give_days", { p_id: row.id, p_days: Number(days) })) as never,
              (data) => {
                const result = data as { kind: string; until: string };
                return `${first}: ${result.kind === "teste" ? "teste" : "plano"} vale até ${dateBR(result.until)}`;
              },
            )
          }
          className="min-h-11 rounded-[16px] bg-primary px-4 text-[15px] font-extrabold text-primary-foreground disabled:opacity-50"
        >
          Dar dias
        </button>
      </div>
      {row.blocked_at ? (
        <div className="flex flex-col gap-2">
          <p className="text-[15px] font-bold text-error-deep">
            Suspensa em {dateBR(row.blocked_at)}
            {row.blocked_reason ? `: ${row.blocked_reason}` : ""}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(async () => (await supabase!.rpc("admin_unblock_pro", { p_id: row.id })) as never, () => `${first} voltou a receber pedidos`)}
            className="min-h-11 rounded-[16px] border-2 border-success bg-card px-4 text-[15px] font-extrabold text-success"
          >
            Reativar {first}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const reason = window.prompt(`Suspender ${first}? Ela para de receber pedidos, as respostas abertas são retiradas e a página dela some para clientes.\n\nMotivo (só você vê):`);
            if (reason === null) return;
            void run(async () => (await supabase!.rpc("admin_block_pro", { p_id: row.id, p_reason: reason })) as never, () => `${first} foi suspensa`);
          }}
          className="min-h-11 rounded-[16px] border-2 border-error bg-card px-4 text-[15px] font-extrabold text-error"
        >
          Suspender {first}
        </button>
      )}
    </div>
  );
}

function Info({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <span className={cn("min-w-0", wide && "col-span-2")}>
      <span className="block text-[13px] font-bold text-stone">{label}</span>
      <span className="block break-words font-extrabold">{value}</span>
    </span>
  );
}

export function PlacesList() {
  const [allTime, setAllTime] = useState(true);
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const fetchPlaces = useCallback(
    () =>
      void supabase?.rpc("admin_places", { p_days: allTime ? null : days }).then(({ data, error }) => {
        if (error) return setFailed(true);
        setFailed(false);
        setRows((data as Place[]) ?? []);
      }),
    [allTime, days],
  );
  useEffect(() => {
    setRows(null);
    fetchPlaces();
  }, [fetchPlaces]);
  // A atualização automática troca os números no lugar, sem voltar para "Carregando".
  useAdminLive(fetchPlaces);

  const total = (rows ?? []).reduce((sum, row) => sum + row.total, 0);
  const max = Math.max(1, ...(rows ?? []).map((row) => row.total));

  return (
    <section className="flex flex-col gap-3" aria-labelledby="pedidos-local">
      <h2 id="pedidos-local" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Pedidos de faxina por local</h2>
      <div className="flex flex-wrap gap-2">
        {[
          { label: "Desde o início", all: true, d: days },
          { label: "30 dias", all: false, d: 30 },
          { label: "7 dias", all: false, d: 7 },
        ].map((option) => {
          const active = allTime ? option.all : !option.all && days === option.d;
          return (
            <button
              key={option.label}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setAllTime(option.all);
                setDays(option.d);
              }}
              className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold", active ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card")}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {failed ? <p className="text-[17px]">Não conseguimos carregar os pedidos.</p> : null}
      {rows === null && !failed ? <p className="text-[17px] text-stone">Carregando…</p> : null}
      {rows ? (
        rows.length === 0 ? (
          <p className="text-[17px] text-stone">Nenhum pedido nesse período.</p>
        ) : (
          <>
            <p className="text-[17px] text-stone">
              {total} {total === 1 ? "pedido" : "pedidos"} em {rows.length} {rows.length === 1 ? "cidade" : "cidades"}. Toque na cidade para ver os bairros.
            </p>
            <ul className="flex flex-col gap-2">
              {rows.map((row) => {
                const expanded = open === row.city;
                return (
                  <li key={row.city} className="card-lar p-4">
                    <button type="button" onClick={() => setOpen(expanded ? null : row.city)} aria-expanded={expanded} className="flex w-full items-center gap-3 text-left">
                      <MapPin className="size-6 shrink-0 text-primary" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[19px] font-extrabold">{row.city}</span>
                        <span className="mt-1 block h-2.5 rounded-full bg-primary" style={{ width: `${Math.max(4, (row.total / max) * 100)}%` }} aria-hidden="true" />
                        <span className="mt-1 block text-[14px] font-bold text-stone">
                          {row.fechados} fechados · {row.abertos} abertos · {row.perdidos} sem diarista ou cancelados · {row.pros} {row.pros === 1 ? "diarista ativa" : "diaristas ativas"}
                        </span>
                      </span>
                      <span className="shrink-0 font-display text-[28px] font-extrabold text-primary">{row.total}</span>
                      <ChevronDown className={cn("size-5 shrink-0 text-stone transition", expanded && "rotate-180")} aria-hidden="true" />
                    </button>
                    {expanded ? (
                      <table className="mt-3 w-full border-t border-mist text-left text-[15px]">
                        <thead className="text-[13px] text-stone">
                          <tr>
                            <th className="pb-1 pt-2 font-bold">Bairro</th>
                            <th className="pb-1 pt-2 text-right font-bold">Pedidos</th>
                            <th className="pb-1 pt-2 text-right font-bold">Fechados</th>
                            <th className="pb-1 pt-2 text-right font-bold">Abertos</th>
                            <th className="pb-1 pt-2 text-right font-bold">Perdidos</th>
                          </tr>
                        </thead>
                        <tbody>
                          {row.neighborhoods.map((hood) => (
                            <tr key={hood.name} className="border-t border-mist">
                              <td className="py-1.5 font-bold">{hood.name}</td>
                              <td className="py-1.5 text-right font-extrabold">{hood.total}</td>
                              <td className="py-1.5 text-right">{hood.fechados}</td>
                              <td className="py-1.5 text-right">{hood.abertos}</td>
                              <td className="py-1.5 text-right">{hood.perdidos}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </>
        )
      ) : null}
    </section>
  );
}

interface ClientRequest {
  date: string;
  created_at: string;
  service: string;
  status: "fechado" | "aberto" | "cancelado" | "sem_escolha";
  price: number | null;
  pro: string | null;
  neighborhood: string;
}
interface ClientRow {
  key: string;
  name: string;
  phone: string;
  city: string;
  neighborhood: string;
  has_account: boolean;
  email: string | null;
  user?: string | null;
  address?: string;
  total: number;
  fechados: number;
  abertos: number;
  perdidos: number;
  spent: number;
  pros: number;
  first_at: string;
  last_at: string;
  requests: ClientRequest[];
}

const REQUEST_STATUS: Record<ClientRequest["status"], { label: string; tone: string }> = {
  fechado: { label: "Fechado", tone: "bg-success-bg text-success-deep" },
  aberto: { label: "Aberto", tone: "bg-brand-pale text-brand-deep" },
  cancelado: { label: "Cancelado", tone: "bg-error-bg text-error-deep" },
  sem_escolha: { label: "Sem diarista", tone: "bg-warning-bg text-warning" },
};

export function ClientsList() {
  const requestFor = useRequestFor();
  const [round, setRound] = useState(0);
  const [allTime, setAllTime] = useState(true);
  const [rows, setRows] = useState<ClientRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [onlyRepeat, setOnlyRepeat] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(30);

  const fetchClients = useCallback(
    () =>
      void supabase?.rpc("admin_clients", { p_days: allTime ? null : 30 }).then(({ data, error }) => {
        if (error) return setFailed(true);
        setFailed(false);
        setRows((data as ClientRow[]) ?? []);
      }),
    [allTime],
  );
  useEffect(() => {
    setRows(null);
    fetchClients();
  }, [fetchClients, round]);
  // A atualização automática troca a lista no lugar: a busca e quem está aberto continuam.
  useAdminLive(fetchClients);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter(
      (row) => (!onlyRepeat || row.fechados > 1) && (!q || `${row.name} ${row.phone} ${row.city} ${row.neighborhood} ${row.email ?? ""}`.toLowerCase().includes(q)),
    );
  }, [rows, query, onlyRepeat]);

  const repeat = (rows ?? []).filter((row) => row.fechados > 1).length;
  const totalRequests = (rows ?? []).reduce((sum, row) => sum + row.total, 0);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="pedidos-cliente">
      <h2 id="pedidos-cliente" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Suas clientes</h2>
      <NewClientPanel onCreated={() => setRound((value) => value + 1)} />
      <div className="flex flex-wrap gap-2">
        {[
          { label: "Desde o início", all: true },
          { label: "30 dias", all: false },
        ].map((option) => (
          <button
            key={option.label}
            type="button"
            aria-pressed={allTime === option.all}
            onClick={() => setAllTime(option.all)}
            className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold", allTime === option.all ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card")}
          >
            {option.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={onlyRepeat}
          onClick={() => setOnlyRepeat((value) => !value)}
          className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold", onlyRepeat ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card")}
        >
          Voltaram ({repeat})
        </button>
      </div>
      {failed ? <p className="text-[17px]">Não conseguimos carregar as clientes.</p> : null}
      {rows === null && !failed ? <p className="text-[17px] text-stone">Carregando…</p> : null}
      {rows ? (
        <>
          <p className="text-[17px] text-stone">
            {rows.length} {rows.length === 1 ? "cliente" : "clientes"} · {totalRequests} {totalRequests === 1 ? "pedido" : "pedidos"}. "Voltaram" = fecharam mais de uma faxina.
          </p>
          <label className="flex min-h-12 items-center gap-2 rounded-2xl border-2 border-mist bg-card px-3 focus-within:border-primary">
            <Search className="size-5 text-stone" aria-hidden="true" />
            <input
              className="min-h-12 w-full bg-transparent text-[17px] focus:outline-none"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nome, celular, bairro ou cidade"
              aria-label="Buscar cliente"
            />
          </label>
          {shown.length === 0 ? <p className="text-[17px] text-stone">Nenhuma cliente aqui.</p> : null}
          <ul className="flex flex-col gap-2">
            {shown.slice(0, limit).map((row) => {
              const expanded = open === row.key;
              return (
                <li key={row.key} className="card-lar p-4">
                  <button type="button" onClick={() => setOpen(expanded ? null : row.key)} aria-expanded={expanded} className="flex w-full items-start gap-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[19px] font-extrabold">{row.name}</span>
                      <span className="block text-[15px] font-bold text-stone">
                        {[row.neighborhood, row.city].filter(Boolean).join(", ") || "sem local"} · {row.total === 0 ? "cadastro" : "último"} em {dateBR(row.last_at)}
                      </span>
                      <span className="mt-2 block text-[14px] font-bold text-stone">
                        {row.total === 0 ? "Ainda não pediu" : `${row.fechados} fechados · ${row.abertos} abertos · ${row.perdidos} sem diarista ou cancelados`}
                        {row.has_account ? " · tem conta" : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-display text-[28px] font-extrabold leading-none text-primary">{row.total}</span>
                      <span className="block text-[13px] font-bold text-stone">{row.total === 1 ? "pedido" : "pedidos"}</span>
                    </span>
                    <ChevronDown className={cn("mt-1 size-5 shrink-0 text-stone transition", expanded && "rotate-180")} aria-hidden="true" />
                  </button>
                  {expanded ? (
                    <div className="mt-3 flex flex-col gap-3 border-t border-mist pt-3">
                      {row.user ? <AdminPhoto side="cliente" user={row.user} name={row.name} /> : null}
                      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[15px] sm:grid-cols-4">
                        <Info label="Gastou em faxinas" value={formatBRL(Number(row.spent))} />
                        <Info label="Diaristas diferentes" value={String(row.pros)} />
                        <Info label={row.total === 0 ? "Cadastro" : "Primeiro pedido"} value={dateBR(row.first_at)} />
                        <Info label="Celular" value={row.phone} />
                        {row.email ? <Info label={isPhoneLogin(row.email) ? "Entra com o celular" : "E-mail"} value={loginLabel(row.email)} wide /> : null}
                      </div>
                      <ul className="flex flex-col divide-y divide-mist rounded-2xl bg-foam px-3">
                        {row.requests.map((request) => (
                          <li key={request.created_at} className="flex items-center gap-3 py-2 text-[15px]">
                            <span className="min-w-0 flex-1">
                              <span className="block font-extrabold">
                                {dateBR(request.date)} · {request.service}
                              </span>
                              <span className="block text-[14px] text-stone">
                                {request.pro ? `com ${request.pro}` : request.neighborhood || ""}
                                {request.price ? ` · ${formatBRL(Number(request.price))}` : ""}
                              </span>
                            </span>
                            <span className={cn("shrink-0 rounded-xl px-2.5 py-1 text-[13px] font-extrabold", REQUEST_STATUS[request.status].tone)}>{REQUEST_STATUS[request.status].label}</span>
                          </li>
                        ))}
                      </ul>
                      {row.total > row.requests.length ? <p className="text-[14px] text-stone">Mostrando os {row.requests.length} pedidos mais recentes.</p> : null}
                      <button
                        type="button"
                        onClick={() => requestFor({ id: row.user ?? "", name: row.name, phone: row.phone, email: row.email ?? "", neighborhood: row.neighborhood, address: row.address ?? "" })}
                        className="min-h-12 rounded-2xl bg-primary px-4 text-[16px] font-extrabold text-primary-foreground"
                      >
                        Pedir faxina para {row.name.split(" ")[0]}
                      </button>
                      <a
                        href={whatsappLink(row.phone, `Oi ${row.name.split(" ")[0] ?? ""}! Aqui é do Lustrei.`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-12 items-center justify-center gap-2 rounded-[16px] bg-sol text-[17px] font-bold text-night"
                      >
                        <MessageCircle className="size-5" aria-hidden="true" /> Chamar no WhatsApp
                      </a>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {shown.length > limit ? (
            <button type="button" onClick={() => setLimit((value) => value + 30)} className="min-h-12 rounded-2xl border-2 border-mist bg-card text-[16px] font-extrabold text-primary">
              Mostrar mais ({shown.length - limit})
            </button>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

interface PinReset {
  pin: string;
  email: string;
  who: string;
  name: string;
  phone: string;
}

/** "Esqueci meu PIN": o suporte cria um PIN provisório e manda pelo WhatsApp. */
export function PinHelp() {
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PinReset | null>(null);

  const create = async () => {
    const value = loginToEmail(email);
    if (!value) return setError("Confira o e-mail ou o celular com DDD.");
    if (!window.confirm(`Criar um PIN provisório para ${loginLabel(value)}? O PIN antigo deixa de funcionar.`)) return;
    setSending(true);
    setError("");
    // Celular: vale para quem entra com ele e também para a diarista que tem e-mail.
    let login = value;
    if (isPhoneLogin(value)) {
      const { data: pros } = (await supabase?.rpc("admin_pros")) ?? { data: null };
      const tail = value.split("@")[0]!.slice(-9);
      const same = ((pros as ProRow[] | null) ?? []).filter((row) => row.email && onlyDigits(row.phone).slice(-9) === tail);
      if (same.length === 1) login = same[0]!.email!;
    }
    const { data, error: rpcError } = (await supabase?.rpc("admin_reset_pin", { p_email: login })) ?? { data: null, error: null };
    setSending(false);
    if (rpcError) return setError(rpcError.message.includes("nao_achei") ? "Não achamos conta com esse e-mail ou celular." : "Não deu certo. Tente de novo.");
    setResult(data as PinReset);
  };

  const first = result?.name.split(" ")[0] ?? "";
  const message = result
    ? `Oi${first ? ` ${first}` : ""}! Aqui é do suporte do Lustrei. Seu PIN provisório é ${result.pin}. Entre com seu ${isPhoneLogin(result.email) ? "celular" : "e-mail"}, ${loginLabel(result.email)}, e esse PIN${result.who === "diarista" ? `: ${loginLink(result.email)}` : ""}. Logo depois, o app pede para você escolher um PIN novo.`
    : "";

  return (
    <section className="flex flex-col gap-3" aria-labelledby="esqueci-pin">
      <h2 id="esqueci-pin" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Alguém esqueceu o PIN?</h2>
      <p className="text-[17px] text-stone">Digite o e-mail ou o celular da pessoa. Criamos um PIN provisório para você mandar pelo WhatsApp. Ao entrar, ela escolhe um PIN novo.</p>
      <div className="card-lar flex flex-col gap-3 p-4">
        <input
          className="min-h-12 rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none"
          inputMode="email"
          autoCapitalize="none"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError("");
            setResult(null);
          }}
          placeholder="e-mail ou celular com DDD"
          aria-label="E-mail ou celular de quem esqueceu o PIN"
        />
        {error ? <p className="text-[16px] font-bold text-error-deep">{error}</p> : null}
        <button type="button" disabled={sending} onClick={() => void create()} className="min-h-12 rounded-[16px] bg-primary px-4 text-[17px] font-extrabold text-primary-foreground disabled:opacity-60">
          {sending ? "Criando…" : "Criar PIN provisório"}
        </button>
        {result ? (
          <div className="flex flex-col gap-3 rounded-2xl bg-brand-pale p-4">
            <p className="text-[15px] font-bold text-stone">
              {result.name || loginLabel(result.email)} · {result.who}
            </p>
            <p className="text-center font-display text-[36px] font-extrabold tracking-[0.3em] text-brand-deep">{result.pin}</p>
            <p className="text-[15px]">{message}</p>
            {result.phone ? (
              <a
                href={whatsappLink(result.phone, message)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-center gap-2 rounded-[16px] bg-sol text-[17px] font-bold text-night"
              >
                <MessageCircle className="size-5" aria-hidden="true" /> Mandar no WhatsApp
              </a>
            ) : (
              <button type="button" onClick={() => void navigator.clipboard.writeText(message)} className="min-h-12 rounded-2xl border-2 border-mist bg-card text-[16px] font-extrabold text-primary">
                Copiar mensagem
              </button>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}

interface TermsRow {
  kind: string;
  version: string;
  accepted_at: string;
  ip: string | null;
  user_agent: string | null;
}

/** Histórico de aceites dos termos (prova de que a pessoa aceitou). */
export function TermsHistory({ userId }: { userId: string }) {
  const [rows, setRows] = useState<TermsRow[] | null>(null);
  useEffect(() => {
    void adminCall<TermsRow[]>("admin_terms_history", { p_user: userId }).then((result) => setRows(result.data ?? []));
  }, [userId]);
  return (
    <div className="col-span-2 text-[14px] sm:col-span-4">
      <p className="font-bold text-stone">Aceite dos termos</p>
      {rows === null ? <p className="text-stone">Carregando…</p> : null}
      {rows && rows.length === 0 ? <p className="font-semibold text-goiaba">Ainda não aceitou a versão registrada (vai ver o aviso ao abrir o app).</p> : null}
      {(rows ?? []).map((row) => (
        <p key={`${row.kind}-${row.version}-${row.accepted_at}`} className="font-semibold">
          Versão {row.version} · {dateTimeBR(row.accepted_at)}
          {row.ip ? ` · IP ${row.ip}` : ""}
        </p>
      ))}
    </div>
  );
}
