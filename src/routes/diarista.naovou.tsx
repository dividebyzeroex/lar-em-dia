import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, HeartHandshake, UserPlus } from "lucide-react";
import { useState } from "react";
import { NoContact } from "@/components/lar/NoContact";
import { Avatar, Badge, Button } from "@/components/lar/ui";
import { firstName, homeOf, hour, initialOf, openExternal, relativeDay, whatsappLink } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/naovou")({
  validateSearch: (search: Record<string, unknown>): { id?: string } => {
    const id = search["id"];
    return typeof id === "string" ? { id } : {};
  },
  component: NaoVou,
});

function NaoVou() {
  useTitle("Avisar uma falta · Lustrei");
  const { data, notifyAbsence } = useStore();
  const { id } = Route.useSearch();
  const colleagues = data.profile!.colleagues;
  const [selected, setSelected] = useState<string | null>(colleagues[0]?.name ?? null);
  const job = data.jobs.find((item) => item.id === id);
  if (!job) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Faxina não encontrada</h1>
        <Link to="/diarista/agenda" className="font-extrabold text-primary underline">
          Ver minha agenda
        </Link>
      </div>
    );
  }
  const notified = job.status === "falta";
  const proName = firstName(data.profile!.name);
  const colleague = colleagues.find((item) => item.name === selected);

  const notify = async () => {
    await notifyAbsence(job.id, colleague?.name ?? null);
    const when = `${relativeDay(job.date).toLowerCase()}, às ${hour(job.start)}`;
    const text = job.requestId
      ? `Oi ${job.clientName}! Aqui é a ${proName}. Infelizmente não vou conseguir ir ${when}.${colleague ? ` Indico a ${colleague.name}, de minha confiança${colleague.phone ? ` (${colleague.phone})` : ""}.` : ""} O Lustrei vai chamar outras diaristas para você. Desculpe!`
      : colleague
      ? `Oi ${job.clientName}! Aqui é a ${proName}. Infelizmente não vou conseguir ir ${when}. Indico a ${colleague.name}, de minha confiança${colleague.phone ? ` (${colleague.phone})` : ""}. Se preferir, remarcamos. Desculpe!`
      : `Oi ${job.clientName}! Aqui é a ${proName}. Infelizmente não vou conseguir ir ${when}. Podemos remarcar? Desculpe!`;
    openExternal(whatsappLink(job.clientPhone, text));
  };

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div>
        <h1 className="font-display text-[32px] font-extrabold leading-tight">Não vai conseguir ir? Tudo bem.</h1>
        <p className="mt-2 text-[18px] text-stone">Avise a cliente o quanto antes. Se puder, indique alguém de confiança.</p>
      </div>
      {!notified ? <NoContact job={job} hint /> : null}
      {!notified && job.status !== "cancelada" ? (
        <Link to="/diarista/faxina/$id" params={{ id: job.id }} className="flex items-center gap-3 rounded-3xl border-2 border-primary bg-brand-pale p-4 text-brand-deep">
          <HeartHandshake className="size-7 shrink-0" aria-hidden="true" />
          <span className="flex-1 text-[16px] font-bold">
            <span className="block text-[17px] font-extrabold">Tem uma amiga da faxina no Lustrei?</span>
            Passe a faxina para ela pelo app. A cliente não fica sem diarista e é avisada na hora.
          </span>
        </Link>
      ) : null}
      <div className="flex items-center justify-between gap-3 rounded-3xl bg-night p-4 text-primary-foreground">
        <div>
          <h2 className="text-[20px] font-extrabold">Casa de {homeOf(job)}</h2>
          <p className="text-[17px] font-semibold text-brand-soft">
            {relativeDay(job.date)}, {hour(job.start)}
          </p>
        </div>
        <Badge tone={notified ? "absence" : "waiting"}>{notified ? "Falta avisada" : "Vou faltar"}</Badge>
      </div>
      <div className="flex items-center gap-2">
        <HeartHandshake className="size-6 text-primary" aria-hidden="true" />
        <h2 className="font-display text-[26px] font-bold">Quer indicar uma colega?</h2>
      </div>
      <p className="-mt-3 text-[17px] text-stone">O nome e o celular dela vão na mensagem para a cliente, que decide se quer.</p>
      <div className="flex flex-col gap-3">
        {[...colleagues, null].map((item) => {
          const key = item?.name ?? null;
          const active = selected === key;
          return (
            <button
              key={key ?? "ninguem"}
              type="button"
              aria-pressed={active}
              disabled={notified}
              onClick={() => setSelected(key)}
              className={cn(
                "flex min-h-[76px] items-center gap-3 rounded-[22px] border-2 bg-card p-3 text-left transition active:scale-[0.97] disabled:opacity-70",
                active ? "border-primary bg-brand-pale" : "border-mist",
              )}
            >
              {item ? <Avatar initial={initialOf(item.name)} name={item.name} size="sm" recommended tone="goiaba" /> : null}
              <span className="min-w-0 flex-1">
                <span className="block text-[19px] font-extrabold">{item ? item.name : job.requestId ? "Ninguém, o Lustrei chama outra" : "Ninguém, só avisar e remarcar"}</span>
                {item?.note ? <span className="block text-[17px] font-semibold text-stone">{item.note}</span> : null}
              </span>
            </button>
          );
        })}
        {colleagues.length === 0 ? (
          <Link to="/diarista/perfil" hash="colegas" className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-mist text-[17px] font-extrabold text-primary">
            <UserPlus className="size-5" aria-hidden="true" /> Cadastrar uma colega para indicar
          </Link>
        ) : null}
      </div>
      {notified ? (
        <div className="screen-enter rounded-3xl bg-success-bg p-5 text-[18px] font-bold text-success-deep">
          Falta registrada. O dia voltou a ficar livre para novos pedidos.{job.requestId ? " O Lustrei cuida de achar outra diarista." : ""}
        </div>
      ) : (
        <>
          {job.requestId ? (
            <p className="rounded-3xl bg-sol-tint p-4 text-[17px] font-bold">Ao avisar, a faxina sai da sua agenda e o Lustrei chama outras diaristas. Não dá para voltar atrás.</p>
          ) : null}
          <Button icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void notify()}>
            Avisar {job.clientName} no WhatsApp
          </Button>
        </>
      )}
    </div>
  );
}
