// Painel, "Meu dia": o que depende de você em cima, as faxinas de hoje e amanhã embaixo.
import { Check, CircleAlert, MessageCircle, Sun } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { whenText } from "@/components/lar/AdminAssign";
import { PendingAdmin } from "@/components/lar/AdminPending";
import { adminCall } from "@/lib/admin";
import { addDays, dayInfo, firstName, greeting, hour, whatsappLink } from "@/lib/model";
import { cn } from "@/lib/utils";

interface DayJob {
  id: string;
  date: string;
  start_time: string;
  end_time: string;
  service: string;
  neighborhood: string;
  client_name: string;
  client_phone: string;
  client_path: string;
  pro_name: string;
  pro_phone: string;
  pro_ok: boolean;
  client_ok: boolean;
  address_ok: boolean;
  arrived_at: string | null;
  done: boolean | null;
  missed: boolean;
}

interface Lost {
  id: string;
  client_name: string;
  client_phone: string;
  client_path: string;
  date: string;
  start_time: string;
  neighborhood: string;
  service: string;
  answers: number;
}

interface Day {
  today: string;
  jobs: DayJob[];
  next: { date: string | null; count: number };
  /** Pedidos abertos que ainda andam sozinhos. */
  waiting: number;
  lost: Lost[];
}

const clock = (value: string) => new Date(value).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

function Mark({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  const Icon = ok ? Check : CircleAlert;
  return (
    <span className={cn("flex items-center gap-1 rounded-full px-3 py-1 text-[14px] font-extrabold", ok ? "bg-success-bg text-success-deep" : "bg-warning-bg text-foreground")}>
      <Icon className="size-4 shrink-0" aria-hidden="true" /> {children}
    </span>
  );
}

function Chat({ phone, text, children }: { phone: string; text: string; children: React.ReactNode }) {
  return (
    <a
      href={whatsappLink(phone, text)}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-12 min-w-0 flex-auto items-center justify-center gap-2 rounded-full border-2 border-mist bg-card px-3 text-center text-[16px] font-extrabold text-success-deep"
    >
      <MessageCircle className="size-5 shrink-0" aria-hidden="true" /> <span className="min-w-0 break-words">{children}</span>
    </a>
  );
}

function JobRow({ job }: { job: DayJob }) {
  const pro = firstName(job.pro_name);
  const client = firstName(job.client_name);
  return (
    <li className="card-lar flex flex-col gap-3 p-4">
      <div>
        <p className="text-[18px] font-extrabold leading-snug">
          {hour(job.start_time)} · {pro} na casa de {client}
        </p>
        <p className="text-[15px] font-bold text-stone">
          {job.service}
          {job.neighborhood ? ` · ${job.neighborhood}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {job.missed ? (
          <Mark ok={false}>{pro} não foi</Mark>
        ) : job.done ? (
          <Mark ok>Terminou</Mark>
        ) : job.arrived_at ? (
          <Mark ok>Chegou às {clock(job.arrived_at)}</Mark>
        ) : (
          <>
            <Mark ok={job.pro_ok}>{job.pro_ok ? `${pro} confirmou` : `Falta ${pro} confirmar`}</Mark>
            <Mark ok={job.client_ok}>{job.client_ok ? `${client} confirmou` : `Falta ${client} confirmar`}</Mark>
            {job.address_ok ? null : <Mark ok={false}>Falta o endereço</Mark>}
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {job.pro_phone ? (
          <Chat phone={job.pro_phone} text={`Oi, ${pro}! Aqui é do Lustrei, sobre a faxina na casa de ${client} ${whenText(job.date, job.start_time)}.`}>
            {pro}
          </Chat>
        ) : null}
        <Chat phone={job.client_phone} text={`Oi, ${client}! Aqui é do Lustrei, sobre a sua faxina com ${pro} ${whenText(job.date, job.start_time)}.`}>
          {client}
        </Chat>
      </div>
    </li>
  );
}

function Jobs({ title, jobs, empty }: { title: string; jobs: DayJob[]; empty: string }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="font-display text-[24px] font-extrabold">
        {title}
        {jobs.length ? ` (${jobs.length})` : ""}
      </h2>
      {jobs.length ? (
        <ul className="flex flex-col gap-3">
          {jobs.map((job) => (
            <JobRow key={job.id} job={job} />
          ))}
        </ul>
      ) : (
        <p className="card-lar p-4 text-[17px] font-bold text-stone">{empty}</p>
      )}
    </section>
  );
}

function LostRow({ item }: { item: Lost }) {
  const client = firstName(item.client_name);
  const text = `Oi, ${client}! Aqui é do Lustrei. O prazo do seu pedido de faxina ${whenText(item.date, item.start_time)} acabou. Você ainda precisa de diarista? Se quiser, é só pedir de novo: ${window.location.origin}/pedir`;
  return (
    <li className="card-lar flex flex-col gap-3 p-4">
      <div>
        <p className="text-[18px] font-extrabold leading-snug">
          {client}, {dayInfo(item.date).long.toLowerCase()}, {hour(item.start_time)}
        </p>
        <p className="text-[15px] font-bold text-stone">
          {item.answers === 0 ? "Nenhuma diarista respondeu" : "Não escolheu a tempo"}
          {item.neighborhood ? ` · ${item.neighborhood}` : ""}
        </p>
      </div>
      <Chat phone={item.client_phone} text={text}>
        Falar com {client}
      </Chat>
    </li>
  );
}

export function DayAdmin() {
  const [day, setDay] = useState<Day | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await adminCall<Day>("admin_day");
    setError(result.error);
    if (result.data) setDay(result.data);
  }, []);

  // Fica aberto o dia todo: atualiza junto com as pendências.
  useEffect(() => {
    void load();
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = window.setInterval(refresh, 120_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const tomorrow = day ? addDays(day.today, 1) : "";
  return (
    <>
      <p className="flex items-center gap-2 text-[18px] font-bold text-stone">
        <Sun className="size-6 shrink-0 text-warning" aria-hidden="true" />
        <span>
          {greeting()}!{day ? ` ${dayInfo(day.today).long}.` : ""}
        </span>
      </p>
      <PendingAdmin onChanged={load} />
      {day?.waiting ? (
        <p className="rounded-2xl bg-brand-pale p-4 text-[16px] font-bold">
          {day.waiting === 1 ? "1 pedido está andando sozinho." : `${day.waiting} pedidos estão andando sozinhos.`} Se parar, aparece aqui em cima.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-[17px] font-bold text-error-deep">
          Não conseguimos carregar as faxinas do dia. {error}
        </p>
      ) : null}
      {day ? (
        <>
          <Jobs title="Hoje" jobs={day.jobs.filter((job) => job.date === day.today)} empty="Nenhuma faxina hoje." />
          <Jobs title="Amanhã" jobs={day.jobs.filter((job) => job.date === tomorrow)} empty="Nenhuma faxina amanhã." />
          {day.next.date && day.next.count > 0 ? (
            <p className="text-[16px] font-bold text-stone">
              Depois: {day.next.count === 1 ? "1 faxina marcada" : `${day.next.count} faxinas marcadas`}. A próxima é {dayInfo(day.next.date).long.toLowerCase()}.
            </p>
          ) : null}
          {day.lost.length ? (
            <section aria-label="Fecharam sem diarista" className="flex flex-col gap-3">
              <h2 className="font-display text-[24px] font-extrabold">Fecharam sem diarista ({day.lost.length})</h2>
              <ul className="flex flex-col gap-3">
                {day.lost.map((item) => (
                  <LostRow key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </>
  );
}
