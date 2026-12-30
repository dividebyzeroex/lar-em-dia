// Painel, "Meu dia": o que depende de você em cima, as faxinas de hoje e amanhã embaixo.
import { publicOrigin } from "@/lib/host";
import { Check, CircleAlert } from "lucide-react";
import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { whenText } from "@/components/lar/AdminAssign";
import { Talk } from "@/components/lar/AdminTalk";
import { PendingAdmin } from "@/components/lar/AdminPending";
import { adminCall } from "@/lib/admin";
import { addDays, dayInfo, firstName, greeting, hour } from "@/lib/model";
import { cn } from "@/lib/utils";
import { useAdminLive } from "@/lib/adminLive";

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

/** Ainda falta alguma coisa para esta faxina acontecer. */
const needsYou = (job: DayJob) => job.missed || (!job.done && !job.arrived_at && !(job.pro_ok && job.client_ok && job.address_ok));

function JobRow({ job }: { job: DayJob }) {
  const pro = firstName(job.pro_name);
  const client = firstName(job.client_name);
  const attention = needsYou(job);
  return (
    <li className="relative grid grid-cols-[58px_minmax(0,1fr)] gap-x-8 pb-6 last:pb-0">
      <span className="pt-0.5 text-right font-display text-[20px] font-extrabold leading-none">{hour(job.start_time)}</span>
      <span className={cn("absolute left-[66px] top-0.5 size-4 rounded-full border-4", attention ? "border-manga bg-card" : "border-success bg-success")} aria-hidden="true" />
      <div className="flex min-w-0 flex-col gap-2">
        <div>
          <p className="text-[17px] font-extrabold leading-snug">
            {pro} na casa de {client}
          </p>
          <p className="text-[15px] text-stone">
            {job.service}
            {job.neighborhood ? `, ${job.neighborhood}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {job.missed ? (
            <Mark ok={false}>{pro} não foi</Mark>
          ) : job.done ? (
            <Mark ok>Terminou</Mark>
          ) : job.arrived_at ? (
            <Mark ok>Chegou às {clock(job.arrived_at)}</Mark>
          ) : attention ? (
            <>
              {job.pro_ok ? null : <Mark ok={false}>Falta {pro} confirmar</Mark>}
              {job.client_ok ? null : <Mark ok={false}>Falta {client} confirmar</Mark>}
              {job.address_ok ? null : <Mark ok={false}>Falta o endereço</Mark>}
            </>
          ) : (
            <Mark ok>Tudo confirmado</Mark>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {job.pro_phone ? (
            <Talk who="diarista" phone={job.pro_phone} text={`Oi, ${pro}! Aqui é do Lustrei, sobre a faxina na casa de ${client} ${whenText(job.date, job.start_time)}.`}>
              {pro}
            </Talk>
          ) : null}
          <Talk who="cliente" phone={job.client_phone} text={`Oi, ${client}! Aqui é do Lustrei, sobre a sua faxina com ${pro} ${whenText(job.date, job.start_time)}.`}>
            {client}
          </Talk>
        </div>
      </div>
    </li>
  );
}

function NowLine({ time, last = false }: { time: string; last?: boolean }) {
  return (
    <li className={cn("relative grid grid-cols-[58px_minmax(0,1fr)] items-center gap-x-8", !last && "mb-6")}>
      <span className="text-right text-[14px] font-extrabold text-primary">{time}</span>
      <span className="flex items-center gap-2 text-[14px] font-extrabold text-primary">
        Agora <span className="h-0.5 flex-1 rounded-full bg-primary" aria-hidden="true" />
      </span>
    </li>
  );
}

function Jobs({ title, jobs, empty, now }: { title: string; jobs: DayJob[]; empty: string; now?: string }) {
  const sorted = [...jobs].sort((a, b) => a.start_time.localeCompare(b.start_time));
  // A linha do "agora" entra antes da próxima faxina; se todas já começaram, fica no fim.
  const next = now ? sorted.findIndex((job) => job.start_time.slice(0, 5) > now) : -1;
  const missing = sorted.filter(needsYou).length;
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">{title}</h2>
        {sorted.length ? (
          <p className="text-[15px] font-bold text-stone">
            {sorted.length === 1 ? "1 faxina" : `${sorted.length} faxinas`}
            {missing ? `, ${missing} com algo faltando` : ""}
          </p>
        ) : null}
      </div>
      {sorted.length ? (
        <ol className="card-lar relative p-4 before:absolute before:bottom-6 before:left-[89px] before:top-6 before:w-0.5 before:bg-mist sm:p-5 sm:before:left-[93px]">
          {sorted.map((job, index) => (
            <Fragment key={job.id}>
              {now && index === next ? <NowLine time={now} /> : null}
              <JobRow job={job} />
            </Fragment>
          ))}
          {now && next === -1 ? <NowLine time={now} last /> : null}
        </ol>
      ) : (
        <p className="card-lar p-4 text-[17px] font-bold text-stone">{empty}</p>
      )}
    </section>
  );
}

function LostRow({ item }: { item: Lost }) {
  const client = firstName(item.client_name);
  const text = `Oi, ${client}! Aqui é do Lustrei. O prazo do seu pedido de faxina ${whenText(item.date, item.start_time)} acabou. Você ainda precisa de diarista? Se quiser, é só pedir de novo: ${publicOrigin()}/pedir`;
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
      <Talk who="cliente" phone={item.client_phone} text={text}>
        Falar com {client}
      </Talk>
    </li>
  );
}

export function DayAdmin({ action, onCount }: { action?: ReactNode; onCount?: (total: number) => void }) {
  const [day, setDay] = useState<Day | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Nulo: ainda carregando. */
  const [waiting, setWaiting] = useState<number | null>(null);
  const count = useCallback(
    (total: number) => {
      setWaiting(total);
      onCount?.(total);
    },
    [onCount],
  );

  const load = useCallback(async () => {
    const result = await adminCall<Day>("admin_day");
    setError(result.error);
    if (result.data) setDay(result.data);
  }, []);

  // Fica aberto o dia todo: atualiza sozinho junto com o resto do painel.
  useEffect(() => {
    void load();
  }, [load]);
  useAdminLive(load);

  const tomorrow = day ? addDays(day.today, 1) : "";
  const now = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return (
    <>
      <section aria-label="Como está o dia" className={cn("rounded-[26px] p-5 sm:p-7", waiting === 0 ? "bg-brand text-white" : "bg-sol text-night")}>
        <p className="text-[17px] font-medium">
          {greeting()}
          {day ? `. ${dayInfo(day.today).long}` : ""}
        </p>
        <p className="mt-1 font-display text-[clamp(38px,10.5vw,64px)] font-bold leading-[0.98] tracking-[-0.04em]" role="status">
          {waiting === null ? "Vendo o que está parado" : waiting === 0 ? "Tudo andando sozinho" : waiting === 1 ? "1 coisa espera você" : `${waiting} coisas esperam você`}
        </p>
        {day ? (
          <dl className="mt-5 grid grid-cols-3 gap-3 border-t-2 border-current/25 pt-3">
            {[
              ["faxinas hoje", day.jobs.filter((job) => job.date === day.today).length],
              ["amanhã", day.jobs.filter((job) => job.date === tomorrow).length],
              ["pedidos andando", day.waiting],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse justify-end">
                <dt className="text-[16px] leading-tight">{label}</dt>
                <dd className="font-display text-[34px] font-bold leading-none tracking-[-0.03em] tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </section>
      {action ? <div className="flex flex-col sm:[&>button]:self-start">{action}</div> : null}
      <div className="grid gap-8 xl:grid-cols-2 xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <PendingAdmin onChanged={load} onCount={count} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {error ? (
            <p role="alert" className="text-[17px] font-bold text-error-deep">
              Não conseguimos carregar as faxinas do dia. {error}
            </p>
          ) : null}
          {day ? (
            <>
              <Jobs title="Hoje" jobs={day.jobs.filter((job) => job.date === day.today)} empty="Nenhuma faxina hoje." now={now} />
              <Jobs title="Amanhã" jobs={day.jobs.filter((job) => job.date === tomorrow)} empty="Nenhuma faxina amanhã." />
              {day.next.date && day.next.count > 0 ? (
                <p className="text-[16px] font-bold text-stone">
                  Depois: {day.next.count === 1 ? "1 faxina marcada" : `${day.next.count} faxinas marcadas`}. A próxima é {dayInfo(day.next.date).long.toLowerCase()}.
                </p>
              ) : null}
              {day.lost.length ? (
                <section aria-label="Fecharam sem diarista" className="flex flex-col gap-3">
                  <h2 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em]">Fecharam sem diarista ({day.lost.length})</h2>
                  <ul className="flex flex-col gap-3">
                    {day.lost.map((item) => (
                      <LostRow key={item.id} item={item} />
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
