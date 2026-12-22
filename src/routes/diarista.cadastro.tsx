import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronRight, ClipboardList, QrCode, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { WelcomeIllustration } from "@/components/lar/illustrations";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { CityField, NeighborhoodPicker, PixFields, SlugField } from "@/components/lar/ProfileFields";
import { Button, Field, inputClass } from "@/components/lar/ui";
import { DEFAULT_SLOTS, DEFAULT_WORK_DAYS, normalizeServices, serviceType, PLAN_PRICE, TRIAL_DAYS, formatBRL, maskPhone, slugify, validPhone, validPixKey, type PixKeyType } from "@/lib/model";
import { tagMyProfile } from "@/lib/origin";
import { claimPendingReferral, pendingReferral, REFERRAL_TRIAL_DAYS } from "@/lib/referral";
import { useStore } from "@/lib/store";
import { runTransition } from "@/lib/transitions";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/diarista/cadastro")({ component: Cadastro });

type Step = "inicio" | "dados" | "preco";
const ORDER: Step[] = ["inicio", "dados", "preco"];

function Cadastro() {
  useTitle("Boas-vindas · Lustrei");
  const { data, mode, saveProfile, refresh } = useStore();
  const invited = Boolean(pendingReferral());
  const profile = data.profile;
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(profile?.name ? "dados" : "inicio");
  const [name, setName] = useState(profile?.name ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [city, setCity] = useState(profile?.city ?? "");
  const [neighborhoods, setNeighborhoods] = useState<string[]>(profile?.neighborhoods ?? []);
  const [slug, setSlug] = useState(profile?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(profile?.slug));
  const [slugOk, setSlugOk] = useState(false);
  const [dailyRate, setDailyRate] = useState(profile?.dailyRate ? String(profile.dailyRate) : "");
  const [pixType, setPixType] = useState<PixKeyType>(profile?.pixKeyType ?? "celular");
  const [pixKey, setPixKey] = useState(profile?.pixKey ?? "");
  const [pixCity, setPixCity] = useState(profile?.pixCity ?? "");
  const baseServices = normalizeServices(profile?.services, profile?.dailyRate);
  const [extras, setExtras] = useState<string[]>(() => baseServices.filter((service) => service.enabled && service.id !== "padrao").map((service) => service.id));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const price = Number(dailyRate.replace(",", "."));
  const floor = serviceType("padrao")?.minPrice ?? 150;
  const stepNumber = ORDER.indexOf(step);

  const goTo = (next: Step) => {
    const back = ORDER.indexOf(next) < ORDER.indexOf(step);
    runTransition(() => setStep(next), back ? "back" : "forward");
    window.scrollTo({ top: 0 });
  };

  const onName = (value: string) => {
    setName(value);
    if (!slugTouched) setSlug(slugify(value));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === "dados") {
      const next: Record<string, string> = {};
      if (name.trim().length < 2) next.name = "Escreva seu nome.";
      if (!validPhone(phone)) next.phone = "Confira o celular com DDD.";
      if (!slugOk) next.slug = "Escolha um endereço disponível.";
      if (city.trim().length < 2) next.city = "Escreva a cidade onde você trabalha.";
      if (neighborhoods.length === 0) next.neighborhoods = "Adicione pelo menos um bairro.";
      setErrors(next);
      if (Object.keys(next).length === 0) goTo("preco");
      return;
    }
    const next: Record<string, string> = {};
    if (!(price >= floor && price < 10000)) next.price = `Coloque quanto você cobra pela faxina padrão. O mínimo do Lustrei é R$ ${floor}.`;
    if (!validPixKey(pixKey, pixType)) next.pix = "Confira a chave Pix.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setSaving(true);
    const padraoPrice = Math.round(price * 100) / 100;
    const services = baseServices.map((service) =>
      service.id === "padrao" ? { ...service, price: padraoPrice, enabled: true } : { ...service, enabled: extras.includes(service.id) },
    );
    const error = await saveProfile({
      name: name.trim(),
      phone,
      slug,
      city: city.trim(),
      neighborhoods,
      dailyRate: padraoPrice,
      services,
      pixKey: pixKey.trim(),
      pixKeyType: pixType,
      pixCity: pixCity.trim() || city.trim() || "São Paulo",
      workDays: profile?.workDays ?? DEFAULT_WORK_DAYS,
      slots: profile?.slots ?? DEFAULT_SLOTS,
    });
    setSaving(false);
    if (error) {
      toast.error(error);
      if (error.includes("link")) goTo("dados");
      return;
    }
    const inviter = mode === "live" ? await claimPendingReferral(slug) : null;
    if (mode === "live") void tagMyProfile();
    toast.success(
      inviter
        ? `Pronto! Com o convite da ${inviter}, você tem ${REFERRAL_TRIAL_DAYS} dias grátis.`
        : "Pronto! Agora é só responder as solicitações da sua cidade.",
    );
    if (inviter) await refresh();
    navigate({ to: "/diarista/pedidos" });
  };

  if (step === "inicio") {
    return (
      <div className="relative flex min-h-screen flex-col overflow-hidden bg-linear-to-b from-night via-brand-deep to-primary px-5 pb-8 pt-28 text-primary-foreground sm:min-h-[900px]">
        <WelcomeIllustration className="mx-auto w-full max-w-[260px]" />
        <h1 className="mt-4 font-display text-[36px] font-extrabold leading-tight">Seu trabalho, do seu jeito</h1>
        <p className="mt-2 text-[19px] text-brand-soft">Clientes, agenda e Pix num lugar só.</p>
        <ul className="mt-6 flex flex-col gap-3">
          {[
            { icon: ClipboardList, text: "Solicitações de faxina da sua cidade" },
            { icon: Users, text: "Clientes, agenda e avaliações num lugar só" },
            { icon: QrCode, text: "Pix direto na sua conta, sem comissão" },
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
          {invited ? REFERRAL_TRIAL_DAYS : TRIAL_DAYS} dias grátis{invited ? " com o convite" : ""}. Depois, {formatBRL(PLAN_PRICE)} por mês. Cancele quando quiser.
        </p>
        <Button variant="manga" className="mt-auto min-h-16 text-[21px]" icon={<ChevronRight className="size-6" aria-hidden="true" />} onClick={() => goTo("dados")}>
          Começar
        </Button>
      </div>
    );
  }

  return (
    <div className="pb-8">
      <section className="relative overflow-hidden bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-28 text-primary-foreground">
        <p className="text-[17px] font-bold text-brand-soft">Passo {stepNumber} de 2</p>
        <h1 className="mt-2 max-w-[290px] font-display text-[34px] font-extrabold leading-tight">{step === "dados" ? "Quem é você?" : "Quanto você cobra?"}</h1>
        <p className="mt-2 max-w-[280px] text-[18px] text-brand-soft">{step === "dados" ? "As clientes vão ver isso." : "É o preço que já vem preenchido quando você responde. Muda quando quiser."}</p>
        <div className="mt-5 flex gap-2" aria-hidden="true">
          {[1, 2].map((item) => (
            <span key={item} className={cn("h-2 w-20 rounded-full transition-colors duration-300", item <= stepNumber ? "bg-sol" : "bg-card/35")} />
          ))}
        </div>
        <WelcomeIllustration className="pointer-events-none absolute -right-12 top-28 w-44 opacity-90" />
      </section>

      <form onSubmit={submit} className="flex flex-col gap-4 px-5 pt-5" noValidate>
        {step === "dados" ? (
          <>
            <Field label="Seu nome" error={errors.name}>
              <input className={inputClass} value={name} onChange={(event) => onName(event.target.value)} autoComplete="name" maxLength={80} />
            </Field>
            <Field label="Seu celular (WhatsApp)" error={errors.phone}>
              <input className={inputClass} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} autoComplete="tel" inputMode="tel" placeholder="(11) 91234-5678" />
            </Field>
            <SlugField
              value={slug}
              onChange={(value) => {
                setSlugTouched(true);
                setSlug(value);
              }}
              onValidity={setSlugOk}
            />
            <CityField value={city} onChange={setCity} error={errors.city} />
            <NeighborhoodPicker value={neighborhoods} onChange={setNeighborhoods} />
            {errors.neighborhoods ? <p className="text-[17px] font-bold text-error">{errors.neighborhoods}</p> : null}
            <Button type="submit">Continuar</Button>
          </>
        ) : (
          <>
            <Field label="Faxina padrão, a casa toda (R$)" error={errors.price}>
              <input className={inputClass} value={dailyRate} onChange={(event) => setDailyRate(event.target.value.replace(/[^\d,.]/g, ""))} inputMode="decimal" placeholder="180" />
              <span className="text-[15px] font-bold text-stone">Mínimo do Lustrei: R$ {floor}.</span>
            </Field>
            <fieldset>
              <legend className="mb-2 text-[17px] font-bold">Você também faz?</legend>
              <div className="flex flex-col gap-2">
                {baseServices
                  .filter((service) => service.id !== "padrao")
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
                        <span className={cn("text-[17px] font-extrabold", on ? "text-primary" : "text-stone")}>{on ? `✓ R$ ${service.price}` : "Não"}</span>
                      </button>
                    );
                  })}
              </div>
              <p className="mt-2 text-[16px] font-bold text-stone">Depois você muda os preços em Eu, Meus serviços.</p>
            </fieldset>
            <PixFields type={pixType} value={pixKey} city={pixCity} error={errors.pix} onType={setPixType} onValue={setPixKey} onCity={setPixCity} />
            <Button type="submit" variant="success" sending={saving}>
              Pronto, começar
            </Button>
            <Button variant="ghost" onClick={() => goTo("dados")}>
              Voltar ao passo 1
            </Button>
          </>
        )}
      </form>
    </div>
  );
}
