import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Check } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ChipToggle } from "@/components/lar/ProfileFields";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { HOUSE_SIZES, REPEATS, maskPhone, todayKey } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";

export const Route = createFileRoute("/diarista/nova")({
  validateSearch: (search: Record<string, unknown>): { dia?: string; cliente?: string } => ({
    ...(typeof search["dia"] === "string" ? { dia: search["dia"] } : {}),
    ...(typeof search["cliente"] === "string" ? { cliente: search["cliente"] } : {}),
  }),
  component: NovaFaxina,
});

/** Anotar uma faxina combinada fora do link (por telefone, no portão…). */
function NovaFaxina() {
  useTitle("Anotar faxina · Lustrei");
  const { data, createJob, createRepeat, saveClient } = useStore();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const profile = data.profile!;
  const preset = data.clients.find((client) => client.id === search.cliente);
  const [clientId, setClientId] = useState<string>(preset?.id ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState(preset?.address ?? "");
  const [neighborhood, setNeighborhood] = useState(preset?.neighborhood ?? profile.neighborhoods[0] ?? "");
  const [date, setDate] = useState(search.dia && search.dia >= todayKey() ? search.dia : todayKey());
  const [slot, setSlot] = useState(0);
  const [value, setValue] = useState(String(profile.dailyRate));
  const [size, setSize] = useState("Média");
  const [every, setEvery] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const chosen = data.clients.find((client) => client.id === clientId);
  const times = profile.slots[slot] ?? profile.slots[0]!;

  const pickClient = (id: string) => {
    setClientId(id);
    const client = data.clients.find((item) => item.id === id);
    if (client) {
      setAddress(client.address);
      setNeighborhood(client.neighborhood || neighborhood);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(value.replace(",", "."));
    if (!chosen && name.trim().length < 2) return toast.error("Escreva o nome da cliente.");
    if (!(amount > 0)) return toast.error("Coloque o valor da faxina.");
    setSaving(true);
    const client = chosen ?? (await saveClient({ name, phone, address, neighborhood }));
    const sizeInfo = HOUSE_SIZES.find((item) => item.label === size) ?? HOUSE_SIZES[1]!;
    const input = {
      clientId: client?.id ?? null,
      clientName: client?.name ?? name.trim(),
      clientPhone: client?.phone ?? phone,
      date,
      start: times.start,
      end: times.end,
      address,
      neighborhood,
      value: amount,
      size: sizeInfo.label,
      rooms: sizeInfo.rooms,
      frequency: REPEATS.find((item) => item.every === every)!.label,
      notes: "",
    };
    if (every > 0) {
      const count = await createRepeat(input, every);
      setSaving(false);
      if (count === null) return;
      toast.success(count === 1 ? "Cliente fixa anotada. 1 faxina já está na agenda." : `Cliente fixa anotada. ${count} faxinas já estão na agenda.`);
      return void navigate({ to: "/diarista/agenda", search: { dia: date } });
    }
    const job = await createJob(input);
    setSaving(false);
    if (!job) return toast.error("Não conseguimos salvar. Tente de novo.");
    toast.success("Faxina anotada na agenda.");
    navigate({ to: "/diarista/agenda", search: { dia: date } });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-5 pb-8 pt-28" noValidate>
      <button type="button" onClick={() => router.history.back()} className="flex min-h-12 w-fit items-center gap-2 rounded-full bg-card px-4 text-[17px] font-extrabold text-primary shadow-sm">
        <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
      </button>
      <h1 className="font-display text-[32px] font-extrabold leading-tight">Anotar faxina</h1>
      <p className="-mt-2 text-[17px] text-stone">Para faxina que você combinou direto com a cliente, fora do Lustrei. Ela entra na sua agenda e nos seus ganhos.</p>

      {data.clients.length > 0 ? (
        <Field label="Cliente">
          <select className={inputClass} value={clientId} onChange={(event) => pickClient(event.target.value)}>
            <option value="">+ Cliente nova</option>
            {data.clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      {!chosen ? (
        <>
          <Field label="Nome da cliente">
            <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
          </Field>
          <Field label="Celular da cliente (opcional)">
            <input className={inputClass} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" />
          </Field>
        </>
      ) : null}
      <Field label="Endereço">
        <input className={inputClass} value={address} onChange={(event) => setAddress(event.target.value)} maxLength={200} placeholder="Rua, número, apto" />
      </Field>
      <Field label="Bairro">
        <input className={inputClass} value={neighborhood} onChange={(event) => setNeighborhood(event.target.value)} maxLength={60} />
      </Field>
      <Field label="Dia">
        <input type="date" className={inputClass} value={date} min={todayKey()} onChange={(event) => setDate(event.target.value)} />
      </Field>
      <fieldset>
        <legend className="mb-2 text-[17px] font-bold">Horário</legend>
        <div className="flex flex-wrap gap-2">
          {profile.slots.map((item, index) => (
            <ChipToggle key={`${item.start}-${index}`} selected={slot === index} onClick={() => setSlot(index)}>
              {item.start} às {item.end}
            </ChipToggle>
          ))}
        </div>
      </fieldset>
      <Field label="Valor (R$)">
        <input className={inputClass} value={value} onChange={(event) => setValue(event.target.value.replace(/[^\d,.]/g, ""))} inputMode="decimal" />
      </Field>
      <fieldset>
        <legend className="mb-2 text-[17px] font-bold">Tamanho da casa</legend>
        <div className="flex flex-wrap gap-2">
          {HOUSE_SIZES.map((item) => (
            <ChipToggle key={item.label} selected={size === item.label} onClick={() => setSize(item.label)}>
              {item.label}
            </ChipToggle>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-[17px] font-bold">Essa faxina se repete?</legend>
        <div className="flex flex-wrap gap-2">
          {REPEATS.map((item) => (
            <ChipToggle key={item.every} selected={every === item.every} onClick={() => setEvery(item.every)}>
              {item.label}
            </ChipToggle>
          ))}
        </div>
        {every > 0 ? <p className="mt-2 text-[16px] font-bold text-stone">A agenda se completa sozinha, sempre no mesmo dia da semana. Você para quando quiser.</p> : null}
      </fieldset>
      <Button type="submit" variant="success" sending={saving} icon={<Check className="size-5" aria-hidden="true" />}>
        Salvar na agenda
      </Button>
    </form>
  );
}
