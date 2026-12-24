// Diarista: convite para ser fixa de uma cliente, e a lista das clientes fixas.
import { Link } from "@tanstack/react-router";
import { CalendarHeart } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { answerFixed, endFixedPro, everyText, everyTextStart, getFixedPro, type FixedInvite } from "@/lib/fixed";
import { dayInfo, formatBRLShort, hour } from "@/lib/model";
import { useStore } from "@/lib/store";

function useFixed(status: FixedInvite["status"]) {
  const [items, setItems] = useState<FixedInvite[]>([]);
  const reload = useCallback(async () => setItems((await getFixedPro()).filter((item) => item.status === status)), [status]);
  useEffect(() => {
    void reload();
    const onVisible = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [reload]);
  return { items, reload };
}

export function FixedInvites() {
  const { items, reload } = useFixed("convite");
  const { refresh } = useStore();
  const [busy, setBusy] = useState("");

  const answer = async (item: FixedInvite, accept: boolean) => {
    if (!accept && !window.confirm(`Dizer para ${item.client} que você não pode ser a diarista fixa agora?`)) return;
    setBusy(item.id);
    const result = await answerFixed(item.id, accept);
    setBusy("");
    if (!result.ok) {
      toast.error(result.error);
      return void reload();
    }
    if (accept) toast.success(`${item.client} agora é cliente fixa!`, { description: result.dates === 1 ? "1 faxina entrou na sua agenda." : `${result.dates} faxinas entraram na sua agenda.` });
    else toast.success(`Avisamos ${item.client}.`);
    await Promise.all([reload(), refresh()]);
  };

  return items.map((item) => (
    <section key={item.id} className="flex flex-col gap-3 rounded-3xl border-2 border-primary bg-card p-5 shadow-float" aria-labelledby={`convite-${item.id}`}>
      <h2 id={`convite-${item.id}`} className="flex items-center gap-2 font-display text-[24px] font-extrabold leading-tight">
        <CalendarHeart className="size-8 shrink-0 text-primary" aria-hidden="true" />
        {item.client} quer você {everyText(item.every)}
      </h2>
      <p className="text-[17px]">
        {item.service}{item.neighborhood ? ` em ${item.neighborhood}` : ""}, das {hour(item.start)} às {hour(item.end)}, a partir de {dayInfo(item.date).long.toLowerCase()}.
      </p>
      <p className="font-display text-[30px] font-extrabold leading-none text-primary">
        {formatBRLShort(item.value)} <span className="font-sans text-[16px] font-bold text-stone">por faxina, no seu Pix</span>
      </p>
      {item.busy.length > 0 ? (
        <p className="rounded-2xl bg-sol-tint p-3 text-[16px] font-bold">
          Você já está ocupada em {item.busy.map((day) => dayInfo(day).short).join(" e ")}. {item.busy.length === 1 ? "Esse dia fica" : "Esses dias ficam"} de fora, e {item.client} é avisada.
        </p>
      ) : null}
      <Button variant="success" sending={busy === item.id} onClick={() => void answer(item, true)}>
        Aceito, pode marcar
      </Button>
      <Button variant="secondary" disabled={busy !== ""} onClick={() => void answer(item, false)}>
        Agora não posso
      </Button>
      <p className="text-[15px] font-bold text-stone">Os dias entram sozinhos na sua agenda. Se um dia não puder ir, avise naquela faxina. Você pode parar quando quiser.</p>
    </section>
  ));
}

export function FixedClients() {
  const { items, reload } = useFixed("ativa");
  const { refresh } = useStore();

  const end = async (item: FixedInvite) => {
    if (!window.confirm(`Parar as faxinas fixas com ${item.client}? As faxinas dos próximos 7 dias continuam na sua agenda. As outras saem, e ${item.client} é avisada.`)) return;
    const result = await endFixedPro(item.id);
    if (!result.ok) return void toast.error(result.error);
    toast.success(`Avisamos ${item.client}.`);
    await Promise.all([reload(), refresh()]);
  };

  if (items.length === 0) return null;
  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="fixas-titulo">
      <h2 id="fixas-titulo" className="flex items-center gap-2 font-display text-[24px] font-extrabold">
        <CalendarHeart className="size-7 shrink-0 text-primary" aria-hidden="true" /> Clientes fixas
      </h2>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-2xl bg-foam p-3">
            <p className="text-[18px] font-extrabold">
              {item.client} <span className="text-[16px] text-stone">· {item.neighborhood}</span>
            </p>
            <p className="text-[16px] font-bold text-stone">
              {everyTextStart(item.every)}, às {hour(item.start)}, {formatBRLShort(item.value)}
            </p>
            <div className="flex flex-wrap items-center gap-x-5">
              {item.next ? (
                <Link to="/diarista/agenda" search={{ dia: item.next }} className="flex min-h-11 items-center text-[16px] font-extrabold text-primary underline underline-offset-4">
                  Próxima: {dayInfo(item.next).short}
                </Link>
              ) : null}
              <button type="button" onClick={() => void end(item)} className="min-h-11 text-[16px] font-extrabold text-stone underline underline-offset-4">
                Parar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
