// Painel: operar o dia a dia (pedidos, telefones bloqueados, avaliações).
import { publicOrigin } from "@/lib/host";
import { Ban, BellRing, Check, ChevronDown, MessageCircle, RotateCcw, Search, Star, Trash2, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ClientNotice } from "@/components/lar/AdminClientNotice";
import { FixContact, RequestAddress } from "@/components/lar/AdminContact";
import { AssignPro, DealContacts, ReleaseButton, ReleasedNotice, whenText, type Released } from "@/components/lar/AdminAssign";
import { adminCall, adminError, dateBR, dateTimeBR } from "@/lib/admin";
import { addressProblem } from "@/lib/address";
import { formatBRLShort, maskPhone, todayKey, whatsappLink } from "@/lib/model";
import { callApi } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

const chip = (active: boolean) =>
  cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold", active ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card");
const input = "min-h-12 w-full rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none";

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby={id}>
      <h2 id={id} className="font-display text-[24px] font-extrabold">
        {title}
      </h2>
      {intro ? <p className="text-[16px] text-stone">{intro}</p> : null}
      {children}
    </section>
  );
}

// ---------- Pedidos ----------

interface RequestRow {
  id: string;
  created_at: string;
  name: string;
  phone: string;
  city: string;
  neighborhood: string;
  address: string;
  date: string;
  start_time: string;
  service: string;
  status: "aberto" | "aceito" | "cancelado";
  is_open: boolean;
  source: string;
  answers: number;
  direct_pro: string | null;
  chosen_pro: string | null;
  value: number | null;
  job_status: string | null;
  client_report: string | null;
  receiver_name?: string;
  receiver_phone?: string;
}

export type NotifyRow = Pick<RequestRow, "id" | "date" | "start_time" | "neighborhood" | "city" | "service" | "direct_pro" | "answers">;

interface RequestPro {
  id: string;
  name: string;
  phone: string;
  /** Escolheu este bairro. Falso: atende a cidade, mas não marcou o bairro. */
  near: boolean;
  push: boolean;
  emailed: boolean;
  answered: boolean;
  nudged_at: string | null;
}

/** Diarista que não aparece como livre. O administrador pode chamar mesmo assim. */
interface OtherPro {
  id: string;
  name: string;
  phone: string;
  ready: boolean;
  near: boolean;
  /** Consegue mandar o preço pelo link. */
  can_answer: boolean;
  reasons: string[];
  nudged_at: string | null;
  price: number | null;
}

interface Others {
  service: string;
  min_price: number;
  pros: OtherPro[];
}

/** O link abre o pedido no app para ela dar o preço, mesmo sem ter marcado o dia. */
function askMessage(row: NotifyRow, pro: OtherPro, info: Others): string {
  return [
    `Oi, ${pro.name.split(" ")[0]}! Aqui é do Lustrei. Tem uma faxina em ${row.neighborhood || row.city} ${whenText(row.date, row.start_time)} (${info.service}). O valor começa em ${formatBRLShort(info.min_price)}.`,
    pro.can_answer
      ? `Você consegue ir? Toque aqui para ver a faxina e dar o seu preço: ${publicOrigin()}/diarista/pedido/${row.id}`
      : "Você consegue ir? Se puder, me responda por aqui com o seu preço.",
  ].join("\n\n");
}

function nudgeMessage(row: NotifyRow, pro: RequestPro, service: string): string {
  const first = pro.name.split(" ")[0];
  const link = `${publicOrigin()}/diarista/pedido/${row.id}`;
  const when = whenText(row.date, row.start_time);
  const place = row.neighborhood || row.city;
  return row.direct_pro
    ? `Oi, ${first}! Aqui é do Lustrei. Uma cliente pediu ${service} direto para você em ${place}, ${when}. Toque aqui para responder com o seu preço: ${link}`
    : `Oi, ${first}! Aqui é do Lustrei. Tem uma faxina em ${place} ${when} (${service}). Toque aqui para responder com o seu preço: ${link}`;
}

function ProLine({ name, detail, answered, nudged, onSend }: { name: string; detail: string; answered: boolean; nudged: boolean; onSend: () => void }) {
  return (
    <li className="flex flex-col gap-2 rounded-2xl bg-card p-3">
      <div className="min-w-0">
        <p className="text-[16px] font-extrabold">{name}</p>
        <p className="text-[14px] font-semibold text-stone first-letter:uppercase">{detail}</p>
      </div>
      {answered ? (
        <span className="flex items-center gap-1 text-[15px] font-extrabold text-success-deep">
          <Check className="size-4" aria-hidden="true" /> Já respondeu
        </span>
      ) : (
        <button
          type="button"
          onClick={onSend}
          className={cn(
            "flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-extrabold",
            nudged ? "border-2 border-mist bg-card text-success-deep" : "bg-success text-primary-foreground",
          )}
        >
          <MessageCircle className="size-4" aria-hidden="true" /> {nudged ? "Avisar de novo" : "Avisar no WhatsApp"}
        </button>
      )}
    </li>
  );
}

/** Todas as diaristas, com o WhatsApp pronto: primeiro quem está livre, depois as outras com o motivo. */
export function NotifyPros({ row, startOpen = row.answers === 0 }: { row: NotifyRow; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [pros, setPros] = useState<RequestPro[] | null>(null);
  const [info, setInfo] = useState<Others | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [othersError, setOthersError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || pros) return;
    void adminCall<RequestPro[]>("admin_request_pros", { p_id: row.id }).then((result) => {
      setError(result.error);
      setPros(result.data ?? []);
    });
    void callApi<Others>(`/api/atribuir?id=${row.id}`).then((result) => {
      if (!result.ok) setOthersError(adminError(result.error));
      else if (result.data.pros) setInfo(result.data);
    });
  }, [open, pros, row.id]);

  const free = new Set((pros ?? []).map((pro) => pro.id));
  const others = (info?.pros ?? [])
    .filter((pro) => !free.has(pro.id))
    .sort((a, b) => a.reasons.length - b.reasons.length || Number(b.near) - Number(a.near) || a.name.localeCompare(b.name));

  const send = async (pro: { id: string; phone: string }, message: string) => {
    window.open(whatsappLink(pro.phone, message), "_blank", "noopener,noreferrer");
    const now = new Date().toISOString();
    setPros((list) => (list ?? []).map((item) => (item.id === pro.id ? { ...item, nudged_at: now } : item)));
    setInfo((value) => value && { ...value, pros: value.pros.map((item) => (item.id === pro.id ? { ...item, nudged_at: now } : item)) });
    // É esta marca que libera o pedido no app dela.
    const marked = await adminCall<boolean>("admin_mark_nudged", { p_request: row.id, p_profile: pro.id });
    if (marked.error) toast.error("O link pode não abrir para ela. Toque em “Avisar de novo”.");
  };

  const status = (pro: RequestPro) =>
    [
      pro.near ? "Atende este bairro" : "Não marcou este bairro",
      pro.push ? "avisos no celular ligados" : pro.emailed ? "recebeu por e-mail" : "sem avisos no celular",
      pro.nudged_at ? `WhatsApp em ${dateTimeBR(pro.nudged_at)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-brand-pale p-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-2 text-left text-[16px] font-extrabold text-brand-deep">
        <BellRing className="size-5 shrink-0" aria-hidden="true" />
        <span className="flex-1">Avisar diaristas{pros && (info || othersError) ? ` (${pros.length + others.length})` : ""}</span>
        <ChevronDown className={cn("size-5 shrink-0 transition", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? (
        error ? (
          <p className="text-[15px] font-bold text-error-deep">{error}</p>
        ) : pros === null ? (
          <p className="text-[15px] text-stone">Carregando…</p>
        ) : (
          <>
            {pros.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {pros.map((pro) => (
                  <ProLine
                    key={pro.id}
                    name={pro.name}
                    detail={status(pro)}
                    answered={pro.answered}
                    nudged={Boolean(pro.nudged_at)}
                    onSend={() => void send(pro, nudgeMessage(row, pro, row.service || info?.service || "faxina"))}
                  />
                ))}
              </ul>
            ) : (
              <p className="text-[15px] font-bold">Nenhuma diarista marcou este dia como livre. Você pode chamar qualquer uma das de baixo.</p>
            )}
            {othersError ? (
              <p className="text-[15px] font-bold text-error-deep">{othersError}</p>
            ) : !info ? (
              <p className="text-[15px] text-stone">Carregando as outras diaristas…</p>
            ) : others.length > 0 ? (
              <>
                <h3 className="pt-2 text-[16px] font-extrabold">Outras diaristas ({others.length})</h3>
                <p className="text-[15px] font-semibold">A mensagem leva o link para ela dar o preço no aplicativo. Se ela responder só no WhatsApp, feche em “Escolher a diarista por aqui”.</p>
                <ul className="flex flex-col gap-2">
                  {others.map((pro) => (
                    <ProLine
                      key={pro.id}
                      name={pro.name}
                      detail={[pro.near ? "Atende este bairro" : null, pro.reasons.join(", ") || "não aparece como livre", pro.nudged_at ? `WhatsApp em ${dateTimeBR(pro.nudged_at)}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                      answered={pro.price !== null}
                      nudged={Boolean(pro.nudged_at)}
                      onSend={() => void send(pro, askMessage(row, pro, info))}
                    />
                  ))}
                </ul>
              </>
            ) : null}
          </>
        )
      ) : null}
    </div>
  );
}

function requestLabel(row: RequestRow): { text: string; tone: string } {
  if (row.status === "cancelado") return { text: "Cancelado", tone: "bg-mist text-stone" };
  if (row.status === "aceito") {
    if (row.client_report === "nao_veio") return { text: "Cliente diz que não veio", tone: "bg-error-bg text-error-deep" };
    if (row.job_status === "paga") return { text: "Faxina paga", tone: "bg-success-bg text-success-deep" };
    if (row.job_status === "cancelada" || row.job_status === "falta") return { text: "Faxina não aconteceu", tone: "bg-error-bg text-error-deep" };
    return { text: "Diarista escolhida", tone: "bg-success-bg text-success-deep" };
  }
  if (!row.is_open) return { text: "Venceu sem escolha", tone: "bg-warning-bg text-warning" };
  return row.answers > 0 ? { text: `Aberto · ${row.answers} ${row.answers === 1 ? "resposta" : "respostas"}`, tone: "bg-brand-pale text-brand-deep" } : { text: "Aberto · sem resposta", tone: "bg-warning-bg text-warning" };
}

/** A próxima coisa a fazer, já na linha fechada. */
function nextStep(row: RequestRow): string {
  if (row.status === "cancelado") return "";
  if (row.status === "aberto") {
    if (!row.is_open) return "Falar com a cliente";
    return row.answers > 0 ? "Lembrar a cliente de escolher" : "Avisar diaristas";
  }
  if (row.client_report === "nao_veio" || row.job_status === "cancelada" || row.job_status === "falta") return "Falar com a cliente";
  if (row.job_status !== "esperando" && row.job_status !== "confirmada") return "";
  return addressProblem(row.address) ? "Pedir o endereço" : "Ver contatos";
}

export function RequestsAdmin({ onOpenCount }: { onOpenCount?: (total: number) => void }) {
  const [filter, setFilter] = useState<"abertos" | "todos">("abertos");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<RequestRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [released, setReleased] = useState<Released | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async (q: string) => {
    const result = await adminCall<RequestRow[]>("admin_requests", { p_filter: filter, p_query: q });
    setError(result.error);
    // Uma falha passageira não apaga a lista que já está na tela.
    setRows((now) => result.data ?? now ?? []);
    if (result.data && filter === "abertos" && !q.trim()) onOpenCount?.(result.data.length);
  }, [filter, onOpenCount]);

  useEffect(() => {
    void load(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  useAdminLive(() => load(query));

  const assigned = (row: RequestRow) => {
    setOpenId(row.id);
    setReleased(null);
    // Fechado, ele sai de "Abertos agora".
    if (filter === "todos") void load(query);
    else setFilter("todos");
  };

  const reopened = (value: Released) => {
    setReleased(value);
    setOpenId(value.id);
    void load(query);
  };

  const cancel = async (row: RequestRow) => {
    if (!window.confirm(`Cancelar o pedido de ${row.name}? As diaristas que responderam deixam de ver.`)) return;
    const result = await adminCall<boolean>("admin_cancel_request", { p_id: row.id });
    if (result.error) return void toast.error(result.error);
    toast.success("Pedido cancelado");
    void load(query);
  };

  const block = async (row: RequestRow) => {
    const reason = window.prompt(`Bloquear o celular ${row.phone}? Os pedidos abertos dele são cancelados e ele não consegue pedir de novo.\n\nMotivo (só você vê):`);
    if (reason === null) return;
    const result = await adminCall<boolean>("admin_block_phone", { p_phone: row.phone, p_reason: reason });
    if (result.error) return void toast.error(result.error);
    toast.success("Celular bloqueado");
    void load(query);
  };

  return (
    <Section id="adm-pedidos" title="Pedidos de faxina" intro="Toque em um pedido para avisar diaristas, fechar com quem confirmou, falar com a cliente ou cancelar.">
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={filter === "abertos"} onClick={() => setFilter("abertos")} className={chip(filter === "abertos")}>
          Abertos agora
        </button>
        <button type="button" aria-pressed={filter === "todos"} onClick={() => setFilter("todos")} className={chip(filter === "todos")}>
          Todos (últimos 60)
        </button>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void load(query);
        }}
      >
        <input className={input} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome, cidade, bairro ou celular" aria-label="Buscar pedido" />
        <button type="submit" className="flex min-h-12 items-center gap-1 rounded-2xl bg-primary px-4 font-extrabold text-primary-foreground">
          <Search className="size-5" aria-hidden="true" /> Buscar
        </button>
      </form>
      {error ? <p className="text-[17px] text-error-deep">{error}</p> : null}
      {rows === null ? <p className="text-stone">Carregando…</p> : rows.length === 0 ? <p className="card-lar p-4 text-[17px] text-stone">Nenhum pedido aqui.</p> : null}
      {rows && rows.length > 0 ? (
        <ul className="card-lar overflow-hidden">
          {rows.map((row) => {
            const label = requestLabel(row);
            const step = nextStep(row);
            const open = openId === row.id;
            const active = row.status === "aberto" && row.is_open;
            return (
              <li key={row.id} className="border-t border-mist first:border-0">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : row.id)}
                  className={cn(
                    "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 text-left -outline-offset-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto]",
                    open ? "bg-brand-pale" : "hover:bg-foam",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-[17px] font-extrabold leading-snug">{row.name}</span>
                    {row.service ? <span className="block text-[15px] text-stone">{row.service}</span> : null}
                  </span>
                  <span className="col-start-1 min-w-0 text-[15px] font-bold lg:col-start-auto">
                    {dateBR(row.date)} às {row.start_time.slice(0, 5)}
                    <span className="block font-normal text-stone">{row.neighborhood || row.city}</span>
                  </span>
                  <span className="col-start-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 lg:col-start-auto">
                    <span className={cn("rounded-xl px-3 py-1 text-[13px] font-extrabold", label.tone)}>{label.text}</span>
                    {step ? <span className="text-[15px] font-extrabold text-primary">{step}</span> : null}
                  </span>
                  <ChevronDown className={cn("col-start-2 row-span-3 row-start-1 size-6 shrink-0 text-primary transition lg:col-start-auto lg:row-auto", open && "rotate-180")} aria-hidden="true" />
                </button>
                {open ? (
                  <div className="flex flex-col gap-3 px-4 pb-4 pt-3">
                    <div>
                      <p className="text-[15px] text-stone">
                        Pedido em {dateTimeBR(row.created_at)}
                        {row.source ? `, veio por ${row.source}` : ""}
                        {row.direct_pro ? `, direto para ${row.direct_pro}` : ""}. {[row.neighborhood, row.city].filter(Boolean).join(", ")}.
                      </p>
                      {row.receiver_name ? (
                        <p className="break-words text-[15px] font-bold">
                          Quem recebe: {row.receiver_name}
                          {row.receiver_phone ? `, ${maskPhone(row.receiver_phone)}` : ""}
                        </p>
                      ) : null}
                      {row.chosen_pro ? (
                        <p className="text-[15px] font-bold">
                          Com {row.chosen_pro}
                          {row.value ? ` por ${formatBRLShort(Number(row.value))}` : ""}
                        </p>
                      ) : null}
                    </div>
                    <RequestAddress row={row} editable={row.date >= todayKey() && (row.status === "aberto" ? row.is_open : row.job_status === "esperando" || row.job_status === "confirmada")} onSaved={() => void load(query)} />
                    {active ? (
                      <>
                        {released?.id === row.id ? <ReleasedNotice row={row} released={released} /> : null}
                        {row.answers > 0 ? <ClientNotice row={row} /> : null}
                        <NotifyPros row={row} />
                        <AssignPro row={row} onAssigned={() => assigned(row)} />
                      </>
                    ) : null}
                    {row.status === "aceito" && (row.job_status === "esperando" || row.job_status === "confirmada") ? <DealContacts row={row} startOpen /> : null}
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={whatsappLink(row.phone, `Oi ${row.name.split(" ")[0]}! Aqui é do Lustrei, sobre seu pedido de faxina.`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-11 items-center gap-1 rounded-full border-2 border-mist bg-card px-3 text-[15px] font-extrabold text-success"
                      >
                        <MessageCircle className="size-4" aria-hidden="true" /> {row.phone}
                      </a>
                      {row.date >= todayKey() && (row.status === "aceito" || active) ? <FixContact row={row} onSaved={() => void load(query)} /> : null}
                      {row.status === "aceito" && row.job_status !== "paga" && !row.client_report && row.date > todayKey() ? (
                        <ReleaseButton row={row} pro={row.chosen_pro ?? ""} onReleased={reopened} />
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-5 border-t border-mist pt-2">
                      {active ? (
                        <button type="button" onClick={() => void cancel(row)} className="flex min-h-11 items-center gap-1.5 text-[15px] font-extrabold text-error-deep">
                          <XCircle className="size-4" aria-hidden="true" /> Cancelar pedido
                        </button>
                      ) : null}
                      <button type="button" onClick={() => void block(row)} className="flex min-h-11 items-center gap-1.5 text-[15px] font-extrabold text-stone">
                        <Ban className="size-4" aria-hidden="true" /> Bloquear celular
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Section>
  );
}

// ---------- Celulares bloqueados ----------

export function PhoneBlocks() {
  const [rows, setRows] = useState<{ phone_key: string; reason: string; created_at: string }[] | null>(null);
  const [phone, setPhone] = useState("");
  const [reason, setReason] = useState("");

  const load = async () => {
    const result = await adminCall<{ phone_key: string; reason: string; created_at: string }[]>("admin_blocked_phones");
    setRows((now) => result.data ?? now ?? []);
  };
  useEffect(() => {
    void load();
  }, []);
  useAdminLive(load);

  const add = async () => {
    const result = await adminCall<boolean>("admin_block_phone", { p_phone: phone, p_reason: reason });
    if (result.error) return void toast.error(result.error);
    toast.success("Celular bloqueado");
    setPhone("");
    setReason("");
    void load();
  };
  const remove = async (key: string) => {
    const result = await adminCall<boolean>("admin_unblock_phone", { p_phone: key });
    if (result.error) return void toast.error(result.error);
    toast.success("Celular liberado");
    void load();
  };

  return (
    <Section id="adm-bloqueios" title="Celulares bloqueados" intro="Cliente que deu golpe, faltou com respeito ou faz pedidos falsos. O celular bloqueado não consegue pedir faxina.">
      <div className="card-lar flex flex-col gap-2 p-4">
        <input className={input} inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Celular com DDD" aria-label="Celular" />
        <input className={input} value={reason} maxLength={200} onChange={(event) => setReason(event.target.value)} placeholder="Motivo (só você vê)" aria-label="Motivo" />
        <button type="button" onClick={() => void add()} className="min-h-12 rounded-2xl bg-error px-4 text-[16px] font-extrabold text-primary-foreground">
          Bloquear
        </button>
      </div>
      {rows && rows.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.phone_key} className="card-lar flex items-center gap-3 p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-extrabold">{row.phone_key}</span>
                <span className="block text-[14px] text-stone">
                  {dateBR(row.created_at)}
                  {row.reason ? ` · ${row.reason}` : ""}
                </span>
              </span>
              <button type="button" onClick={() => void remove(row.phone_key)} className="min-h-11 rounded-full border-2 border-mist px-3 text-[14px] font-extrabold text-primary">
                Liberar
              </button>
            </li>
          ))}
        </ul>
      ) : rows ? (
        <p className="text-[16px] text-stone">Nenhum celular bloqueado.</p>
      ) : null}
    </Section>
  );
}

// ---------- Avaliações ----------

interface ReviewRow {
  id: string;
  name: string;
  rating: number;
  quote: string;
  created_at: string;
  pro_name: string;
  removed_at?: string;
}

export function ReviewsAdmin() {
  const [removed, setRemoved] = useState(false);
  const [rows, setRows] = useState<ReviewRow[] | null>(null);

  const load = useCallback(async () => {
    const result = await adminCall<ReviewRow[]>("admin_reviews", { p_removed: removed });
    setRows((now) => result.data ?? now ?? []);
  }, [removed]);
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(load);

  const act = async (row: ReviewRow) => {
    if (!removed && !window.confirm(`Tirar a avaliação de ${row.name} para ${row.pro_name}? Ela some da página e das estrelas da diarista. Dá para devolver depois.`)) return;
    const result = await adminCall<boolean>(removed ? "admin_restore_review" : "admin_remove_review", { p_id: row.id });
    if (result.error) return void toast.error(result.error);
    toast.success(removed ? "Avaliação devolvida" : "Avaliação retirada");
    void load();
  };

  return (
    <Section id="adm-avaliacoes" title="Avaliações das clientes" intro="Tire avaliação ofensiva, falsa ou com dados pessoais. A retirada pode ser desfeita.">
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!removed} onClick={() => setRemoved(false)} className={chip(!removed)}>
          Publicadas
        </button>
        <button type="button" aria-pressed={removed} onClick={() => setRemoved(true)} className={chip(removed)}>
          Retiradas
        </button>
      </div>
      {rows === null ? <p className="text-stone">Carregando…</p> : rows.length === 0 ? <p className="card-lar p-4 text-[17px] text-stone">Nenhuma avaliação aqui.</p> : null}
      <ul className="flex flex-col gap-2">
        {(rows ?? []).map((row) => (
          <li key={row.id} className="card-lar flex flex-col gap-2 p-4">
            <p className="flex items-center gap-1 text-[16px] font-extrabold">
              {Array.from({ length: 5 }, (_, index) => (
                <Star key={index} className={cn("size-4", index < row.rating ? "fill-sol text-sol" : "text-mist")} aria-hidden="true" />
              ))}
              <span className="ml-1">
                {row.name} para {row.pro_name}
              </span>
            </p>
            {row.quote ? <p className="text-[16px]">“{row.quote}”</p> : null}
            <p className="text-[14px] text-stone">{dateBR(row.removed_at ?? row.created_at)}{row.removed_at ? " (retirada)" : ""}</p>
            <button
              type="button"
              onClick={() => void act(row)}
              className={cn("flex min-h-11 items-center justify-center gap-1 self-start rounded-full border-2 px-4 text-[15px] font-extrabold", removed ? "border-primary text-primary" : "border-mist text-error")}
            >
              {removed ? <RotateCcw className="size-4" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
              {removed ? "Devolver" : "Retirar"}
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
