import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, CalendarPlus, ChevronRight, MessageCircle, Pencil, Receipt } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { bondWarning, clientRating, jobsOf, toneFor } from "@/components/lar/clients";
import { FlagButton } from "@/components/lar/FlagPerson";
import { Avatar, Badge, Button, Field, inputClass, StatPill, WarningBox } from "@/components/lar/ui";
import { dayInfo, firstName, formatBRLShort, hour, initialOf, maskPhone, openExternal, relativeDay, todayKey, whatsappLink, type Client } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/clientes_/$id")({ component: ClienteDetalhe });

function ClientForm({ client, onDone }: { client: Client | null; onDone: (saved: Client | null) => void }) {
  const { saveClient } = useStore();
  const [name, setName] = useState(client?.name ?? "");
  const [phone, setPhone] = useState(client?.phone ?? "");
  const [address, setAddress] = useState(client?.address ?? "");
  const [neighborhood, setNeighborhood] = useState(client?.neighborhood ?? "");
  const [notes, setNotes] = useState(client?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) return toast.error("Escreva o nome da cliente.");
    setSaving(true);
    const saved = await saveClient({ id: client?.id, name, phone, address, neighborhood, notes });
    setSaving(false);
    if (!saved) return toast.error("Não conseguimos salvar. Tente de novo.");
    toast.success("Cliente salva.");
    onDone(saved);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="Nome">
        <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
      </Field>
      <Field label="Celular (WhatsApp)">
        <input className={inputClass} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" />
      </Field>
      <Field label="Endereço">
        <input className={inputClass} value={address} onChange={(event) => setAddress(event.target.value)} maxLength={200} placeholder="Rua, número, apto" />
      </Field>
      <Field label="Bairro">
        <input className={inputClass} value={neighborhood} onChange={(event) => setNeighborhood(event.target.value)} maxLength={60} />
      </Field>
      <Field label="Recados (só você vê)">
        <textarea className={`${inputClass} min-h-28 py-3`} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} placeholder="Chave com o porteiro, cachorro, produtos…" />
      </Field>
      <Button type="submit" variant="success" sending={saving}>
        Salvar
      </Button>
      {client ? (
        <Button variant="ghost" onClick={() => onDone(null)}>
          Cancelar
        </Button>
      ) : null}
    </form>
  );
}

function ClienteDetalhe() {
  const { id } = Route.useParams();
  const { data } = useStore();
  const navigate = useNavigate();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const client = data.clients.find((item) => item.id === id) ?? null;
  useTitle(client ? `${client.name} · Lustrei` : "Cliente · Lustrei");
  const back = () => (window.history.length > 1 ? router.history.back() : navigate({ to: "/diarista/clientes" }));

  if (id === "novo" || (client && editing)) {
    return (
      <div className="flex flex-col gap-4 px-5 pb-8 pt-28">
        <button type="button" onClick={() => (client ? setEditing(false) : back())} className="flex min-h-12 w-fit items-center gap-2 rounded-full bg-card px-4 text-[17px] font-extrabold text-primary shadow-sm">
          <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
        </button>
        <h1 className="font-display text-[32px] font-extrabold">{client ? `Editar ${client.name}` : "Cliente nova"}</h1>
        <ClientForm
          client={client}
          onDone={(saved) => {
            setEditing(false);
            if (!client && saved) navigate({ to: "/diarista/clientes/$id", params: { id: saved.id }, replace: true });
          }}
        />
      </div>
    );
  }

  if (!client) {
    return (
      <div className="flex min-h-[600px] flex-col items-center justify-center gap-4 px-5 pt-24 text-center">
        <h1 className="font-display text-3xl font-extrabold">Cliente não encontrada</h1>
        <Link to="/diarista/clientes" className="font-extrabold text-primary underline">
          Ver meus clientes
        </Link>
      </div>
    );
  }

  const today = todayKey();
  const jobs = jobsOf(client, data.jobs);
  const upcoming = jobs.filter((job) => job.date >= today && job.status !== "paga" && job.status !== "cancelada" && job.status !== "falta").sort((a, b) => a.date.localeCompare(b.date));
  const history = jobs.filter((job) => job.status === "paga").sort((a, b) => b.date.localeCompare(a.date));
  const received = history.reduce((sum, job) => sum + job.value, 0);
  const warning = bondWarning(client, jobs);
  const rating = clientRating(client, data.reviews);

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-primary to-brand-deep px-5 pb-6 pt-28 text-primary-foreground">
        <div className="mb-4 flex items-center justify-between">
          <button type="button" onClick={back} className="flex min-h-12 items-center gap-2 rounded-full bg-card/15 px-4 text-[17px] font-extrabold">
            <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
          </button>
          <button type="button" onClick={() => setEditing(true)} className="flex min-h-12 items-center gap-2 rounded-full bg-card/15 px-4 text-[17px] font-extrabold">
            <Pencil className="size-5" aria-hidden="true" /> Editar
          </button>
        </div>
        <div className="flex items-center gap-4">
          <Avatar initial={initialOf(client.name)} name={client.name} size="lg" tone={toneFor(client.name)} />
          <div className="min-w-0">
            <h1 className="font-display text-[34px] font-extrabold leading-tight">{client.name}</h1>
            <p className="text-[17px] font-bold text-brand-soft">Cliente desde {dayInfo(client.createdAt.slice(0, 10)).long.split(", ")[1]}</p>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <StatPill value={String(history.length)} label="faxinas" />
          <StatPill value={formatBRLShort(received)} label="recebido" />
          <StatPill value={rating === "Novo" ? "Nova" : `★ ${rating}`} label="nota" />
        </div>
      </section>

      <div className="flex flex-col gap-4 px-5 pt-5">
        {warning ? <WarningBox>{warning}</WarningBox> : null}

        <section className="card-lar flex flex-col gap-2 p-5 text-[17px]">
          <p>
            <strong>Endereço:</strong> {[client.address, client.neighborhood].filter(Boolean).join(" · ") || "não informado"}
          </p>
          <p>
            <strong>Celular:</strong> {client.phone || "não informado"}
          </p>
          {client.notes ? (
            <p className="rounded-2xl bg-sol-tint whitespace-pre-line p-3 font-bold text-warning">{client.notes}</p>
          ) : null}
        </section>

        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" icon={<CalendarPlus className="size-5" aria-hidden="true" />} onClick={() => navigate({ to: "/diarista/nova", search: { cliente: client.id } })}>
            Marcar
          </Button>
          <Button
            variant="secondary"
            disabled={!client.phone}
            icon={<MessageCircle className="size-5" aria-hidden="true" />}
            onClick={() => openExternal(whatsappLink(client.phone, `Oi ${client.name}! Tudo bem?`))}
          >
            WhatsApp
          </Button>
        </div>

        {upcoming.length > 0 ? (
          <section className="flex flex-col gap-3" aria-labelledby="proximas-title">
            <h2 id="proximas-title" className="font-display text-[24px] font-bold">
              Próximas faxinas
            </h2>
            {upcoming.map((job) => (
              <Link key={job.id} to="/diarista/faxina/$id" params={{ id: job.id }} className="flex min-h-[76px] items-center gap-3 rounded-[22px] bg-night p-4 text-primary-foreground shadow-float transition active:scale-[0.98]">
                <span className="font-display text-[28px] font-extrabold leading-none">{hour(job.start)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[18px] font-extrabold">{relativeDay(job.date)}</span>
                  <span className="block text-[16px] font-semibold text-brand-soft">{job.status === "esperando" ? "Falta você confirmar" : "Confirmada"}</span>
                </span>
                <ChevronRight className="size-6" aria-hidden="true" />
              </Link>
            ))}
          </section>
        ) : null}

        {history.length > 0 ? (
          <section className="card-lar flex flex-col gap-1 p-5" aria-labelledby="historico-title">
            <h2 id="historico-title" className="mb-2 flex items-center gap-2 font-display text-[24px] font-bold">
              <Receipt className="size-6 text-primary" aria-hidden="true" /> Últimas faxinas
            </h2>
            {history.slice(0, 10).map((job) => (
              <div key={job.id} className="flex items-center justify-between gap-3 border-t-2 border-mist py-3 first:border-0">
                <span className="text-[17px] font-semibold">{dayInfo(job.date).long}</span>
                <Badge tone="paid">{formatBRLShort(job.value)}</Badge>
              </div>
            ))}
          </section>
        ) : null}
        <FlagButton target={{ from: "diarista", kind: "cliente", ref: client.id }} name={firstName(client.name)} canBlock={Boolean(client.phone)} jobStays={upcoming.length > 0} />
      </div>
    </div>
  );
}
