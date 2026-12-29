// Painel: quem fechou na faxina express e com qual diarista. Embaixo, as buscas que não fecharam.
import { MessageCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/lar/ui";
import { adminCall, dateTimeBR } from "@/lib/admin";
import { useAdminLive } from "@/lib/adminLive";
import { homeText } from "@/lib/express";
import { formatBRLShort, hour, relativeDay, whatsappLink } from "@/lib/model";

interface Row {
  id: string;
  created_at: string;
  service: string;
  neighborhood: string;
  date: string;
  bedrooms: number;
  bathrooms: number;
  called: number;
  state: "fechada" | "cancelada" | "aberta" | "acabou";
  client: string;
  client_phone: string;
  pro: string;
  pro_phone: string;
  pro_slug: string | null;
  price: number | null;
  start: string | null;
  job_status: string | null;
  client_report: string | null;
  /** Do toque até fechar. */
  minutes: number | null;
  offers: { pro: string; price: number; arrive: string; chosen: boolean }[];
  refused: number;
}

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

function jobLabel(row: Row): { tone: "paid" | "confirmed" | "waiting" | "absence"; text: string } {
  if (row.job_status === "cancelada") return { tone: "absence", text: "Cancelada" };
  if (row.job_status === "falta" || row.client_report === "nao_veio") return { tone: "absence", text: "Diarista não foi" };
  if (row.job_status === "paga") return { tone: "paid", text: "Feita e paga" };
  if (row.client_report === "feita") return { tone: "paid", text: "Feita" };
  return row.job_status === "esperando" ? { tone: "waiting", text: "Marcada" } : { tone: "confirmed", text: "Confirmada" };
}

function Person({ role, name, phone }: { role: string; name: string; phone: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0">
        <span className="block text-[15px] font-bold text-stone">{role}</span>
        <span className="block text-[19px] font-extrabold leading-tight">{name || "Conta excluída"}</span>
      </p>
      {phone ? (
        <a href={whatsappLink(phone, `Oi, ${first(name)}! Aqui é do Lustrei.`)} target="_blank" rel="noreferrer" aria-label={`Chamar ${first(name)} no WhatsApp`} className="flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-success-bg px-4 text-[16px] font-extrabold text-success-deep">
          <MessageCircle className="size-5" aria-hidden="true" /> WhatsApp
        </a>
      ) : null}
    </div>
  );
}

export function ExpressList() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await adminCall<Row[]>("admin_express");
    setError(result.error ?? "");
    if (result.data) setRows(result.data);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);

  const closed = (rows ?? []).filter((row) => row.state === "fechada");
  const others = (rows ?? []).filter((row) => row.state !== "fechada");
  const total = closed.reduce((sum, row) => sum + Number(row.price ?? 0), 0);

  return (
    <section className="flex flex-col gap-4" aria-labelledby="express-fechadas">
      <h2 id="express-fechadas" className="font-display text-[24px] font-extrabold">Quem fechou na express</h2>
      {error ? <p role="alert" className="text-[16px] font-bold text-error-deep">{error}</p> : null}
      {rows === null ? (
        error ? null : <p className="text-[17px] text-stone">Carregando…</p>
      ) : (
        <>
          <p className="text-[17px] font-bold">
            {rows.length === 0
              ? "Ninguém fez uma busca ainda. Quando alguém fechar, a cliente e a diarista aparecem aqui."
              : `${rows.length} ${rows.length === 1 ? "busca" : "buscas"}, ${closed.length} ${closed.length === 1 ? "fechada" : "fechadas"}${closed.length > 0 ? `, ${formatBRLShort(total)} em faxinas` : ""}.`}
          </p>
          {closed.map((row) => {
            const label = jobLabel(row);
            return (
              <article key={row.id} className="card-lar flex flex-col gap-3 p-4" aria-label={`${row.client} fechou com ${row.pro}`}>
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[18px] font-extrabold leading-tight">
                    {relativeDay(row.date)}
                    {row.start ? `, ${hour(row.start)}` : ""}
                    <span className="block text-[16px] font-bold text-stone">{row.service}, {row.neighborhood}</span>
                  </p>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-display text-[24px] font-extrabold leading-none text-primary">{row.price ? formatBRLShort(Number(row.price)) : ""}</span>
                    <Badge tone={label.tone}>{label.text}</Badge>
                  </span>
                </div>
                <Person role="Cliente" name={row.client} phone={row.client_phone} />
                <Person role="Diarista" name={row.pro} phone={row.pro_phone} />
                <p className="border-t border-mist pt-2 text-[15px] text-stone">
                  {homeText(row.bedrooms, row.bathrooms)}. Pediu em {dateTimeBR(row.created_at)}
                  {row.minutes !== null ? ` e fechou em ${row.minutes < 60 ? `${Math.max(1, row.minutes)} min` : `${Math.round(row.minutes / 60)} h`}` : ""}. {row.called} chamadas, {row.offers.length} {row.offers.length === 1 ? "aceitou" : "aceitaram"}.
                </p>
              </article>
            );
          })}
          {others.length > 0 ? (
            <>
              <h3 className="mt-2 font-display text-[20px] font-extrabold">Buscas que não fecharam</h3>
              <ul className="card-lar divide-y-2 divide-mist px-4">
                {others.map((row) => (
                  <li key={row.id} className="py-3">
                    <p className="flex items-baseline justify-between gap-3 text-[17px] font-extrabold">
                      <span>{row.service}, {row.neighborhood}</span>
                      <span className="shrink-0 text-[15px] text-stone">{row.state === "aberta" ? "Procurando agora" : row.state === "cancelada" ? "Cliente cancelou" : "Tempo acabou"}</span>
                    </p>
                    <p className="text-[15px] text-stone">Para {relativeDay(row.date).toLowerCase()}. Pediu em {dateTimeBR(row.created_at)}. {row.called} chamadas.</p>
                    <p className="text-[16px] font-bold">
                      {row.offers.length > 0 ? `Aceitaram: ${row.offers.map((offer) => `${offer.pro} (${formatBRLShort(Number(offer.price))})`).join(", ")}` : "Ninguém aceitou"}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="text-[15px] text-stone">Nas buscas sem fechar, a cliente ainda não tinha deixado nome nem telefone.</p>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
