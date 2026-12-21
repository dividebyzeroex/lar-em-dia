import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Check, Clock3, Eye, Minus, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { BUILT_IN_SERVICES, formatBRLShort, normalizeServices, type Service } from "@/lib/model";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/servicos")({ component: MeusServicos });

const STEP = 10;
const HOURS = [4, 6, 8];

function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={cn(
        "relative flex h-11 w-[76px] shrink-0 items-center rounded-full p-1 transition-colors duration-200",
        on ? "bg-success" : "bg-mist",
      )}
    >
      <span
        className={cn(
          "flex size-9 items-center justify-center rounded-full bg-card shadow-sm transition-transform duration-200",
          on ? "translate-x-[32px]" : "translate-x-0",
        )}
      >
        {on ? <Check className="size-5 text-success" aria-hidden="true" /> : null}
      </span>
    </button>
  );
}

function PriceStepper({ service, onChange }: { service: Service; onChange: (price: number) => void }) {
  const [draft, setDraft] = useState(String(service.price));
  useEffect(() => setDraft(String(service.price)), [service.price]);
  const commit = (value: number) => onChange(Math.max(0, Math.min(5000, Math.round(value))));
  const low = service.price > 0 && service.price < 60;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Diminuir ${STEP} reais em ${service.name}`}
          onClick={() => commit(service.price - STEP)}
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl border-2 border-mist bg-card text-primary transition active:scale-[0.92]"
        >
          <Minus className="size-6" aria-hidden="true" />
        </button>
        <label className="flex min-h-14 flex-1 items-center justify-center gap-1 rounded-2xl bg-brand-pale px-2 font-display text-[30px] font-extrabold text-brand-deep">
          <span aria-hidden="true">R$</span>
          <input
            value={draft}
            inputMode="numeric"
            aria-label={`Preço de ${service.name} em reais`}
            onChange={(event) => setDraft(event.target.value.replace(/\D/g, "").slice(0, 4))}
            onBlur={() => commit(Number(draft) || 0)}
            onKeyDown={(event) => {
              if (event.key === "Enter") (event.target as HTMLInputElement).blur();
            }}
            className="w-[3.2ch] bg-transparent text-center outline-none"
          />
        </label>
        <button
          type="button"
          aria-label={`Aumentar ${STEP} reais em ${service.name}`}
          onClick={() => commit(service.price + STEP)}
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl border-2 border-mist bg-card text-primary transition active:scale-[0.92]"
        >
          <Plus className="size-6" aria-hidden="true" />
        </button>
      </div>
      {low ? <p className="text-[16px] font-bold text-warning">Confira o valor: R$ {service.price} parece pouco para {service.hours} horas.</p> : null}
    </div>
  );
}

function MeusServicos() {
  useTitle("Meus serviços · Lustrei");
  const { data, saveProfile } = useStore();
  const profile = data.profile!;
  const navigate = useNavigate();
  const router = useRouter();
  // Lista local: cada toque muda na hora e o salvamento vai junto logo depois.
  const [services, setServices] = useState<Service[]>(() => normalizeServices(profile.services, profile.dailyRate));
  const enabledCount = services.filter((service) => service.enabled).length;
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<number | undefined>(undefined);
  const saveTimer = useRef<number | undefined>(undefined);
  const pending = useRef<Service[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("150");
  const [newHours, setNewHours] = useState(6);

  const flashSaved = () => {
    setSaved(true);
    window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaved(false), 1600);
  };

  const flush = async () => {
    const list = pending.current;
    if (!list) return;
    pending.current = null;
    const error = await saveProfile({ services: list });
    if (error) toast.error(error);
    else flashSaved();
  };

  const change = (list: Service[]) => {
    setServices(list);
    pending.current = list;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void flush(), 600);
  };

  // Ao sair da tela, salva o que ainda não foi.
  useEffect(() => () => {
    window.clearTimeout(saveTimer.current);
    void flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateService = (id: string, patch: Partial<Service>) => change(services.map((service) => (service.id === id ? { ...service, ...patch } : service)));
  const addService = (service: Service) => change([...services, service]);
  const removeService = (id: string) => change(services.filter((service) => service.id !== id));

  const toggle = (service: Service) => {
    if (service.enabled && enabledCount === 1) {
      toast("Deixe pelo menos um serviço ligado.", { description: "É o que seus clientes vão poder pedir." });
      return;
    }
    updateService(service.id, { enabled: !service.enabled });
  };

  const create = () => {
    const name = newName.trim();
    const price = Number(newPrice);
    if (!name || !(price > 0)) return;
    addService({
      id: `meu-${Date.now().toString(36)}`,
      name,
      description: `Serviço criado por você · ${newHours} horas`,
      hours: newHours,
      price,
      enabled: true,
      icon: "sparkles",
    });
    setCreating(false);
    setNewName("");
    setNewPrice("150");
    setNewHours(6);
  };

  const back = () => (window.history.length > 1 ? router.history.back() : navigate({ to: "/diarista/eu" }));

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div>
        <button type="button" onClick={back} className="mb-2 flex min-h-12 items-center gap-2 text-[17px] font-extrabold text-primary" aria-label="Voltar">
          <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
        </button>
        <div className="flex items-end justify-between gap-3">
          <h1 className="font-display text-[34px] font-extrabold leading-tight">Meus serviços</h1>
          <span
            aria-live="polite"
            className={cn(
              "mb-2 flex items-center gap-1 rounded-full bg-success-bg px-3 py-1 text-[15px] font-extrabold text-success-deep transition-opacity duration-300",
              saved ? "opacity-100" : "opacity-0",
            )}
          >
            <Check className="size-4" aria-hidden="true" /> {saved ? "Salvo" : ""}
          </span>
        </div>
        <p className="mt-1 text-[18px] text-stone">Ligue o que você faz e diga quanto cobra. Seus clientes veem na hora.</p>
      </div>

      <div className="flex flex-col gap-3">
        {services.map((service) => (
          <article
            key={service.id}
            className={cn("card-lar flex flex-col gap-4 p-4 transition-colors", service.enabled ? "border-2 border-transparent" : "bg-foam shadow-none border-2 border-mist")}
          >
            <div className="flex items-center gap-3">
              <ServiceIcon icon={service.icon} muted={!service.enabled} />
              <div className="min-w-0 flex-1">
                <h2 className={cn("text-[20px] font-extrabold leading-tight", !service.enabled && "text-stone")}>{service.name}</h2>
                <p className="flex items-center gap-1 text-[16px] font-bold text-stone">
                  <Clock3 className="size-4" aria-hidden="true" /> {service.hours} horas
                  {!service.enabled ? " · não faço" : ` · ${formatBRLShort(service.price)}`}
                </p>
              </div>
              <Switch on={service.enabled} label={`Faço ${service.name}`} onChange={() => toggle(service)} />
            </div>
            {service.enabled ? (
              <div className="bubble-in flex flex-col gap-3">
                <p className="text-[16px] text-stone">{service.description}</p>
                <PriceStepper
                  service={service}
                  onChange={(price) => {
                    if (price === service.price) return;
                    updateService(service.id, { price });
                  }}
                />
                {!BUILT_IN_SERVICES.has(service.id) ? (
                  <Button
                    variant="ghost"
                    className="min-h-12 text-[16px] text-error"
                    icon={<Trash2 className="size-5" aria-hidden="true" />}
                    onClick={() => {
                      if (enabledCount === 1) {
                        toast("Deixe pelo menos um serviço ligado.");
                        return;
                      }
                      removeService(service.id);
                    }}
                  >
                    Apagar este serviço
                  </Button>
                ) : null}
              </div>
            ) : null}
          </article>
        ))}
      </div>

      <Button variant="secondary" icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setCreating(true)}>
        Criar outro serviço
      </Button>

      <section className="rounded-3xl bg-night p-5 text-primary-foreground" aria-labelledby="cliente-ve">
        <h2 id="cliente-ve" className="flex items-center gap-2 text-[18px] font-extrabold text-mint">
          <Eye className="size-5" aria-hidden="true" /> Assim o cliente vê
        </h2>
        <ul className="mt-3 flex flex-col gap-2">
          {services
            .filter((service) => service.enabled)
            .map((service) => (
              <li key={service.id} className="flex items-center justify-between gap-3 rounded-2xl bg-card/10 px-4 py-3">
                <span className="text-[17px] font-bold">{service.name}</span>
                <span className="font-display text-[22px] font-extrabold text-sol">{formatBRLShort(service.price)}</span>
              </li>
            ))}
        </ul>
        <Link
          to="/$slug"
          params={{ slug: profile.slug }}
          className="mt-4 flex min-h-14 items-center justify-center rounded-[18px] bg-card text-[18px] font-extrabold text-night transition active:scale-[0.97]"
        >
          Abrir meu link
        </Link>
      </section>

      <Sheet open={creating} title="Criar outro serviço" onClose={() => setCreating(false)}>
        <div className="flex flex-col gap-4">
          <Field label="Nome do serviço">
            <input className={inputClass} value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Ex.: Limpar janelas" autoFocus />
          </Field>
          <Field label="Quanto você cobra (R$)">
            <input className={inputClass} value={newPrice} onChange={(event) => setNewPrice(event.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" />
          </Field>
          <fieldset>
            <legend className="mb-2 text-[17px] font-bold">Quanto tempo leva</legend>
            <div className="grid grid-cols-3 gap-2">
              {HOURS.map((hours) => (
                <button
                  key={hours}
                  type="button"
                  aria-pressed={newHours === hours}
                  onClick={() => setNewHours(hours)}
                  className={cn(
                    "min-h-14 rounded-2xl border-2 text-[18px] font-extrabold transition active:scale-[0.95]",
                    newHours === hours ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card",
                  )}
                >
                  {hours} horas
                </button>
              ))}
            </div>
          </fieldset>
          <Button variant="success" disabled={!newName.trim() || !(Number(newPrice) > 0)} onClick={create}>
            Salvar serviço
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
