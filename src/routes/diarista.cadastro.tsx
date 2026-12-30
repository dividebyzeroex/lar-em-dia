import { inStoreApp } from "@/lib/storeApp";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useAppSettings } from "@/lib/settings";
import { useFounderCampaign, useTrialDays } from "@/lib/launch";
import { tagMyClientInvite } from "@/lib/clientInvite";
import { ArrowLeft, Bell, CalendarDays, Check, ChevronRight, ClipboardList, PartyPopper, QrCode, Users } from "lucide-react";
import { HIGH_PRICE, MAX_PRICE } from "@/components/lar/PriceStepper";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { WelcomeIllustration } from "@/components/lar/illustrations";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { ChipToggle, CityField, NeighborhoodPicker, SlugField } from "@/components/lar/ProfileFields";
import { isProCity, isSoonCity } from "@/lib/coverage";
import { areaSummary, placeKey } from "@/lib/places";
import { Button, inputClass } from "@/components/lar/ui";
import {
  DEFAULT_SLOTS,
  DEFAULT_WORK_DAYS,
  firstName,
  formatBRL,
  maskPhone,
  normalizeServices,
  PLAN_PRICE,
  PROFESSIONS,
  professionOf,
  serviceType,
  slugify,
  mobileProblem,
  validPixKey,
  type PixKeyType,
} from "@/lib/model";
import { tagMyProfile } from "@/lib/origin";
import { claimPendingPartner, pendingPartner } from "@/lib/partners";
import { claimPendingReferral, pendingReferral } from "@/lib/referral";
import { useStore } from "@/lib/store";
import { runTransition } from "@/lib/transitions";
import { ACCOUNT_STEPS, endJourney, inJourney } from "@/lib/signupJourney";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/cadastro")({
  // Link de convite já com a profissão: /diarista/cadastro?profissao=montagem
  validateSearch: (search: Record<string, unknown>): { profissao?: string } =>
    typeof search.profissao === "string" && PROFESSIONS.some((item) => item.id === search.profissao) ? { profissao: search.profissao } : {},
  component: Cadastro,
});

// Uma pergunta por tela. "inicio" e "pronto" não contam como passo.
type Step = "inicio" | "nome" | "profissao" | "whatsapp" | "cidade" | "bairros" | "preco" | "extras" | "pix" | "conferir" | "pronto";
const STEPS: Step[] = ["nome", "profissao", "whatsapp", "cidade", "bairros", "preco", "extras", "pix", "conferir"];
const ORDER: Step[] = ["inicio", ...STEPS, "pronto"];
const DRAFT_KEY = "lustrei-cadastro-rascunho";
const QUICK_PRICES = [150, 180, 200, 250];

const PIX_TYPES: { value: PixKeyType; label: string; placeholder: string; numeric: boolean }[] = [
  { value: "celular", label: "Meu celular", placeholder: "(11) 91234-5678", numeric: true },
  { value: "cpf", label: "Meu CPF", placeholder: "000.000.000-00", numeric: true },
  { value: "email", label: "Meu e-mail", placeholder: "voce@email.com", numeric: false },
  { value: "aleatoria", label: "Chave aleatória", placeholder: "Cole a chave aqui", numeric: false },
];

interface Draft {
  step?: Step;
  name?: string;
  profession?: string;
  phone?: string;
  city?: string;
  neighborhoods?: string[];
  extraCities?: string[];
  dailyRate?: string;
  extras?: string[];
  pixType?: PixKeyType;
  pixKey?: string;
  slug?: string;
}

function readDraft(): Draft {
  try {
    return JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "{}") as Draft;
  } catch {
    return {};
  }
}

function Cadastro() {
  const { trialDays, referralTrialDays } = useAppSettings();
  // No lançamento valem os dias da Fundadora, e eles só começam no primeiro pedido respondido.
  const TRIAL_DAYS = useTrialDays() ?? trialDays;
  const REFERRAL_TRIAL_DAYS = Math.max(referralTrialDays, TRIAL_DAYS);
  const founder = Boolean(useFounderCampaign());
  useTitle("Cadastro · Lustrei");
  const { data, mode, saveProfile, refresh } = useStore();
  const invited = Boolean(pendingReferral() || pendingPartner());
  const profile = data.profile;
  const navigate = useNavigate();
  const draft = useRef<Draft>(typeof window === "undefined" ? {} : readDraft()).current;
  const baseServices = normalizeServices(profile?.services, profile?.dailyRate);
  const { profissao } = Route.useSearch();
  // Profissão de quem já tem cadastro: a do serviço principal ligado. Sem nada, diarista.
  const savedProfession =
    profile?.name && !baseServices.some((service) => service.enabled && service.id === "padrao")
      ? PROFESSIONS.find((item) => baseServices.some((service) => service.enabled && service.id === item.main))?.id
      : undefined;
  const [profession, setProfession] = useState(draft.profession ?? profissao ?? savedProfession ?? "diarista");
  const prof = professionOf(profession);
  const isDiarista = prof.id === "diarista";
  const mainType = serviceType(prof.main);
  // Como o trabalho aparece nas frases: "faxina" para a diarista, o nome do serviço para os outros.
  const job = isDiarista ? "faxina" : (mainType?.name ?? "serviço").toLowerCase();
  // Na diarista, o passo dos outros tipos de faxina; nos outros, não tem.
  const order = ORDER.filter((item) => isDiarista || item !== "extras");
  const steps = STEPS.filter((item) => isDiarista || item !== "extras");

  const journey = useRef(typeof window !== "undefined" && inJourney()).current;
  const offset = journey ? ACCOUNT_STEPS : 0;
  // Cadastrada pelo suporte sem a chave Pix: só falta isso.
  const onlyPix = Boolean(profile?.name && profile.phone && profile.city && profile.slug && profile.neighborhoods.length > 0 && !profile.pixKey);
  const [step, setStep] = useState<Step>(() => (draft.step && draft.step !== "pronto" ? draft.step : onlyPix ? "pix" : profile?.name || journey ? "nome" : "inicio"));
  const [name, setName] = useState(draft.name ?? profile?.name ?? "");
  const [phone, setPhone] = useState(draft.phone ?? profile?.phone ?? "");
  const [city, setCity] = useState(draft.city ?? profile?.city ?? "");
  const [neighborhoods, setNeighborhoods] = useState<string[]>(draft.neighborhoods ?? profile?.neighborhoods ?? []);
  const [extraCities, setExtraCities] = useState<string[]>(draft.extraCities ?? profile?.extraCities ?? []);
  // Trocou de cidade: os bairros da outra cidade não valem mais.
  const lastCity = useRef(city);
  const changeCity = (next: string) => {
    if (next && lastCity.current && placeKey(next) !== placeKey(lastCity.current)) setNeighborhoods([]);
    if (next) lastCity.current = next;
    setCity(next);
  };
  const [dailyRate, setDailyRate] = useState(draft.dailyRate ?? (profile?.dailyRate ? String(profile.dailyRate) : ""));
  const [extras, setExtras] = useState<string[]>(
    () => draft.extras ?? baseServices.filter((service) => service.enabled && service.id !== "padrao").map((service) => service.id),
  );
  const [pixType, setPixType] = useState<PixKeyType>(draft.pixType ?? profile?.pixKeyType ?? "celular");
  const [pixKey, setPixKey] = useState(draft.pixKey ?? profile?.pixKey ?? "");
  const [slug, setSlug] = useState(draft.slug ?? profile?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(draft.slug ?? profile?.slug));
  const [slugOk, setSlugOk] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [inviter, setInviter] = useState<string | null>(null);

  const price = Number(dailyRate.replace(",", "."));
  const floor = mainType?.minPrice ?? 150;
  const quickPrices = isDiarista ? QUICK_PRICES : [0, 30, 60, 100].map((add) => Math.ceil((floor + add) / 10) * 10);
  const stepIndex = steps.indexOf(step);
  const pixInfo = PIX_TYPES.find((item) => item.value === pixType) ?? PIX_TYPES[0]!;

  // Guarda o que já foi preenchido: se fechar o app no meio, continua de onde parou.
  useEffect(() => {
    if (step === "pronto") return;
    const value: Draft = { step, name, profession, phone, city, neighborhoods, extraCities, dailyRate, extras, pixType, pixKey, slug: slugTouched ? slug : undefined };
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(value));
  }, [step, name, profession, phone, city, neighborhoods, extraCities, dailyRate, extras, pixType, pixKey, slug, slugTouched]);

  // O link da página nasce do nome; só muda sozinho enquanto ela não mexer nele.
  useEffect(() => {
    if (!slugTouched) setSlug(slugify(name));
  }, [name, slugTouched]);

  // Chave Pix "celular": já sugere o WhatsApp que ela digitou.
  useEffect(() => {
    if (step === "pix" && pixType === "celular" && !pixKey && phone) setPixKey(phone);
  }, [step, pixType, pixKey, phone]);

  const goTo = (next: Step) => {
    const back = order.indexOf(next) < order.indexOf(step);
    setError("");
    runTransition(() => setStep(next), back ? "back" : "forward");
    window.scrollTo({ top: 0 });
  };
  const goBack = () => {
    const index = order.indexOf(step);
    if (index > 0) goTo(order[index - 1]!);
  };

  const check = (): string => {
    switch (step) {
      case "nome":
        return name.trim().length < 2 ? "Escreva seu nome." : name.includes("@") ? "Aqui vai o seu nome, não o e-mail." : "";
      case "whatsapp":
        return mobileProblem(phone);
      case "cidade":
        return isProCity(city) ? "" : "Toque na cidade onde você trabalha.";
      case "bairros":
        return neighborhoods.length === 0 ? "Escolha pelo menos um bairro, uma região ou a cidade toda." : "";
      case "preco":
        if (!(price >= floor)) return `Coloque um valor a partir de R$ ${floor}.`;
        return price <= MAX_PRICE ? "" : `R$ ${price} é muito alto para ${isDiarista ? "uma faxina" : "um serviço"}. Confira se não sobrou um zero.`;
      case "pix":
        return validPixKey(pixKey, pixType) ? "" : "Confira a chave Pix.";
      case "conferir":
        return slugOk ? "" : "Escolha outro endereço para a sua página.";
      default:
        return "";
    }
  };

  const save = async () => {
    setSaving(true);
    const padraoPrice = Math.round(price * 100) / 100;
    // O serviço principal leva o preço. A diarista marca os outros tipos de faxina; os outros profissionais fazem só os da profissão.
    const services = baseServices.map((service) =>
      service.id === prof.main
        ? { ...service, price: padraoPrice, enabled: true }
        : { ...service, enabled: isDiarista ? extras.includes(service.id) : prof.services.includes(service.id) },
    );
    const problem = await saveProfile({
      name: name.trim(),
      phone,
      slug,
      city: city.trim(),
      neighborhoods,
      extraCities,
      dailyRate: padraoPrice,
      services,
      pixKey: pixKey.trim(),
      pixKeyType: pixType,
      pixCity: profile?.pixCity || city.trim() || "São Paulo",
      workDays: profile?.workDays ?? DEFAULT_WORK_DAYS,
      slots: profile?.slots ?? DEFAULT_SLOTS,
    });
    if (problem) {
      setSaving(false);
      setError(problem);
      return;
    }
    const colleague = mode === "live" ? await claimPendingReferral(slug) : null;
    const partner = mode === "live" && !colleague ? await claimPendingPartner() : null;
    const who = colleague ?? partner;
    if (mode === "live") {
      void tagMyProfile();
      void tagMyClientInvite();
    }
    if (who) await refresh();
    setInviter(colleague ? `da ${colleague}` : partner ? `de ${partner}` : null);
    window.localStorage.removeItem(DRAFT_KEY);
    endJourney();
    setSaving(false);
    goTo("pronto");
  };

  const next = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const problem = check();
    if (problem) {
      setError(problem);
      return;
    }
    if (step === "conferir") {
      await save();
      return;
    }
    goTo(order[order.indexOf(step) + 1]!);
  };

  if (step === "inicio") {
    return (
      <div className="relative flex min-h-screen flex-col overflow-hidden bg-linear-to-b from-night via-brand-deep to-primary px-5 pb-8 pt-28 text-primary-foreground sm:min-h-[900px]" data-speech>
        <WelcomeIllustration className="mx-auto w-full max-w-[240px]" />
        <h1 className="mt-4 font-display text-[36px] font-extrabold leading-tight">Vamos criar seu cadastro</h1>
        <p className="mt-2 text-[19px] text-brand-soft">Uma pergunta por tela. Leva uns 3 minutos.</p>
        <ul className="mt-6 flex flex-col gap-3">
          {[
            { icon: ClipboardList, text: isDiarista ? "Pedidos de faxina da sua cidade" : "Pedidos de clientes da sua cidade" },
            { icon: Users, text: "Suas clientes e sua agenda" },
            { icon: QrCode, text: "Pix direto na sua conta" },
          ].map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 rounded-2xl bg-card/12 p-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sol text-night">
                <Icon className="size-6" aria-hidden="true" />
              </span>
              <span className="text-[18px] font-extrabold">{text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-[17px] font-bold text-sol">
          {invited ? REFERRAL_TRIAL_DAYS : TRIAL_DAYS} dias grátis{invited ? " com o convite" : ""}. {inStoreApp ? "Depois deles, é preciso ter um plano para responder pedidos." : `Depois, ${formatBRL(PLAN_PRICE)} por mês, se você quiser continuar.`} {isDiarista ? "O dinheiro das faxinas é todo seu." : "O dinheiro do seu trabalho é todo seu."}
        </p>
        <Button variant="manga" className="mt-auto min-h-16 text-[21px]" icon={<ChevronRight className="size-6" aria-hidden="true" />} onClick={() => goTo("nome")}>
          Começar
        </Button>
      </div>
    );
  }

  if (step === "pronto") {
    const trial = inviter ? REFERRAL_TRIAL_DAYS : TRIAL_DAYS;
    const soon = isSoonCity(city);
    return (
      <div className="relative flex min-h-screen flex-col overflow-hidden bg-linear-to-b from-night via-brand-deep to-primary px-5 pb-8 pt-28 text-primary-foreground sm:min-h-[900px]" data-speech>
        <span className="mx-auto flex size-24 items-center justify-center rounded-full bg-sol text-night">
          <PartyPopper className="size-12" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-center font-display text-[36px] font-extrabold leading-tight">Tudo pronto, {firstName(name)}!</h1>
        <p className="mt-2 text-center text-[19px] text-brand-soft">
          {inviter ? `Com o convite ${inviter}, você tem ${trial} dias grátis.` : `Você tem ${trial} dias grátis para experimentar.`}
          {!isDiarista && mainType?.active === false
            ? " Eles só começam quando o seu serviço abrir para as clientes."
            : founder || soon
              ? " Eles só começam quando você responder ao primeiro pedido."
              : ""}
        </p>
        <ol className="mb-6 mt-6 flex flex-col gap-3">
          {[
            { icon: ClipboardList, text: soon ? `Os pedidos em ${city} ainda não começaram. Avisamos você quando abrirem.` : `Quando chegar um pedido de ${job}, ele aparece em Pedidos.` },
            { icon: Check, text: soon ? "Quando chegar um pedido, toque em “Quero fazer” e mande seu preço." : "Toque em “Quero fazer” e mande seu preço." },
            { icon: CalendarDays, text: `Se a cliente escolher você, ${isDiarista ? "a faxina" : "o serviço"} entra na sua agenda.` },
            { icon: Bell, text: soon ? "Ligue os avisos para o celular tocar no dia da abertura." : "Ligue os avisos para o celular tocar quando chegar pedido." },
          ].map(({ icon: Icon, text }, index) => (
            <li key={text} className="flex items-center gap-3 rounded-2xl bg-card/12 p-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-sol text-[19px] font-extrabold text-night" aria-hidden="true">
                {index + 1}
              </span>
              <span className="flex-1 text-[18px] font-bold">{text}</span>
              <Icon className="size-6 shrink-0 text-sol" aria-hidden="true" />
            </li>
          ))}
        </ol>
        <Button
          variant="manga"
          className="mt-auto min-h-16 text-[21px]"
          icon={<ChevronRight className="size-6" aria-hidden="true" />}
          onClick={() => {
            toast.success(isDiarista ? "Bem-vinda ao Lustrei!" : "Boas-vindas ao Lustrei!");
            navigate({ to: "/diarista" });
          }}
        >
          Ir para a minha tela inicial
        </Button>
      </div>
    );
  }

  const screens: Record<Exclude<Step, "inicio" | "pronto">, { title: string; help: string; body: ReactNode; skip?: boolean; cta?: string }> = {
    nome: {
      title: "Como você se chama?",
      help: "As clientes vão ver esse nome.",
      body: (
        <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} placeholder="Ex.: Maria da Silva" aria-label="Seu nome" autoFocus />
      ),
    },
    profissao: {
      title: "O que você faz?",
      help: "Escolha o seu trabalho principal. É dele que chegam os seus pedidos.",
      body: (
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Sua profissão">
          {PROFESSIONS.map((item) => {
            const on = item.id === profession;
            const icon = serviceType(item.main)?.icon ?? "sparkles";
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setProfession(item.id);
                  // O preço da outra profissão não vale para esta.
                  if (item.id !== profession) setDailyRate("");
                }}
                className={cn(
                  "flex min-h-16 items-center gap-3 rounded-[20px] border-2 bg-card px-3 text-left transition active:scale-[0.97]",
                  on ? "border-primary bg-brand-pale" : "border-mist",
                )}
              >
                <ServiceIcon icon={icon} muted={!on} className="size-10" />
                <span className="flex-1 text-[18px] font-extrabold">{item.label}</span>
                <span className={cn("flex size-9 items-center justify-center rounded-full border-2", on ? "border-primary bg-primary text-primary-foreground" : "border-mist")}>
                  {on ? <Check className="size-5" aria-hidden="true" /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ),
    },
    whatsapp: {
      title: "Qual é o seu WhatsApp?",
      help: "É por ele que as clientes falam com você.",
      body: (
        <input
          className={inputClass}
          value={phone}
          onChange={(event) => setPhone(maskPhone(event.target.value))}
          autoComplete="tel"
          inputMode="tel"
          placeholder="(11) 91234-5678"
          aria-label="Seu WhatsApp com DDD"
          autoFocus
        />
      ),
    },
    cidade: {
      title: "Em qual cidade você trabalha?",
      help: `É dessa cidade que chegam os seus pedidos de ${job}.`,
      body: <CityField value={city} onChange={changeCity} />,
    },
    bairros: {
      title: "Em quais bairros?",
      help: "Marque uma região inteira, procure bairro por bairro ou marque a cidade toda.",
      body: (
        <div className="flex flex-col gap-6">
          <NeighborhoodPicker city={city} value={neighborhoods} onChange={setNeighborhoods} />
        </div>
      ),
    },
    preco: {
      title: isDiarista ? "Quanto você cobra por uma faxina?" : "Quanto você cobra, no mínimo?",
      help: isDiarista
        ? "Faxina da casa toda. A cliente vê “a partir de” com este valor. Você pode mudar o preço em cada pedido."
        : `${mainType?.name ?? "Serviço"}: o valor de um serviço pequeno. A cliente vê “a partir de” com ele. Você manda o preço certo em cada pedido.`,
      body: (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {quickPrices.filter((value) => value >= floor).map((value) => (
              <ChipToggle key={value} selected={price === value} onClick={() => setDailyRate(String(value))}>
                R$ {value}
              </ChipToggle>
            ))}
          </div>
          <label className="flex flex-col gap-2 text-[17px] font-bold">
            Outro valor
            <div className="flex items-center overflow-hidden rounded-2xl border-2 border-mist bg-card focus-within:border-primary">
              <span className="shrink-0 pl-4 text-[18px] font-extrabold text-stone">R$</span>
              <input
                className="min-h-14 w-full bg-transparent px-2 text-[20px] font-extrabold focus:outline-none"
                value={dailyRate}
                onChange={(event) => setDailyRate(event.target.value.replace(/[^\d,.]/g, ""))}
                inputMode="decimal"
                placeholder={String(floor)}
              />
            </div>
          </label>
          {price > HIGH_PRICE && price <= MAX_PRICE ? (
            <p className="rounded-xl bg-sol-tint px-3 py-2 text-[16px] font-bold text-warning">R$ {price} por {isDiarista ? "faxina" : "serviço"} é um valor alto. Confira se não sobrou um zero.</p>
          ) : null}
          <p className="text-[16px] font-bold text-stone">O mínimo no Lustrei é R$ {floor}.</p>
        </div>
      ),
    },
    extras: {
      title: "Você também faz estes serviços?",
      help: "Toque nos que você faz. Se não fizer nenhum, toque em Continuar.",
      skip: true,
      body: (
        <div className="flex flex-col gap-2">
          {baseServices
            .filter((service) => service.id !== "padrao" && prof.services.includes(service.id))
            .map((service) => {
              const on = extras.includes(service.id);
              return (
                <button
                  key={service.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setExtras((current) => (on ? current.filter((id) => id !== service.id) : [...current, service.id]))}
                  className={cn(
                    "flex min-h-16 items-center gap-3 rounded-[20px] border-2 bg-card px-3 text-left transition active:scale-[0.97]",
                    on ? "border-primary bg-brand-pale" : "border-mist",
                  )}
                >
                  <ServiceIcon icon={service.icon} muted={!on} className="size-10" />
                  <span className="flex-1 text-[18px] font-extrabold">{service.name}</span>
                  <span className={cn("flex size-9 items-center justify-center rounded-full border-2", on ? "border-primary bg-primary text-primary-foreground" : "border-mist")}>
                    {on ? <Check className="size-5" aria-hidden="true" /> : null}
                  </span>
                </button>
              );
            })}
          <p className="text-[16px] font-bold text-stone">Os preços destes serviços você ajusta depois, em Eu → Serviços e preços.</p>
        </div>
      ),
    },
    pix: {
      title: "Onde você quer receber o Pix?",
      help: `O dinheiro ${isDiarista ? "das faxinas" : "do seu trabalho"} cai direto na sua conta. O Lustrei não fica com nada.`,
      body: (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo da chave Pix">
            {PIX_TYPES.map((item) => (
              <ChipToggle
                key={item.value}
                selected={item.value === pixType}
                onClick={() => {
                  setPixType(item.value);
                  setPixKey(item.value === "celular" ? phone : "");
                }}
              >
                {item.label}
              </ChipToggle>
            ))}
          </div>
          <label className="flex flex-col gap-2 text-[17px] font-bold">
            Sua chave Pix
            <input
              className={inputClass}
              value={pixKey}
              onChange={(event) => setPixKey(event.target.value)}
              placeholder={pixInfo.placeholder}
              inputMode={pixInfo.numeric ? "numeric" : pixType === "email" ? "email" : "text"}
              autoCapitalize="none"
            />
          </label>
        </div>
      ),
    },
    conferir: {
      title: "Confira se está tudo certo",
      help: "Toque em Mudar se quiser corrigir alguma coisa.",
      cta: "Está tudo certo",
      body: (
        <div className="flex flex-col gap-3">
          <ul className="card-lar flex flex-col divide-y-2 divide-mist px-4">
            {(
              [
                ["Nome", name.trim(), "nome"],
                ["O que faz", prof.label, "profissao"],
                ["WhatsApp", phone, "whatsapp"],
                ["Cidade", city.trim(), "cidade"],
                ["Onde atende", areaSummary(neighborhoods, city.trim(), extraCities), "bairros"],
                [isDiarista ? "Faxina" : `${mainType?.name ?? "Serviço"}, a partir de`, price ? formatBRL(price) : "", "preco"],
                ...(isDiarista
                  ? [
                      [
                        "Também faz",
                        baseServices
                          .filter((service) => extras.includes(service.id))
                          .map((service) => service.name)
                          .join(", ") || "Só faxina",
                        "extras",
                      ],
                    ]
                  : []),
                ["Pix", pixKey, "pix"],
              ] as [string, string, Step][]
            ).map(([label, value, target]) => (
              <li key={label} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold text-stone">{label}</span>
                  <span className="block break-words text-[18px] font-extrabold">{value}</span>
                </span>
                <button type="button" onClick={() => goTo(target)} className="min-h-12 shrink-0 rounded-xl px-3 text-[17px] font-extrabold text-primary">
                  Mudar
                </button>
              </li>
            ))}
          </ul>
          <SlugField
            value={slug}
            onChange={(value) => {
              setSlugTouched(true);
              setSlug(value);
            }}
            onValidity={setSlugOk}
          />
          <p className="text-[16px] font-bold text-stone">É o link da sua página com suas avaliações. Já criamos pelo seu nome.</p>
        </div>
      ),
    },
  };
  const screen = screens[step];

  return (
    <div className="flex min-h-[calc(100vh-1px)] flex-col pb-6">
      <section className="bg-linear-to-br from-primary to-brand-deep px-5 pb-6 pt-28 text-primary-foreground" data-speech>
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={goBack} className="-ml-2 flex min-h-12 items-center gap-1 rounded-xl px-2 text-[17px] font-extrabold text-brand-soft">
            <ArrowLeft className="size-6" aria-hidden="true" /> Voltar
          </button>
          <p className="text-[17px] font-bold text-brand-soft">
            Passo {stepIndex + 1 + offset} de {steps.length + offset}
          </p>
        </div>
        <div className={cn("mt-3 flex", offset ? "gap-1" : "gap-1.5")} aria-hidden="true">
          {Array.from({ length: steps.length + offset }, (_, index) => (
            <span key={index} className={cn("h-2 flex-1 rounded-full transition-colors duration-300", index <= stepIndex + offset ? "bg-sol" : "bg-card/35")} />
          ))}
        </div>
        <h1 className="mt-5 font-display text-[32px] font-extrabold leading-tight">{screen.title}</h1>
        <p className="mt-2 text-[18px] text-brand-soft">{screen.help}</p>
      </section>

      <form onSubmit={next} className="flex flex-1 flex-col gap-4 px-5 pt-5" noValidate>
        {screen.body}
        {error ? (
          <p role="alert" className="text-[17px] font-bold text-error">
            {error}
          </p>
        ) : null}
        <div className="mt-auto flex flex-col gap-2 pt-4">
          <Button type="submit" variant={step === "conferir" ? "success" : "primary"} sending={saving} icon={step === "conferir" ? undefined : <ChevronRight className="size-6" aria-hidden="true" />}>
            {screen.cta ?? (screen.skip && extras.length === 0 ? "Não faço, continuar" : "Continuar")}
          </Button>
        </div>
      </form>
    </div>
  );
}
