// Dia livre: a diarista avisa num toque; a cliente escolhe se quer receber.
import { BellRing, Check, MessageCircle, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/lar/ui";
import { freeDayLink, getFreeDays, getFreeWatch, setFreeWatch, tellFreeDay } from "@/lib/freeDay";
import { addDays, dayInfo, openExternal, todayKey, weekdayOf, whatsappLink } from "@/lib/model";
import { useStore } from "@/lib/store";

const active = new Set(["esperando", "confirmada"]);

/** Sem `date`: o primeiro dia livre dos próximos três, dando preferência ao que uma cliente desmarcou. */
export function FreeDayCard({ date }: { date?: string }) {
  const { data, mode, plan } = useStore();
  const [told, setTold] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const live = mode === "live";
  useEffect(() => {
    if (live) void getFreeDays().then(setTold);
  }, [live]);

  const profile = data.profile;
  if (!live || !told || !profile?.slug || !plan.active) return null;
  const today = todayKey();
  const free = (day: string) =>
    day > today && day <= addDays(today, 7) && profile.workDays.includes(weekdayOf(day)) && !data.blockedDays.includes(day) && !data.jobs.some((job) => job.date === day && active.has(job.status));
  const lost = (day: string) => data.jobs.some((job) => job.date === day && job.status === "cancelada");
  const near = [1, 2, 3].map((add) => addDays(today, add)).filter(free);
  const day = date ? (free(date) ? date : undefined) : (near.find(lost) ?? near[0]);
  if (!day) return null;

  const info = dayInfo(day);
  const tomorrow = day === addDays(today, 1);
  const when = tomorrow ? "amanhã" : `${info.long.split(",")[0]!.toLowerCase()}, dia ${info.day}`;
  const count = told[day];
  const text = `Oi! Estou livre ${when}${tomorrow ? ` (${info.long.toLowerCase()})` : ""}. Quer marcar uma faxina? É só pedir por aqui: ${freeDayLink(profile.slug, day)}`;

  const tell = async () => {
    setBusy(true);
    const result = await tellFreeDay(day);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    setTold({ ...told, [day]: result.told });
  };

  return (
    <section className="card-lar flex flex-col gap-3 p-5" aria-labelledby="dia-livre">
      <h2 id="dia-livre" className="flex items-start gap-2 text-[20px] font-extrabold">
        <Sun className="mt-0.5 size-6 shrink-0 text-manga-dark" aria-hidden="true" />
        {lost(day) ? `Desmarcaram. Você ficou livre ${when}` : `Você está livre ${when}`}
      </h2>
      {count === undefined ? (
        <>
          <p className="text-[17px] text-stone">Avisamos as clientes da sua região que pediram para saber.</p>
          <Button sending={busy} icon={<BellRing className="size-5" aria-hidden="true" />} onClick={() => void tell()}>
            Avisar que estou livre
          </Button>
        </>
      ) : (
        <>
          <p className="flex items-start gap-2 rounded-2xl bg-success-bg p-4 text-[17px] font-bold text-success-deep" role="status">
            <Check className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            {count > 0
              ? `Pronto! Avisamos ${count === 1 ? "1 cliente" : `${count} clientes`}. Se alguém pedir, você recebe o aviso.`
              : "Ainda não tem cliente esperando aviso na sua região. Mande você para as suas clientes:"}
          </p>
          <Button variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(null, text))}>
            Mandar no WhatsApp
          </Button>
        </>
      )}
    </section>
  );
}

/** Para a cliente, na tela do pedido (requestId) ou na conta. Só aparece quando dá para ligar. */
export function FreeWatchCard({ requestId, neighborhood }: { requestId?: string; neighborhood: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void getFreeWatch(requestId).then(setOn);
  }, [requestId]);
  if (on === null) return null;

  const change = async () => {
    setBusy(true);
    const result = await setFreeWatch(!on, requestId);
    setBusy(false);
    if (!result.ok) return void toast.error(result.error);
    setOn(!on);
    toast.success(on ? "Avisos desligados." : "Avisos ligados.");
  };

  return (
    <section className="flex flex-col gap-3 rounded-3xl border-2 border-mist bg-card p-4" aria-labelledby="aviso-livre">
      <div className="flex items-start gap-3">
        <Sun className="mt-0.5 size-6 shrink-0 text-manga-dark" aria-hidden="true" />
        <div>
          <h2 id="aviso-livre" className="text-[17px] font-extrabold">{on ? "Avisos de dia livre ligados" : "Quer saber quando uma diarista tiver um dia livre?"}</h2>
          <p className="text-[15px] font-bold text-stone">
            {on
              ? `Mandamos um e-mail quando uma diarista tiver um dia livre${neighborhood ? ` em ${neighborhood}` : ""}. No máximo um a cada três dias.`
              : `Avisamos por e-mail quando alguém tiver um dia livre${neighborhood ? ` em ${neighborhood}` : " perto de você"}. Você desliga quando quiser.`}
          </p>
        </div>
      </div>
      <Button client variant="secondary" sending={busy} onClick={() => void change()}>
        {on ? "Desligar avisos" : "Quero receber"}
      </Button>
    </section>
  );
}
