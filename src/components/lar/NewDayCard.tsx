// A diarista desistiu: a cliente escolhe outro dia e o mesmo pedido vai para as outras diaristas.
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { chooseNewDay } from "@/lib/market";
import { addDays, dayInfo, hour, maskPhone, START_TIMES, todayKey } from "@/lib/model";
import { cn } from "@/lib/utils";

export function NewDayCard({ requestId, start, phone, answers = 0, onSaved, onKeep, keepLabel = "Manter o dia atual" }: { requestId: string; start: string; phone: string; answers?: number; onSaved: () => void; onKeep?: () => void; keepLabel?: string }) {
  const [date, setDate] = useState("");
  const [time, setTime] = useState(start);
  const [saving, setSaving] = useState(false);
  const days = Array.from({ length: 8 }, (_, index) => addDays(todayKey(), index + 1));
  const times = START_TIMES.includes(start) ? START_TIMES : [...START_TIMES, start].sort();

  const save = async () => {
    setSaving(true);
    const result = await chooseNewDay(requestId, date, time);
    setSaving(false);
    if (!result.ok) return void toast.error(result.error);
    toast.success("Pronto! As outras diaristas já podem responder.");
    onSaved();
  };

  const chip = (active: boolean) => cn("rounded-2xl border-2 font-extrabold transition active:scale-[0.95]", active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card");

  return (
    <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="outro-dia">
      <h2 id="outro-dia" className="font-display text-[24px] font-extrabold">Escolha outro dia</h2>
      <p className="text-[16px]">Seu pedido vai igual para as outras diaristas. Não precisa preencher de novo.{answers > 0 ? " As respostas do dia atual deixam de valer." : ""}</p>
      <div className="grid grid-cols-4 gap-2">
        {days.map((key) => {
          const info = dayInfo(key);
          return (
            <button key={key} type="button" aria-pressed={key === date} aria-label={info.long} onClick={() => setDate(key)} className={cn(chip(key === date), "flex min-h-[68px] flex-col items-center justify-center")}>
              <span className="text-[14px]">{info.weekdayShort}</span>
              <span className="font-display text-[24px] leading-none">{info.day}</span>
              <span className="text-[12px] text-stone">{info.monthShort}</span>
            </button>
          );
        })}
      </div>
      {date ? (
        <div className="bubble-in flex flex-col gap-3">
          <h3 className="text-[17px] font-extrabold">Que horas a diarista chega?</h3>
          <div className="grid grid-cols-3 gap-2">
            {times.map((item) => (
              <button key={item} type="button" aria-pressed={item === time} onClick={() => setTime(item)} className={cn(chip(item === time), "min-h-12 text-[18px]")}>
                {hour(item)}
              </button>
            ))}
          </div>
          <p className="rounded-2xl bg-foam p-3 text-[16px]">
            A diarista fala com você neste WhatsApp: <b className="whitespace-nowrap">{maskPhone(phone)}</b>. Se estiver errado, corrija em "Seu contato", nesta tela.
          </p>
          <Button client variant="success" sending={saving} onClick={() => void save()}>
            Pedir para {dayInfo(date).short}, {hour(time)}
          </Button>
        </div>
      ) : null}
      {onKeep ? (
        <button type="button" onClick={onKeep} className="min-h-11 self-center text-[16px] font-extrabold text-primary underline underline-offset-4">
          {keepLabel}
        </button>
      ) : null}
    </section>
  );
}
