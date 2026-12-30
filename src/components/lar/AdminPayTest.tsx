// Painel: paga R$ 1 de verdade para conferir se o Stripe está funcionando, e devolve depois.
import { Check, CreditCard, QrCode, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { formatMoney } from "@/lib/rules";
import { callApi } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface Test {
  id: string;
  at: string;
  method: "pix" | "card";
  live: boolean;
  status: "aberto" | "esperando" | "pago" | "devolvido" | "vencido";
  url: string | null;
  intent: string | null;
  noticeAt: string | null;
  fee: number | null;
  net: number | null;
  landsOn: string | null;
}

const ask = <T,>(body: Record<string, unknown>) => callApi<T>("/api/assinatura", { method: "POST", body: JSON.stringify(body) });
const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const STATUS = { aberto: "Esperando você pagar", esperando: "Esperando o banco confirmar", pago: "Pago", devolvido: "Devolvido", vencido: "Venceu sem pagar" };
const button = "flex min-h-12 items-center justify-center gap-2 rounded-[16px] px-5 text-[16px] font-extrabold disabled:opacity-60";
const paidOf = (test: Test) => test.status === "pago" || test.status === "devolvido";
/** Ainda falta o pagamento ou o aviso: a tela confere sozinha por uns 3 minutos. */
const moving = (test: Test) => test.status === "aberto" || test.status === "esperando" || (test.status === "pago" && !test.noticeAt);
const TRIES = 36;

function Step({ state, children }: { state: "ok" | "falta" | "erro"; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-[16px] font-semibold">
      <span aria-hidden="true" className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full", state === "ok" ? "bg-success-bg text-success-deep" : state === "erro" ? "bg-error-bg text-error-deep" : "bg-mist text-stone")}>
        {state === "ok" ? <Check className="size-4" /> : state === "erro" ? <X className="size-4" /> : "…"}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

export function PayTestAdmin() {
  const [tests, setTests] = useState<Test[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const tries = useRef(0);

  const load = useCallback(async () => {
    const result = await ask<{ tests: Test[] }>({ action: "teste_lista" });
    if (result.ok) {
      setTests(result.data.tests);
      setError("");
    } else setError(result.error);
  }, []);
  useEffect(() => void load(), [load]);
  // Voltou da tela do Stripe pelo botão do navegador: solta os botões e confere de novo.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setBusy("");
      void load();
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [load]);

  useEffect(() => {
    if (!tests?.[0] || !moving(tests[0]) || tries.current >= TRIES) return;
    const timer = window.setTimeout(() => {
      tries.current += 1;
      void load();
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [tests, load]);

  const pay = async (method: "pix" | "card") => {
    setBusy(method);
    const result = await ask<{ url: string }>({ action: "teste_pagar", method });
    if (result.ok) return window.location.assign(result.data.url);
    setBusy("");
    setError(result.error);
  };
  const refresh = async () => {
    tries.current = 0;
    setBusy("lista");
    await load();
    setBusy("");
  };
  const giveBack = async (test: Test) => {
    if (!window.confirm("Devolver o R$ 1,00 deste teste? O Stripe costuma ficar com a taxa.")) return;
    setBusy(test.id);
    const result = await ask<{ ok: true }>({ action: "teste_devolver", id: test.id });
    setBusy("");
    if (!result.ok) return void toast.error(result.error);
    toast.success("Devolução pedida ao Stripe");
    void load();
  };

  return (
    <section className="flex flex-col gap-4" aria-label="Testar pagamento">
      <div className="card-lar flex flex-col gap-3 p-4">
        <p className="text-[19px] font-extrabold">Pagar {formatMoney(1)} para testar</p>
        <p className="text-[16px] text-stone">É dinheiro de verdade, na mesma tela de pagamento da cliente. Não cria pedido nem faxina, e funciona com o pagamento pelo app ligado ou desligado.</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={cn(button, "bg-brand text-white")} disabled={busy !== ""} onClick={() => void pay("pix")}>
            <QrCode className="size-5" aria-hidden="true" /> {busy === "pix" ? "Abrindo…" : "Pix"}
          </button>
          <button type="button" className={cn(button, "bg-brand text-white")} disabled={busy !== ""} onClick={() => void pay("card")}>
            <CreditCard className="size-5" aria-hidden="true" /> {busy === "card" ? "Abrindo…" : "Cartão"}
          </button>
        </div>
      </div>
      {error ? <p role="alert" className="rounded-2xl bg-error-bg p-3 font-bold text-error-deep [overflow-wrap:anywhere]">{error}</p> : null}

      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-[20px] font-extrabold">Últimos testes</h3>
        <button type="button" className={cn(button, "border-2 border-mist")} disabled={busy !== ""} onClick={() => void refresh()}>
          {busy === "lista" ? "Buscando…" : "Atualizar"}
        </button>
      </div>
      {tests?.length === 0 ? <p className="rounded-2xl bg-card p-4 font-semibold text-stone">Nenhum teste nos últimos 30 dias.</p> : null}
      {tests?.map((test) => {
        const paid = paidOf(test);
        const late = paid && !test.noticeAt && Date.now() - Date.parse(test.at) > 40 * 60_000;
        return (
          <div key={test.id} className="card-lar flex flex-col gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[18px] font-extrabold">{STATUS[test.status]}</p>
              <p className="shrink-0 text-[15px] font-bold text-stone">{test.method === "card" ? "Cartão" : "Pix"} · {when(test.at)}</p>
            </div>
            {test.live ? null : <p className="rounded-2xl bg-sol-tint p-3 text-[15px] font-bold">O site está com a chave de teste do Stripe: este pagamento não é de verdade.</p>}
            {test.status === "vencido" ? null : (
              <ul className="flex flex-col gap-2">
                <Step state="ok">A tela de pagamento abriu</Step>
                <Step state={paid ? "ok" : "falta"}>{paid ? "O Stripe recebeu o pagamento" : "Falta o pagamento cair"}</Step>
                <Step state={test.noticeAt ? "ok" : late ? "erro" : "falta"}>
                  {test.noticeAt
                    ? `O aviso do Stripe chegou ao Lustrei em ${when(test.noticeAt)}`
                    : late
                      ? "O aviso do Stripe não chegou ao Lustrei. Sem ele, a faxina paga pode não ser marcada."
                      : "Falta o aviso do Stripe chegar ao Lustrei"}
                </Step>
              </ul>
            )}
            {paid && test.fee !== null && test.net !== null ? (
              <p className="text-[15px] font-semibold text-stone">
                Taxa do Stripe: {formatMoney(test.fee)}. Sobram {formatMoney(test.net)}{test.landsOn && test.status === "pago" ? `, liberados em ${day(test.landsOn)}` : ""}.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {test.url ? <a className={cn(button, "border-2 border-mist")} href={test.url}>Abrir o pagamento de novo</a> : null}
              {test.status === "pago" ? (
                <button type="button" className={cn(button, "border-2 border-mist")} disabled={busy !== ""} onClick={() => void giveBack(test)}>
                  {busy === test.id ? "Devolvendo…" : "Devolver o R$ 1"}
                </button>
              ) : null}
              {test.intent && paid ? (
                <a className={cn(button, "px-2 text-primary underline")} target="_blank" rel="noreferrer" href={`https://dashboard.stripe.com/${test.live ? "" : "test/"}payments/${test.intent}`}>
                  Ver no Stripe
                </a>
              ) : null}
            </div>
          </div>
        );
      })}
    </section>
  );
}
