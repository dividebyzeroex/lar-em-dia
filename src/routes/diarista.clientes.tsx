import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, MessageCircle, Plus, Search, Star } from "lucide-react";
import { useState } from "react";
import { bondWarning, clientRating, jobsOf, toneFor } from "@/components/lar/clients";
import { FixedClients } from "@/components/lar/FixedInvites";
import { Avatar, Button, inputClass, WarningBox } from "@/components/lar/ui";
import { getPublicLink, initialOf, openExternal, relativeDay, todayKey, whatsappLink } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/clientes")({ component: Clientes });

function Clientes() {
  useTitle("Meus clientes · Lustrei");
  const { data } = useStore();
  const [query, setQuery] = useState("");
  const today = todayKey();
  const message = `Oi! Estas são minhas avaliações no Lustrei: ${getPublicLink(data.profile!.slug)} . Para marcar faxina comigo, toque em "Pedir faxina com" na página e eu mando meu preço.`;
  const clients = data.clients
    .filter((client) => client.name.toLowerCase().includes(query.trim().toLowerCase()))
    .map((client) => {
      const jobs = jobsOf(client, data.jobs);
      const next = jobs.filter((job) => job.date >= today && job.status !== "cancelada" && job.status !== "falta").sort((a, b) => a.date.localeCompare(b.date))[0];
      return { client, jobs, next, warning: bondWarning(client, jobs) };
    });
  const warnings = clients.filter((item) => item.warning);

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[17px] font-bold text-stone">Seu trabalho, suas relações</p>
          <h1 className="font-display text-[34px] font-extrabold leading-tight">Meus clientes</h1>
        </div>
        <Link to="/diarista/clientes/$id" params={{ id: "novo" }} className="flex min-h-12 items-center gap-1 rounded-full bg-primary px-4 text-[16px] font-extrabold text-primary-foreground shadow-[0_3px_0_var(--turquesa-escura)]">
          <Plus className="size-5" aria-hidden="true" /> Cliente
        </Link>
      </div>
      {warnings.slice(0, 1).map((item) => (
        <WarningBox key={item.client.id}>{item.warning}</WarningBox>
      ))}
      <FixedClients />
      {data.clients.length > 6 ? (
        <label className="relative">
          <span className="sr-only">Buscar cliente</span>
          <Search className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-stone" aria-hidden="true" />
          <input className={`${inputClass} pl-12`} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar pelo nome" />
        </label>
      ) : null}
      {data.clients.length === 0 ? (
        <div className="card-lar flex flex-col gap-3 p-5 text-center">
          <h2 className="font-display text-[24px] font-bold">Nenhuma cliente ainda</h2>
          <p className="text-[17px] text-stone">Quem escolher você no Lustrei aparece aqui. Você também pode cadastrar as clientes que já tem.</p>
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        {clients.map(({ client, jobs, next }) => (
          <Link key={client.id} to="/diarista/clientes/$id" params={{ id: client.id }} className="card-lar flex min-h-[84px] items-center gap-3 p-4 transition active:scale-[0.98]">
            <Avatar initial={initialOf(client.name)} name={client.name} size="sm" tone={toneFor(client.name)} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[20px] font-extrabold">{client.name}</h2>
              <p className="text-[17px] font-semibold text-stone">
                {next ? `Próxima: ${relativeDay(next.date).toLowerCase()}` : `${jobs.filter((job) => job.status === "paga").length} faxinas`}
                {client.neighborhood ? ` · ${client.neighborhood}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1 text-[17px] font-extrabold text-warning">
              <Star className="size-5 fill-sol text-gold" aria-hidden="true" />
              {clientRating(client, data.reviews)}
            </div>
            <ChevronRight className="size-6 shrink-0 text-stone" aria-hidden="true" />
          </Link>
        ))}
      </div>
      <Button variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(null, message))}>
        Convidar cliente pelo WhatsApp
      </Button>
    </div>
  );
}
