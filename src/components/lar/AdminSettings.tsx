// Painel: personalizar (tipos de faxina, aviso no site, administradores).
import { Megaphone, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { adminCall, dateBR } from "@/lib/admin";
import { clearServiceTypesCache } from "@/lib/market";
import type { ServiceIconName } from "@/lib/model";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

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

// ---------- Tipos de faxina ----------

interface TypeRow {
  id: string;
  name: string;
  description: string;
  hours: number;
  min_price: number;
  icon: ServiceIconName;
  sort: number;
  active: boolean;
}

export function ServiceTypesAdmin() {
  const [rows, setRows] = useState<TypeRow[] | null>(null);

  const load = async () => {
    const { data } = (await supabase?.from("service_types").select("*").order("sort")) ?? { data: null };
    setRows(((data ?? []) as TypeRow[]).map((row) => ({ ...row, min_price: Number(row.min_price) })));
  };
  useEffect(() => {
    void load();
  }, []);

  return (
    <Section
      id="adm-tipos"
      title="Tipos de faxina e preço mínimo"
      intro="O que a cliente pode pedir. O preço mínimo vale para todas as diaristas: ninguém responde abaixo dele. Um tipo desligado some do pedido; os pedidos antigos continuam."
    >
      {rows === null ? <p className="text-stone">Carregando…</p> : null}
      {(rows ?? []).map((row) => (
        <TypeEditor key={row.id} row={row} onSaved={() => void load()} />
      ))}
    </Section>
  );
}

function TypeEditor({ row, onSaved }: { row: TypeRow; onSaved: () => void }) {
  const [draft, setDraft] = useState(row);
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(draft) !== JSON.stringify(row);
  const set = <K extends keyof TypeRow>(key: K, value: TypeRow[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const save = async (next = draft) => {
    setBusy(true);
    const result = await adminCall<boolean>("admin_save_service_type", {
      p_id: next.id,
      p_name: next.name,
      p_description: next.description,
      p_hours: next.hours,
      p_min_price: next.min_price,
      p_sort: next.sort,
      p_active: next.active,
    });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    clearServiceTypesCache();
    toast.success(`${next.name} salvo`);
    onSaved();
  };

  return (
    <div className={cn("card-lar flex flex-col gap-3 p-4", !draft.active && "opacity-70")}>
      <div className="flex items-center gap-3">
        <ServiceIcon icon={draft.icon} muted={!draft.active} />
        <input className={cn(input, "font-extrabold")} value={draft.name} maxLength={40} onChange={(event) => set("name", event.target.value)} aria-label="Nome" />
      </div>
      <textarea
        className={cn(input, "min-h-20 py-2")}
        value={draft.description}
        maxLength={160}
        onChange={(event) => set("description", event.target.value)}
        aria-label="Descrição"
      />
      <div className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1 text-[14px] font-bold text-stone">
          Preço mínimo (R$)
          <input className={input} inputMode="numeric" value={String(draft.min_price)} onChange={(event) => set("min_price", Number(event.target.value.replace(/\D/g, "")) || 0)} />
        </label>
        <label className="flex flex-col gap-1 text-[14px] font-bold text-stone">
          Horas
          <input className={input} inputMode="numeric" value={String(draft.hours)} onChange={(event) => set("hours", Number(event.target.value.replace(/\D/g, "")) || 0)} />
        </label>
        <label className="flex flex-col gap-1 text-[14px] font-bold text-stone">
          Ordem
          <input className={input} inputMode="numeric" value={String(draft.sort)} onChange={(event) => set("sort", Number(event.target.value.replace(/\D/g, "")) || 0)} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            const next = { ...draft, active: !draft.active };
            setDraft(next);
            void save(next);
          }}
          className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold", draft.active ? "border-mist text-error" : "border-success text-success")}
        >
          {draft.active ? "Desligar" : "Ligar"}
        </button>
        {changed ? (
          <>
            <button type="button" disabled={busy} onClick={() => void save()} className="min-h-11 rounded-full bg-primary px-5 text-[15px] font-extrabold text-primary-foreground">
              Salvar
            </button>
            <button type="button" onClick={() => setDraft(row)} className="min-h-11 px-3 text-[15px] font-extrabold text-stone">
              Desfazer
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

// ---------- Aviso no site ----------

export function NoticeAdmin() {
  const [texts, setTexts] = useState<Record<"clientes" | "diaristas", string> | null>(null);
  const [saved, setSaved] = useState<Record<"clientes" | "diaristas", string>>({ clientes: "", diaristas: "" });

  useEffect(() => {
    void supabase
      ?.from("site_notices")
      .select("audience,text")
      .then(({ data }) => {
        const next = { clientes: "", diaristas: "" };
        for (const row of (data ?? []) as { audience: "clientes" | "diaristas"; text: string }[]) next[row.audience] = row.text;
        setTexts(next);
        setSaved(next);
      });
  }, []);

  const save = async (audience: "clientes" | "diaristas", text: string) => {
    const result = await adminCall<boolean>("admin_set_notice", { p_audience: audience, p_text: text });
    if (result.error) return void toast.error(result.error);
    setSaved((current) => ({ ...current, [audience]: text.trim() }));
    setTexts((current) => (current ? { ...current, [audience]: text.trim() } : current));
    toast.success(text.trim() ? "Aviso publicado" : "Aviso tirado do ar");
  };

  return (
    <Section id="adm-aviso" title="Aviso no site" intro="Uma faixa no alto das telas. Use para feriado, mudança de regra ou instabilidade. Deixe em branco para tirar.">
      {texts
        ? (["clientes", "diaristas"] as const).map((audience) => (
            <div key={audience} className="card-lar flex flex-col gap-2 p-4">
              <p className="flex items-center gap-2 text-[17px] font-extrabold">
                <Megaphone className="size-5 text-primary" aria-hidden="true" />
                {audience === "clientes" ? "Para clientes (início, pedido)" : "Para diaristas (app da diarista)"}
                {saved[audience] ? <span className="rounded-xl bg-success-bg px-2 py-0.5 text-[13px] text-success-deep">no ar</span> : null}
              </p>
              <textarea
                className={cn(input, "min-h-20 py-2")}
                value={texts[audience]}
                maxLength={240}
                placeholder={audience === "clientes" ? "Ex.: No feriado de 1º de janeiro poucas diaristas atendem." : "Ex.: Nova regra: confirme a faxina na véspera."}
                onChange={(event) => setTexts({ ...texts, [audience]: event.target.value })}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={texts[audience].trim() === saved[audience]}
                  onClick={() => void save(audience, texts[audience])}
                  className="min-h-11 rounded-full bg-primary px-5 text-[15px] font-extrabold text-primary-foreground disabled:opacity-50"
                >
                  {texts[audience].trim() ? "Publicar" : "Tirar do ar"}
                </button>
                {saved[audience] ? (
                  <button type="button" onClick={() => void save(audience, "")} className="min-h-11 px-3 text-[15px] font-extrabold text-error">
                    Tirar do ar
                  </button>
                ) : null}
              </div>
            </div>
          ))
        : null}
    </Section>
  );
}

// ---------- Administradores ----------

interface AdminRow {
  email: string;
  created_at: string;
  me: boolean;
  has_account: boolean;
}

export function AdminsAdmin() {
  const [rows, setRows] = useState<AdminRow[] | null>(null);
  const [email, setEmail] = useState("");

  const load = async () => setRows((await adminCall<AdminRow[]>("admin_admins")).data ?? []);
  useEffect(() => {
    void load();
  }, []);

  const add = async () => {
    const result = await adminCall<boolean>("admin_add_admin", { p_email: email });
    if (result.error) return void toast.error(result.error);
    toast.success("Administrador adicionado", { description: "Ele entra em /admin com esse e-mail e o PIN dele." });
    setEmail("");
    void load();
  };
  const remove = async (row: AdminRow) => {
    if (!window.confirm(`Tirar o acesso de ${row.email} ao painel?`)) return;
    const result = await adminCall<boolean>("admin_remove_admin", { p_email: row.email });
    if (result.error) return void toast.error(result.error);
    toast.success("Acesso retirado");
    void load();
  };

  return (
    <Section id="adm-admins" title="Quem acessa o painel" intro="Administradores veem os dados de todas as diaristas e clientes. Dê acesso só a quem trabalha no Lustrei.">
      <ul className="flex flex-col gap-2">
        {(rows ?? []).map((row) => (
          <li key={row.email} className="card-lar flex items-center gap-3 p-3">
            <ShieldCheck className="size-6 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block break-all font-extrabold">
                {row.email}
                {row.me ? " (você)" : ""}
              </span>
              <span className="block text-[14px] text-stone">
                desde {dateBR(row.created_at)}
                {row.has_account ? "" : " · ainda não criou conta"}
              </span>
            </span>
            {!row.me ? (
              <button type="button" onClick={() => void remove(row)} className="flex min-h-11 items-center gap-1 rounded-full border-2 border-mist px-3 text-[14px] font-extrabold text-error">
                <Trash2 className="size-4" aria-hidden="true" /> Tirar
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className={input} type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="E-mail da pessoa" aria-label="E-mail do novo administrador" />
        <button type="button" onClick={() => void add()} disabled={!email.includes("@")} className="min-h-12 shrink-0 rounded-2xl bg-primary px-4 font-extrabold text-primary-foreground disabled:opacity-50">
          Adicionar
        </button>
      </div>
      <p className="text-[14px] text-stone">A pessoa cria a conta em /admin com esse e-mail, como uma diarista faz, e escolhe o PIN dela.</p>
    </Section>
  );
}
