import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Check, ClipboardList, Clock3 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { PriceStepper } from "@/components/lar/PriceStepper";
import { CATEGORIES, categoryOf, formatBRLShort, normalizeServices, serviceType, type Service } from "@/lib/model";
import { myPremium } from "@/lib/premium";
import { useStore } from "@/lib/store";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/servicos")({ component: MeusServicos });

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

function MeusServicos() {
  useTitle("Serviços e preços · Lustrei");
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

  const toggle = (service: Service) => {
    if (service.enabled && enabledCount === 1) {
      toast("Deixe pelo menos um serviço ligado.", { description: "Sem nenhum, você não recebe pedidos." });
      return;
    }
    updateService(service.id, { enabled: !service.enabled });
  };

  // Um grupo por profissão. Os grupos que ela faz ficam abertos; os outros, num botão.
  const groups = CATEGORIES.map((category) => ({ ...category, list: services.filter((service) => categoryOf(service.id).id === category.id) })).filter(
    (group) => group.list.length > 0,
  );
  const [mineIds] = useState(() => groups.filter((group) => group.list.some((service) => service.enabled)).map((group) => group.id));
  const mine = groups.filter((group) => mineIds.includes(group.id));
  const others = groups.filter((group) => !mineIds.includes(group.id));
  const [showOthers, setShowOthers] = useState(false);

  // Premium: só liga quem a equipe aprovou. Antes disso, o cartão leva ao pedido para entrar.
  const [premiumOk, setPremiumOk] = useState(false);
  useEffect(() => {
    if (!services.some((service) => service.id === "premium")) return;
    void myPremium().then((info) => setPremiumOk(Boolean(info?.approvedAt)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const card = (service: Service) =>
    service.id === "premium" && !premiumOk ? (
      <Link key={service.id} to="/diarista/premium" className="card-lar flex items-center gap-3 border-2 border-mist p-4">
        <ServiceIcon icon={service.icon} />
        <span className="min-w-0 flex-1">
          <span className="block text-[20px] font-extrabold leading-tight">{service.name}</span>
          <span className="block text-[16px] font-bold text-stone">Casas de alto padrão. Só entra quem a equipe confere.</span>
        </span>
        <span className="shrink-0 text-[16px] font-extrabold text-primary underline underline-offset-4">Pedir para entrar</span>
      </Link>
    ) : (
    <article
      key={service.id}
      className={cn("card-lar flex flex-col gap-4 p-4 transition-colors", service.enabled ? "border-2 border-transparent" : "bg-foam shadow-none border-2 border-mist")}
    >
      <div className="flex items-center gap-3">
        <ServiceIcon icon={service.icon} muted={!service.enabled} />
        <div className="min-w-0 flex-1">
          <h3 className={cn("text-[20px] font-extrabold leading-tight", !service.enabled && "text-stone")}>{service.name}</h3>
          {serviceType(service.id)?.active === false ? <p className="text-[15px] font-extrabold text-warning">Ainda não aparece para as clientes</p> : null}
          <p className="flex items-center gap-1 text-[16px] font-bold text-stone">
            <Clock3 className="size-4" aria-hidden="true" /> {service.hours === 1 ? "1 hora" : `${service.hours} horas`}
            {!service.enabled ? " · não faço" : ` · ${formatBRLShort(service.price)}`}
          </p>
        </div>
        <Switch on={service.enabled} label={`Faço ${service.name}`} onChange={() => toggle(service)} />
      </div>
      {service.enabled ? (
        <div className="bubble-in flex flex-col gap-3">
          <p className="text-[16px] text-stone">{service.description}</p>
          <p className="text-[17px] font-extrabold">Seu preço de sempre</p>
          <PriceStepper
            value={service.price}
            min={serviceType(service.id)?.minPrice ?? 0}
            label={`Preço de ${service.name}`}
            onChange={(price) => {
              if (price === service.price) return;
              updateService(service.id, { price });
            }}
          />
        </div>
      ) : null}
    </article>
    );

  const back = () => (window.history.length > 1 ? router.history.back() : navigate({ to: "/diarista/eu" }));

  return (
    <div className="flex flex-col gap-5 px-5 pb-8 pt-28">
      <div>
        <button type="button" onClick={back} className="mb-2 flex min-h-12 items-center gap-2 text-[17px] font-extrabold text-primary" aria-label="Voltar">
          <ArrowLeft className="size-5" aria-hidden="true" /> Voltar
        </button>
        <div className="flex items-end justify-between gap-3">
          <h1 className="font-display text-[34px] font-extrabold leading-tight">Serviços e preços</h1>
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
        <p className="mt-1 text-[18px] text-stone">Ligue o que você faz. Você só recebe pedidos desses tipos. O seu preço de sempre já aparece quando você responde, e dá para mudar em cada pedido.</p>
        <p className="mt-2 text-[17px] font-bold">Quando você muda um preço aqui, a cliente passa a ver “a partir de” com o valor novo na página inicial.</p>
      </div>

      {mine.map((group) => (
        <section key={group.id} className="flex flex-col gap-3" aria-label={group.name}>
          {mine.length > 1 ? <h2 className="font-display text-[22px] font-extrabold">{group.name}</h2> : null}
          {group.list.map(card)}
        </section>
      ))}
      {others.length > 0 ? (
        showOthers ? (
          others.map((group) => (
            <section key={group.id} className="flex flex-col gap-3" aria-label={group.name}>
              <h2 className="font-display text-[22px] font-extrabold">{group.name}</h2>
              {group.list.map(card)}
            </section>
          ))
        ) : (
          <button
            type="button"
            onClick={() => setShowOthers(true)}
            className="min-h-14 rounded-[18px] border-2 border-mist bg-card px-4 text-[17px] font-extrabold text-primary"
          >
            Faço também outro tipo de serviço
          </button>
        )
      ) : null}

      <section className="rounded-3xl bg-night p-5 text-primary-foreground" aria-labelledby="como-funciona">
        <h2 id="como-funciona" className="flex items-center gap-2 text-[18px] font-extrabold text-mint">
          <ClipboardList className="size-5" aria-hidden="true" /> Como funciona
        </h2>
        <p className="mt-2 text-[16px]">
          A cliente faz o pedido e você responde com o seu preço. Ela vê o preço e o perfil de cada profissional e escolhe quem vai.
        </p>
        <Link
          to="/$slug"
          params={{ slug: profile.slug }}
          className="mt-4 flex min-h-14 items-center justify-center rounded-[18px] bg-card text-[18px] font-extrabold text-foreground transition active:scale-[0.97]"
        >
          Ver minha página de avaliações
        </Link>
      </section>
    </div>
  );
}
