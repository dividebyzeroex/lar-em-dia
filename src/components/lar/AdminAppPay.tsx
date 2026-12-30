// Painel: liga e desliga o pagamento pelo app, e a lista de quem o João precisa pagar.
import { Copy, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR } from "@/lib/admin";
import { firstName, whatsappLink } from "@/lib/model";
import { DEMAND, FEE, formatMoney } from "@/lib/rules";
import { loadAppSettings } from "@/lib/settings";
import { callApi, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface ToPay {
  id: string;
  pro: string;
  phone: string;
  pix_key: string | null;
  client: string;
  date: string;
  amount: number;
  price: number;
  fee_pct: number;
  method: "pix" | "card";
  penalty: boolean;
  held?: boolean;
  held_note?: string | null;
  client_phone?: string;
  lands_on: string;
  /** Prazo prometido à diarista: nunca antes de o dinheiro cair. */
  due?: string;
}
interface Refund {
  id: string;
  kind: "faxina" | "express";
  client: string;
  phone: string;
  date: string;
  amount: number;
  payment_intent: string | null;
  error: string | null;
}
interface Data {
  to_pay: ToPay[];
  refunds: Refund[];
  waiting: { count: number; price: number; pros: number };
  paid: { id: string; pro: string; amount: number; at: string }[];
  pros_on: number;
}

const money = (value: number) => formatMoney(Number(value));
const action = "min-h-12 rounded-[16px] px-5 text-[16px] font-extrabold";

export function AppPayAdmin() {
  const [data, setData] = useState<Data | null>(null);
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [list, state] = await Promise.all([adminCall<Data>("admin_app_payments"), supabase?.rpc("my_payout")]);
    setError(list.error ?? "");
    if (list.data) setData(list.data);
    const row = state?.data as { on?: boolean } | null | undefined;
    if (row) setOn(row.on === true);
  }, []);
  useEffect(() => void load(), [load]);

  const toggle = async () => {
    if (on === null) return;
    if (!window.confirm(on ? "Desligar o pagamento pelo app? As faxinas novas passam a ser pagas direto para a diarista, no Pix, e os textos mudam junto. O que já foi pago continua nesta lista até o fim." : "Ligar o pagamento pelo app? As faxinas novas passam a ser pagas por ele, e os textos mudam junto. As que já estão marcadas não mudam.")) return;
    setBusy(true);
    const result = await callApi<{ on: boolean }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "pagamento_app", on: !on }) });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    setOn(result.data.on);
    // Os textos do site seguem a chave.
    void loadAppSettings(true);
    toast.success(result.data.on ? "Pagamento pelo app ligado" : "Pagamento pelo app desligado");
  };

  const done = async (name: string, args: Record<string, unknown>, question: string, message: string) => {
    if (!window.confirm(question)) return;
    const result = await adminCall<null>(name, args);
    if (result.error) toast.error(result.error);
    else toast.success(message);
    void load();
  };

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const total = (data?.to_pay ?? []).reduce((sum, row) => sum + Number(row.amount), 0);

  return (
    <section className="flex flex-col gap-4" aria-label="Pagamento pelo app">
      <div className="card-lar flex items-start gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="text-[19px] font-extrabold">Pagamento pelo app</p>
          <p className="text-[16px] text-stone">
            {on === false
              ? "Desligado: a cliente paga direto para a diarista, no Pix, depois da faxina, sem taxa. Os textos do site, das telas e dos avisos dizem isso."
              : "Ligado: a cliente paga na aplicação, cai na sua conta Stripe e você faz o Pix para a diarista quando o dinheiro cair. Os textos do site, das telas e dos avisos dizem isso."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on === true}
          aria-label="Pagamento pelo app"
          disabled={busy || on === null}
          onClick={() => void toggle()}
          className={cn("min-h-12 shrink-0 rounded-full px-5 text-[15px] font-extrabold", on ? "bg-brand text-white" : "border-2 border-mist bg-card text-stone")}
        >
          {on === null ? "…" : on ? "Ligado" : "Desligado"}
        </button>
      </div>
      {error ? <p className="rounded-2xl bg-error-bg p-3 font-bold text-error-deep">{error}</p> : null}

      {data ? (
        <>
          <h3 className="font-display text-[20px] font-extrabold">Pix para fazer{total > 0 ? `: ${money(total)}` : ""}</h3>
          {data.to_pay.length === 0 ? <p className="rounded-2xl bg-card p-4 font-semibold text-stone">Ninguém para pagar agora. A diarista entra aqui quando a cliente confirma a faxina, ou 24 horas depois.</p> : null}
          {data.to_pay.map((row) => {
            const landed = row.lands_on <= today;
            return (
              <div key={row.id} className="card-lar flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[18px] font-extrabold">{row.pro}</p>
                  <p className="shrink-0 text-[24px] font-extrabold">{money(row.amount)}</p>
                </div>
                <p className="text-[15px] font-semibold text-stone">
                  {row.penalty ? "Desistência perto da hora" : "Faxina feita"} em {dateBR(row.date)}, casa de {row.client}. A cliente pagou {money(row.price)} no {row.method === "card" ? "cartão" : "Pix"}. Taxa de {row.fee_pct}%.
                </p>
                <p className={cn("rounded-2xl p-3 text-[15px] font-bold", landed ? "bg-success-bg text-success-deep" : "bg-sol-tint")}>
                  {landed ? `Pode pagar, até ${dateBR(row.due ?? row.lands_on)}. O dinheiro já deve estar no seu banco.` : `Ainda não pague. O dinheiro cai no seu banco por volta de ${dateBR(row.lands_on)}, e a diarista sabe que recebe até ${dateBR(row.due ?? row.lands_on)}.`}
                </p>
                {row.held ? (
                  <div className="flex flex-col gap-2 rounded-2xl bg-error-bg p-3">
                    <p className="text-[16px] font-extrabold text-error-deep">A cliente disse que ela cobrou por fora. Não pague antes de conferir.</p>
                    {row.held_note ? <p className="text-[15px]">“{row.held_note}”</p> : null}
                    <div className="flex flex-wrap gap-x-5">
                      {row.client_phone ? (
                        <a className="flex min-h-11 items-center font-extrabold text-primary underline" target="_blank" rel="noreferrer" href={whatsappLink(row.client_phone, `Oi, ${row.client}! Aqui é do Lustrei. Vi que você avisou sobre uma cobrança por fora na sua faxina. Pode me contar o que aconteceu?`)}>
                          Falar com {row.client}
                        </a>
                      ) : null}
                      <a className="flex min-h-11 items-center font-extrabold text-primary underline" target="_blank" rel="noreferrer" href={whatsappLink(row.phone, `Oi, ${firstName(row.pro)}! Aqui é do Lustrei. A cliente contou que foi cobrada por fora na faxina de ${dateBR(row.date)}. O que aconteceu?`)}>
                        Falar com {firstName(row.pro)}
                      </a>
                      <button type="button" className="min-h-11 font-extrabold text-primary underline" onClick={() => void done("admin_app_unhold", { p_id: row.id }, "Já conferiu e está tudo certo? O pagamento volta a ficar liberado.", "Pagamento liberado")}>
                        Conferi, pode liberar
                      </button>
                    </div>
                  </div>
                ) : null}
                {row.pix_key ? (
                  <button
                    type="button"
                    className="flex min-h-12 items-center gap-2 text-left text-[16px] font-extrabold text-primary [overflow-wrap:anywhere]"
                    onClick={() => void navigator.clipboard.writeText(row.pix_key!).then(() => toast.success("Chave copiada"), () => toast.error("Não deu para copiar"))}
                  >
                    <Copy className="size-5 shrink-0" aria-hidden="true" /> {row.pix_key}
                  </button>
                ) : (
                  <a className="flex min-h-12 items-center gap-2 text-[16px] font-extrabold text-primary" target="_blank" rel="noreferrer" href={whatsappLink(row.phone, `Oi, ${firstName(row.pro)}! Aqui é do Lustrei. Para fazer o Pix da sua faxina, cadastre a sua chave em lustrei.com.br/diarista/perfil`)}>
                    <MessageCircle className="size-5" aria-hidden="true" /> Sem chave Pix: pedir no WhatsApp
                  </a>
                )}
                {row.held ? null : <button
                  type="button"
                  className={cn(action, "bg-primary text-primary-foreground")}
                  onClick={() => void done("admin_app_paid", { p_id: row.id }, `Você já fez o Pix de ${money(row.amount)} para ${row.pro}?`, `${firstName(row.pro)} vai ser avisada`)}
                >
                  Já fiz o Pix
                </button>}
              </div>
            );
          })}

          {data.refunds.length > 0 ? <h3 className="font-display text-[20px] font-extrabold">Devoluções que o Stripe não fez</h3> : null}
          {data.refunds.map((row) => (
            <div key={row.id} className="flex flex-col gap-2 rounded-3xl bg-error-bg p-4">
              <p className="text-[18px] font-extrabold text-error-deep">
                Devolver {money(row.amount)}{row.client ? ` para ${row.client}` : ""}
              </p>
              <p className="text-[15px] font-semibold">
                Faxina de {dateBR(row.date)}. Quase sempre é falta de saldo no Stripe. O sistema tenta algumas vezes; se não passar, devolva por Pix e marque aqui.
              </p>
              {row.error ? <p className="text-[14px] [overflow-wrap:anywhere]">Resposta do Stripe: {row.error}</p> : null}
              {row.payment_intent ? (
                <a className="flex min-h-11 items-center font-extrabold text-primary underline" target="_blank" rel="noreferrer" href={`https://dashboard.stripe.com/payments/${row.payment_intent}`}>
                  Ver no Stripe
                </a>
              ) : null}
              {row.phone ? (
                <a className="flex min-h-11 items-center gap-2 font-extrabold text-primary" target="_blank" rel="noreferrer" href={whatsappLink(row.phone, `Oi, ${row.client}! Aqui é do Lustrei. Vou devolver ${money(row.amount)} da faxina que não aconteceu. Qual é a sua chave Pix?`)}>
                  <MessageCircle className="size-5" aria-hidden="true" /> Pedir a chave Pix
                </a>
              ) : null}
              <button type="button" className={cn(action, "border-2 border-foreground/30")} onClick={() => void done("admin_app_refunded", { p_id: row.id, p_kind: row.kind }, `Você já devolveu ${money(row.amount)}? Confira antes no Stripe, para não devolver duas vezes.`, "Marcado como devolvido")}>
                Já devolvi
              </button>
            </div>
          ))}

          <div className="card-lar p-4">
            <p className="text-[18px] font-extrabold">
              {Number(data.waiting.count) === 0 ? "Nenhuma faxina paga esperando o dia" : `${data.waiting.count} ${Number(data.waiting.count) === 1 ? "faxina paga esperando" : "faxinas pagas esperando"} o dia`}
            </p>
            {Number(data.waiting.count) > 0 ? <p className="text-[16px] font-semibold text-stone">As clientes pagaram {money(data.waiting.price)}. Guarde {money(data.waiting.pros)}, que é a parte das diaristas.</p> : null}
          </div>

          {on === false ? null : (
            <details className="card-lar p-4">
              <summary className="min-h-8 cursor-pointer text-[17px] font-extrabold">Regras que estão valendo</summary>
              <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-[16px]">
                <li>Taxa do Lustrei: {FEE.basePct}%. Cliente que veio pela página da diarista: {FEE.ownClientPct}%. Premium: {FEE.premiumPct}%.</li>
                <li>A cliente paga a mais: {DEMAND.todayPct}% para hoje, {DEMAND.tomorrowPct}% para amanhã e {DEMAND.weekendPct}% no fim de semana. Metade é da diarista.</li>
                <li>No cartão, 3% a mais.</li>
              </ul>
            </details>
          )}

          {data.paid.length > 0 ? (
            <details className="card-lar p-4">
              <summary className="min-h-8 cursor-pointer text-[17px] font-extrabold">Últimos Pix que você fez</summary>
              <ul className="mt-2 flex flex-col gap-1 text-[16px]">
                {data.paid.map((row) => (
                  <li key={row.id}>{dateBR(row.at)}: {row.pro}, {money(row.amount)}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
