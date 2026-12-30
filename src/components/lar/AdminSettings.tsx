// Painel: personalizar (tipos de faxina, aviso no site, administradores).
import { ReserveSettings } from "@/components/lar/AdminReserve";
import { Mail, Megaphone, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { adminCall, dateBR, dateTimeBR } from "@/lib/admin";
import { clearServiceTypesCache } from "@/lib/market";
import { categoryOf, isNewTrade, SERVICE_ICONS, type ServiceIconName } from "@/lib/model";
import { loadAppSettings } from "@/lib/settings";
import { callApi, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

const input = "min-h-12 w-full rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none";

function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3" aria-labelledby={id}>
      <h2 id={id} className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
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
  pros?: number;
}

export function ServiceTypesAdmin() {
  const [rows, setRows] = useState<TypeRow[] | null>(null);

  const load = async () => {
    const { data } = (await supabase?.rpc("public_service_types")) ?? { data: null };
    setRows(((data ?? []) as TypeRow[]).map((row) => ({ ...row, min_price: Number(row.min_price) })));
  };
  useEffect(() => {
    void load();
  }, []);

  return (
    <Section
      id="adm-tipos"
      title="Serviços e preço mínimo"
      intro="O que a cliente pode pedir. O preço mínimo vale para todos: ninguém responde abaixo dele. Cada profissional liga em Serviços e preços o que faz. Um serviço desligado some do pedido; os pedidos antigos continuam. Os serviços além da faxina nascem desligados: ligue um por vez quando quiser oferecer."
    >
      {rows === null ? <p className="text-stone">Carregando…</p> : null}
      {(rows ?? []).map((row) => (
        <TypeEditor key={`${row.id}-${row.min_price}-${row.active}`} row={row} onSaved={() => void load()} />
      ))}
      <NewType onCreated={() => void load()} />
    </Section>
  );
}

function NewType({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [hours, setHours] = useState("4");
  const [price, setPrice] = useState("120");
  const [icon, setIcon] = useState<ServiceIconName>("sparkles");
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary text-[17px] font-extrabold text-primary">
        <Plus className="size-5" aria-hidden="true" /> Criar tipo de serviço
      </button>
    );
  }

  const create = async () => {
    setBusy(true);
    const result = await adminCall<string>("admin_create_service_type", {
      p_name: name,
      p_description: description,
      p_hours: Number(hours),
      p_min_price: Number(price),
      p_icon: icon,
    });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    clearServiceTypesCache();
    toast.success(`${name.trim()} criado`, { description: "Já aparece em Serviços e preços das diaristas. A cliente vê quando alguma diarista ligar." });
    setOpen(false);
    setName("");
    setDescription("");
    onCreated();
  };

  return (
    <div className="card-lar flex flex-col gap-3 border-2 border-primary p-4">
      <p className="text-[18px] font-extrabold">Novo tipo de serviço</p>
      <input className={input} value={name} maxLength={40} onChange={(event) => setName(event.target.value)} placeholder="Nome. Ex.: Lavar roupa" aria-label="Nome" />
      <textarea
        className={cn(input, "min-h-20 py-2")}
        value={description}
        maxLength={160}
        onChange={(event) => setDescription(event.target.value)}
        placeholder="O que está incluído, em uma frase"
        aria-label="Descrição"
      />
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[14px] font-bold text-stone">
          Preço mínimo (R$)
          <input className={input} inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="flex flex-col gap-1 text-[14px] font-bold text-stone">
          Horas
          <input className={input} inputMode="numeric" value={hours} onChange={(event) => setHours(event.target.value.replace(/\D/g, ""))} />
        </label>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-[14px] font-bold text-stone">Ícone</legend>
        <div className="flex flex-wrap gap-2">
          {SERVICE_ICONS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={icon === item}
              aria-label={item}
              onClick={() => setIcon(item)}
              className={cn("rounded-full p-0.5", icon === item ? "ring-4 ring-primary" : "")}
            >
              <ServiceIcon icon={item} />
            </button>
          ))}
        </div>
      </fieldset>
      <p className="text-[14px] text-stone">Fica ligado na hora: as diaristas veem em Serviços e preços (desligado para cada uma) e a cliente só vê quando alguma diarista ligar.</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy || name.trim().length < 2} onClick={() => void create()} className="min-h-12 rounded-[16px] bg-primary px-5 text-[16px] font-extrabold text-primary-foreground disabled:opacity-50">
          Criar
        </button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-12 px-3 text-[16px] font-extrabold text-stone">
          Cancelar
        </button>
      </div>
    </div>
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
      <p className={cn("text-[14px] font-bold", draft.active && !row.pros && !isNewTrade(row.id) ? "text-warning" : "text-stone")}>
        {isNewTrade(row.id) ? `${categoryOf(row.id).name} · ` : ""}
        {isNewTrade(row.id)
          ? !draft.active
            ? `Desligado: a cliente não vê. ${row.pros ? `${row.pros} ${row.pros === 1 ? "profissional ativo já faz" : "profissionais ativos já fazem"}.` : "Profissionais já podem se cadastrar."}`
            : row.pros
              ? `${row.pros} ${row.pros === 1 ? "profissional ativo faz" : "profissionais ativos fazem"}. A cliente vê.`
              : "A cliente já vê, mesmo sem profissional. O pedido aparece aqui no painel para você indicar alguém."
          : !draft.active
            ? "Desligado: ninguém vê."
            : row.pros
              ? `${row.pros} ${row.pros === 1 ? "diarista ativa oferece" : "diaristas ativas oferecem"}. A cliente vê.`
              : "Nenhuma diarista ativa oferece ainda: a cliente ainda não vê."}
      </p>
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
            <button type="button" disabled={busy} onClick={() => void save()} className="min-h-11 rounded-[16px] bg-primary px-5 text-[15px] font-extrabold text-primary-foreground">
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

// ---------- Faxina express ----------

export function ExpressAdmin() {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void loadAppSettings(true).then((settings) => setOn(settings.express));
  }, []);
  const change = async () => {
    setBusy(true);
    const result = await adminCall<boolean>("admin_set_setting", { p_key: "express", p_value: on ? 0 : 1 });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    setOn(!on);
    void loadAppSettings(true);
    toast.success(on ? "Faxina express desligada" : "Faxina express ligada");
  };
  return (
    <Section id="adm-express" title="Faxina express" intro="O botão da página inicial que chama as diaristas livres no dia escolhido. A primeira que aceita aparece para a cliente. Desligado, o botão some e ninguém começa uma busca nova.">
      {on === null ? <p className="text-stone">Carregando…</p> : (
        <div className="card-lar flex items-center justify-between gap-3 p-4">
          <p className="text-[18px] font-extrabold">{on ? "Ligada" : "Desligada"}</p>
          <button type="button" disabled={busy} onClick={() => void change()} className={cn("min-h-12 rounded-full px-5 text-[16px] font-extrabold disabled:opacity-50", on ? "bg-mist text-brand-deep" : "bg-primary text-primary-foreground")}>
            {on ? "Desligar" : "Ligar"}
          </button>
        </div>
      )}
      <ReserveSettings />
    </Section>
  );
}

// ---------- Teste grátis ----------

export function TrialAdmin() {
  const [values, setValues] = useState<{ trial: string; referral: string } | null>(null);
  const [saved, setSaved] = useState<{ trial: string; referral: string }>({ trial: "", referral: "" });

  useEffect(() => {
    void loadAppSettings(true).then((settings) => {
      const next = { trial: String(settings.trialDays), referral: String(settings.referralTrialDays) };
      setValues(next);
      setSaved(next);
    });
  }, []);

  const save = async (field: "trial" | "referral") => {
    if (!values) return;
    const result = await adminCall<boolean>("admin_set_setting", {
      p_key: field === "trial" ? "trial_days" : "referral_trial_days",
      p_value: Number(values[field]),
    });
    if (result.error) return void toast.error(result.error);
    setSaved((current) => ({ ...current, [field]: values[field] }));
    void loadAppSettings(true);
    toast.success("Salvo", { description: "Vale para quem se cadastrar daqui em diante. Quem já está no teste continua com a data que tem." });
  };

  return (
    <Section
      id="adm-teste"
      title="Teste grátis das diaristas"
      intro="Quantos dias a diarista usa sem pagar depois de se cadastrar. Os textos do site mudam junto. Quem já se cadastrou mantém a data que tem; para dar mais dias a alguém, use Pessoas → Dar dias grátis."
    >
      {values ? (
        <div className="card-lar flex flex-col gap-4 p-4">
          {(
            [
              ["trial", "Teste grátis", "de 1 a 90 dias"],
              ["referral", "Teste com convite de uma colega", "de 1 a 120 dias"],
            ] as const
          ).map(([field, label, hint]) => (
            <div key={field} className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-[15px] font-bold">
                {label}
                <span className="flex items-center gap-2">
                  <input
                    className={cn(input, "w-24 text-center font-extrabold")}
                    inputMode="numeric"
                    value={values[field]}
                    onChange={(event) => setValues({ ...values, [field]: event.target.value.replace(/\D/g, "").slice(0, 3) })}
                  />
                  <span className="text-[16px]">dias</span>
                </span>
                <span className="text-[13px] font-semibold text-stone">{hint}</span>
              </label>
              {values[field] !== saved[field] ? (
                <button type="button" onClick={() => void save(field)} disabled={!Number(values[field])} className="mb-6 min-h-12 rounded-[16px] bg-primary px-5 text-[15px] font-extrabold text-primary-foreground disabled:opacity-50">
                  Salvar
                </button>
              ) : null}
            </div>
          ))}
          <p className="text-[14px] text-stone">Na cidade em pré-lançamento as Fundadoras seguem a regra delas (grátis até a abertura e mais os dias de Fundadora).</p>
        </div>
      ) : null}
    </Section>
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
                  className="min-h-11 rounded-[16px] bg-primary px-5 text-[15px] font-extrabold text-primary-foreground disabled:opacity-50"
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

// ---------- E-mail personalizado ----------

type MailAudience = "clientes" | "diaristas" | "um";

const MAIL_AUDIENCES: [MailAudience, string][] = [
  ["clientes", "Clientes com conta"],
  ["diaristas", "Diaristas"],
  ["um", "Uma pessoa só"],
];

interface MailResult {
  total: number;
  sent?: number;
  failed?: string[];
  next?: number | null;
}

export function EmailAdmin() {
  const [audience, setAudience] = useState<MailAudience>("clientes");
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("Olá, {primeiro_nome}!\n\n");
  const [total, setTotal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  useEffect(() => {
    if (audience === "um") return void setTotal(null);
    setTotal(null);
    void callApi<MailResult>("/api/email", { method: "POST", body: JSON.stringify({ audience, count: true }) }).then((result) => {
      if (result.ok) setTotal(result.data.total);
    });
  }, [audience]);

  const send = async (test: boolean) => {
    if (busy) return;
    if (!test) {
      const who = audience === "um" ? to.trim() : `${total ?? 0} ${audience === "clientes" ? "clientes" : "diaristas"}`;
      if (!window.confirm(`Enviar "${subject.trim()}" para ${who}?`)) return;
    }
    setBusy(true);
    let offset: number | null = 0;
    let sent = 0;
    const failed: string[] = [];
    while (offset !== null) {
      setProgress(test ? "Enviando o teste…" : `Enviando… ${sent}${total ? ` de ${total}` : ""}`);
      const result: Awaited<ReturnType<typeof callApi<MailResult>>> = await callApi<MailResult>("/api/email", {
        method: "POST",
        body: JSON.stringify({ audience: test ? "teste" : audience, to, subject, body, offset }),
      });
      if (!result.ok) {
        toast.error(result.error);
        break;
      }
      sent += result.data.sent ?? 0;
      failed.push(...(result.data.failed ?? []));
      offset = result.data.next ?? null;
    }
    setBusy(false);
    setProgress("");
    if (sent) toast.success(test ? "Teste enviado para o seu e-mail" : `${sent} e-mail${sent === 1 ? "" : "s"} enviado${sent === 1 ? "" : "s"}`);
    if (failed.length) toast.error(`Não foi para: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""}`);
  };

  const ready = subject.trim().length >= 3 && body.trim().length >= 10 && (audience !== "um" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim()));

  return (
    <Section
      id="adm-email"
      title="E-mail personalizado"
      intro="Sai de contato@lustrei.com.br, com o nome de cada pessoa. Use {primeiro_nome} ou {nome} no texto. Para criar um botão, escreva numa linha separada: Texto do botão: https://endereço. Todo e-mail leva um link para a pessoa sair da lista."
    >
      <div className="card-lar flex flex-col gap-3 p-4">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Para quem">
          {MAIL_AUDIENCES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={audience === value}
              onClick={() => setAudience(value)}
              className={cn(
                "min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold",
                audience === value ? "border-primary bg-primary text-primary-foreground" : "border-mist bg-card",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {audience === "um" ? (
          <input className={input} type="email" inputMode="email" placeholder="email@exemplo.com" value={to} onChange={(event) => setTo(event.target.value)} />
        ) : (
          <p className="text-[15px] text-stone">
            {total === null ? "Contando…" : total === 0 ? "Ninguém com e-mail nesse grupo ainda." : `${total} pessoa${total === 1 ? "" : "s"} vão receber (quem pediu para sair fica de fora).`}
          </p>
        )}
        <label className="flex flex-col gap-1 text-[15px] font-bold">
          Assunto
          <input className={input} maxLength={150} value={subject} placeholder="Ex.: {primeiro_nome}, sua próxima faxina com desconto" onChange={(event) => setSubject(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-bold">
          Mensagem
          <textarea className={cn(input, "min-h-48 py-2")} maxLength={10000} value={body} onChange={(event) => setBody(event.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!subject.trim() || body.trim().length < 10 || busy} onClick={() => void send(true)} className="min-h-12 rounded-[16px] border-2 border-primary px-5 text-[15px] font-extrabold text-primary disabled:opacity-50">
            Mandar teste para mim
          </button>
          <button
            type="button"
            disabled={!ready || busy || (audience !== "um" && !total)}
            onClick={() => void send(false)}
            className="flex min-h-12 items-center gap-2 rounded-[16px] bg-primary px-5 text-[15px] font-extrabold text-primary-foreground disabled:opacity-50"
          >
            <Mail className="size-5" aria-hidden="true" />
            Enviar
          </button>
        </div>
        {progress ? <p className="text-[15px] font-bold" role="status">{progress}</p> : null}
      </div>
    </Section>
  );
}

// ---------- E-mails automáticos ----------

const EMAIL_KIND_LABEL: Record<string, string> = {
  boas_vindas_cliente: "Boas-vindas (cliente)",
  boas_vindas_diarista: "Boas-vindas (diarista)",
  admin_denuncia: "Aviso: denúncia",
  admin_nova_cliente: "Aviso: cliente criou conta",
  admin_nova_diarista: "Aviso: diarista nova",
  admin_novo_cliente: "Aviso: cliente nova pediu",
  pedido_recebido: "Pedido recebido",
  pedido_direto: "Pedido direto",
  primeira_resposta: "Primeira resposta",
  express_novo: "Faxina express: chamada",
  express_novidade: "Novidade: faxina express",
  express_rever: "Faxina express: confirmar valor",
  express_aceite: "Faxina express: alguém aceitou",
  auto_escolhida: "Escolhemos por ela",
  auto_sem_valor: "Nenhum preço coube no valor",
  pedido_cancelado: "Pedido cancelado",
  agendado_cliente: "Faxina marcada (cliente)",
  agendado_diarista: "Faxina marcada (diarista)",
  troca_diarista: "Troca de diarista",
  cancelado_cliente: "Faxina cancelada (cliente)",
  cancelado_diarista: "Faxina cancelada (diarista)",
  finalizado_cliente: "Pedido de avaliação",
  nova_avaliacao: "Avaliação recebida",
  referencia_recebida: "Referência recebida (diarista)",
  admin_referencia: "Equipe: referência para conferir",
  admin_ajuda: "Equipe: diarista pediu ajuda",
  seguranca_ligada: "Pessoa de confiança: avisos ligados",
  seguranca_chegou: "Pessoa de confiança: chegou",
  seguranca_saiu: "Pessoa de confiança: saiu bem",
  seguranca_sem_saida: "Pessoa de confiança: saída não marcada",
  seguranca_ajuda: "Pessoa de confiança: pedido de ajuda",
  seguranca_tudo_bem: "Pessoa de confiança: está tudo bem",
  seguranca_pergunta: "Diarista: já saiu bem?",
  longe_chegou: "Casa de outra pessoa: chegou",
  longe_terminou: "Casa de outra pessoa: terminou",
  dia_livre: "Dia livre de diarista",
  vespera_cliente: "Véspera (cliente)",
  vespera_diarista: "Véspera (diarista)",
  teste_acabando: "Teste acabando",
  teste_acabou: "Teste acabou",
  pagamento_recebido: "Pagamento recebido",
  pagamento_falhou: "Pagamento falhou",
  garantia_devolvida: "Garantia devolvida",
  conta_suspensa: "Conta suspensa",
  conta_reativada: "Conta reativada",
  admin_novo_parceiro: "Equipe: empresa quer ser parceira",
  parceiro_recebido: "Empresa: cadastro recebido",
  parceiro_aprovado: "Empresa: parceria aprovada",
  parceiro_nova_indicada: "Empresa: diarista pelo link",
  parceiro_comissao_liberada: "Empresa: valor liberado",
  parceiro_pagamento: "Empresa: pagamento feito",
  indicacao_premio_liberado: "Diarista: prêmio de indicação liberado",
  indicacao_premio_pago: "Diarista: prêmio de indicação pago",
  indicacao_bonus: "Diarista: bônus de indicação",
  promo_credito: "Cliente: ganhou desconto por indicar",
  promo_pix_pago: "Diarista: desconto da cliente completado",
  repasse_mes: "Diarista: mês grátis por repasse",
  parceiro_diarista_no_predio: "Empresa: diarista entrou no prédio",
  personalizado: "E-mail avulso",
};

interface EmailLogRow {
  id: number;
  kind: string;
  to_email: string;
  status: "pendente" | "enviando" | "enviado" | "erro";
  attempts: number;
  last_error: string | null;
  created_at: string;
}

export function EmailLogAdmin() {
  const [rows, setRows] = useState<EmailLogRow[] | null>(null);
  const [open, setOpen] = useState(false);

  const load = (silent = false) =>
    void adminCall<EmailLogRow[]>("admin_email_log", { p_limit: 60 }).then((result) => {
      if (result.error) return void (silent || toast.error(result.error));
      setRows(result.data ?? []);
    });
  useEffect(() => {
    if (open) load();
  }, [open]);
  useAdminLive(() => load(true), open);

  return (
    <Section
      id="adm-emails-auto"
      title="E-mails automáticos"
      intro="Saem sozinhos de contato@lustrei.com.br: boas-vindas, faxina marcada, véspera, cancelada, pedido de avaliação, avisos do plano e avisos de cadastro novo para a equipe."
    >
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="min-h-12 self-start rounded-[16px] border-2 border-primary px-5 text-[15px] font-extrabold text-primary">
          Ver os últimos enviados
        </button>
      ) : rows === null ? (
        <p className="text-[15px] text-stone">Carregando…</p>
      ) : rows.length === 0 ? (
        <p className="text-[15px] text-stone">Nenhum e-mail automático saiu ainda.</p>
      ) : (
        <ul className="card-lar flex flex-col p-2">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-col gap-0.5 border-t-2 border-mist px-2 py-2 first:border-0">
              <p className="flex flex-wrap items-center gap-2 text-[15px] font-extrabold">
                {EMAIL_KIND_LABEL[row.kind] ?? row.kind}
                <span
                  className={cn(
                    "rounded-xl px-2 py-0.5 text-[12px]",
                    row.status === "enviado" ? "bg-success-bg text-success-deep" : row.status === "erro" ? "bg-error/10 text-error" : "bg-mist text-stone",
                  )}
                >
                  {row.status === "enviado" ? "enviado" : row.status === "erro" ? "não foi" : "na fila"}
                </span>
              </p>
              <p className="text-[14px] text-stone">
                {row.to_email} · {dateTimeBR(row.created_at)}
              </p>
              {row.status !== "enviado" && row.last_error ? <p className="text-[13px] text-error">{row.last_error}</p> : null}
            </li>
          ))}
        </ul>
      )}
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
              <button type="button" onClick={() => void remove(row)} className="flex min-h-11 items-center gap-1 rounded-[16px] border-2 border-mist px-3 text-[14px] font-extrabold text-error">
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
      <p className="text-[14px] text-stone">Primeiro a pessoa cria a conta dela em /admin e escolhe o PIN. Depois você adiciona o e-mail aqui.</p>
    </Section>
  );
}
