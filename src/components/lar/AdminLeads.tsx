// Painel, "Leads de prospecção": quem o Muse abordou nas redes, em que ponto está e a chave para ele registrar.
import { ChevronDown, Copy, Download, ExternalLink, KeyRound, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateTimeBR } from "@/lib/admin";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

const ADDRESS = "https://lustrei.com.br/api/leads";
const PAGE = 50;

const STATUS = {
  abordado: { label: "Abordado", tone: "bg-mist text-foreground" },
  respondeu: { label: "Respondeu", tone: "bg-brand-pale text-brand-deep" },
  interessado: { label: "Interessado", tone: "bg-sol-tint text-foreground" },
  pediu: { label: "Virou pedido", tone: "bg-success-bg text-success-deep" },
  sem_resposta: { label: "Sem resposta", tone: "bg-mist text-stone" },
  recusou: { label: "Recusou", tone: "bg-error-bg text-error-deep" },
  fora_de_area: { label: "Fora de área", tone: "bg-warning-bg text-warning" },
  invalido: { label: "Inválido", tone: "bg-mist text-stone" },
} as const;
type Status = keyof typeof STATUS;

const SERVICE: Record<string, string> = {
  faxina_padrao: "Faxina padrão",
  faxina_rapida: "Faxina rápida",
  faxina_pesada: "Faxina pesada",
  passar_roupa: "Passar roupa",
  cozinhar_semana: "Cozinhar para a semana",
  pos_obra: "Pós-obra",
  mudanca: "Limpeza de mudança",
  organizacao: "Organização",
  pos_festa: "Pós-festa",
  airbnb: "Imóvel de temporada",
  comercial: "Limpeza comercial",
  outro: "Outro serviço",
};
const CHANNEL: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", threads: "Threads", whatsapp: "WhatsApp", grupo_post: "Post em grupo" };

interface Lead {
  id: string;
  nome: string;
  tipo: "cliente" | "diarista";
  servico: string;
  cidade: string;
  bairro: string | null;
  canal: string;
  post_url: string | null;
  comentario_url: string | null;
  texto_abordagem: string | null;
  status: Status;
  data_post: string | null;
  abordado_em: string;
  respondeu_em: string | null;
  pedido_id: string | null;
  observacao: string | null;
  dedupe_key: string;
}
interface Summary {
  total: number;
  hoje: number;
  semana: number;
  responderam: number;
  pediram: number;
  conversao_pediu_pct: number;
  por_cidade: Record<string, number>;
}
interface Result {
  total: number;
  leads: Lead[];
  resumo: Summary;
}
const EMPTY = { status: "", tipo: "", servico: "", cidade: "", de: "", ate: "", busca: "" };
type Filter = typeof EMPTY;

const field = "min-h-12 w-full min-w-0 rounded-2xl border-2 border-mist bg-card px-3 text-[16px] font-bold focus:border-primary focus:outline-none";
const outline = "flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-mist bg-card px-4 text-[15px] font-extrabold text-primary disabled:opacity-50";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const copy = (value: string) =>
  void navigator.clipboard.writeText(value).then(
    () => toast.success("Copiado"),
    () => toast.error("Não deu para copiar. Selecione e copie."),
  );

function Select({ label, value, options, all, onChange }: { label: string; value: string; options: [string, string][]; all: string; onChange: (value: string) => void }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-[14px] font-bold text-stone">
      {label}
      <select className={cn(field, "text-foreground")} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{all}</option>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Planilha não executa o que veio de fora: célula que começa como fórmula vira texto. */
const cell = (value: string | null) => {
  const text = value ?? "";
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

function LeadCard({ lead, onChange, onRemoved }: { lead: Lead; onChange: (lead: Lead) => void; onRemoved: () => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(lead.observacao ?? "");
  const [order, setOrder] = useState(lead.pedido_id ?? "");
  const [busy, setBusy] = useState(false);

  const save = async (patch: Partial<Pick<Lead, "status" | "observacao" | "pedido_id">>, done: string) => {
    setBusy(true);
    const result = await adminCall<Lead>("admin_lead_save", { p_id: lead.id, p_patch: patch });
    setBusy(false);
    if (result.error || !result.data) return void toast.error(result.error ?? "Não deu certo agora.");
    toast.success(done);
    onChange(result.data);
  };
  const link = () => {
    const id = UUID.exec(order)?.[0].toLowerCase();
    if (!id) return void toast.error("Cole o link do pedido ou o código dele.");
    void save({ pedido_id: id }, `${lead.nome}: virou pedido`);
  };
  const remove = async () => {
    if (!window.confirm(`Apagar ${lead.nome} da lista? Não dá para desfazer.`)) return;
    setBusy(true);
    const result = await adminCall<boolean>("admin_lead_remove", { p_id: lead.id });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    toast.success("Lead apagado");
    onRemoved();
  };

  return (
    <li className="card-lar p-4">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-5">
        <div className="min-w-0">
          <p className="break-words text-[18px] font-extrabold leading-tight">{lead.nome}</p>
          <p className="mt-1 text-[15px] font-bold">
            {lead.tipo === "cliente" ? "Cliente" : "Diarista"} · {SERVICE[lead.servico] ?? lead.servico}
          </p>
          <p className="text-[15px] text-stone">
            {[lead.bairro, lead.cidade].filter(Boolean).join(", ")} · {dateTimeBR(lead.abordado_em)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 md:flex-nowrap">
          <label className="min-w-0 basis-full md:w-40 md:basis-40">
            <span className="sr-only">Situação de {lead.nome}</span>
            <select className={cn("min-h-11 w-full rounded-full border-2 border-transparent px-4 text-[15px] font-extrabold focus:border-primary focus:outline-none", STATUS[lead.status].tone)} value={lead.status} disabled={busy} onChange={(event) => void save({ status: event.target.value as Status }, "Situação salva")}>
              {(Object.keys(STATUS) as Status[]).map((id) => (
                <option key={id} value={id}>
                  {STATUS[id].label}
                </option>
              ))}
            </select>
          </label>
          {lead.post_url ? (
            <a href={lead.post_url} target="_blank" rel="noopener noreferrer nofollow" className={cn(outline, "flex-1 px-3 md:flex-none")}>
              <ExternalLink className="size-4 max-[379px]:hidden" aria-hidden="true" /> Post
            </a>
          ) : null}
          {lead.comentario_url ? (
            <a href={lead.comentario_url} target="_blank" rel="noopener noreferrer nofollow" className={cn(outline, "flex-1 px-3 md:flex-none")}>
              <ExternalLink className="size-4 max-[379px]:hidden" aria-hidden="true" /> Comentário
            </a>
          ) : null}
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(outline, "flex-1 px-3 md:flex-none")}>
            {open ? "Fechar" : "Mais"} <ChevronDown className={cn("size-4 transition", open && "rotate-180")} aria-hidden="true" />
          </button>
        </div>
      </div>
      {open ? (
        <div className="mt-4 grid gap-4 border-t border-mist pt-4 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <dl className="grid grid-cols-2 gap-3 text-[15px]">
              <div>
                <dt className="text-stone">Canal</dt>
                <dd className="font-extrabold">{CHANNEL[lead.canal] ?? lead.canal}</dd>
              </div>
              <div>
                <dt className="text-stone">Respondeu em</dt>
                <dd className="font-extrabold">{lead.respondeu_em ? dateTimeBR(lead.respondeu_em) : "Ainda não"}</dd>
              </div>
            </dl>
            {lead.texto_abordagem ? (
              <div>
                <p className="text-[15px] text-stone">O que o Muse escreveu</p>
                <p className="mt-1 whitespace-pre-wrap break-words rounded-2xl bg-foam p-3 text-[16px]">{lead.texto_abordagem}</p>
              </div>
            ) : null}
          </div>
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-[15px] font-bold text-stone">
              Observação
              <textarea className={cn(field, "min-h-24 py-2 font-normal text-foreground")} maxLength={3000} value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
            <button type="button" disabled={busy || note.trim() === (lead.observacao ?? "")} onClick={() => void save({ observacao: note.trim() || null }, "Observação salva")} className={cn(outline, "self-start")}>
              Salvar observação
            </button>
            <label className="flex flex-col gap-1 text-[15px] font-bold text-stone">
              Pedido no Lustrei
              <input className={cn(field, "text-foreground")} value={order} onChange={(event) => setOrder(event.target.value)} placeholder="Cole o link do pedido" autoComplete="off" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || !order.trim() || order === lead.pedido_id} onClick={link} className={outline}>
                Ligar ao pedido
              </button>
              <button type="button" disabled={busy} onClick={() => void remove()} className="min-h-11 rounded-[16px] px-4 text-[15px] font-extrabold text-error">
                Apagar lead
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function LeadsAdmin() {
  const [filter, setFilter] = useState<Filter>(EMPTY);
  const [search, setSearch] = useState("");
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const round = useRef(0);

  const read = useCallback(
    async (page: number) => {
      const mine = ++round.current;
      setBusy(true);
      const result = await adminCall<Result>("admin_leads", { p_filter: filter, p_page: page, p_size: PAGE });
      if (mine !== round.current) return;
      setBusy(false);
      setError(result.error);
      const next = result.data;
      // Chegou lead novo enquanto a lista estava aberta: não repete quem já aparece.
      if (next) setData((now) => (page === 1 || !now ? next : { ...next, leads: [...now.leads, ...next.leads.filter((lead) => !now.leads.some((old) => old.id === lead.id))] }));
    },
    [filter],
  );
  useEffect(() => void read(1), [read]);
  // Atualização automática: traz o começo da lista de novo e junta com o que já está na tela,
  // sem perder as páginas que você abriu com "Ver mais".
  const live = useCallback(async () => {
    const mine = round.current;
    const result = await adminCall<Result>("admin_leads", { p_filter: filter, p_page: 1, p_size: PAGE });
    if (mine !== round.current || !result.data) return;
    const next = result.data;
    setData((now) => (now ? { ...next, leads: [...next.leads, ...now.leads.filter((old) => !next.leads.some((lead) => lead.id === old.id))] } : next));
  }, [filter]);
  useAdminLive(live);
  useEffect(() => {
    const timer = window.setTimeout(() => setFilter((now) => (now.busca === search.trim() ? now : { ...now, busca: search.trim() })), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const set = (name: keyof Filter) => (value: string) => setFilter((now) => ({ ...now, [name]: value }));
  const filtered = Object.values(filter).some(Boolean);
  const clear = () => {
    setSearch("");
    setFilter(EMPTY);
  };

  const download = async () => {
    setBusy(true);
    const all: Lead[] = [];
    for (let page = 1; page <= 50; page += 1) {
      const result = await adminCall<Result>("admin_leads", { p_filter: filter, p_page: page, p_size: 200 });
      if (result.error || !result.data) {
        setBusy(false);
        return void toast.error(result.error ?? "Não deu para baixar agora.");
      }
      all.push(...result.data.leads);
      if (result.data.leads.length < 200) break;
    }
    setBusy(false);
    const head = ["Nome", "Tipo", "Serviço", "Cidade", "Bairro", "Canal", "Situação", "Abordado em", "Respondeu em", "Post", "Comentário", "Observação", "Pedido", "Texto enviado"];
    const rows = all.map((lead) =>
      [lead.nome, lead.tipo === "cliente" ? "Cliente" : "Diarista", SERVICE[lead.servico] ?? lead.servico, lead.cidade, lead.bairro, CHANNEL[lead.canal] ?? lead.canal, STATUS[lead.status].label, dateTimeBR(lead.abordado_em), lead.respondeu_em ? dateTimeBR(lead.respondeu_em) : "", lead.post_url, lead.comentario_url, lead.observacao, lead.pedido_id, lead.texto_abordagem].map(cell).join(";"),
    );
    const url = URL.createObjectURL(new Blob([`\uFEFF${[head.map(cell).join(";"), ...rows].join("\r\n")}`], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "leads-lustrei.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const sum = data?.resumo;
  const cities = Object.keys(sum?.por_cidade ?? {}).sort((a, b) => a.localeCompare(b, "pt-BR"));
  return (
    <section className="flex flex-col gap-4" aria-labelledby="adm-leads">
      <div>
        <h2 id="adm-leads" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
          Leads de prospecção
        </h2>
        <p className="text-[16px] text-stone">Quem o Muse abordou nas redes e até onde cada pessoa chegou.</p>
      </div>
      {error ? (
        <p role="alert" className="text-[17px] font-bold text-error-deep">
          {error}
        </p>
      ) : null}

      {sum ? (
        <dl className="card-lar grid grid-cols-2 gap-x-4 gap-y-4 p-5 sm:grid-cols-5">
          {[
            ["Hoje", String(sum.hoje)],
            ["Em 7 dias", String(sum.semana)],
            ["Responderam", String(sum.responderam)],
            ["Viraram pedido", String(sum.pediram)],
            ["Conversão", `${String(sum.conversao_pediu_pct).replace(".", ",")}%`],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-[15px] font-bold text-stone">{label}</dt>
              <dd className="font-display text-[30px] font-extrabold leading-tight tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <LeadKeys onTested={() => void read(1)} open={sum?.total === 0} />

      {sum && (sum.total > 0 || filtered) ? (
        <>
          <label className="relative block">
            <span className="sr-only">Procurar pelo nome</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-stone" aria-hidden="true" />
            <input className={cn(field, "pl-10")} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Procurar pelo nome" autoComplete="off" />
          </label>
          <details className="card-lar p-4" open={filtered || undefined}>
            <summary className="min-h-8 cursor-pointer text-[17px] font-extrabold">Filtros</summary>
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
              <Select label="Situação" all="Todas" value={filter.status} onChange={set("status")} options={(Object.keys(STATUS) as Status[]).map((id) => [id, STATUS[id].label])} />
              <Select label="Cidade" all="Todas" value={filter.cidade} onChange={set("cidade")} options={cities.map((city) => [city, city])} />
              <Select label="Quem é" all="Todos" value={filter.tipo} onChange={set("tipo")} options={[["cliente", "Cliente"], ["diarista", "Diarista"]]} />
              <Select label="Serviço" all="Todos" value={filter.servico} onChange={set("servico")} options={Object.entries(SERVICE)} />
              {(["de", "ate"] as const).map((name) => (
                <label key={name} className="flex min-w-0 flex-col gap-1 text-[14px] font-bold text-stone">
                  {name === "de" ? "De" : "Até"}
                  <input type="date" className={cn(field, "text-foreground")} value={filter[name]} onChange={(event) => set(name)(event.target.value)} />
                </label>
              ))}
            </div>
          </details>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[16px] font-bold text-stone" role="status">
              {data!.total === 1 ? "1 lead" : `${data!.total} leads`}
              {filtered ? (
                <button type="button" onClick={clear} className="ml-2 min-h-11 font-extrabold text-primary underline">
                  Limpar filtros
                </button>
              ) : null}
            </p>
            <button type="button" disabled={busy || data!.total === 0} onClick={() => void download()} className={outline}>
              <Download className="size-4" aria-hidden="true" /> Baixar planilha
            </button>
          </div>
          {data!.leads.length === 0 ? <p className="text-[17px] text-stone">Nenhum lead com esses filtros.</p> : null}
          <ul className="flex flex-col gap-3">
            {data!.leads.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                onChange={(next) => {
                  setData((now) => (now ? { ...now, leads: now.leads.map((item) => (item.id === next.id ? next : item)) } : now));
                  void refreshSummary();
                }}
                onRemoved={() => void read(1)}
              />
            ))}
          </ul>
          {data!.leads.length < data!.total ? (
            <button type="button" disabled={busy} onClick={() => void read(Math.floor(data!.leads.length / PAGE) + 1)} className={cn(outline, "min-h-12 self-center px-6")}>
              {busy ? "Carregando…" : `Ver mais ${Math.min(PAGE, data!.total - data!.leads.length)}`}
            </button>
          ) : null}
        </>
      ) : sum ? null : error ? null : (
        <p className="text-[17px] text-stone">Carregando…</p>
      )}
    </section>
  );

  async function refreshSummary() {
    const result = await adminCall<Result>("admin_leads", { p_filter: {}, p_page: 1, p_size: 1 });
    if (result.data) setData((now) => (now ? { ...now, resumo: result.data!.resumo } : now));
  }
}

// ---------- A chave do Muse ----------

interface LeadKey {
  id: string;
  name: string;
  hint: string;
  created_at: string;
  last_used_at: string | null;
}

/** A chave nasce aqui no navegador. Só o resumo dela vai para o banco. */
async function newKey(): Promise<{ key: string; hash: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const key = `lead_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return { key, hash: [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("") };
}

function LeadKeys({ onTested, open }: { onTested: () => void; open: boolean }) {
  const [keys, setKeys] = useState<LeadKey[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [test, setTest] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await adminCall<LeadKey[]>("admin_lead_keys");
    if (result.data) setKeys(result.data);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  const create = async () => {
    setBusy(true);
    const { key, hash } = await newKey();
    const result = await adminCall<string>("admin_lead_key_create", { p_hash: hash, p_hint: key.slice(-4) });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    setTest(null);
    setFresh(key);
    void load();
  };

  // Faz o mesmo caminho do Muse: registra um lead de teste pela API e apaga em seguida.
  const tryKey = async () => {
    if (!fresh) return;
    setBusy(true);
    setTest(null);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fresh}` },
        body: JSON.stringify({ nome: "Teste do painel", tipo: "cliente", servico: "outro", cidade: "São Paulo", canal: "facebook", abordado_em: new Date().toISOString(), dedupe_key: `teste:painel:${Date.now()}` }),
      });
      const body = (await response.json().catch(() => ({}))) as { id?: string; erro?: string };
      if (response.status === 201 && body.id) {
        await adminCall<boolean>("admin_lead_remove", { p_id: body.id });
        setTest("Funcionou: a API respondeu 201. O lead de teste já foi apagado.");
        onTested();
      } else setTest(`Não funcionou: a API respondeu ${response.status}${body.erro ? ` (${body.erro})` : ""}.`);
    } catch {
      setTest("Sem conexão. Tente de novo.");
    }
    setBusy(false);
  };

  const revoke = async (key: LeadKey) => {
    if (!window.confirm("O Muse para de registrar leads na hora, e esta chave não volta. Desligar?")) return;
    const result = await adminCall<boolean>("admin_lead_key_revoke", { p_id: key.id });
    if (result.error) return void toast.error(result.error);
    toast.success("Chave desligada");
    void load();
  };

  return (
    <>
      {fresh ? (
        <div className="card-lar flex flex-col gap-3 border-2 border-primary p-4">
          <p className="text-[18px] font-extrabold">Copie a chave agora. Ela não aparece de novo.</p>
          <div className="flex flex-col gap-2 rounded-2xl border-2 border-mist bg-background p-3 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 break-all text-[15px] font-bold">{fresh}</code>
            <button type="button" onClick={() => copy(fresh)} className="flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-[16px] bg-primary px-4 text-[15px] font-extrabold text-primary-foreground">
              <Copy className="size-4" aria-hidden="true" /> Copiar
            </button>
          </div>
          <p className="text-[16px]">Guarde só no cofre de senhas do Muse, com o nome LEADS_API_KEY. Não mande por mensagem nem cole em conversa.</p>
          {test ? (
            <p role="status" className="rounded-2xl bg-foam p-3 text-[16px] font-bold">
              {test}
            </p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" disabled={busy} onClick={() => void tryKey()} className={cn(outline, "min-h-12")}>
              {busy ? "Testando…" : "Testar a chave"}
            </button>
            <button
              type="button"
              onClick={() => {
                setFresh(null);
                setTest(null);
              }}
              className={cn(outline, "min-h-12 text-foreground")}
            >
              Já guardei
            </button>
          </div>
        </div>
      ) : null}
      <details className="card-lar p-4" open={open || undefined}>
        <summary className="flex min-h-8 cursor-pointer items-center gap-2 text-[17px] font-extrabold">
          <KeyRound className="size-5 text-primary" aria-hidden="true" /> Ligação com o Muse
          {keys ? <span className="text-[15px] font-bold text-stone">{keys.length ? "· ligada" : "· falta criar a chave"}</span> : null}
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-[16px]">Com esta chave, o Muse registra leads e troca recados. Ela não abre clientes, pedidos nem diaristas.</p>
          <p className="text-[16px]">
            Endereço: <code className="break-all font-bold">{ADDRESS}</code>
          </p>
          <ul className="flex flex-col gap-2">
            {keys?.map((key) => (
              <li key={key.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-mist pt-2 text-[15px]">
                <span>
                  Chave que termina em <strong>{key.hint}</strong>. {key.last_used_at ? `Último uso: ${dateTimeBR(key.last_used_at)}.` : "Ainda não foi usada."}
                </span>
                <button type="button" onClick={() => void revoke(key)} className="min-h-11 rounded-[16px] px-3 font-extrabold text-error">
                  Desligar
                </button>
              </li>
            ))}
          </ul>
          {keys && !fresh ? (
            <button type="button" disabled={busy} onClick={() => void create()} className={cn("min-h-12 self-start rounded-full px-5 text-[16px] font-extrabold disabled:opacity-50", keys.length ? "border-2 border-mist bg-card text-primary" : "bg-primary text-primary-foreground")}>
              {keys.length ? "Criar outra chave" : "Criar a chave do Muse"}
            </button>
          ) : null}
        </div>
      </details>
    </>
  );
}
