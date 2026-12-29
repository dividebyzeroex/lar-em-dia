// Painel, "Mensagens para as diaristas": textos prontos que o Claude (ou o dono) deixa aqui.
// O botão de WhatsApp só abre o WhatsApp do dono com o texto preenchido; nada é enviado sozinho.
// No texto, {nome} vira o primeiro nome da diarista e {link} o endereço da página dela.
import { Archive, Check, MessageCircle, Pencil, Plus, RotateCcw, Search, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateTimeBR } from "@/lib/admin";
import { getPublicLink, whatsappLink } from "@/lib/model";
import { cn } from "@/lib/utils";

interface Suggested {
  id: string;
  titulo: string;
  texto: string;
  de: "claude" | "dono";
  arquivada_em: string | null;
  criado_em: string;
  /** pro_id → quando o dono abriu o WhatsApp para ela com esta mensagem. */
  abertas: Record<string, string>;
}

type Situation = "suspensa" | "pagante" | "teste" | "teste_acabou" | "atrasada" | "cancelou" | "incompleto";
interface Pro {
  id: string;
  name: string;
  phone: string;
  slug: string | null;
  city: string;
  situation: Situation;
  blocked_at?: string | null;
}

const SITUATION: Record<Situation, string> = {
  suspensa: "Suspensa",
  pagante: "Pagante",
  teste: "Em teste",
  teste_acabou: "Teste acabou",
  atrasada: "Pagamento atrasado",
  cancelou: "Cancelou",
  incompleto: "Cadastro incompleto",
};
/** Quem pode receber pedido agora: a página dela mostra "Pedir faxina com". */
const ACTIVE: Situation[] = ["pagante", "teste"];

const field = "w-full rounded-2xl border-2 border-mist bg-card px-3 py-2 text-[16px] focus:border-primary focus:outline-none";
const outline = "flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-mist bg-card px-4 text-[15px] font-extrabold text-primary disabled:opacity-50";

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export function fillMessage(text: string, pro: Pick<Pro, "name" | "slug">): string {
  const first = firstName(pro.name);
  return text
    .replace(/\{nome\}/g, first)
    .replace(/\{link\}/g, pro.slug ? getPublicLink(pro.slug) : "")
    .replace(/Oi, !/g, "Oi!")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function Editor({ initial, onSave, onCancel, busy }: { initial?: { titulo: string; texto: string }; onSave: (titulo: string, texto: string) => void; onCancel: () => void; busy: boolean }) {
  const [title, setTitle] = useState(initial?.titulo ?? "");
  const [text, setText] = useState(initial?.texto ?? "");
  return (
    <div className="card-lar flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1 text-[15px] font-bold text-stone">
        Título (só você vê)
        <input className={cn(field, "min-h-12 text-foreground")} maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-[15px] font-bold text-stone">
        Mensagem
        <textarea className={cn(field, "min-h-40 font-normal text-foreground")} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} />
        <span className="text-[14px] font-normal">Escreva {"{nome}"} para o primeiro nome dela e {"{link}"} para o link da página dela.</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !title.trim() || !text.trim()}
          onClick={() => onSave(title, text)}
          className="min-h-12 rounded-full bg-primary px-5 text-[16px] font-extrabold text-primary-foreground disabled:opacity-50"
        >
          Guardar
        </button>
        <button type="button" onClick={onCancel} className={outline}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

function ProRow({ pro, message, opened, onOpened }: { pro: Pro; message: Suggested; opened: string | undefined; onOpened: (on: boolean) => void }) {
  const text = fillMessage(message.texto, pro);
  const needsLink = message.texto.includes("{link}") && !pro.slug;
  const canSend = Boolean(pro.phone) && !needsLink;
  return (
    <li className="card-lar flex flex-wrap items-center gap-3 p-3">
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-extrabold">{pro.name || "(sem nome ainda)"}</span>
        <span className="block text-[14px] font-bold text-stone">
          {SITUATION[pro.situation]} · {pro.city || "sem cidade"}
          {opened ? ` · abriu o WhatsApp em ${dateTimeBR(opened)}` : ""}
        </span>
        {!pro.phone ? <span className="block text-[14px] font-bold text-error-deep">Sem celular no cadastro</span> : null}
        {pro.phone && needsLink ? <span className="block text-[14px] font-bold text-error-deep">Ainda sem página: termine o cadastro dela antes</span> : null}
      </span>
      {opened ? (
        <button type="button" onClick={() => onOpened(false)} className={cn(outline, "min-h-11")} aria-label={`Desmarcar ${firstName(pro.name)}`}>
          <Undo2 className="size-4" aria-hidden="true" /> Desmarcar
        </button>
      ) : null}
      {canSend ? (
        <a
          href={whatsappLink(pro.phone, text)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onOpened(true)}
          className={cn(
            "flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[16px] font-extrabold",
            opened ? "border-2 border-mist bg-card text-success" : "bg-success text-primary-foreground",
          )}
        >
          {opened ? <Check className="size-5" aria-hidden="true" /> : <MessageCircle className="size-5" aria-hidden="true" />} {opened ? "Abrir de novo" : "WhatsApp"}
        </a>
      ) : null}
    </li>
  );
}

function MessageCard({ message, pros, reload, patchOpened }: { message: Suggested; pros: Pro[] | null; reload: () => void; patchOpened: (pro: string, at: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [showPros, setShowPros] = useState(false);
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const archived = Boolean(message.arquivada_em);

  const sample = pros?.find((pro) => pro.slug && ACTIVE.includes(pro.situation)) ?? { name: "Maria", slug: "maria" };
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (pros ?? [])
      .filter((pro) => (all || ACTIVE.includes(pro.situation)) && !pro.blocked_at)
      .filter((pro) => !q || `${pro.name} ${pro.city} ${pro.phone}`.toLowerCase().includes(q))
      .sort((a, b) => Number(Boolean(message.abertas[a.id])) - Number(Boolean(message.abertas[b.id])) || a.name.localeCompare(b.name, "pt-BR"));
  }, [pros, all, query, message.abertas]);
  const activeCount = (pros ?? []).filter((pro) => ACTIVE.includes(pro.situation) && !pro.blocked_at).length;
  const openedCount = Object.keys(message.abertas).length;

  const run = async (name: string, args: Record<string, unknown>, done: string) => {
    setBusy(true);
    const result = await adminCall<unknown>(name, args);
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    toast.success(done);
    setEditing(false);
    reload();
  };
  const mark = (pro: Pro, on: boolean) => {
    patchOpened(pro.id, on ? new Date().toISOString() : null);
    void adminCall<boolean>("admin_mensagem_aberta", { p_mensagem: message.id, p_pro: pro.id, p_aberta: on }).then((result) => {
      if (result.error) {
        toast.error(result.error);
        reload();
      }
    });
  };

  if (editing) {
    return (
      <li>
        <Editor initial={message} busy={busy} onCancel={() => setEditing(false)} onSave={(titulo, texto) => void run("admin_mensagem_editar", { p_id: message.id, p_titulo: titulo, p_texto: texto }, "Mensagem guardada")} />
      </li>
    );
  }
  return (
    <li className="card-lar flex flex-col gap-3 p-4">
      <div>
        <h3 className="break-words text-[19px] font-extrabold leading-tight">{message.titulo}</h3>
        <p className="text-[14px] font-bold text-stone">
          {message.de === "claude" ? "Sugerida pelo Claude" : "Escrita por você"}, {dateTimeBR(message.criado_em)} · aberta para {openedCount} {openedCount === 1 ? "diarista" : "diaristas"}
        </p>
      </div>
      <div className="rounded-2xl bg-foam p-3">
        <p className="text-[13px] font-extrabold uppercase tracking-wide text-stone">Como chega para {firstName(sample.name)}</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-[16px]">{fillMessage(message.texto, sample)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {!archived ? (
          <button type="button" onClick={() => setShowPros(!showPros)} aria-expanded={showPros} className="flex min-h-12 items-center gap-2 rounded-full bg-success px-5 text-[16px] font-extrabold text-primary-foreground">
            <MessageCircle className="size-5" aria-hidden="true" /> {showPros ? "Fechar lista" : "Mandar para as diaristas"}
          </button>
        ) : null}
        <button type="button" onClick={() => setEditing(true)} className={outline}>
          <Pencil className="size-4" aria-hidden="true" /> Editar
        </button>
        <button type="button" disabled={busy} onClick={() => void run("admin_mensagem_arquivar", { p_id: message.id, p_arquivar: !archived }, archived ? "Mensagem de volta" : "Mensagem arquivada")} className={outline}>
          {archived ? <RotateCcw className="size-4" aria-hidden="true" /> : <Archive className="size-4" aria-hidden="true" />} {archived ? "Voltar" : "Arquivar"}
        </button>
      </div>
      {showPros && !archived ? (
        <div className="flex flex-col gap-3 border-t border-mist pt-3">
          <p className="text-[15px] text-stone">
            O botão abre o seu WhatsApp com a mensagem pronta para ela. Você confere e toca em enviar. Quem já foi aberta desce para o fim da lista.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!all} onClick={() => setAll(false)} className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold", !all ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card")}>
              Recebendo pedidos ({activeCount})
            </button>
            <button type="button" aria-pressed={all} onClick={() => setAll(true)} className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold", all ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card")}>
              Todas ({(pros ?? []).filter((pro) => !pro.blocked_at).length})
            </button>
          </div>
          <label className="flex min-h-12 items-center gap-2 rounded-2xl border-2 border-mist bg-card px-3 focus-within:border-primary">
            <Search className="size-5 text-stone" aria-hidden="true" />
            <input className="min-h-12 w-full bg-transparent text-[17px] focus:outline-none" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome, cidade ou celular" aria-label="Buscar diarista" />
          </label>
          {!pros ? <p className="text-[17px] text-stone">Carregando as diaristas…</p> : null}
          {pros && list.length === 0 ? <p className="text-[17px] text-stone">Nenhuma diarista nesse filtro.</p> : null}
          <ul className="flex flex-col gap-2">
            {list.map((pro) => (
              <ProRow key={pro.id} pro={pro} message={message} opened={message.abertas[pro.id]} onOpened={(on) => mark(pro, on)} />
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

export function SuggestedMessagesAdmin() {
  const [messages, setMessages] = useState<Suggested[] | null>(null);
  const [pros, setPros] = useState<Pro[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await adminCall<Suggested[]>("admin_mensagens");
    setError(result.error);
    if (result.data) setMessages(result.data);
  }, []);
  useEffect(() => {
    void load();
    void adminCall<Pro[]>("admin_pros").then((result) => {
      if (result.data) setPros(result.data);
      else setError(result.error);
    });
  }, [load]);

  const patchOpened = (messageId: string) => (pro: string, at: string | null) =>
    setMessages((list) =>
      (list ?? []).map((message) => {
        if (message.id !== messageId) return message;
        const abertas = { ...message.abertas };
        if (at) abertas[pro] = at;
        else delete abertas[pro];
        return { ...message, abertas };
      }),
    );

  const add = async (titulo: string, texto: string) => {
    setBusy(true);
    const result = await adminCall<string>("admin_mensagem_add", { p_titulo: titulo, p_texto: texto });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    toast.success("Mensagem guardada");
    setWriting(false);
    void load();
  };

  const open = messages?.filter((message) => !message.arquivada_em) ?? [];
  const archived = messages?.filter((message) => message.arquivada_em) ?? [];
  return (
    <section className="flex flex-col gap-4" aria-labelledby="adm-mensagens">
      <div>
        <h2 id="adm-mensagens" className="font-display text-[24px] font-extrabold">
          Mensagens para as diaristas
        </h2>
        <p className="text-[16px] text-stone">O Claude deixa aqui textos prontos. Você escolhe a diarista e o WhatsApp abre com a mensagem e o link dela. Nada sai sem você tocar em enviar.</p>
      </div>
      {error ? (
        <p role="alert" className="text-[17px] font-bold text-error-deep">
          {error}
        </p>
      ) : null}
      {writing ? (
        <Editor busy={busy} onCancel={() => setWriting(false)} onSave={(titulo, texto) => void add(titulo, texto)} />
      ) : (
        <button type="button" onClick={() => setWriting(true)} className={cn(outline, "min-h-12 self-start")}>
          <Plus className="size-5" aria-hidden="true" /> Escrever uma mensagem
        </button>
      )}
      {!messages ? (
        error ? null : <p className="text-[17px] text-stone">Carregando…</p>
      ) : (
        <>
          {open.length === 0 ? <p className="text-[17px] text-stone">Nenhuma mensagem sugerida agora.</p> : null}
          <ul className="flex flex-col gap-3">
            {open.map((message) => (
              <MessageCard key={message.id} message={message} pros={pros} reload={() => void load()} patchOpened={patchOpened(message.id)} />
            ))}
          </ul>
          {archived.length > 0 ? (
            <details>
              <summary className="min-h-11 cursor-pointer text-[17px] font-extrabold">Arquivadas ({archived.length})</summary>
              <ul className="mt-3 flex flex-col gap-3">
                {archived.map((message) => (
                  <MessageCard key={message.id} message={message} pros={pros} reload={() => void load()} patchOpened={patchOpened(message.id)} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}
