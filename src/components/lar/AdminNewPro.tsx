// Painel: cadastrar a diarista que tem dificuldade com o app. Ela só precisa entrar e escolher o PIN dela.
import { Check, Copy, MessageCircle, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CityPicker, ExtraCitiesPicker, NeighborhoodPicker } from "@/components/lar/PlaceFields";
import { MAX_PRICE } from "@/components/lar/PriceStepper";
import { ChipToggle } from "@/components/lar/ProfileFields";
import { adminError } from "@/lib/admin";
import { isPhoneLogin, loginLabel, loginLink } from "@/lib/loginId";
import { getServiceTypes } from "@/lib/market";
import { firstName, maskPhone, normalizeServices, serviceType, slugify, validPhone, validPixKey, validSlug, whatsappLink, type PixKeyType } from "@/lib/model";
import { placeKey } from "@/lib/places";
import { callApi } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const input = "min-h-12 w-full rounded-2xl border-2 border-mist bg-card px-3 text-[17px] focus:border-primary focus:outline-none";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type PixChoice = PixKeyType | "depois";
const PIX: { value: PixChoice; label: string; placeholder: string }[] = [
  { value: "depois", label: "Ela coloca depois", placeholder: "" },
  { value: "celular", label: "Celular", placeholder: "(11) 91234-5678" },
  { value: "cpf", label: "CPF", placeholder: "000.000.000-00" },
  { value: "email", label: "E-mail", placeholder: "voce@email.com" },
  { value: "aleatoria", label: "Chave aleatória", placeholder: "Cole a chave" },
];

interface Created {
  pin: string;
  email: string;
  name: string;
  phone: string;
  slug: string;
}

export function NewProPanel({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  if (created) {
    return (
      <CreatedCard
        created={created}
        onClose={() => {
          setCreated(null);
          setOpen(false);
        }}
        onAnother={() => setCreated(null)}
      />
    );
  }
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-4 text-[17px] font-extrabold text-primary-foreground">
        <UserPlus className="size-5" aria-hidden="true" /> Cadastrar diarista
      </button>
    );
  }
  return (
    <NewProForm
      onCancel={() => setOpen(false)}
      onCreated={(value) => {
        setCreated(value);
        onCreated();
      }}
    />
  );
}

function Label({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[16px] font-extrabold">{title}</span>
      {children}
      {hint ? <span className="text-[14px] font-semibold text-stone">{hint}</span> : null}
    </label>
  );
}

function NewProForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (value: Created) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [hoods, setHoods] = useState<string[]>([]);
  const [extraCities, setExtraCities] = useState<string[]>([]);
  const [rate, setRate] = useState("");
  const [extras, setExtras] = useState<string[]>([]);
  const [pixType, setPixType] = useState<PixChoice>("depois");
  const [pixKey, setPixKey] = useState("");
  const [consent, setConsent] = useState(false);
  const [typesReady, setTypesReady] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getServiceTypes().then(() => setTypesReady(true));
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const services = useMemo(() => normalizeServices(undefined), [typesReady]);
  const floor = serviceType("padrao")?.minPrice ?? 150;
  const price = Number(rate.replace(",", "."));

  const changeCity = (next: string) => {
    if (next && city && placeKey(next) !== placeKey(city)) setHoods([]);
    setCity(next);
  };

  const problem = (): string => {
    if (name.trim().length < 2) return "Escreva o nome dela.";
    if (!validPhone(phone)) return "Confira o WhatsApp, com DDD.";
    if (email.trim() && !EMAIL_RE.test(email.trim())) return "Confira o e-mail, ou deixe em branco.";
    if (city.trim().length < 2) return "Escolha a cidade na lista.";
    if (hoods.length === 0) return "Escolha pelo menos um bairro, uma região ou a cidade toda.";
    if (!(price >= floor && price <= MAX_PRICE)) return `O valor da faxina vai de R$ ${floor} a R$ ${MAX_PRICE}.`;
    if (pixType !== "depois" && !validPixKey(pixKey, pixType)) return "Confira a chave Pix, ou escolha “Ela coloca depois”.";
    if (!consent) return "Marque que ela pediu o cadastro.";
    return "";
  };

  const save = async (useExisting = false) => {
    const issue = problem();
    setError(issue);
    if (issue) return;
    const value = Math.round(price * 100) / 100;
    const base = slugify(name);
    setSaving(true);
    const result = await callApi<Created>("/api/cadastro", {
      method: "POST",
      body: JSON.stringify({
        name: name.trim(),
        phone,
        email: email.trim(),
        city: city.trim(),
        neighborhoods: hoods,
        extra_cities: extraCities,
        daily_rate: value,
        services: services.map((item) => (item.id === "padrao" ? { ...item, price: value, enabled: true } : { ...item, enabled: extras.includes(item.id) })),
        pix_key: pixType === "depois" ? "" : pixKey.trim(),
        pix_key_type: pixType === "depois" ? "celular" : pixType,
        slug: validSlug(base) ? base : `${base.slice(0, 29)}-diarista`.replace(/^-+/, ""),
        consent,
        use_existing: useExisting,
      }),
    });
    setSaving(false);
    if (!result.ok && result.error === "conta_sem_cadastro") {
      if (window.confirm("Já existe uma conta com esse login, mas o cadastro de diarista não foi terminado. Completar essa conta? O PIN antigo deixa de funcionar.")) await save(true);
      return;
    }
    if (!result.ok) return setError(result.error.startsWith("Sem conexão") ? result.error : adminError(result.error));
    onCreated(result.data);
  };

  return (
    <form
      noValidate
      className="card-lar flex flex-col gap-5 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-[22px] font-extrabold">Cadastrar diarista</h3>
          <p className="text-[15px] font-semibold text-stone">Preencha com ela no telefone. No fim, mande o acesso pelo WhatsApp.</p>
        </div>
        <button type="button" onClick={onCancel} aria-label="Fechar cadastro" className="flex size-12 shrink-0 items-center justify-center rounded-full text-stone">
          <X className="size-6" aria-hidden="true" />
        </button>
      </div>

      <Label title="Nome" hint="As clientes vão ver esse nome.">
        <input className={input} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoComplete="off" placeholder="Ex.: Maria da Silva" />
      </Label>
      <Label title="WhatsApp">
        <input className={input} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="off" placeholder="(11) 91234-5678" />
      </Label>
      <Label title="E-mail (se ela tiver)" hint="Sem e-mail, ela entra com o celular e o PIN. Só não recebe os avisos por e-mail.">
        <input className={input} value={email} onChange={(event) => setEmail(event.target.value)} inputMode="email" autoCapitalize="none" autoComplete="off" placeholder="Pode deixar em branco" />
      </Label>

      <CityPicker value={city} onChange={changeCity} label="Cidade onde ela trabalha" inputClassName="min-h-12 text-[17px]" />
      {city ? (
        <div className="flex flex-col gap-4">
          <p className="text-[16px] font-extrabold">Bairros que ela atende</p>
          <NeighborhoodPicker city={city} value={hoods} onChange={setHoods} />
          <ExtraCitiesPicker city={city} value={extraCities} onChange={setExtraCities} />
        </div>
      ) : null}

      <Label title="Quanto ela cobra por uma faxina (R$)" hint={`O mínimo no Lustrei é R$ ${floor}.`}>
        <input className={input} value={rate} onChange={(event) => setRate(event.target.value.replace(/[^\d,.]/g, ""))} inputMode="decimal" placeholder={String(floor)} />
      </Label>

      <fieldset>
        <legend className="mb-2 text-[16px] font-extrabold">Ela também faz (opcional)</legend>
        <div className="flex flex-wrap gap-2">
          {services
            .filter((item) => item.id !== "padrao")
            .map((item) => {
              const on = extras.includes(item.id);
              return (
                <ChipToggle key={item.id} selected={on} onClick={() => setExtras(on ? extras.filter((id) => id !== item.id) : [...extras, item.id])}>
                  {item.name}
                </ChipToggle>
              );
            })}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[16px] font-extrabold">Chave Pix dela</legend>
        <div className="flex flex-wrap gap-2">
          {PIX.map((item) => (
            <ChipToggle
              key={item.value}
              selected={pixType === item.value}
              onClick={() => {
                setPixType(item.value);
                setPixKey(item.value === "celular" ? phone : item.value === "email" ? email.trim() : "");
              }}
            >
              {item.label}
            </ChipToggle>
          ))}
        </div>
        {pixType === "depois" ? (
          <p className="text-[14px] font-semibold text-stone">O app pede a chave na primeira vez que ela entrar.</p>
        ) : (
          <>
            <input
              className={input}
              value={pixKey}
              onChange={(event) => setPixKey(event.target.value)}
              placeholder={PIX.find((item) => item.value === pixType)?.placeholder}
              autoCapitalize="none"
              autoComplete="off"
              aria-label="Chave Pix"
            />
            <p className="text-[14px] font-semibold text-stone">Leia a chave de volta para ela conferir. O dinheiro das faxinas vai direto para essa chave.</p>
          </>
        )}
      </fieldset>

      <label className="flex items-start gap-3 rounded-2xl bg-brand-pale p-3 text-[16px] font-bold">
        <input type="checkbox" className="mt-1 size-6 shrink-0 accent-[var(--primary)]" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        Ela me pediu para fazer este cadastro e conferiu os dados. Os termos de uso ela aceita quando entrar.
      </label>

      {error ? (
        <p role="alert" className="text-[16px] font-bold text-error-deep">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={saving} className="min-h-14 rounded-full bg-success px-4 text-[18px] font-extrabold text-primary-foreground disabled:opacity-60">
        {saving ? "Cadastrando…" : "Cadastrar e criar o PIN"}
      </button>
    </form>
  );
}

function CreatedCard({ created, onClose, onAnother }: { created: Created; onClose: () => void; onAnother: () => void }) {
  const first = firstName(created.name);
  const login = loginLabel(created.email);
  const message =
    `Oi, ${first}! Aqui é do Lustrei. Seu cadastro está pronto.\n\n` +
    `1. Toque neste link: ${loginLink(created.email)}\n` +
    `2. ${isPhoneLogin(created.email) ? "Seu celular" : "Seu e-mail"} já aparece escrito: ${login}\n` +
    `3. Digite o PIN ${created.pin} e toque em Entrar.\n\n` +
    `Depois o app pede para você escolher um PIN só seu. Não passe o PIN para ninguém. Se tiver dúvida, me chame aqui.`;
  const button = "flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[17px] font-extrabold";

  return (
    <div className="card-lar flex flex-col gap-4 border-2 border-success p-4" role="status">
      <p className="flex items-center gap-2 font-display text-[22px] font-extrabold">
        <Check className="size-6 shrink-0 text-success" aria-hidden="true" /> {first} está no Lustrei
      </p>
      <div className="rounded-2xl bg-brand-pale p-4 text-center">
        <p className="break-words text-[16px] font-bold">Ela entra com {login}</p>
        <p className="mt-1 font-display text-[36px] font-extrabold tracking-[0.3em] text-brand-deep">{created.pin}</p>
        <p className="text-[15px] font-semibold text-stone">PIN provisório. Ele não aparece de novo depois que você fechar.</p>
      </div>
      <a href={whatsappLink(created.phone, message)} target="_blank" rel="noopener noreferrer" className={cn(button, "bg-success text-primary-foreground")}>
        <MessageCircle className="size-5" aria-hidden="true" /> Mandar no WhatsApp
      </a>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard.writeText(message).then(
            () => toast.success("Mensagem copiada"),
            () => toast.error("Não deu para copiar."),
          )
        }
        className={cn(button, "border-2 border-mist bg-card text-primary")}
      >
        <Copy className="size-5" aria-hidden="true" /> Copiar a mensagem
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onAnother} className={cn(button, "border-2 border-mist bg-card")}>
          Outra
        </button>
        <button type="button" onClick={onClose} className={cn(button, "border-2 border-mist bg-card")}>
          Fechar
        </button>
      </div>
    </div>
  );
}
