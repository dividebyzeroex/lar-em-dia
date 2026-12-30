// Painel: conferir a identidade das diaristas e dar o selo. Tudo ao vivo: nada de foto de documento.
import { BadgeCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR } from "@/lib/admin";
import { firstName, whatsappLink } from "@/lib/model";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

interface IdentityRow {
  id: string;
  name: string;
  phone: string;
  slug: string | null;
  requested_at: string | null;
  checked_at: string | null;
  method: "video" | "pessoalmente" | null;
  checked_by: string | null;
  /** Nome que foi conferido antes de ela mudar o cadastro. */
  old_name: string | null;
}

const CHECKS = [
  "Vi o documento original com foto (RG, CNH ou passaporte)",
  "O rosto da pessoa é o mesmo da foto",
  "O nome do cadastro está no documento",
  "Ela tem 18 anos ou mais",
];
const METHODS = [["video", "Chamada de vídeo"], ["pessoalmente", "Pessoalmente"]] as const;
const link = "flex min-h-11 items-center text-[16px] font-extrabold underline underline-offset-4";

const invite = (row: IdentityRow) =>
  `Oi, ${firstName(row.name)}! Aqui é a equipe do Lustrei. Vamos colocar o selo de identidade conferida no seu perfil? É grátis: fazemos uma chamada de vídeo rápida e você mostra o documento com foto. Não precisa mandar foto do documento. Qual horário é bom para você?`;

export function IdentityAdmin() {
  const [rows, setRows] = useState<IdentityRow[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState("");
  const load = useCallback(async () => {
    const result = await adminCall<IdentityRow[]>("admin_identity");
    setError(result.error ?? "");
    if (result.data) setRows(result.data);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  const remove = async (row: IdentityRow) => {
    if (!window.confirm(`Tirar o selo de ${row.name}?`)) return;
    const result = await adminCall<boolean>("admin_identity_set", { p_id: row.id, p_ok: false });
    if (result.error) return void toast.error(result.error);
    toast.success("Selo retirado.");
    void load();
  };

  const find = query.trim().toLowerCase();
  const list = (rows ?? []).filter((row) => !find || row.name.toLowerCase().includes(find) || row.phone.replace(/\D/g, "").includes(find.replace(/\D/g, "") || "x"));
  const done = (rows ?? []).filter((row) => row.checked_at).length;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-identidade">
      <h2 id="adm-identidade" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Selo de identidade</h2>
      <p className="text-[16px] text-stone">Confira por chamada de vídeo ou pessoalmente. Não peça foto do documento, não grave a chamada e não anote o número.</p>
      {error ? <p role="alert" className="text-[16px] font-bold text-error-deep">{error}</p> : null}
      {rows === null && !error ? <p className="text-stone">Carregando…</p> : null}
      {rows ? (
        <>
          <p className="text-[17px] font-bold">{done} de {rows.length} diaristas com o selo.</p>
          <input className="min-h-12 w-full rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome ou celular" aria-label="Buscar diarista" />
        </>
      ) : null}
      {list.map((row) => (
        <article key={row.id} className="card-lar flex flex-col gap-1 p-4">
          <h3 className="text-[18px] font-extrabold">{row.name}</h3>
          {row.checked_at ? (
            <p className="flex items-center gap-1 text-[16px] font-bold text-success-deep">
              <BadgeCheck className="size-5 shrink-0" aria-hidden="true" /> {row.method === "pessoalmente" ? "Pessoalmente" : "Por vídeo"}, em {dateBR(row.checked_at)}{row.checked_by ? ` · ${row.checked_by}` : ""}
            </p>
          ) : (
            <p className={cn("text-[16px] font-bold", row.requested_at ? "text-warning" : "text-stone")}>{row.requested_at ? `Pediu o selo em ${dateBR(row.requested_at)}` : "Sem o selo"}</p>
          )}
          {row.old_name ? <p className="text-[16px]">O nome mudou. Foi conferido como “{row.old_name}”.</p> : null}
          {open === row.id ? (
            <CheckForm row={row} onClose={() => setOpen("")} onSaved={() => { setOpen(""); void load(); }} />
          ) : (
            <div className="flex flex-wrap gap-x-5">
              {row.checked_at ? (
                <button type="button" onClick={() => void remove(row)} className={cn(link, "text-error")}>Tirar o selo</button>
              ) : (
                <>
                  <a className={cn(link, "text-primary")} href={whatsappLink(row.phone, invite(row))} target="_blank" rel="noreferrer">Chamar no WhatsApp</a>
                  <button type="button" onClick={() => setOpen(row.id)} className={cn(link, "text-success-deep")}>Já conferi</button>
                </>
              )}
            </div>
          )}
        </article>
      ))}
    </section>
  );
}

function CheckForm({ row, onClose, onSaved }: { row: IdentityRow; onClose: () => void; onSaved: () => void }) {
  const [marked, setMarked] = useState<string[]>([]);
  const [method, setMethod] = useState<"video" | "pessoalmente" | "">("");
  const [saving, setSaving] = useState(false);
  const ready = marked.length === CHECKS.length && method !== "";

  const save = async () => {
    setSaving(true);
    const result = await adminCall<boolean>("admin_identity_set", { p_id: row.id, p_ok: true, p_name: row.name, p_method: method });
    setSaving(false);
    if (result.error) return void toast.error(result.error);
    toast.success(`${firstName(row.name)} já tem o selo.`);
    onSaved();
  };

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-2xl bg-brand-pale p-3">
      <p className="text-[17px] font-extrabold">Marque só o que você viu ao vivo</p>
      {CHECKS.map((item) => (
        <label key={item} className="flex min-h-11 items-center gap-3 text-[16px] font-bold">
          <input type="checkbox" className="size-6 shrink-0 accent-[var(--primary)]" checked={marked.includes(item)} onChange={(event) => setMarked((list) => (event.target.checked ? [...list, item] : list.filter((other) => other !== item)))} />
          {item}
        </label>
      ))}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Como você conferiu">
        {METHODS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={method === id} onClick={() => setMethod(id)} className={cn("min-h-11 rounded-full border-2 px-4 text-[16px] font-extrabold", method === id ? "border-primary bg-card text-brand-deep" : "border-mist bg-card")}>
            {label}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={!ready || saving} onClick={() => void save()} className="min-h-12 flex-1 rounded-2xl bg-primary px-4 text-[17px] font-extrabold text-primary-foreground disabled:bg-mist disabled:text-stone">
          {saving ? "Salvando…" : "Dar o selo"}
        </button>
        <button type="button" onClick={onClose} className="min-h-12 rounded-2xl border-2 border-mist bg-card px-4 text-[17px] font-extrabold">Voltar</button>
      </div>
    </div>
  );
}
