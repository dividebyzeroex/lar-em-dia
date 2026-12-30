import { Gift, MessageCircle, TrendingUp } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR } from "@/lib/admin";
import { formatBRL, whatsappLink } from "@/lib/model";
import { loadAppSettings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

const input = "min-h-12 rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none";

// ---------- Prêmios de indicação em Pix ----------

interface CashItem {
  name: string;
  amount: number;
  status: "aguardando" | "liberada" | "paga" | "cancelada";
  release_at: string | null;
  reason: string | null;
}

interface CashRow {
  id: string;
  name: string;
  phone: string;
  pix_key: string | null;
  to_pay: number;
  waiting: number;
  paid: number;
  month_count: number;
  items: CashItem[];
}

const STATUS: Record<CashItem["status"], string> = {
  aguardando: "em espera",
  liberada: "liberado",
  paga: "pago",
  cancelada: "cancelado",
};

export function ReferralCashAdmin() {
  const [rows, setRows] = useState<CashRow[] | null>(null);
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState("");

  const reload = useCallback((silent = false) => {
    void adminCall<CashRow[]>("admin_referral_cash").then((result) => {
      if (result.error) return void (silent || toast.error(result.error));
      setRows(result.data ?? []);
    });
  }, []);
  useAdminLive(() => reload(true));

  useEffect(() => {
    reload();
    void supabase
      ?.from("app_settings")
      .select("value")
      .eq("key", "referral_cash")
      .maybeSingle()
      .then(({ data }) => {
        const current = String((data as { value: number } | null)?.value ?? 30);
        setValue(current);
        setSaved(current);
      });
  }, [reload]);

  const saveValue = async () => {
    const result = await adminCall<boolean>("admin_set_setting", { p_key: "referral_cash", p_value: Number(value) });
    if (result.error) return void toast.error(result.error);
    setSaved(value);
    void loadAppSettings(true);
    toast.success("Salvo", { description: "Vale para as próximas colegas que pagarem. Prêmios já em espera mantêm o valor." });
  };

  const pay = async (row: CashRow) => {
    if (!window.confirm(`Confirma que fez o Pix de ${formatBRL(Number(row.to_pay))} para ${row.name}?`)) return;
    const result = await adminCall<number>("admin_referral_pay", { p_profile: row.id });
    if (result.error) return void toast.error(result.error);
    toast.success(`${formatBRL(Number(result.data))} marcado como pago`, { description: "Ela recebe um e-mail avisando." });
    reload();
  };

  const total = (rows ?? []).reduce((sum, row) => sum + Number(row.to_pay), 0);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-premios">
      <h2 id="adm-premios" className="flex items-center gap-2 font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        <Gift className="size-6 text-primary" aria-hidden="true" /> Prêmios de indicação em Pix
      </h2>
      <p className="text-[15px] font-semibold text-stone">
        A diarista escolhe entre 1 mês grátis e o prêmio no Pix por colega que pagar. O Pix é liberado sozinho depois da garantia do 1º mês da colega, se ela não pediu devolução e trabalhou (respondeu pedido ou anotou faxina). Com o Indique 5 ligado (Promoções), cada colega conta na 2ª mensalidade e há bônus na 3ª e na 5ª. Sem atividade em 60 dias, o prêmio é cancelado. Faça o Pix no fechamento do mês e marque como pago.
      </p>
      <div className="card-lar flex flex-wrap items-end gap-2 p-4">
        <label className="flex flex-col gap-1 text-[15px] font-bold">
          Prêmio por colega pagante
          <span className="flex items-center gap-2">
            <span className="text-[16px]">R$</span>
            <input className={cn(input, "w-24 text-center font-extrabold")} inputMode="numeric" value={value} onChange={(event) => setValue(event.target.value.replace(/\D/g, "").slice(0, 2))} />
          </span>
          <span className="text-[13px] font-semibold text-stone">sempre abaixo da mensalidade; 0 desliga a opção de Pix</span>
        </label>
        {value !== saved && value !== "" ? (
          <button type="button" onClick={() => void saveValue()} className="mb-6 min-h-12 rounded-[16px] bg-primary px-5 text-[15px] font-extrabold text-primary-foreground">
            Salvar
          </button>
        ) : null}
      </div>
      {rows === null ? <p className="text-stone">Carregando…</p> : null}
      {rows && rows.length === 0 ? <p className="rounded-2xl bg-card p-4 font-semibold text-stone">Nenhum prêmio em Pix ainda.</p> : null}
      {rows && rows.length > 0 ? <p className="text-[15px] font-bold">{formatBRL(total)} liberado para pagar</p> : null}
      {(rows ?? []).map((row) => (
        <div key={row.id} className="card-lar flex flex-col gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[18px] font-extrabold">{row.name}</p>
            <a href={whatsappLink(row.phone, `Oi, ${row.name.split(" ")[0]}! Aqui é do Lustrei.`)} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-[15px] font-extrabold text-primary">
              <MessageCircle className="size-4" aria-hidden="true" /> WhatsApp
            </a>
          </div>
          <p className="text-[15px] font-semibold">
            Chave Pix: {row.pix_key ? <strong>{row.pix_key}</strong> : <span className="text-goiaba">não cadastrada</span>}
          </p>
          <p className="text-[15px] font-semibold text-stone">
            Para pagar {formatBRL(Number(row.to_pay))} · em espera {formatBRL(Number(row.waiting))} · já pago {formatBRL(Number(row.paid))}
          </p>
          {row.month_count > 5 ? (
            <p className="rounded-xl bg-manga/20 p-2 text-[15px] font-extrabold">
              {row.month_count} colegas pagantes este mês. Confira se são pessoas diferentes (telefones e cartões) antes de pagar.
            </p>
          ) : null}
          <ul className="flex flex-col gap-1 text-[15px]">
            {row.items.map((item, index) => (
              <li key={`${item.name}-${index}`} className="flex justify-between gap-2">
                <span className="font-bold">{item.name}</span>
                <span className="text-stone">
                  {formatBRL(Number(item.amount))} · {STATUS[item.status]}
                  {item.status === "aguardando" && item.release_at ? ` até ${dateBR(item.release_at)}` : ""}
                  {item.reason === "garantia_devolvida" ? " (pediu devolução)" : item.reason === "sem_atividade" ? " (sem atividade)" : ""}
                </span>
              </li>
            ))}
          </ul>
          {Number(row.to_pay) > 0 ? (
            <button type="button" onClick={() => void pay(row)} className="min-h-12 rounded-[16px] bg-primary px-5 text-[16px] font-extrabold text-primary-foreground">
              Fiz o Pix de {formatBRL(Number(row.to_pay))}
            </button>
          ) : null}
        </div>
      ))}
    </section>
  );
}

// ---------- Permanência por origem ----------

interface RetentionRow {
  origin: "indicacao" | "parceiro" | "sozinha";
  signups: number;
  paid: number;
  paying_now: number;
  refunded: number;
  avg_months: number | null;
  old_enough: number;
  stayed_3m: number;
  cost: number;
}

const ORIGIN: Record<RetentionRow["origin"], string> = {
  indicacao: "Indicadas por colega",
  parceiro: "Vindas de empresa parceira",
  sozinha: "Chegaram sozinhas",
};

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

export function RetentionAdmin() {
  const [rows, setRows] = useState<RetentionRow[] | null>(null);

  const load = useCallback((silent = false) => {
    void adminCall<RetentionRow[]>("admin_retention").then((result) => {
      if (result.error) return void (silent || toast.error(result.error));
      setRows(result.data ?? []);
    });
  }, []);
  useEffect(() => load(), [load]);
  useAdminLive(() => load(true));

  return (
    <section className="flex flex-col gap-3" aria-labelledby="adm-permanencia">
      <h2 id="adm-permanencia" className="flex items-center gap-2 font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">
        <TrendingUp className="size-6 text-primary" aria-hidden="true" /> Quanto tempo as diaristas ficam pagando
      </h2>
      <p className="text-[15px] font-semibold text-stone">
        Por origem da diarista. Meses pagos contam do 1º pagamento até hoje, ou até onde o plano foi pago se ela parou. Custo é o que foi dado para trazê-las: meses grátis e Pix das indicações, comissão das empresas. Regra de bolso: o custo por pagante deve ficar abaixo de 1 mensalidade.
      </p>
      {rows === null ? <p className="text-stone">Carregando…</p> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        {(rows ?? []).map((row) => {
          const costEach = row.paid > 0 ? Number(row.cost) / row.paid : 0;
          return (
            <div key={row.origin} className="card-lar flex flex-col gap-1 p-4">
              <p className="text-[17px] font-extrabold">{ORIGIN[row.origin]}</p>
              <p className="font-display text-[30px] font-extrabold leading-none text-primary">{row.avg_months ?? "–"}</p>
              <p className="text-[14px] font-semibold text-stone">meses pagos em média</p>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 text-[15px]">
                <dt>Cadastros</dt>
                <dd className="font-extrabold">{row.signups}</dd>
                <dt>Pagaram</dt>
                <dd className="font-extrabold">
                  {row.paid} ({pct(row.paid, row.signups)})
                </dd>
                <dt>Pagando hoje</dt>
                <dd className="font-extrabold">
                  {row.paying_now} ({pct(row.paying_now, row.paid)})
                </dd>
                <dt>Pediram devolução</dt>
                <dd className="font-extrabold">{row.refunded}</dd>
                <dt>Ficaram 3 meses+</dt>
                <dd className="font-extrabold">{row.old_enough > 0 ? `${row.stayed_3m}/${row.old_enough} (${pct(row.stayed_3m, row.old_enough)})` : "ainda cedo"}</dd>
                {row.origin !== "sozinha" ? (
                  <>
                    <dt>Custo por pagante</dt>
                    <dd className="font-extrabold">{row.paid > 0 ? formatBRL(costEach) : "–"}</dd>
                  </>
                ) : null}
              </dl>
            </div>
          );
        })}
      </div>
    </section>
  );
}
