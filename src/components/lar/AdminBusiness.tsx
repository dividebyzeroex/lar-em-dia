// Painel: empresas que pedem faxina, taxas dos pedidos e preços cobrados pelo Lustrei.
import { MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AdminHostMessage } from "@/components/lar/AdminHostMessage";
import { adminCall, dateBR } from "@/lib/admin";
import { kindInfo, type BusinessKind } from "@/lib/business";
import { formatBRLShort, whatsappLink } from "@/lib/model";
import { loadAppSettings, type AppSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

const smallButton = "flex min-h-11 items-center justify-center gap-1 rounded-full border-2 border-mist bg-card px-4 text-[15px] font-extrabold disabled:opacity-50";

interface BusinessRow {
  id: string;
  kind: BusinessKind;
  name: string;
  contact: string;
  phone: string;
  email: string;
  active: boolean;
  blocked: boolean;
  trial_ends_at: string | null;
  paid_until: string | null;
  cancel_at: string | null;
  subscribed: boolean;
  issue: string;
  places: number;
  requests: number;
  free_used: number;
  total: number;
  created_at: string;
}

interface FeeRow {
  id: string;
  kind: "urgente" | "imobiliaria" | "empresa";
  amount: number;
  status: "pendente" | "paga" | "devolver" | "devolvida";
  reason: string;
  failed: boolean;
  paid_at: string | null;
  created_at: string;
  client: string;
  date: string | null;
  open: boolean;
}

interface Data {
  month_plans: number;
  month_urgent: number;
  month_agency: number;
  month_business: number;
  businesses: BusinessRow[];
  fees: FeeRow[];
}

const FEE_LABEL: Record<FeeRow["status"], string> = { pendente: "Esperando escolher", paga: "Paga", devolver: "Devolvendo", devolvida: "Devolvida" };

export function BusinessAdmin() {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState("");
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const result = await adminCall<Data>("admin_business");
    setFailed(Boolean(result.error));
    if (result.error) return void toast.error(result.error);
    setData(result.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (id: string, name: string, args: Record<string, unknown>, done: string) => {
    setBusy(id);
    const result = await adminCall(name, args);
    setBusy("");
    if (result.error) return void toast.error(result.error);
    toast.success(done);
    void load();
  };

  const giveDays = (row: BusinessRow) => {
    const answer = window.prompt(`Quantos dias sem taxa para ${row.name}?`, "30");
    if (answer === null) return;
    void run(row.id, "admin_business_set", { p_id: row.id, p_days: Number(answer.replace(/\D/g, "")), p_blocked: null }, "Dias liberados.");
  };

  if (!data) return <p className="card-lar p-4 text-[17px] text-stone">{failed ? "Não conseguimos carregar as empresas. Atualize a página." : "Carregando…"}</p>;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-negocios">
      <h2 id="adm-negocios" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        Empresas e taxas
      </h2>
      <dl className="grid grid-cols-2 gap-2 text-center">
        {(
          [
            ["Empresas", Number(data.month_business) + Number(data.month_plans)],
            ["Imobiliárias", data.month_agency],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="card-lar flex flex-col-reverse p-3">
            <dt className="text-[14px] font-bold text-stone">{label}</dt>
            <dd className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">{formatBRLShort(Number(value))}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[14px] text-stone">Recebido neste mês, já sem as devoluções. O Stripe desconta a tarifa dele.</p>
      <AdminHostMessage />

      {data.businesses.length === 0 ? <p className="card-lar p-4 text-[16px] font-bold">Nenhuma empresa ainda. As páginas para divulgar são lustrei.com.br/temporada e lustrei.com.br/negocios.</p> : null}
      {data.businesses.map((row) => (
        <details key={row.id} className="card-lar p-4">
          <summary className="flex cursor-pointer flex-wrap items-center gap-2">
            <span className="flex-1 text-[18px] font-extrabold">{row.name}</span>
            <span className={cn("rounded-full px-3 py-1 text-[13px] font-extrabold", row.blocked ? "bg-mist text-stone" : "bg-success/15 text-success")}>
              {row.blocked ? "Parada" : row.active ? "Sem taxa agora" : "Paga por faxina"}
            </span>
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-[16px]">
            <p>
              {kindInfo(row.kind).title} · {row.places} {row.places === 1 ? "local" : "locais"} · {row.requests} {row.requests === 1 ? "pedido" : "pedidos"} · {formatBRLShort(Number(row.total))} pagos
            </p>
            <p>
              {row.contact} · {row.phone}
              <span className="block break-all">{row.email}</span>
            </p>
            {row.free_used > 0 ? <p>Já usou {row.free_used === 1 ? "1 faxina" : `${row.free_used} faxinas`} sem taxa.</p> : null}
            {row.subscribed || row.paid_until || row.trial_ends_at ? (
              <p>
                {row.subscribed ? "Plano no cartão, renova todo mês. " : ""}
                {row.paid_until ? `Plano pago até ${dateBR(row.paid_until)}. ` : ""}
                {row.trial_ends_at ? `Dias sem taxa até ${dateBR(row.trial_ends_at)}. ` : ""}
                {row.cancel_at ? `Cancelou: sai em ${dateBR(row.cancel_at)}.` : ""}
              </p>
            ) : null}
            {row.issue ? <p className="font-bold text-warning">{row.issue}</p> : null}
            <div className="flex flex-wrap gap-2">
              <a href={whatsappLink(row.phone, `Oi, ${row.contact.split(" ")[0]}! Aqui é do Lustrei. Conseguiu pedir a sua faxina? Qualquer coisa, estou por aqui: https://lustrei.com.br/meu-negocio`)} target="_blank" rel="noopener noreferrer" className={smallButton}>
                <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp
              </a>
              <button type="button" className={smallButton} disabled={busy === row.id} onClick={() => giveDays(row)}>
                Dar dias sem taxa
              </button>
              <button
                type="button"
                className={smallButton}
                disabled={busy === row.id}
                onClick={() => {
                  if (!row.blocked && !window.confirm(`Parar o acesso de ${row.name}? Ela não consegue pedir faxina até você liberar. ${row.subscribed ? " A cobrança do plano no cartão continua; cancele no Stripe se precisar." : ""}`)) return;
                  void run(row.id, "admin_business_set", { p_id: row.id, p_days: null, p_blocked: !row.blocked }, row.blocked ? "Liberada." : "Acesso parado.");
                }}
              >
                {row.blocked ? "Liberar" : "Parar acesso"}
              </button>
            </div>
          </div>
        </details>
      ))}

      {data.fees.length > 0 ? (
        <details className="card-lar p-4" open={data.fees.some((fee) => fee.failed && fee.status === "devolver")}>
          <summary className="cursor-pointer text-[18px] font-extrabold">Taxas dos pedidos ({data.fees.length})</summary>
          <ul className="mt-3 flex flex-col gap-3">
            {data.fees.map((fee) => (
              <li key={fee.id} className="flex flex-wrap items-center gap-2 border-b border-mist/70 pb-3 last:border-0">
                <span className="min-w-0 flex-1 text-[16px]">
                  <b>{fee.client || "Pedido apagado"}</b> · {fee.kind === "urgente" ? "Urgente" : fee.kind === "empresa" ? "Empresa" : "Imobiliária"} · {formatBRLShort(fee.amount)}
                  <span className="block text-[15px] text-stone">
                    {FEE_LABEL[fee.status]}
                    {fee.failed && fee.status === "devolver" ? " (falhou, confira no Stripe)" : ""}
                    {fee.date ? ` · faxina em ${dateBR(fee.date)}` : ""}
                    {fee.reason ? ` · ${fee.reason}` : ""}
                  </span>
                </span>
                {fee.status === "pendente" && fee.open ? (
                  <button type="button" className={smallButton} disabled={busy === fee.id} onClick={() => window.confirm("Liberar a cliente desta taxa?") && void run(fee.id, "admin_fee_set", { p_id: fee.id, p_action: "dispensar" }, "Taxa liberada.")}>
                    Não cobrar
                  </button>
                ) : null}
                {fee.status === "paga" || (fee.status === "devolver" && fee.failed) ? (
                  <button type="button" className={smallButton} disabled={busy === fee.id} onClick={() => window.confirm(`Devolver ${formatBRLShort(fee.amount)} para a cliente?`) && void run(fee.id, "admin_fee_set", { p_id: fee.id, p_action: "devolver" }, "Devolução pedida. Leva alguns minutos.")}>
                    Devolver
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

type PriceField = { [K in keyof AppSettings]: AppSettings[K] extends number ? K : never }[keyof AppSettings];
/** "plan": só aparece com o plano por mês ligado. */
const PRICES: { key: string; field: PriceField; label: string; hint: string; unit: "R$" | "dias" | "faxinas"; plan?: true }[] = [
  { key: "fee_empresa", field: "feeBusiness", label: "Temporada, escritório ou loja, por faxina", hint: "Paga ao escolher a diarista. Zero desliga.", unit: "R$" },
  { key: "fee_imobiliaria", field: "feeAgency", label: "Imobiliária, por limpeza", hint: "Paga ao escolher a diarista. Zero desliga.", unit: "R$" },
  { key: "biz_gratis", field: "bizFree", label: "Faxinas sem taxa para empresa nova", hint: "Vale também para imobiliária. Zero: paga desde a primeira.", unit: "faxinas" },
  { key: "biz_temporada", field: "bizRental", label: "Imóvel de temporada, por mês", hint: "Por imóvel. Quem já assina no cartão continua no preço antigo.", unit: "R$", plan: true },
  { key: "biz_negocio", field: "bizOffice", label: "Escritório ou loja, por mês", hint: "Quem já assina no cartão continua no preço antigo.", unit: "R$", plan: true },
  { key: "biz_trial_days", field: "bizTrialDays", label: "Dias grátis no plano para empresas novas", hint: "Zero: paga desde o começo.", unit: "dias", plan: true },
];

export function PricesAdmin() {
  const [values, setValues] = useState<Record<string, string> | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState(false);
  useEffect(() => {
    void loadAppSettings(true).then((settings) => {
      const next = Object.fromEntries(PRICES.map((item) => [item.key, String(settings[item.field])]));
      setValues(next);
      setSaved(next);
      setPlan(settings.bizPlan);
    });
  }, []);

  const save = async (key: string) => {
    if (!values) return;
    const result = await adminCall("admin_set_setting", { p_key: key, p_value: Number(values[key]) });
    if (result.error) return void toast.error(result.error);
    setSaved((current) => ({ ...current, [key]: values[key]! }));
    void loadAppSettings(true);
    toast.success("Salvo. Os textos do site mudam junto.");
  };

  const switchPlan = async () => {
    if (!window.confirm(plan ? "Parar de vender o plano por mês? Quem já paga continua com ele." : "Ligar o plano por mês? As empresas passam a poder escolher entre pagar por faxina ou por mês.")) return;
    const result = await adminCall("admin_set_setting", { p_key: "biz_plano", p_value: plan ? 0 : 1 });
    if (result.error) return void toast.error(result.error);
    setPlan(!plan);
    void loadAppSettings(true);
    toast.success(plan ? "Plano por mês desligado." : "Plano por mês ligado. Os textos do site mudam junto.");
  };

  if (!values) return <p className="text-[17px] text-stone">Carregando…</p>;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-precos">
      <h2 id="adm-precos" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        Preços para clientes e empresas
      </h2>
      <div className="card-lar flex flex-col gap-4 p-4">
        {PRICES.filter((item) => plan || !item.plan).map((item) => (
          <div key={item.key} className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-[15px] font-bold">
              {item.label}
              <span className="flex items-center gap-2">
                {item.unit === "R$" ? <span className="text-[16px]">R$</span> : null}
                <input
                  className="min-h-12 w-24 rounded-2xl border-2 border-mist bg-card px-3 text-center text-[17px] font-extrabold focus:border-primary focus:outline-none"
                  inputMode="numeric"
                  value={values[item.key]}
                  onChange={(event) => setValues({ ...values, [item.key]: event.target.value.replace(/\D/g, "").slice(0, 4) })}
                />
                {item.unit !== "R$" ? <span className="text-[16px]">{item.unit}</span> : null}
              </span>
              <span className="text-[13px] font-semibold text-stone">{item.hint}</span>
            </label>
            {values[item.key] !== saved[item.key] ? (
              <button type="button" onClick={() => void save(item.key)} disabled={values[item.key] === ""} className="mb-6 min-h-12 rounded-[16px] bg-primary px-5 text-[15px] font-extrabold text-primary-foreground disabled:opacity-50">
                Salvar
              </button>
            ) : null}
          </div>
        ))}
        <div className="flex flex-col gap-2 border-t border-mist pt-4">
          <p className="text-[15px] font-bold">
            Plano por mês para empresas: {plan ? "ligado" : "desligado"}
            <span className="block text-[13px] font-semibold text-stone">Quem paga o plano não paga taxa por faxina. Vale a pena oferecer quando algumas empresas pedirem 3 ou mais faxinas por mês.</span>
          </p>
          <button type="button" className={cn(smallButton, "self-start")} onClick={() => void switchPlan()}>
            {plan ? "Desligar o plano" : "Ligar o plano"}
          </button>
        </div>
      </div>
    </section>
  );
}
