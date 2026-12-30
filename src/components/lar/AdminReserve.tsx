// Painel: reservas pagas da express. Quem procurar, quanto tempo falta, e as devoluções.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Talk, TalkLegend } from "@/components/lar/AdminTalk";
import { adminCall } from "@/lib/admin";
import { useAdminEvery, useAdminLive } from "@/lib/adminLive";
import { homeText } from "@/lib/express";
import { firstName, hour, maskPhone, relativeDay } from "@/lib/model";
import { formatMoney } from "@/lib/rules";
import { cn } from "@/lib/utils";

interface Pro {
  id: string;
  name: string;
  phone: string;
  /** Atende o bairro da cliente. */
  near: boolean;
  refused: boolean;
  push: boolean;
}
interface Reservation {
  id: string;
  status: "paga" | "confirmada" | "devolver" | "devolvida";
  reason: string | null;
  price: number;
  gets: number;
  date: string;
  arrive: string;
  neighborhood: string;
  bedrooms: number;
  bathrooms: number;
  paid_at: string;
  deadline: string;
  search_id: string | null;
  client: string;
  client_phone: string;
  pro: string | null;
  error: string | null;
  payment_intent: string | null;
  /** A equipe vai devolver por fora. */
  by_hand: boolean;
  pros: Pro[];
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const FEW = 8;

const askPro = (row: Reservation, pro: Pro) =>
  `Oi, ${firstName(pro.name)}! Aqui é do Lustrei. Tenho uma faxina já paga: ${relativeDay(row.date).toLowerCase()}, às ${hour(row.arrive)}, em ${row.neighborhood}, casa de ${homeText(row.bedrooms, row.bathrooms)}. Você recebe ${formatMoney(Number(row.gets))}. ${pro.near ? `Se puder ir, aceite aqui: https://lustrei.com.br/diarista/express/${row.search_id}` : "Você pode ir?"}`;

function Searching({ row, onDone }: { row: Reservation; onDone: () => void }) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const left = Math.max(0, Math.round((Date.parse(row.deadline) - Date.now()) / 60_000));
  const run = async (key: string, name: string, args: Record<string, unknown>, question: string, message: string) => {
    if (!window.confirm(question)) return;
    setBusy(key);
    const result = await adminCall<boolean>(name, args);
    setBusy("");
    if (result.error) toast.error(result.error);
    else toast.success(message);
    onDone();
  };
  const pros = all ? row.pros : row.pros.slice(0, FEW);
  return (
    <article className="card-lar flex flex-col gap-3 border-2 border-manga p-4" aria-label={`Reserva em ${row.neighborhood} sem diarista`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[18px] font-extrabold leading-tight">
          {relativeDay(row.date)}, {hour(row.arrive)}
          <span className="block text-[16px] font-bold text-stone">{row.neighborhood}, {homeText(row.bedrooms, row.bathrooms)}</span>
        </p>
        <span className={cn("shrink-0 rounded-full px-3 py-1 text-[15px] font-extrabold", left <= 30 ? "bg-error-bg text-error-deep" : "bg-sol-tint")}>{left} min</span>
      </div>
      <p className="text-[16px] font-bold">
        {row.client} pagou {formatMoney(Number(row.price))}. A diarista recebe {formatMoney(Number(row.gets))}. Sem ninguém até {clock(row.deadline)}, a reserva acaba e o dinheiro precisa voltar.
      </p>
      {row.client_phone ? (
        <Talk who="cliente" phone={row.client_phone} text={`Oi, ${firstName(row.client)}! Aqui é do Lustrei. Recebemos o seu Pix e já estamos confirmando a diarista da sua faxina de ${relativeDay(row.date).toLowerCase()}.`}>
          Conversar com {firstName(row.client)}
        </Talk>
      ) : null}
      <h4 className="mt-1 text-[17px] font-extrabold">Quem está livre nesse dia</h4>
      {row.pros.length === 0 ? <p className="text-[16px] text-stone">Nenhuma diarista com o dia livre e chave Pix.</p> : null}
      <ul className="divide-y-2 divide-mist">
        {pros.map((pro) => (
          <li key={pro.id} className="flex flex-col gap-2 py-3">
            <p className="text-[17px] font-extrabold leading-tight">
              {pro.name}
              <span className="block text-[15px] font-bold text-stone">
                {maskPhone(pro.phone)}. {pro.refused ? "Disse que não pode" : pro.near ? "Atende o bairro, já foi chamada" : "Atende outros bairros"}
              </span>
            </p>
            <div className="flex gap-2">
              <Talk who="diarista" phone={pro.phone} text={askPro(row, pro)}>Chamar</Talk>
              <button
                type="button"
                disabled={busy !== ""}
                className="min-h-12 flex-auto rounded-[16px] border-2 border-mist px-4 text-[17px] font-bold disabled:opacity-60"
                onClick={() => void run(pro.id, "admin_reserve_assign", { p_id: row.id, p_pro: pro.id }, `${pro.name} já disse que vai ${relativeDay(row.date).toLowerCase()}, às ${hour(row.arrive)}? A cliente é avisada na hora.`, "Faxina confirmada")}
              >
                {busy === pro.id ? "Marcando…" : "Ela vai"}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {row.pros.length > FEW ? (
        <button type="button" className="min-h-12 text-[16px] font-extrabold text-primary underline" onClick={() => setAll((value) => !value)}>
          {all ? "Mostrar menos" : `Ver todas as ${row.pros.length}`}
        </button>
      ) : null}
      <button type="button" disabled={busy !== ""} className="min-h-12 text-[16px] font-extrabold text-error-deep underline" onClick={() => void run("devolver", "admin_reserve_refund", { p_id: row.id }, `Parar de procurar? ${row.client} é avisada de que recebe ${formatMoney(Number(row.price))} de volta em até 3 dias úteis.`, "Reserva encerrada. A devolução aparece logo abaixo")}>
        Parar de procurar e devolver
      </button>
    </article>
  );
}

const DONE: Record<Reservation["status"], string> = { paga: "", confirmada: "Confirmada", devolver: "Falta devolver", devolvida: "Devolvida" };
const WHY: Record<string, string> = { prazo: "ninguém pôde ir", cliente: "a cliente cancelou", equipe: "a equipe devolveu", erro: "falha ao abrir a busca" };

export function ReservesAdmin() {
  const [rows, setRows] = useState<Reservation[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const result = await adminCall<Reservation[]>("admin_reservations");
    setError(result.error ?? "");
    if (result.data) setRows(result.data);
  }, []);
  useEffect(() => void load(), [load]);
  useAdminLive(load);
  const open = (rows ?? []).filter((row) => row.status === "paga");
  const rest = (rows ?? []).filter((row) => row.status !== "paga");
  useAdminEvery(load, open.length > 0 ? 20_000 : 0);
  if (error) return <p role="alert" className="text-[16px] font-bold text-error-deep">{error}</p>;
  if (!rows?.length) return null;

  const byHand = async (row: Reservation, done: boolean) => {
    const value = formatMoney(Number(row.price));
    if (!window.confirm(done ? `Você já fez o Pix de ${value} para ${row.client}? Ela recebe um e-mail avisando.` : `Devolver ${value} por um Pix seu? O sistema para de tentar pelo Stripe, para não devolver duas vezes. O dinheiro dela cai no seu banco depois.`)) return;
    const result = await adminCall<boolean>("admin_reserve_by_hand", { p_id: row.id, p_done: done });
    if (result.error || !result.data) toast.error(result.error ?? "Esta devolução já saiu pelo Stripe. Não faça o Pix.");
    else toast.success(done ? "Marcada como devolvida" : "Agora peça a chave Pix e faça a devolução");
    void load();
  };
  return (
    <section className="flex flex-col gap-4" aria-labelledby="reservas">
      <h2 id="reservas" className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">{open.length > 0 ? "Reserva paga, falta a diarista" : "Reservas dos últimos 7 dias"}</h2>
      {open.length > 0 ? <TalkLegend /> : null}
      {open.map((row) => <Searching key={row.id} row={row} onDone={() => void load()} />)}
      {rest.length > 0 ? (
        <ul className="card-lar divide-y-2 divide-mist px-4">
          {rest.map((row) => (
            <li key={row.id} className="flex flex-col gap-1 py-3">
              <p className="flex items-baseline justify-between gap-3 text-[17px] font-extrabold">
                <span>{relativeDay(row.date)}, {row.neighborhood}</span>
                <span className="shrink-0 text-[15px] text-stone">{DONE[row.status]}</span>
              </p>
              <p className="text-[16px] font-semibold text-stone">
                {row.client || "Cliente"}, {formatMoney(Number(row.price))}. {row.pro ? `Vai ${firstName(row.pro)}` : row.reason ? `Motivo: ${WHY[row.reason] ?? row.reason}` : ""}.
              </p>
              {row.status === "devolver" ? (
                <div className="flex flex-col gap-2 rounded-2xl bg-error-bg p-3">
                  <p className="text-[16px] font-bold">
                    {row.by_hand
                      ? `Faça um Pix de ${formatMoney(Number(row.price))} para ${firstName(row.client)} e marque aqui. O sistema não vai mais devolver sozinho.`
                      : `Prometemos devolver em até 3 dias úteis. O Stripe só devolve com saldo liberado, e tentamos de hora em hora. Para resolver já, faça você o Pix.`}
                  </p>
                  {row.by_hand ? (
                    <>
                      <Talk who="cliente" phone={row.client_phone} text={`Oi, ${firstName(row.client)}! Aqui é do Lustrei. Vou devolver os ${formatMoney(Number(row.price))} da sua reserva por Pix. Qual é a sua chave?`}>Pedir a chave Pix</Talk>
                      <button type="button" className="min-h-12 rounded-[16px] border-2 border-foreground/30 px-4 text-[16px] font-extrabold" onClick={() => void byHand(row, true)}>Já fiz o Pix</button>
                    </>
                  ) : (
                    <button type="button" className="min-h-12 rounded-[16px] border-2 border-foreground/30 px-4 text-[16px] font-extrabold" onClick={() => void byHand(row, false)}>Vou devolver por Pix</button>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Ajustes: liga, desliga e muda o preço fechado. */
export function ReserveSettings() {
  const [on, setOn] = useState<boolean | null>(null);
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const result = await adminCall<{ on: boolean; price: number }>("admin_reserve_get");
    if (!result.data) return void toast.error(result.error ?? "Não carregou.");
    setOn(result.data.on);
    setPrice(String(result.data.price));
  }, []);
  useEffect(() => void load(), [load]);
  const save = async (next: boolean) => {
    const value = Number(price);
    if (!Number.isInteger(value)) return void toast.error("Escreva o preço sem centavos.");
    setBusy(true);
    const result = await adminCall<boolean>("admin_reserve_set", { p_on: next, p_price: value });
    setBusy(false);
    if (result.error) toast.error(result.error);
    else toast.success("Salvo. Vale para as próximas reservas.");
    void load();
  };
  if (on === null) return null;
  return (
    <div className="card-lar flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[18px] font-extrabold">Preço fechado: {on ? "ligado" : "desligado"}</p>
        <button type="button" disabled={busy} onClick={() => void save(!on)} className={cn("min-h-12 rounded-full px-5 text-[16px] font-extrabold disabled:opacity-50", on ? "bg-mist text-brand-deep" : "bg-primary text-primary-foreground")}>
          {on ? "Desligar" : "Ligar"}
        </button>
      </div>
      <p className="text-[16px] text-stone">A cliente paga no Pix antes de ter diarista, e você tem 2 horas para confirmar uma. Vale para faxina padrão, até 2 quartos e 1 banheiro, das 8h às 18h, para dias em que o Pix já terá caído no seu banco. No máximo 3 reservas esperando ao mesmo tempo.</p>
      <label className="flex flex-col gap-1 text-[16px] font-bold">
        Preço para a cliente (R$)
        <input className="min-h-12 rounded-2xl border-2 border-mist bg-card px-4 text-[18px]" inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value.replace(/\D/g, "").slice(0, 4))} />
      </label>
      <button type="button" disabled={busy} onClick={() => void save(on)} className="min-h-12 rounded-[16px] border-2 border-mist px-4 text-[16px] font-extrabold disabled:opacity-60">Salvar o preço</button>
    </div>
  );
}
