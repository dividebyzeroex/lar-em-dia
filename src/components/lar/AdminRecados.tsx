// Painel, "Recados com o Muse": ele escreve o que encontrou, o Claude e o dono respondem. Ninguém executa nada por aqui.
import { Check, MessageSquarePlus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateTimeBR } from "@/lib/admin";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

interface Note {
  id: string;
  de: "muse" | "claude" | "dono";
  assunto: string;
  texto: string;
  lido_em: string | null;
  resolvido_em: string | null;
  criado_em: string;
}
type Thread = Note & { respostas: Note[] };

const WHO: Record<Note["de"], string> = { muse: "Muse", claude: "Claude", dono: "Você" };
const field = "w-full rounded-2xl border-2 border-mist bg-card px-3 py-2 text-[16px] focus:border-primary focus:outline-none";
const outline = "flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-mist bg-card px-4 text-[15px] font-extrabold text-primary disabled:opacity-50";

function Message({ note }: { note: Note }) {
  return (
    <div className={cn("rounded-2xl p-3", note.de === "muse" ? "bg-foam" : "bg-brand-pale")}>
      <p className="text-[14px] font-bold text-stone">
        <span className="font-extrabold text-foreground">{WHO[note.de]}</span>, {dateTimeBR(note.criado_em)}
        {note.de === "muse" ? "" : note.lido_em ? " · o Muse já leu" : " · o Muse ainda não leu"}
      </p>
      <p className="mt-1 whitespace-pre-wrap break-words text-[16px]">{note.texto}</p>
    </div>
  );
}

function ThreadCard({ thread, reload }: { thread: Thread; reload: () => void }) {
  const [text, setText] = useState("");
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (name: string, args: Record<string, unknown>, done: string) => {
    setBusy(true);
    const result = await adminCall<unknown>(name, args);
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    toast.success(done);
    setText("");
    setWriting(false);
    reload();
  };
  const closed = Boolean(thread.resolvido_em);
  return (
    <li className="card-lar flex flex-col gap-3 p-4">
      <h3 className="break-words text-[18px] font-extrabold leading-tight">{thread.assunto}</h3>
      {[thread, ...thread.respostas].map((note) => (
        <Message key={note.id} note={note} />
      ))}
      {writing ? (
        <label className="flex flex-col gap-1 text-[15px] font-bold text-stone">
          Sua resposta
          <textarea className={cn(field, "min-h-24 font-normal text-foreground")} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} autoFocus />
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {writing ? (
          <button type="button" disabled={busy || !text.trim()} onClick={() => void run("admin_recado_add", { p_assunto: "", p_texto: text, p_resposta_de: thread.id }, "Resposta guardada para o Muse")} className={outline}>
            Enviar resposta
          </button>
        ) : (
          <button type="button" onClick={() => setWriting(true)} className={outline}>
            Responder
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => void run("admin_recado_done", { p_id: thread.id, p_done: !closed }, closed ? "Recado reaberto" : "Recado resolvido")} className={outline}>
          {closed ? <RotateCcw className="size-4" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />} {closed ? "Reabrir" : "Resolvido"}
        </button>
      </div>
    </li>
  );
}

export function NotesAdmin() {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await adminCall<Thread[]>("admin_recados");
    setError(result.error);
    if (result.data) setThreads(result.data);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  const send = async () => {
    setBusy(true);
    const result = await adminCall<string>("admin_recado_add", { p_assunto: subject, p_texto: text, p_resposta_de: null });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    toast.success("Recado guardado para o Muse");
    setSubject("");
    setText("");
    setWriting(false);
    void load();
  };

  const open = threads?.filter((thread) => !thread.resolvido_em) ?? [];
  const closed = threads?.filter((thread) => thread.resolvido_em) ?? [];
  return (
    <section className="flex flex-col gap-4" aria-labelledby="adm-recados">
      <div>
        <h2 id="adm-recados" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
          Recados com o Muse
        </h2>
        <p className="text-[16px] text-stone">Ele escreve o que encontrou. O Claude lê toda manhã. Nada muda no site sem o seu ok.</p>
      </div>
      {error ? (
        <p role="alert" className="text-[17px] font-bold text-error-deep">
          {error}
        </p>
      ) : null}
      {writing ? (
        <div className="card-lar flex flex-col gap-3 p-4">
          <label className="flex flex-col gap-1 text-[15px] font-bold text-stone">
            Assunto
            <input className={cn(field, "min-h-12 text-foreground")} maxLength={120} value={subject} onChange={(event) => setSubject(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-[15px] font-bold text-stone">
            Recado
            <textarea className={cn(field, "min-h-28 font-normal text-foreground")} maxLength={4000} value={text} onChange={(event) => setText(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || !subject.trim() || !text.trim()} onClick={() => void send()} className="min-h-12 rounded-[16px] bg-primary px-5 text-[16px] font-extrabold text-primary-foreground disabled:opacity-50">
              Enviar recado
            </button>
            <button type="button" onClick={() => setWriting(false)} className={outline}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setWriting(true)} className={cn(outline, "min-h-12 self-start")}>
          <MessageSquarePlus className="size-5" aria-hidden="true" /> Escrever para o Muse
        </button>
      )}
      {!threads ? (
        error ? null : <p className="text-[17px] text-stone">Carregando…</p>
      ) : (
        <>
          {open.length === 0 ? <p className="text-[17px] text-stone">Nenhum recado aberto.</p> : null}
          <ul className="flex flex-col gap-3">
            {open.map((thread) => (
              <ThreadCard key={thread.id} thread={thread} reload={() => void load()} />
            ))}
          </ul>
          {closed.length > 0 ? (
            <details>
              <summary className="min-h-11 cursor-pointer text-[17px] font-extrabold">Resolvidos ({closed.length})</summary>
              <ul className="mt-3 flex flex-col gap-3">
                {closed.map((thread) => (
                  <ThreadCard key={thread.id} thread={thread} reload={() => void load()} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}
