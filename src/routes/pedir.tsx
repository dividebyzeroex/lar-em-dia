import { residentMemory } from "@/lib/partners";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { Building2, Check, ChevronRight, Clock3, Heart, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChoiceRow, ProSummary, Section, Shell, StepTop } from "@/components/lar/ClientShell";
import { HousePicker } from "@/components/lar/HouseDetails";
import { CepField, CityPicker, NeighborhoodSelect } from "@/components/lar/PlaceFields";
import { Waitlist } from "@/components/lar/Waitlist";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { getClientAccount } from "@/lib/clientAccount";
import { isWholeCity } from "@/lib/places";
import { findPrelaunch, notOpenYet, prelaunchCities, type PrelaunchCity } from "@/lib/launch";
import { createOpenRequest, getClientMemory, getPublicProfile, getServiceTypes, isDemoMarket, type PublicProfile } from "@/lib/market";
import { addDays, dayInfo, DEFAULT_HOUSE, FREQUENCIES, formatBRLShort, hour, houseRooms, houseSize, MAX_PER_CLIENT_WEEK, SERVICE_TYPES, START_TIMES, todayKey, validPhone, maskPhone, type ServiceType } from "@/lib/model";
import { findHood, neighborhoodsOf } from "@/lib/places";
import { runTransition } from "@/lib/transitions";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/pedir")({
  validateSearch: (search: Record<string, unknown>): { tipo?: string; diarista?: string } => ({
    ...(typeof search.tipo === "string" ? { tipo: search.tipo } : {}),
    ...(typeof search.diarista === "string" && /^[a-z0-9-]{2,40}$/.test(search.diarista) ? { diarista: search.diarista } : {}),
  }),
  component: Pedir,
});

type Step = "tipo" | "quando" | "casa" | "dados";
const DAYS_AHEAD = 21;

function Pedir() {
  useTitle("Solicitar faxina · Lustrei");
  const { tipo, diarista } = Route.useSearch();
  const navigate = useNavigate();
  const memory = getClientMemory();
  // Morador que veio da página do condomínio: endereço do prédio já preenchido.
  const [resident] = useState(residentMemory);
  const sameBuilding = Boolean(resident && memory?.neighborhood === resident.neighborhood && memory.address);
  const [types, setTypes] = useState<ServiceType[]>(SERVICE_TYPES);
  const [step, setStep] = useState<Step>(tipo ? "quando" : "tipo");
  const [serviceId, setServiceId] = useState(tipo ?? "padrao");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [house, setHouse] = useState(memory?.house ?? DEFAULT_HOUSE);
  const [frequency, setFrequency] = useState(FREQUENCIES[0]!);
  const [city, setCity] = useState(resident?.city || memory?.city || "");
  const [neighborhood, setNeighborhood] = useState(resident?.neighborhood || memory?.neighborhood || "");
  const [address, setAddress] = useState(sameBuilding || !resident ? (memory?.address ?? "") : resident.street ? `${resident.street}, apto ` : "");
  const [name, setName] = useState(memory?.name ?? "");
  const [phone, setPhone] = useState(memory?.phone ?? "");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const demo = isDemoMarket();
  // Cidades em pré-lançamento: a cliente entra na lista de espera.
  const [prelaunch, setPrelaunch] = useState<PrelaunchCity[]>([]);
  const [otherCity, setOtherCity] = useState(false);
  // Bairro que a lista de espera confirmou como atendido (nome escrito de outro jeito).
  const [clearedArea, setClearedArea] = useState("");
  // Pedido direto para uma diarista (link da página dela).
  const [directPro, setDirectPro] = useState<PublicProfile | null>(null);

  useEffect(() => {
    if (!diarista) return setDirectPro(null);
    void getPublicProfile(diarista).then((found) => {
      if (!found || !found.active) {
        if (found) toast(`${found.fullName.split(" ")[0]} não está recebendo pedidos agora. Você pode pedir para as diaristas da região.`);
        return setDirectPro(null);
      }
      setDirectPro(found);
      setCity((value) => value || found.city);
    });
  }, [diarista]);

  useEffect(() => {
    // Cidade toda no piloto: a cliente pede normalmente, sem escolher bairro antes.
    void prelaunchCities().then((list) => setPrelaunch(list.filter((item) => !isWholeCity(item.pilot))));
  }, []);

  // Já sabemos o bairro (pedido anterior, conta ou página do prédio) e ele é atendido: não pergunta de novo.
  const knownArea = Boolean(findPrelaunch(prelaunch, city)) && !notOpenYet(prelaunch, city, neighborhood);
  useEffect(() => {
    if (knownArea) setOtherCity(true);
  }, [knownArea]);

  useEffect(() => {
    void getServiceTypes().then(setTypes);
    // Cliente com conta: o pedido já sai preenchido com os dados dela.
    void getClientAccount().then((account) => {
      if (!account) return;
      setName((value) => value || account.name);
      setPhone((value) => value || account.phone);
      setCity((value) => value || account.city);
      setNeighborhood((value) => value || account.neighborhood);
      setAddress((value) => value || account.address);
      if (account.house && !memory?.house) setHouse(account.house);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const offered = directPro ? types.filter((item) => directPro.services.some((service) => service.id === item.id)) : types;
  const shownTypes = offered.length > 0 ? offered : types;
  const type = types.find((item) => item.id === serviceId) ?? types[0]!;
  const directFirst = directPro ? directPro.fullName.trim().split(/\s+/)[0] : "";
  const days = Array.from({ length: DAYS_AHEAD }, (_, index) => addDays(todayKey(), index + 1));

  const moveTo = (next: Step, back = false) => {
    runTransition(() => setStep(next), back ? "back" : "forward");
    window.scrollTo({ top: 0 });
  };

  const submit = async () => {
    const next: Record<string, string> = {};
    if (city.trim().length < 2) next.city = "Escreva e toque na sua cidade na lista.";
    if (neighborhood.trim().length < 2) next.neighborhood = "Escreva seu bairro.";
    if (name.trim().length < 2) next.name = "Escreva seu nome.";
    if (!validPhone(phone)) next.phone = "Confira o celular com DDD.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    if (notOpenYet(prelaunch, city, neighborhood) && neighborhood.trim() !== clearedArea) {
      setOtherCity(false);
      window.scrollTo({ top: 0 });
      return;
    }
    setSending(true);
    const result = await createOpenRequest({
      name: name.trim(),
      phone,
      city: city.trim(),
      neighborhood: neighborhood.trim(),
      address: address.trim(),
      date,
      start,
      serviceId: type.id,
      size: houseSize(house),
      rooms: houseRooms(house),
      house,
      frequency,
      notes: notes.trim(),
      ...(directPro ? { directSlug: directPro.slug } : {}),
    });
    setSending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    void navigate({ to: "/pedido/$id", params: { id: result.id } });
  };

  return (
    <Shell demo={demo}>
      <div key={step} className="vt-screen route-enter flex flex-1 flex-col bg-foam" data-speech>
        {step === "tipo" ? <SiteNotice audience="clientes" className="m-4 mb-0" /> : null}
        {resident ? (
          <p className="mx-4 mt-4 flex items-center gap-2 rounded-2xl bg-brand-pale px-4 py-3 text-[15px] font-extrabold text-primary">
            <Building2 className="size-5 shrink-0" aria-hidden="true" /> Pedido de morador · {resident.name}
          </p>
        ) : null}
        {prelaunch.length > 0 && !otherCity ? (
          <Waitlist
            cities={prelaunch}
            initial={{ name, phone, city, neighborhood }}
            serviceId={tipo}
            onOpenCity={(chosen, area) => {
              if (chosen) setCity(chosen);
              if (area) {
                setNeighborhood(area);
                setClearedArea(area);
              }
              setOtherCity(true);
            }}
          />
        ) : step === "tipo" ? (
          <>
            {directPro ? (
              <div className="bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-6 text-primary-foreground">
                <p className="flex items-center gap-2 text-[15px] font-extrabold text-sol">
                  <Heart className="size-4" aria-hidden="true" /> Pedido direto
                </p>
                <h1 className="mt-2 font-display text-[32px] font-extrabold leading-tight">Peça sua faxina para {directFirst}.</h1>
                <div className="mt-3 rounded-2xl bg-card p-3 text-foreground">
                  <ProSummary pro={directPro} />
                </div>
                <p className="mt-3 text-[17px] font-semibold text-brand-soft">Só {directFirst} recebe. Ela responde com o preço e você confirma.</p>
                <button
                  type="button"
                  onClick={() => void navigate({ to: "/pedir", search: tipo ? { tipo } : {}, replace: true })}
                  className="mt-3 min-h-11 text-[16px] font-extrabold underline underline-offset-4"
                >
                  Prefiro ver todas as diaristas
                </button>
              </div>
            ) : (
            <div className="bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-6 text-primary-foreground">
              <p className="flex items-center gap-2 text-[15px] font-extrabold text-sol">
                <ShieldCheck className="size-4" aria-hidden="true" /> Diaristas avaliadas, preço justo
              </p>
              <h1 className="mt-2 font-display text-[32px] font-extrabold leading-tight">Solicite sua faxina. Escolha quem vai.</h1>
              <p className="mt-2 text-[17px] font-semibold text-brand-soft">Você vê as diaristas disponíveis no dia, com o preço e a nota de cada uma, e escolhe.</p>
              <Link to="/minha-conta" className="mt-4 flex min-h-12 items-center gap-2 rounded-2xl bg-card/15 px-4 text-[16px] font-extrabold">
                {memory && memory.requests.length > 0 ? "Meus pedidos e minha conta" : "Já pediu antes? Entrar na minha conta"} <ChevronRight className="ml-auto size-5" aria-hidden="true" />
              </Link>
            </div>
            )}
            <Section title="Qual faxina?">
              <div className="flex flex-col gap-2">
                {shownTypes.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setServiceId(item.id);
                      moveTo("quando");
                    }}
                    className="flex min-h-[76px] items-center gap-3 rounded-[22px] border-2 border-mist bg-card px-3 text-left shadow-[0_2px_0_var(--nevoa)] transition hover:border-primary active:scale-[0.97]"
                  >
                    <ServiceIcon icon={item.icon} className="size-11" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[18px] font-extrabold">{item.name}</span>
                      <span className="block text-[14px] font-bold text-stone">{item.description}</span>
                    </span>
                    <span className="text-right">
                      <span className="block text-[12px] font-extrabold text-stone">a partir de</span>
                      <span className="font-display text-[20px] font-extrabold text-primary">{formatBRLShort(item.minPrice)}</span>
                    </span>
                  </button>
                ))}
              </div>
              <p className="flex items-start gap-2 rounded-2xl bg-card p-3 text-[15px] font-bold text-stone">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                Existe um valor mínimo para cada faxina, para ninguém trabalhar por menos do que vale.
              </p>
            </Section>
          </>
        ) : step === "quando" ? (
          <>
            <StepTop title="Quando?" subtitle={type.name} onBack={() => moveTo("tipo", true)} />
            <Section title="Qual dia?">
              <div className="grid grid-cols-4 gap-2">
                {days.map((key) => {
                  const info = dayInfo(key);
                  const active = key === date;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDate(key)}
                      aria-label={info.long}
                      className={cn(
                        "flex min-h-[72px] flex-col items-center justify-center rounded-2xl border-2 transition active:scale-[0.95]",
                        active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card",
                      )}
                    >
                      <span className="text-[14px] font-extrabold">{info.weekdayShort}</span>
                      <span className="font-display text-[24px] font-extrabold leading-none">{info.day}</span>
                      <span className="text-[12px] font-extrabold text-stone">{info.monthShort}</span>
                    </button>
                  );
                })}
              </div>
            </Section>
            {date ? (
              <section className="bubble-in flex flex-col gap-3 px-5 pb-8">
                <h2 className="flex items-center gap-2 font-display text-[24px] font-extrabold">
                  <Clock3 className="size-6 text-primary" aria-hidden="true" /> Que horas a diarista chega?
                </h2>
                <div className="grid grid-cols-3 gap-2">
                  {START_TIMES.map((time) => (
                    <button
                      key={time}
                      type="button"
                      onClick={() => {
                        setStart(time);
                        moveTo("casa");
                      }}
                      className={cn("min-h-14 rounded-2xl border-2 text-[20px] font-extrabold transition active:scale-[0.95]", time === start ? "border-primary bg-brand-pale" : "border-mist bg-card")}
                    >
                      {hour(time)}
                    </button>
                  ))}
                </div>
                <p className="text-[15px] font-bold text-stone">{type.name} leva umas {type.hours} horas.</p>
              </section>
            ) : null}
          </>
        ) : step === "casa" ? (
          <>
            <StepTop title="Sua casa" subtitle={`${type.name} · ${dayInfo(date).short}, ${hour(start)}`} onBack={() => moveTo("quando", true)} />
            <div className="flex flex-col gap-5 px-5 pb-8 pt-5">
              <HousePicker value={house} onChange={setHouse} />
              <Button client className="min-h-14 text-[18px]" icon={<ChevronRight className="size-5" aria-hidden="true" />} onClick={() => moveTo("dados")}>
                Continuar
              </Button>
            </div>
          </>
        ) : (
          <>
            <StepTop title="Seus dados" subtitle={`${type.name} · ${dayInfo(date).short}, ${hour(start)}`} onBack={() => moveTo("casa", true)} />
            <div className="flex flex-col gap-5 px-5 pb-8 pt-5">
              <ChoiceRow label="Com que frequência?" options={FREQUENCIES} value={frequency} onChange={setFrequency} />
              {frequency !== "Só uma vez" ? (
                <p className="rounded-2xl bg-card p-3 text-[15px] font-bold text-stone">
                  Cada diarista faz no máximo {MAX_PER_CLIENT_WEEK} faxinas por semana na mesma casa. Assim a diária continua diária, como manda a lei.
                </p>
              ) : null}
              <div className="card-lar flex flex-col gap-3 p-4">
                <p className="text-[15px] font-extrabold text-stone">Onde é a faxina?</p>
                <CepField
                  inputClassName="min-h-12 text-[17px]"
                  onFound={(info) => {
                    setCity(info.city);
                    void neighborhoodsOf(info.city).then((list) => setNeighborhood(findHood(list, info.neighborhood)?.name ?? info.neighborhood));
                    if (info.street && !address.trim()) setAddress(`${info.street}, `);
                  }}
                />
                <CityPicker value={city} onChange={setCity} error={errors.city} inputClassName="min-h-12 text-[17px]" />
                <NeighborhoodSelect city={city} value={neighborhood} onChange={setNeighborhood} error={errors.neighborhood} inputClassName="min-h-12 text-[17px]" />
                <Field label="Endereço (só a escolhida vê)">
                  <input className={cn(inputClass, "min-h-12 text-[17px]")} value={address} onChange={(event) => setAddress(event.target.value)} autoComplete="street-address" maxLength={200} placeholder="Rua, número, apto" />
                </Field>
              </div>
              <div className="card-lar flex flex-col gap-3 p-4">
                <p className="text-[15px] font-extrabold text-stone">Seus dados. Sem senha e sem cartão.</p>
                <Field label="Seu nome" error={errors.name}>
                  <input className={cn(inputClass, "min-h-12 text-[17px]")} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} />
                </Field>
                <Field label="Seu celular (WhatsApp)" error={errors.phone}>
                  <input className={cn(inputClass, "min-h-12 text-[17px]")} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
                </Field>
                <Field label={directPro ? `Recado para ${directFirst} (opcional)` : "Recado para as diaristas (opcional)"}>
                  <input className={cn(inputClass, "min-h-12 text-[17px]")} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={300} placeholder="Ex.: tenho um gato, a escada é de madeira" />
                </Field>
              </div>
              <p className="flex items-start gap-2 text-[15px] font-bold text-stone">
                <Sparkles className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                {directPro
                  ? `${directFirst} vê seu primeiro nome, o bairro e a casa. Telefone e endereço vão para ela quando você confirmar.`
                  : "As diaristas veem só seu primeiro nome, o bairro e a casa. Telefone e endereço vão só para quem você escolher."}
              </p>
              <Button variant="success" client className="min-h-14 text-[18px]" sending={sending} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void submit()}>
                {directPro ? `Pedir para ${directFirst}` : "Solicitar faxina"}
              </Button>
              <p className="text-center text-[13px] text-stone">
                Ao pedir, você aceita os <Link to="/termos" className="underline">termos</Link> e a <Link to="/privacidade" className="underline">privacidade</Link>.
              </p>
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}
