import { AlertTriangle, CreditCard, ExternalLink, Gift, Loader2, Receipt, RotateCcw, Settings2, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge, Button, type BadgeTone } from "@/components/lar/ui";
import { PLAN_PRICE, formatBRL, type PlanInfo, type Profile } from "@/lib/model";
import { planLabel } from "@/lib/storeApp";
import { callApi, supabase } from "@/lib/supabase";

export interface InvoiceItem {
  id: string;
  createdAt: string;
  periodEnd: string | null;
  amount: number;
  status: "open" | "paid" | "void" | "uncollectible";
  url: string | null;
  attempts: number;
  nextAttempt: string | null;
}

interface Billing {
  invoices: InvoiceItem[];
  credit: number;
  subscription: { status: string; renewsAt: string; cancelAtPeriodEnd: boolean; card: string | null } | null;
}

const STATUS: Record<InvoiceItem["status"], { label: string; tone: BadgeTone }> = {
  paid: { label: "Pago", tone: "paid" },
  open: { label: "Em aberto", tone: "waiting" },
  uncollectible: { label: "Não pago", tone: "absence" },
  void: { label: "Cancelada", tone: "verified" },
};

const dateBR = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });

function demoBilling(profile: Profile): Billing {
  const day = 24 * 3600 * 1000;
  const failed = Boolean(profile.paymentIssue);
  return {
    credit: 0,
    subscription: profile.paidUntil
      ? { status: failed ? "past_due" : "active", renewsAt: new Date(Date.now() + 20 * day).toISOString(), cancelAtPeriodEnd: Boolean(profile.cancelAt), card: "VISA final 4242" }
      : null,
    invoices: profile.paidUntil
      ? [
          ...(failed ? [{ id: "in_3", createdAt: new Date(Date.now() - day).toISOString(), periodEnd: null, amount: PLAN_PRICE, status: "open" as const, url: null, attempts: 1, nextAttempt: new Date(Date.now() + 2 * day).toISOString() }] : []),
          { id: "in_2", createdAt: new Date(Date.now() - 31 * day).toISOString(), periodEnd: null, amount: PLAN_PRICE, status: "paid", url: null, attempts: 1, nextAttempt: null },
          { id: "in_1", createdAt: new Date(Date.now() - 62 * day).toISOString(), periodEnd: null, amount: PLAN_PRICE, status: "paid", url: null, attempts: 1, nextAttempt: null },
        ]
      : [],
  };
}

/** Dentro do app da loja: só a situação do plano, sem preço, sem pagamento e sem mandar pagar fora. */
export function StorePlanCard({ profile, plan, onChanged }: { profile: Profile; plan: PlanInfo; onChanged: () => Promise<void> }) {
  const [renews, setRenews] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const result = await callApi<Billing>("/api/assinatura");
    if (!result.ok) return;
    const { subscription } = result.data;
    setRenews(Boolean(subscription && !subscription.cancelAtPeriodEnd && !["canceled", "incomplete_expired"].includes(subscription.status)));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const cancel = async () => {
    if (!window.confirm("Cancelar o plano? Você continua recebendo pedidos até o fim do mês atual.")) return;
    setBusy(true);
    const result = await callApi<{ ok: boolean }>("/api/assinatura", { method: "DELETE" });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Plano cancelado. Vale até o fim do mês atual.");
    await onChanged();
    await load();
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="plano-title">
      <h2 id="plano-title" className="font-display text-[26px] font-bold">
        Situação do plano
      </h2>
      <p className={`rounded-2xl p-3 text-[17px] font-extrabold ${plan.active && plan.status !== "overdue" ? "bg-success-bg text-success-deep" : "bg-error-bg text-error-deep"}`}>
        {plan.status === "overdue" && plan.until ? `Seu plano está atrasado. Você recebe pedidos até ${dateBR(plan.until)}.` : planLabel(plan.label)}
      </p>
      <p className="text-[17px] font-semibold text-stone">
        {plan.paused
          ? "O seu serviço ainda não abriu para as clientes. Seus dias grátis só começam a contar quando ele abrir, e avisamos você."
          : plan.prelaunch
          ? `Seus ${profile.launch?.founderDays ?? 30} dias grátis só começam quando você responder ao primeiro pedido ou fechar a primeira faxina pelo Lustrei.`
          : plan.active
            ? "Você pode ver e responder pedidos."
            : "A agenda, as clientes e a cobrança por Pix continuam grátis. Só não dá para responder pedidos."}
      </p>
      <p className="text-[17px] font-semibold text-stone">Não dá para assinar o plano neste aplicativo.</p>
      {renews ? (
        <Button variant="ghost" sending={busy} onClick={() => void cancel()}>
          Cancelar o plano
        </Button>
      ) : null}
    </section>
  );
}

/** Plano da diarista: situação, aviso de cobrança que falhou, histórico de pagamentos. */
export function PlanCard({ profile, plan, demo, onChanged }: { profile: Profile; plan: PlanInfo; demo: boolean; onChanged: () => Promise<void> }) {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (demo) return setBilling(demoBilling(profile));
    const result = await callApi<Billing>("/api/assinatura");
    if (result.ok) {
      setBilling(result.data);
      setLoadError(null);
    } else setLoadError(result.error);
  }, [demo, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  // Volta do Stripe depois de pagar.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const back = params.get("assinatura");
    if (back !== "ok" && back !== "pix") return;
    toast.success(back === "pix" ? "Recebemos seu Pix! Seu mês aparece aqui em alguns segundos." : "Pronto! Seu plano foi atualizado. Pode levar alguns segundos para aparecer aqui.");
    params.delete("assinatura");
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}${window.location.hash}`);
    const timer = window.setTimeout(() => void onChanged().then(load), 3000);
    return () => window.clearTimeout(timer);
  }, [load, onChanged]);

  const go = async (action: "assinar" | "cartao" | "portal" | "retomar" | "pix") => {
    if (demo) {
      toast("Na demonstração nada é cobrado. Crie sua conta para assinar de verdade.");
      return;
    }
    setBusy(action);
    const result = await callApi<{ url?: string; ok?: boolean }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action }) });
    setBusy(null);
    if (!result.ok) return toast.error(result.error);
    if (result.data.url) {
      window.location.href = result.data.url;
      return;
    }
    toast.success("Pronto! O plano continua e renova todo mês no cartão.");
    await onChanged();
    await load();
  };

  const cancel = async () => {
    if (!window.confirm("Cancelar o plano? Você continua recebendo pedidos até o fim do mês já pago.")) return;
    if (demo) return void toast("Na demonstração nada é cobrado.");
    setBusy("cancelar");
    const result = await callApi<{ ok: boolean; cancelAt?: string }>("/api/assinatura", { method: "DELETE" });
    setBusy(null);
    if (!result.ok) return toast.error(result.error);
    toast.success("Plano cancelado. Vale até o fim do mês já pago.");
    await onChanged();
    await load();
  };

  const subscription = billing?.subscription ?? null;
  const hasSubscription = Boolean(subscription && !["canceled", "incomplete_expired"].includes(subscription.status));
  const openInvoice = billing?.invoices.find((invoice) => invoice.status === "open");
  const issue = profile.paymentIssue || (subscription && ["past_due", "unpaid"].includes(subscription.status) ? "Não conseguimos cobrar a mensalidade." : null);

  return (
    <section id="plano" className="card-lar flex scroll-mt-28 flex-col gap-3 p-5" aria-labelledby="plano-title">
      <div className="flex items-end justify-between gap-3">
        <h2 id="plano-title" className="font-display text-[26px] font-bold">
          Plano mensal
        </h2>
        <span className="font-display text-[28px] font-extrabold text-primary">{formatBRL(PLAN_PRICE)}</span>
      </div>
      <p className={`rounded-2xl p-3 text-[17px] font-extrabold ${plan.active && plan.status !== "overdue" ? "bg-success-bg text-success-deep" : "bg-error-bg text-error-deep"}`}>{plan.label}</p>

      {issue ? (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-error bg-error-bg p-4" role="alert">
          <p className="flex items-start gap-2 text-[17px] font-extrabold text-error-deep">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            {issue}
          </p>
          <p className="text-[16px] font-semibold text-error-deep">Pague agora ou troque o cartão para não ficar sem pedidos.</p>
          <Button variant="success" sending={busy === "assinar"} icon={<Receipt className="size-5" aria-hidden="true" />} onClick={() => void go("assinar")}>
            Pagar agora{openInvoice ? ` ${formatBRL(openInvoice.amount)}` : ""}
          </Button>
          <Button variant="secondary" sending={busy === "cartao"} icon={<CreditCard className="size-5" aria-hidden="true" />} onClick={() => void go("cartao")}>
            Trocar cartão
          </Button>
        </div>
      ) : null}

      {subscription && hasSubscription ? (
        <div className="flex flex-col gap-1 text-[16px] font-semibold text-stone">
          {subscription.cancelAtPeriodEnd ? (
            <p>Plano cancelado. Vale até {dateBR(subscription.renewsAt)} e não renova.</p>
          ) : issue ? null : subscription.status === "trialing" ? (
            <p>A primeira cobrança é em {dateBR(subscription.renewsAt)}, quando acabarem os dias grátis.</p>
          ) : (
            <p>Próxima cobrança em {dateBR(subscription.renewsAt)}.</p>
          )}
          {subscription.card ? <p>Pagamento: {subscription.card}</p> : null}
        </div>
      ) : null}

      <GuaranteeNote demo={demo} />

      {billing && billing.credit > 0 ? (
        <p className="flex items-start gap-2 rounded-2xl bg-sol-tint p-3 text-[16px] font-extrabold text-night">
          <Gift className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          Você tem {formatBRL(billing.credit)} de crédito por indicação. Ele desconta sozinho da próxima mensalidade.
        </p>
      ) : null}

      {plan.paused ? null : plan.prelaunch ? (
        <p className="text-[16px] font-semibold text-stone">
          Seus {profile.launch?.founderDays ?? 30} dias grátis só começam quando você responder ao primeiro pedido ou fechar a primeira faxina pelo Lustrei. Até lá, você não paga nada. Quando os dias grátis acabarem, o plano custa {formatBRL(PLAN_PRICE)} por mês, no
          Pix ou no cartão, se você quiser continuar. O dinheiro das faxinas é todo seu.
        </p>
      ) : !hasSubscription ? (
        <>
          {plan.status === "active" && plan.active && plan.until ? (
            <p className={`rounded-2xl p-3 text-[16px] font-bold ${plan.daysLeft <= 5 ? "bg-sol-tint text-night" : "bg-brand-pale text-brand-deep"}`}>
              Seu mês pago vale até {dateBR(plan.until)}. Pix não renova sozinho: {plan.daysLeft <= 5 ? "pague o próximo mês agora para não ficar sem pedidos." : "perto dessa data, pague o próximo mês aqui."}
            </p>
          ) : null}
          <p className="text-[16px] font-semibold text-stone">
            {plan.status === "trial" && plan.active
              ? "Você só precisa pagar quando os dias grátis acabarem."
              : plan.status === "active" && plan.active
                ? "O próximo mês começa quando o atual acabar. Você não perde nenhum dia."
                : "Pague para voltar a responder pedidos."}{" "}
            No Pix, você paga um mês de cada vez. No cartão, renova sozinho. O dinheiro das faxinas é todo seu.
          </p>
          <Button variant="success" sending={busy === "pix"} icon={<PixIcon />} onClick={() => void go("pix")}>
            Pagar 1 mês com Pix · {formatBRL(PLAN_PRICE)}
          </Button>
          <Button variant="secondary" sending={busy === "assinar"} icon={<CreditCard className="size-5" aria-hidden="true" />} onClick={() => void go("assinar")}>
            Pagar todo mês no cartão
          </Button>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          {subscription?.cancelAtPeriodEnd ? (
            <Button variant="success" sending={busy === "retomar"} icon={<RotateCcw className="size-5" aria-hidden="true" />} onClick={() => void go("retomar")}>
              Continuar com o plano
            </Button>
          ) : null}
          <Button variant="secondary" sending={busy === "portal"} icon={<Settings2 className="size-5" aria-hidden="true" />} onClick={() => void go("portal")}>
            Cartão, recibos e dados de cobrança
          </Button>
          {!subscription?.cancelAtPeriodEnd ? (
            <Button variant="ghost" sending={busy === "cancelar"} onClick={() => void cancel()}>
              Cancelar o plano
            </Button>
          ) : null}
        </div>
      )}

      <div className="mt-2 border-t-2 border-mist pt-3">
        <h3 className="flex items-center gap-2 text-[18px] font-extrabold">
          <Receipt className="size-5 text-primary" aria-hidden="true" /> Histórico de pagamentos
        </h3>
        {loadError ? (
          <p className="mt-2 text-[16px] font-semibold text-stone">{loadError}</p>
        ) : !billing ? (
          <p className="mt-2 flex items-center gap-2 text-[16px] font-semibold text-stone" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Carregando…
          </p>
        ) : billing.invoices.length === 0 ? (
          <p className="mt-2 text-[16px] font-semibold text-stone">Nenhum pagamento ainda.</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {billing.invoices.map((invoice) => (
              <li key={invoice.id} className="flex items-center gap-3 border-t-2 border-mist py-3 first:border-0">
                <div className="min-w-0 flex-1">
                  <p className="text-[17px] font-extrabold">{dateBR(invoice.createdAt)}</p>
                  <p className="text-[15px] font-semibold text-stone">
                    {formatBRL(invoice.amount)}
                    {invoice.status === "open" && invoice.nextAttempt ? ` · nova tentativa ${dateBR(invoice.nextAttempt)}` : ""}
                  </p>
                </div>
                <Badge tone={STATUS[invoice.status].tone}>{STATUS[invoice.status].label}</Badge>
                {invoice.url ? (
                  <a href={invoice.url} target="_blank" rel="noreferrer" className="flex size-11 items-center justify-center rounded-full text-primary" aria-label={invoice.status === "open" ? "Pagar esta fatura" : "Ver recibo"}>
                    <ExternalLink className="size-5" aria-hidden="true" />
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

interface Guarantee {
  status: "aguardando" | "recebeu_pedido" | "devolvido" | "erro" | null;
  end: string | null;
  requests: number;
}

/** Garantia do primeiro mês: sem pedido no 1º mês pago, a mensalidade volta. */
function GuaranteeNote({ demo }: { demo: boolean }) {
  const [info, setInfo] = useState<Guarantee | null>(demo ? { status: null, end: null, requests: 0 } : null);
  useEffect(() => {
    if (demo || !supabase) return;
    void supabase.rpc("my_guarantee").then(({ data }) => {
      if (data) setInfo(data as Guarantee);
    });
  }, [demo]);
  if (!info || info.status === "recebeu_pedido" || info.status === "erro") return null;
  const box = "flex items-start gap-2 rounded-2xl bg-brand-pale p-3 text-[16px] font-bold text-brand-deep";
  if (info.status === "devolvido") {
    return (
      <p className={box}>
        <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        Garantia usada: devolvemos sua primeira mensalidade no cartão. Pode levar alguns dias para aparecer na fatura.
      </p>
    );
  }
  if (info.status === "aguardando" && info.end) {
    return (
      <p className={box}>
        <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <span>
          Garantia do primeiro mês até {new Date(info.end).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}.{" "}
          {info.requests > 0
            ? `Já chegaram ${info.requests} ${info.requests === 1 ? "pedido" : "pedidos"} para você.`
            : `Se nenhum pedido chegar para você até lá, devolvemos os ${formatBRL(PLAN_PRICE)}.`}
        </span>
      </p>
    );
  }
  return (
    <p className={box}>
      <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      Garantia: se no seu primeiro mês pago nenhum pedido de faxina chegar para você, devolvemos os {formatBRL(PLAN_PRICE)}.
    </p>
  );
}

/** Losango do Pix, sem logo oficial. */
function PixIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round">
      <path d="M12 2.5 21.5 12 12 21.5 2.5 12Z" />
      <path d="M8 12h8" />
    </svg>
  );
}
