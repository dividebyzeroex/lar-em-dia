// Vitrine de procura por faxina, por cidade. Só pedidos abertos e listas de espera reais,
// sem nome, telefone ou endereço da cliente.
import { useNavigate } from "@tanstack/react-router";
import { useAppSettings } from "@/lib/settings";
import { Award, ClipboardList, MapPin, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { Button, Sheet } from "@/components/lar/ui";
import { useFounderCampaign } from "@/lib/launch";
import { getClientMemory } from "@/lib/market";
import { dayInfo, hour, serviceType } from "@/lib/model";
import { rememberOrigin } from "@/lib/origin";
import { useStore } from "@/lib/store";
import { liveEnabled, supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface Item {
  kind: "pedido" | "espera";
  id?: string;
  neighborhood: string;
  service: string;
  service_id: string | null;
  date?: string;
  start_time?: string;
  created_at: string;
}

interface Demand {
  cities: { city: string; total: number }[];
  open: number;
  waiting: number;
  items: Item[];
}

const CITY_KEY = "lustrei-vitrine-cidade";

async function loadDemand(city: string | null): Promise<Demand | null> {
  if (!liveEnabled || !supabase) return null;
  const { data, error } = await supabase.rpc("public_demand", { p_city: city });
  return error || !data ? null : (data as Demand);
}

function ago(iso: string): string {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.round(hours / 24);
  return days === 1 ? "ontem" : `há ${days} dias`;
}

export function DemandBoard({ tone = "light" }: { tone?: "light" | "plain" }) {
  const { trialDays: TRIAL_DAYS } = useAppSettings();
  const navigate = useNavigate();
  const { status, data } = useStore();
  const campaign = useFounderCampaign();
  const isPro = status === "ready" && Boolean(data.profile?.name);
  const [city, setCity] = useState("");
  const [typed, setTyped] = useState("");
  const [demand, setDemand] = useState<Demand | null>(null);
  const [cities, setCities] = useState<Demand["cities"]>([]);
  const [chosen, setChosen] = useState<Item | null>(null);

  // Cidade inicial: a última buscada, a da cliente neste celular ou a com mais procura.
  useEffect(() => {
    void loadDemand(null).then((all) => {
      if (!all) return;
      setCities(all.cities);
      const start = window.localStorage.getItem(CITY_KEY) || getClientMemory()?.city || all.cities[0]?.city || campaign?.city || "";
      setCity(start);
      setTyped(start);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!city) return;
    void loadDemand(city).then(setDemand);
  }, [city]);

  if (!liveEnabled || cities.length === 0 && !city) return null;

  const search = (value: string) => {
    const clean = value.trim();
    if (clean.length < 2) return;
    window.localStorage.setItem(CITY_KEY, clean);
    setCity(clean);
    setTyped(clean);
  };

  const accept = (item: Item) => {
    if (isPro) {
      if (item.kind === "pedido" && item.id) void navigate({ to: "/diarista/pedido/$id", params: { id: item.id } });
      else void navigate({ to: "/diarista" });
      return;
    }
    setChosen(item);
  };

  const items = demand?.items ?? [];
  const shown = items.slice(0, 6);
  const total = (demand?.open ?? 0) + (demand?.waiting ?? 0);

  return (
    <section className={cn("flex flex-col gap-3", tone === "light" && "rounded-[28px] bg-foam p-4")} aria-labelledby="vitrine-titulo">
      <div>
        <p className="text-[15px] font-extrabold text-primary">Para diaristas</p>
        <h2 id="vitrine-titulo" className="font-display text-[28px] font-extrabold leading-tight">
          Quem está procurando faxina
        </h2>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          search(typed);
        }}
      >
        <label className="relative flex-1">
          <span className="sr-only">Cidade</span>
          <MapPin className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-stone" aria-hidden="true" />
          <input
            className="min-h-12 w-full rounded-2xl border-2 border-mist bg-card pl-10 pr-3 text-[17px] focus:border-primary focus:outline-none"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Sua cidade"
            autoComplete="address-level2"
          />
        </label>
        <button type="submit" className="flex min-h-12 items-center gap-1 rounded-2xl bg-primary px-4 text-[16px] font-extrabold text-primary-foreground">
          <Search className="size-5" aria-hidden="true" /> Ver
        </button>
      </form>
      {cities.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {cities.map((item) => (
            <button
              key={item.city}
              type="button"
              onClick={() => search(item.city)}
              className={cn("min-h-10 rounded-full px-3 text-[14px] font-extrabold", item.city.toLowerCase() === city.toLowerCase() ? "bg-primary text-primary-foreground" : "bg-card text-foreground")}
            >
              {item.city}
            </button>
          ))}
        </div>
      ) : null}

      {demand && city ? (
        total > 0 ? (
          <>
            <p className="text-[16px] font-bold text-stone">
              Em {city}:{" "}
              {[
                demand.open > 0 ? `${demand.open} ${demand.open === 1 ? "pedido aberto" : "pedidos abertos"}` : "",
                demand.waiting > 0 ? `${demand.waiting} ${demand.waiting === 1 ? "cliente esperando" : "clientes esperando"} o Lustrei abrir` : "",
              ]
                .filter(Boolean)
                .join(" e ")}
              .
            </p>
            <ul className="flex flex-col gap-3">
              {shown.map((item, index) => (
                <li key={item.id ?? `${item.created_at}-${index}`} className="card-lar flex flex-col gap-3 p-4">
                  <div className="flex items-start gap-3">
                    <ServiceIcon icon={serviceType(item.service_id ?? "")?.icon ?? "sparkles"} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[18px] font-extrabold leading-snug">
                        Cliente em {item.neighborhood} quer {item.service.toLowerCase()}
                      </p>
                      <p className="mt-1 text-[15px] font-bold text-stone">
                        {item.kind === "pedido" && item.date
                          ? `${dayInfo(item.date).short}${item.start_time ? `, ${hour(item.start_time.slice(0, 5))}` : ""} · pediu ${ago(item.created_at)}`
                          : `Na lista de espera · ${ago(item.created_at)}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => accept(item)}
                    className="min-h-12 w-full rounded-2xl bg-success text-[17px] font-extrabold text-primary-foreground shadow-[0_3px_0_rgba(0,0,0,0.18)] transition active:translate-y-[2px]"
                  >
                    {item.kind === "pedido" ? "Aceitar?" : "Quero atender"}
                  </button>
                </li>
              ))}
            </ul>
            {items.length > shown.length ? <p className="text-[15px] font-bold text-stone">E mais {items.length - shown.length} na sua cidade.</p> : null}
          </>
        ) : (
          <div className="card-lar flex flex-col gap-3 p-4">
            <p className="text-[17px] font-bold">Ainda não há pedidos em {city}. Cadastre-se e seja das primeiras a receber quando chegarem.</p>
            {!isPro ? (
              <Button
                variant="manga"
                onClick={() => {
                  rememberOrigin("vitrine");
                  void navigate({ to: "/comecar" });
                }}
              >
                Quero me cadastrar
              </Button>
            ) : null}
          </div>
        )
      ) : null}

      <Sheet open={chosen !== null} title="Falta pouco para você atender" onClose={() => setChosen(null)}>
        {chosen ? (
          <div className="flex flex-col gap-4">
            <p className="flex items-start gap-2 rounded-2xl bg-brand-pale p-3 text-[17px] font-bold text-brand-deep">
              <ClipboardList className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              Cliente em {chosen.neighborhood} quer {chosen.service.toLowerCase()}.
            </p>
            <p className="text-[17px]">
              Para responder, crie sua conta de diarista. Leva uns 3 minutos. Você escolhe o seu preço e não paga comissão sobre as faxinas.
            </p>
            {campaign ? (
              <p className="flex items-start gap-2 rounded-2xl bg-sol-tint p-3 text-[16px] font-extrabold text-night">
                <Award className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                Lançamento em {campaign.city}: quem se cadastra agora é Fundadora. Nada é cobrado até a abertura oficial.
              </p>
            ) : (
              <p className="text-[16px] font-bold text-stone">{TRIAL_DAYS} dias grátis, sem cartão.</p>
            )}
            {chosen.kind === "pedido" ? <p className="text-[15px] text-stone">Se o pedido ainda estiver aberto quando você terminar, ele aparece em Solicitações.</p> : null}
            <Button
              variant="success"
              onClick={() => {
                rememberOrigin("vitrine");
                void navigate({ to: "/comecar" });
              }}
            >
              Criar minha conta
            </Button>
            <Button variant="ghost" onClick={() => void navigate({ to: "/entrar" })}>
              Já tenho conta: entrar
            </Button>
          </div>
        ) : null}
      </Sheet>
    </section>
  );
}
