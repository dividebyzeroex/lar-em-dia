// Painel: chegaram propostas e falta o cliente escolher. Avisa por WhatsApp ou e-mail, com o link para fechar.
import { Mail, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { whenText } from "@/components/lar/AdminAssign";
import { adminError, dateTimeBR } from "@/lib/admin";
import { firstName, formatBRLShort, whatsappLink } from "@/lib/model";
import { callApi } from "@/lib/supabase";

interface Notice {
  client: { name: string; phone: string; link: string };
  /** Propostas que ainda valem. */
  answers: number;
  lowest: number | null;
  expires_at: string;
  has_email: boolean;
  /** Último e-mail sobre as propostas, automático ou daqui. */
  mailed_at: string | null;
}

const proposals = (n: number) => (n === 1 ? "1 proposta" : `${n} propostas`);

function message(row: { date: string; start_time: string }, notice: Notice): string {
  const price = notice.lowest ? (notice.answers === 1 ? `, de ${formatBRLShort(notice.lowest)}` : `, a partir de ${formatBRLShort(notice.lowest)}`) : "";
  return [
    `Oi, ${firstName(notice.client.name)}! Aqui é do Lustrei. Você tem ${proposals(notice.answers)} para a sua faxina ${whenText(row.date, row.start_time)}${price}.`,
    `Toque aqui para ver as avaliações, escolher a diarista e fechar: ${notice.client.link}`,
    `Escolha até ${dateTimeBR(notice.expires_at).replace(", ", ", às ")}. Depois disso o pedido fecha.`,
  ].join("\n\n");
}

export function ClientNotice({ row }: { row: { id: string; name: string; date: string; start_time: string; answers: number } }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const name = firstName(row.name);

  const load = useCallback(async () => {
    const result = await callApi<{ notice: Notice }>(`/api/atribuir?id=${row.id}&cliente=1`);
    if (!result.ok) return setError(adminError(result.error));
    setError(null);
    setNotice(result.data.notice);
  }, [row.id]);
  useEffect(() => {
    void load();
  }, [load, row.answers]);

  const mail = async () => {
    if (!notice || busy) return;
    const recent = notice.mailed_at && Date.now() - new Date(notice.mailed_at).getTime() < 3_600_000;
    if (recent && !window.confirm(`${name} recebeu um e-mail sobre isso em ${dateTimeBR(notice.mailed_at!)}. Mandar outro?`)) return;
    setBusy(true);
    const result = await callApi<{ mailed_at: string }>("/api/atribuir", { method: "POST", body: JSON.stringify({ action: "avisar_cliente", request_id: row.id }) });
    setBusy(false);
    if (!result.ok) return void toast.error(adminError(result.error));
    setNotice({ ...notice, mailed_at: result.data.mailed_at });
    toast.success(`E-mail a caminho de ${name}`);
  };

  if (notice && notice.answers === 0) return null;
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-success-bg p-3">
      <p className="text-[16px] font-extrabold text-success-deep">
        {proposals(notice?.answers ?? row.answers)} para {name} escolher
      </p>
      {error ? (
        <p className="text-[15px] font-bold text-error-deep">{error}</p>
      ) : !notice ? (
        <p className="text-[15px] text-stone">Carregando…</p>
      ) : (
        <>
          <a
            href={whatsappLink(notice.client.phone, message(row, notice))}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-success px-4 text-center text-[16px] font-extrabold text-primary-foreground"
          >
            <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> Avisar {name} no WhatsApp
          </a>
          {notice.has_email ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void mail()}
              className="flex min-h-12 items-center justify-center gap-2 rounded-full border-2 border-mist bg-card px-4 text-[16px] font-extrabold text-brand-deep disabled:opacity-60"
            >
              <Mail className="size-5 shrink-0" aria-hidden="true" /> {busy ? "Mandando…" : "Avisar por e-mail"}
            </button>
          ) : (
            <p className="text-[15px] font-semibold">Este pedido não tem e-mail. Para pôr um, use “Corrigir contato”.</p>
          )}
          {notice.mailed_at ? <p className="text-[14px] font-semibold text-stone">Último e-mail: {dateTimeBR(notice.mailed_at)}</p> : null}
        </>
      )}
    </div>
  );
}
