// Painel: um e-mail só, para todas as diaristas que podem fazer, com as faxinas abertas. Pelo botão ou sozinho.
import { Mail, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { adminCall, dateBR, dateTimeBR } from "@/lib/admin";
import { cn } from "@/lib/utils";

interface State {
  auto: boolean;
  /** Quantas receberiam agora. */
  pros: number;
  /** Pedidos abertos, contando os que todas já receberam. */
  open: number;
  jobs: { id: string; service: string; date: string; start_time: string; neighborhood: string; pros: number }[];
  last: { at: string; auto: boolean; pros: number; jobs: number } | null;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function JobMailAdmin() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await adminCall<State>("admin_job_mail");
    setError(result.error);
    if (result.data) setState(result.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    if (!state || busy) return;
    if (!window.confirm(`Mandar o e-mail para ${count(state.pros, "diarista", "diaristas")} agora?`)) return;
    setBusy(true);
    const result = await adminCall<{ pros: number; jobs: number }>("admin_job_mail_send");
    setBusy(false);
    if (result.error || !result.data) return void toast.error(result.error ?? "Não deu certo. Tente de novo.");
    if (result.data.pros > 0) toast.success(`E-mail a caminho de ${count(result.data.pros, "diarista", "diaristas")}`);
    else toast("Todas já receberam estas faxinas.");
    void load();
  };

  const toggle = async () => {
    if (!state || busy) return;
    const next = !state.auto;
    setBusy(true);
    const result = await adminCall<boolean>("admin_job_mail_auto", { p_on: next });
    setBusy(false);
    if (result.error) return void toast.error(result.error);
    setState({ ...state, auto: next });
    toast.success(next ? "Envio automático ligado" : "Envio automático desligado");
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="adm-email-faxinas">
      <h2 id="adm-email-faxinas" className="flex items-center gap-2 font-display text-[22px] font-extrabold leading-tight">
        <Mail className="size-6 shrink-0 text-primary" aria-hidden="true" /> E-mail das faxinas abertas
      </h2>
      <p className="text-[16px] text-stone">Cada diarista recebe um e-mail com as faxinas da cidade dela. A mesma faxina não vai duas vezes para a mesma pessoa.</p>
      {error ? <p className="text-[16px] font-bold text-error-deep">{error}</p> : null}
      {!state ? (
        error ? null : <p className="text-stone">Carregando…</p>
      ) : (
        <>
          {state.jobs.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {state.jobs.map((job) => (
                <li key={job.id} className="rounded-2xl bg-brand-pale p-3 text-[15px] font-semibold">
                  <span className="block font-extrabold">
                    {dateBR(job.date)} às {job.start_time.slice(0, 5)}
                    {job.neighborhood ? ` · ${job.neighborhood}` : ""}
                  </span>
                  {job.service} · vai para {count(job.pros, "diarista", "diaristas")}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-2xl bg-foam p-3 text-[16px] font-bold">{state.open > 0 ? "Quem pode fazer as faxinas abertas já recebeu o e-mail." : "Nenhuma faxina aberta agora."}</p>
          )}
          {state.pros > 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void send()}
              className="flex min-h-12 items-center justify-center gap-2 rounded-[16px] bg-primary px-4 text-[17px] font-extrabold text-primary-foreground disabled:opacity-60"
            >
              <Send className="size-5 shrink-0" aria-hidden="true" /> Mandar para {count(state.pros, "diarista", "diaristas")}
            </button>
          ) : null}
          <button type="button" role="switch" aria-checked={state.auto} disabled={busy} onClick={() => void toggle()} className="flex min-h-12 items-center gap-3 text-left text-[16px] font-bold">
            <span className={cn("flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition", state.auto ? "justify-end bg-primary" : "justify-start bg-mist")} aria-hidden="true">
              <span className="size-6 rounded-full bg-card shadow-sm" />
            </span>
            <span>
              Mandar sozinho
              <span className="block text-[14px] font-semibold text-stone">Todo dia às 9h10 e às 17h10, se houver faxina nova</span>
            </span>
          </button>
          {state.last ? (
            <p className="text-[14px] font-semibold text-stone">
              Último envio: {dateTimeBR(state.last.at)}, {state.last.auto ? "automático" : "pelo botão"}, para {count(state.last.pros, "diarista", "diaristas")}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
