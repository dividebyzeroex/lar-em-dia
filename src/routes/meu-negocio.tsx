import { AddressParts } from "@/components/lar/AddressCard";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BriefcaseBusiness, CalendarDays, ChevronRight, CreditCard, KeyRound, Loader2, LogOut, MapPin, MessageCircle, Pencil, Plus, QrCode, Sparkles, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Section, Shell, StepTop } from "@/components/lar/ClientShell";
import { HousePicker } from "@/components/lar/HouseDetails";
import { PinAuth } from "@/components/lar/PinAuth";
import { CepField, NeighborhoodSelect } from "@/components/lar/PlaceFields";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { TermsGate } from "@/components/lar/TermsGate";
import { Badge, Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { addressFormProblem, addressFromCep } from "@/lib/address";
import { turnList } from "@/lib/home";
import { BUSINESS_KINDS, businessPlan, kindInfo, myBusiness, removePlace, requestForPlace, saveBusiness, savePlace, type Business, type BusinessKind, type BusinessPlace, type BusinessRequest } from "@/lib/business";
import { SUPPORT_WHATSAPP } from "@/lib/config";
import { isServedCity, SERVED_CITY } from "@/lib/coverage";
import { timesToday } from "@/lib/days";
import { getServiceTypes } from "@/lib/market";
import { addDays, dayInfo, formatBRLShort, hour, houseSummary, maskPhone, mobileProblem, onlyDigits, openExternal, SERVICE_TYPES, START_TIMES, todayKey, TURN_ID, whatsappLink, type HouseDetails } from "@/lib/model";
import { findHood, neighborhoodsOf } from "@/lib/places";
import { useAppSettings } from "@/lib/settings";
import { useStore } from "@/lib/store";
import { liveEnabled } from "@/lib/supabase";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/meu-negocio")({
  validateSearch: (search: Record<string, unknown>): { tipo?: BusinessKind; plano?: "ok" | "pix" } => ({
    ...(BUSINESS_KINDS.some((item) => item.id === search.tipo) ? { tipo: search.tipo as BusinessKind } : {}),
    ...(search.plano === "ok" || search.plano === "pix" ? { plano: search.plano } : {}),
  }),
  component: MeuNegocio,
});

const small = cn(inputClass, "min-h-12 text-[17px]");
const KIND_KEY = "lustrei-empresa-tipo";
const dateText = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

function MeuNegocio() {
  useTitle("Meu negócio · Lustrei");
  const { mode, status } = useStore();
  const { tipo } = Route.useSearch();
  // Entrar ou criar a conta troca de página: o tipo escolhido na página anterior espera aqui.
  useEffect(() => {
    if (tipo) window.sessionStorage.setItem(KIND_KEY, tipo);
  }, [tipo]);

  if (!liveEnabled || mode === "demo") {
    return (
      <Shell demo>
        <div className="flex flex-col gap-4 px-5 py-8">
          <h1 className="font-display text-[32px] font-extrabold leading-tight">Meu negócio</h1>
          <p className="text-[18px] font-bold">A área de empresas funciona só no Lustrei de verdade, fora da demonstração.</p>
          <Link to="/negocios" className="text-[18px] font-extrabold text-primary underline">
            Ver como funciona
          </Link>
        </div>
      </Shell>
    );
  }
  if (status === "loading") return <Loading />;
  if (status === "signed-out") return <PinAuth audience="empresa" initialStep={tipo ? "criar" : "entrar"} />;
  return <Area />;
}

function Loading() {
  return (
    <Shell demo={false}>
      <div className="flex flex-1 items-center justify-center text-primary" role="status">
        <Loader2 className="size-10 animate-spin" aria-hidden="true" />
        <span className="sr-only">Carregando</span>
      </div>
    </Shell>
  );
}

function Area() {
  const navigate = useNavigate();
  const { plano, tipo } = Route.useSearch();
  const { signOut } = useStore();
  const [business, setBusiness] = useState<Business | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [place, setPlace] = useState<BusinessPlace | "novo" | null>(null);
  const [editing, setEditing] = useState(false);
  const [waiting, setWaiting] = useState(Boolean(plano));

  const load = useCallback(async () => {
    const found = await myBusiness();
    setFailed(found === undefined);
    if (found !== undefined) setBusiness(found);
    return found;
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Voltou do pagamento: espera o aviso do Stripe por alguns segundos.
  useEffect(() => {
    if (!plano) return;
    let alive = true;
    void (async () => {
      for (let round = 0; alive && round < 10; round += 1) {
        const found = await load();
        if (found && (plano === "pix" ? found.paidUntil : found.subscribed || found.paidUntil)) break;
        await new Promise((resolve) => window.setTimeout(resolve, 2500));
      }
      if (!alive) return;
      setWaiting(false);
      void navigate({ to: "/meu-negocio", replace: true });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plano]);

  if (business === undefined) {
    if (!failed) return <Loading />;
    return (
      <Shell demo={false}>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <p className="text-[18px] font-bold">Não conseguimos carregar. Confira a internet.</p>
          <Button client onClick={() => void load()}>
            Tentar de novo
          </Button>
        </div>
      </Shell>
    );
  }

  if (business === null) {
    const saved = tipo ?? (window.sessionStorage.getItem(KIND_KEY) as BusinessKind | null);
    return (
      <Shell demo={false}>
        <TermsGate kind="empresa" />
        <div className="flex flex-col gap-4 px-5 pb-8 pt-6">
          <h1 className="font-display text-[32px] font-extrabold leading-tight">Conte sobre a sua empresa</h1>
          <BusinessForm initial={null} startKind={BUSINESS_KINDS.some((item) => item.id === saved) ? saved : null} onSaved={() => void load()} />
        </div>
      </Shell>
    );
  }

  const info = kindInfo(business.kind);
  if (asking !== null && business.places.length > 0) return <Ask business={business} placeId={asking} onBack={() => setAsking(null)} />;

  const open = business.requests.filter((item) => item.status === "aberto" || (item.status === "aceito" && item.jobStatus !== "paga" && item.jobStatus !== "cancelada" && item.date >= addDays(todayKey(), -2)));
  const past = business.requests.filter((item) => !open.includes(item)).slice(0, 30);

  return (
    <Shell demo={false}>
      <TermsGate kind="empresa" />
      <div className="flex flex-col gap-5 px-5 pb-8 pt-6">
        <div>
          <p className="text-[16px] font-bold text-stone">{info.title}</p>
          <h1 className="font-display text-[32px] font-extrabold leading-tight">{business.name}</h1>
        </div>

        {business.blocked ? <p className="rounded-3xl bg-sol-tint p-4 text-[17px] font-bold">O acesso da empresa está parado. Fale com o suporte do Lustrei.</p> : null}
        {waiting ? (
          <p className="flex items-center gap-3 rounded-3xl bg-brand-pale p-4 text-[17px] font-extrabold text-brand-deep" role="status">
            <Loader2 className="size-6 shrink-0 animate-spin" aria-hidden="true" /> Confirmando o pagamento…
          </p>
        ) : null}

        {!business.blocked && business.places.length > 0 ? (
          <Button client className="min-h-16 text-[20px]" icon={<Plus className="size-6" aria-hidden="true" />} onClick={() => setAsking(business.places.length === 1 ? business.places[0]!.id : "")}>
            Pedir faxina
          </Button>
        ) : null}

        {open.length > 0 ? <Requests title="Em andamento" items={open} /> : null}

        <section className="flex flex-col gap-3" aria-labelledby="locais-title">
          <h2 id="locais-title" className="px-1 text-[18px] font-extrabold text-stone">{info.places}</h2>
          {business.places.map((item) => (
            <button key={item.id} type="button" onClick={() => setPlace(item)} className="card-lar flex items-center gap-3 p-4 text-left transition active:scale-[0.98]">
              <MapPin className="size-7 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-[18px] font-extrabold">{item.name}</span>
                <span className="block text-[15px] font-bold text-stone">
                  {item.neighborhood}
                  {item.house ? ` · ${houseSummary(item.house)}` : ""}
                </span>
              </span>
              <Pencil className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="sr-only">Mudar</span>
            </button>
          ))}
          {business.places.length === 0 ? <p className="card-lar p-4 text-[17px] font-bold">Comece pelo endereço. Você cadastra uma vez só.</p> : null}
          <Button client variant={business.places.length === 0 ? "primary" : "secondary"} className="min-h-14 text-[18px]" icon={<Plus className="size-5" aria-hidden="true" />} onClick={() => setPlace("novo")}>
            Cadastrar {info.place}
          </Button>
        </section>

        <CostSection business={business} />
        <PlanSection business={business} onChanged={() => void load()} />

        {past.length > 0 ? <Requests title="Histórico" items={past} /> : null}

        <section className="card-lar flex flex-col px-4 py-1">
          <Row icon={Pencil} label="Dados da empresa" onClick={() => setEditing(true)} />
          {SUPPORT_WHATSAPP ? <Row icon={MessageCircle} label="Falar com o Lustrei" onClick={() => openExternal(whatsappLink(SUPPORT_WHATSAPP, `Oi! Sou da empresa ${business.name} e preciso de ajuda com o Lustrei.`))} /> : null}
          <Row icon={KeyRound} label="Trocar meu PIN" onClick={() => navigate({ to: "/novo-pin", search: { para: "empresa" } })} />
          <Row icon={LogOut} label="Sair" onClick={() => void signOut().then(() => navigate({ to: "/negocios" }))} />
          <Row icon={Trash2} label="Excluir minha conta" onClick={() => void navigate({ to: "/excluir-conta" })} />
        </section>
      </div>

      <Sheet open={place !== null} title={place === "novo" ? `Cadastrar ${info.place}` : place ? place.name : ""} onClose={() => setPlace(null)}>
        {place !== null ? (
          <PlaceForm
            key={place === "novo" ? "novo" : place.id}
            kind={business.kind}
            planned={hasPlan(business)}
            initial={place === "novo" ? null : place}
            onDone={() => {
              setPlace(null);
              void load();
            }}
          />
        ) : null}
      </Sheet>
      <Sheet open={editing} title="Dados da empresa" onClose={() => setEditing(false)}>
        <BusinessForm
          initial={business}
          startKind={business.kind}
          onSaved={() => {
            setEditing(false);
            void load();
          }}
        />
      </Sheet>
    </Shell>
  );
}

function Row({ icon: Icon, label, onClick }: { icon: typeof LogOut; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-14 items-center gap-3 border-b border-mist/70 text-left text-[17px] font-extrabold last:border-0">
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-5 text-stone" aria-hidden="true" />
    </button>
  );
}

function BusinessForm({ initial, startKind, onSaved }: { initial: Business | null; startKind: BusinessKind | null; onSaved: () => void }) {
  const [kind, setKind] = useState<BusinessKind | null>(startKind);
  const [name, setName] = useState(initial?.name ?? "");
  const [doc, setDoc] = useState(initial?.doc ?? "");
  const [contactName, setContactName] = useState(initial?.contactName ?? "");
  const [phone, setPhone] = useState(maskPhone(initial?.phone ?? ""));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);

  const save = async () => {
    const next: Record<string, string> = {};
    if (!kind) next.kind = "Escolha uma opção.";
    if (name.trim().length < 2) next.name = "Escreva o nome.";
    if (![0, 11, 14].includes(onlyDigits(doc).length)) next.doc = "Confira os números, ou deixe em branco.";
    if (contactName.trim().length < 2) next.contact = "Escreva seu nome.";
    if (mobileProblem(phone)) next.phone = mobileProblem(phone);
    setErrors(next);
    if (Object.keys(next).length > 0 || !kind) return;
    setSending(true);
    const problem = await saveBusiness({ kind, name, doc, contactName, phone });
    setSending(false);
    if (problem) return void toast.error(problem);
    toast.success("Dados salvos.");
    onSaved();
  };

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[17px] font-extrabold">O que você tem?</legend>
        {BUSINESS_KINDS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={kind === item.id}
            onClick={() => setKind(item.id)}
            className={cn("flex min-h-16 flex-col justify-center rounded-2xl border-2 px-4 py-2 text-left transition active:scale-[0.98]", kind === item.id ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card")}
          >
            <span className="text-[18px] font-extrabold">{item.title}</span>
            <span className="text-[15px] font-bold text-stone">{item.text}</span>
          </button>
        ))}
        {errors.kind ? <p className="text-[15px] font-bold text-error">{errors.kind}</p> : null}
      </fieldset>
      <Field label="Nome da empresa ou do negócio" error={errors.name}>
        <input className={small} value={name} onChange={(event) => setName(event.target.value)} autoComplete="organization" maxLength={80} />
      </Field>
      <Field label="CNPJ ou CPF (se quiser)" error={errors.doc}>
        <input className={small} value={doc} onChange={(event) => setDoc(event.target.value.slice(0, 20))} inputMode="numeric" />
      </Field>
      <Field label="Seu nome" error={errors.contact}>
        <input className={small} value={contactName} onChange={(event) => setContactName(event.target.value)} autoComplete="name" maxLength={80} />
      </Field>
      <Field label="Seu celular (WhatsApp)" error={errors.phone}>
        <input className={small} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
      </Field>
      <p className="text-[15px] font-bold text-stone">A diarista escolhida fala com você neste número.</p>
      <Button client className="min-h-14 text-[18px]" sending={sending} onClick={() => void save()}>
        {initial ? "Salvar" : "Continuar"}
      </Button>
    </div>
  );
}

function PlaceForm({ kind, planned, initial, onDone }: { kind: BusinessKind; planned: boolean; initial: BusinessPlace | null; onDone: () => void }) {
  const info = kindInfo(kind);
  const [name, setName] = useState(initial?.name ?? "");
  const [neighborhood, setNeighborhood] = useState(initial?.neighborhood ?? "");
  const [address, setAddress] = useState(initial?.address ?? "");
  const [house, setHouse] = useState<HouseDetails>(initial?.house ? { ...initial.house, extras: [] } : { bedrooms: kind === "negocio" ? 0 : 1, livingRooms: 1, bathrooms: 1, extras: [] });
  const [access, setAccess] = useState(initial?.access ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);

  const save = async () => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Dê um nome para você reconhecer.";
    if (neighborhood.trim().length < 2) next.neighborhood = "Escolha o bairro.";
    if (addressFormProblem(address)) next.address = addressFormProblem(address);
    setErrors(next);
    if (Object.keys(next).length > 0) return void toast.error("Falta preencher um campo. Veja o aviso em vermelho.");
    setSending(true);
    const problem = await savePlace({ id: initial?.id ?? null, name, neighborhood, address, house, access, notes });
    setSending(false);
    if (problem) return void toast.error(problem);
    toast.success("Salvo.");
    onDone();
  };

  const remove = async () => {
    if (!initial || !window.confirm(`Tirar ${initial.name} da lista? As faxinas já marcadas continuam.`)) return;
    const problem = await removePlace(initial.id);
    if (problem) return void toast.error(problem);
    onDone();
  };

  return (
    <div className="flex flex-col gap-4">
      <Field label="Nome (só você vê)" error={errors.name}>
        <input className={small} value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder={info.example} />
      </Field>
      <CepField
        inputClassName="min-h-12 text-[17px]"
        onFound={(found) => {
          if (!isServedCity(found.city)) return void toast.error(`Por enquanto, atendemos só ${SERVED_CITY}.`);
          void neighborhoodsOf(found.city).then((list) => setNeighborhood(findHood(list, found.neighborhood)?.name ?? found.neighborhood));
          setAddress((value) => addressFromCep(value, found.street));
        }}
      />
      <NeighborhoodSelect city={SERVED_CITY} value={neighborhood} onChange={(value) => { setNeighborhood(value); setErrors((current) => ({ ...current, neighborhood: "" })); }} error={errors.neighborhood} inputClassName="min-h-12 text-[17px]" />
      <div>
        <AddressParts value={address} onChange={(value) => { setAddress(value); setErrors((current) => ({ ...current, address: "" })); }} auto={false} error={errors.address} />
        <p className="mt-2 text-[15px] font-bold text-stone">Só quem for fazer a faxina vê o endereço.</p>
      </div>
      <HousePicker value={house} onChange={setHouse} extras={[]} title={kind === "negocio" ? "Como é o local?" : "Como é o imóvel?"} />
      <Field label="Como a diarista entra?" note="Só quem for fazer a faxina vê isto.">
        <textarea className={cn(small, "min-h-20 py-3")} value={access} onChange={(event) => setAccess(event.target.value)} maxLength={300} placeholder="Ex.: pegar a chave na portaria" />
      </Field>
      <Field label="O que toda diarista precisa saber">
        <textarea className={cn(small, "min-h-20 py-3")} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={200} placeholder="Ex.: trocar a roupa de cama. Produtos no local." />
      </Field>
      <p className="text-[15px] font-bold text-stone">Neste último campo, não escreva endereço nem senha: todas as diaristas que recebem o pedido podem ler.</p>
      {kind === "temporada" && planned && !initial ? <p className="rounded-2xl bg-sol-tint p-3 text-[16px] font-bold">Cada imóvel conta no plano por mês. O novo entra a partir do próximo pagamento.</p> : null}
      <Button client className="min-h-14 text-[18px]" sending={sending} onClick={() => void save()}>
        Salvar
      </Button>
      {initial ? (
        <Button client variant="ghost" icon={<Trash2 className="size-5" aria-hidden="true" />} onClick={() => void remove()}>
          Tirar da lista
        </Button>
      ) : null}
    </div>
  );
}

/** Tem plano por mês em andamento, no cartão ou no Pix. */
const hasPlan = (business: Business) => business.subscribed || Boolean(business.paidUntil && business.paidUntil >= todayKey());

function CostSection({ business }: { business: Business }) {
  const { feeAgency, feeBusiness } = useAppSettings();
  const agency = business.kind === "imobiliaria";
  const word = agency ? "limpeza" : "faxina";
  const full = agency ? feeAgency : feeBusiness;
  if (hasPlan(business)) return null;
  const trial = business.active && business.trialEndsAt ? new Date(business.trialEndsAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
  return (
    <section className="card-lar flex flex-col gap-2 p-5" aria-labelledby="custo-title">
      <h2 id="custo-title" className="text-[20px] font-extrabold">Quanto custa</h2>
      {full > 0 ? (
        <>
          <p>
            <span className="font-display text-[34px] font-extrabold leading-none text-primary">{formatBRLShort(full)}</span> <span className="text-[17px] font-bold text-stone">por {word}, para o Lustrei</span>
          </p>
          {trial ? (
            <p className="text-[17px] font-extrabold text-success">Até {trial}, você não paga esta taxa.</p>
          ) : business.freeLeft > 0 ? (
            <p className="text-[17px] font-extrabold text-success">{business.freeLeft === 1 ? `A sua próxima ${word} é sem taxa.` : `As suas próximas ${business.freeLeft} ${word}s são sem taxa.`}</p>
          ) : null}
          <p className="text-[16px] font-bold">Você só paga quando escolher a diarista. Se a {word} não acontecer, devolvemos.</p>
        </>
      ) : (
        <p className="text-[17px] font-bold">Por enquanto, o Lustrei não cobra taxa por {word}.</p>
      )}
      <p className="text-[16px] font-bold text-stone">O valor da faxina é à parte, pago aqui na hora de escolher a diarista.</p>
    </section>
  );
}

function PlanSection({ business, onChanged }: { business: Business; onChanged: () => void }) {
  const { bizRental, bizOffice, bizPlan } = useAppSettings();
  const [busy, setBusy] = useState("");
  const run = async (action: "assinar" | "pix" | "portal" | "retomar" | "cancelar") => {
    if (action === "cancelar" && !window.confirm("Cancelar o plano? Ele vale até o fim do mês já pago.")) return;
    setBusy(action);
    const result = await businessPlan(action);
    if (result.ok && result.data.url) return void window.location.assign(result.data.url);
    setBusy("");
    if (!result.ok) return void toast.error(result.error);
    toast.success(action === "cancelar" ? "Plano cancelado. Ele vale até o fim do mês já pago." : "Pronto! O plano continua.");
    onChanged();
  };

  if (business.kind === "imobiliaria" || (!bizPlan && !hasPlan(business))) return null;

  const count = Math.max(1, business.places.length);
  const rental = business.kind === "temporada";
  const price = rental ? bizRental * count : bizOffice;
  const paid = business.paidUntil && business.paidUntil >= todayKey() ? business.paidUntil : null;
  const needsPlace = rental && business.places.length === 0;
  const onlyPix = !business.subscribed && Boolean(paid);
  return (
    <section className={cn("card-lar flex flex-col gap-3 p-5", business.paymentIssue && "border-2 border-primary")} aria-labelledby="plano-title">
      <h2 id="plano-title" className="flex items-center gap-2 text-[20px] font-extrabold">
        <BriefcaseBusiness className="size-6 text-primary" aria-hidden="true" /> {hasPlan(business) ? "Seu plano" : "Plano por mês, se quiser"}
      </h2>
      {business.paymentIssue ? <p className="rounded-2xl bg-sol-tint p-3 text-[16px] font-bold">{business.paymentIssue}</p> : null}
      <p>
        <span className="font-display text-[34px] font-extrabold leading-none text-primary">{formatBRLShort(price)}</span> <span className="text-[17px] font-bold text-stone">por mês{rental ? ` · ${count} ${count === 1 ? "imóvel" : "imóveis"} de ${formatBRLShort(bizRental)}` : ""}</span>
      </p>
      <p className="text-[16px] font-bold text-stone">
        Com o plano, você não paga taxa por faxina.{" "}
        {paid && !business.subscribed ? `Pago até ${dateText(paid)}. ` : ""}
        {business.subscribed ? (business.cancelAt ? `Cancelado. Vale até ${dateText(business.cancelAt)}. ` : "Renova todo mês no cartão. ") : ""}
        O valor da faxina é à parte, pago aqui na hora de escolher a diarista.
      </p>
      {needsPlace ? (
        <p className="rounded-2xl bg-brand-pale p-3 text-[16px] font-bold text-brand-deep">Cadastre o primeiro imóvel. Depois, o pagamento aparece aqui.</p>
      ) : business.subscribed ? (
        <>
          {business.cancelAt ? (
            <Button client sending={busy === "retomar"} onClick={() => void run("retomar")}>
              Continuar com o plano
            </Button>
          ) : null}
          <Button client variant="secondary" sending={busy === "portal"} icon={<CreditCard className="size-5" aria-hidden="true" />} onClick={() => void run("portal")}>
            Cartão e recibos
          </Button>
          {business.cancelAt ? null : (
            <button type="button" onClick={() => void run("cancelar")} className="min-h-11 text-[16px] font-extrabold text-stone underline underline-offset-4">
              Cancelar o plano
            </button>
          )}
        </>
      ) : (
        <>
          <Button client sending={busy === "assinar"} disabled={busy !== ""} icon={<CreditCard className="size-5" aria-hidden="true" />} onClick={() => void run("assinar")}>
            Pagar todo mês no cartão
          </Button>
          <Button client variant="secondary" sending={busy === "pix"} disabled={busy !== ""} icon={<QrCode className="size-5" aria-hidden="true" />} onClick={() => void run("pix")}>
            {onlyPix ? "Pagar mais 1 mês no Pix" : "Pagar 1 mês no Pix"}
          </Button>
          {business.trialEndsAt || business.paidUntil ? <p className="text-[15px] font-bold text-stone">Pode pagar antes: o mês novo só começa quando acabarem os dias que você já tem.</p> : null}
        </>
      )}
    </section>
  );
}

function Requests({ title, items }: { title: string; items: BusinessRequest[] }) {
  const label = (item: BusinessRequest): { text: string; tone: "new" | "waiting" | "confirmed" | "absence" | "verified" } =>
    item.status === "aberto"
      ? item.answers > 0
        ? { text: "ESCOLHA A DIARISTA", tone: "new" }
        : { text: "ESPERANDO RESPOSTAS", tone: "waiting" }
      : item.status === "cancelado"
        ? { text: "CANCELADO", tone: "absence" }
        : item.status === "expirado"
          ? { text: "ENCERRADO", tone: "absence" }
          : item.jobStatus === "paga"
            ? { text: "FEITA", tone: "verified" }
            : item.jobStatus === "cancelada" || item.jobStatus === "falta"
              ? { text: "NÃO ACONTECEU", tone: "absence" }
              : { text: "CONFIRMADA", tone: "confirmed" };
  return (
    <section className="flex flex-col gap-3">
      <h2 className="px-1 text-[18px] font-extrabold text-stone">{title}</h2>
      {items.map((item) => {
        const badge = label(item);
        return (
          <Link key={item.id} to="/pedido/$id" params={{ id: item.id }} className="card-lar flex items-center gap-3 p-4 transition active:scale-[0.98]">
            <CalendarDays className="size-7 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-[18px] font-extrabold">{item.place || item.service}</span>
              <span className="block text-[15px] font-bold text-stone">
                {dayInfo(item.date).short}, {hour(item.start)}
                {item.place ? ` · ${item.service}` : ""}
                {item.proName ? ` · com ${item.proName}` : ""}
                {item.value ? ` · ${formatBRLShort(item.value)}` : ""}
              </span>
              {item.fee ? <span className="block text-[15px] font-bold text-stone">Taxa do Lustrei: {formatBRLShort(item.fee)}{item.feeStatus === "devolvida" ? ", devolvida" : item.feeStatus === "devolver" ? ", devolvendo" : ""}</span> : null}
              <span className="mt-1 block">
                <Badge tone={badge.tone}>{badge.text}</Badge>
              </span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-stone" aria-hidden="true" />
          </Link>
        );
      })}
    </section>
  );
}

/** O que cada tipo de empresa mais pede vem primeiro. */
const FIRST: Record<BusinessKind, string[]> = {
  temporada: [TURN_ID, "rapida", "padrao", "pesada"],
  negocio: ["padrao", "rapida", "pesada", "pos-obra"],
  imobiliaria: ["mudanca", "pesada", "pos-obra", "padrao"],
};

/** Troca de hóspede: horas de saída e as opções para o imóvel ficar pronto, de 3 a 8 horas depois. */
const OUT_TIMES = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00"];
const readyTimes = (out: string) => (out ? Array.from({ length: 6 }, (_, index) => `${String(Number(out.slice(0, 2)) + 3 + index).padStart(2, "0")}:00`) : []);

function Ask({ business, placeId, onBack }: { business: Business; placeId: string; onBack: () => void }) {
  const navigate = useNavigate();
  const info = kindInfo(business.kind);
  const word = business.kind === "imobiliaria" ? "limpeza" : "faxina";
  const fee = business.freeLeft > 0 ? 0 : business.rate;
  const [types, setTypes] = useState(SERVICE_TYPES);
  const [place, setPlace] = useState(placeId);
  const [service, setService] = useState("");
  const [allTypes, setAllTypes] = useState(false);
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    void getServiceTypes().then((list) => {
      const mine = business.kind === "temporada" ? list : list.filter((item) => item.id !== TURN_ID);
      setTypes(mine);
      // Quem aluga por dias quase sempre quer a troca de hóspede: já vem escolhida.
      if (mine.some((item) => item.id === TURN_ID)) setService((now) => now || TURN_ID);
    });
    window.scrollTo({ top: 0 });
  }, [business.kind]);

  const turn = service === TURN_ID;
  const chosenPlace = business.places.find((item) => item.id === place);
  const main = FIRST[business.kind];
  const known = main.map((id) => types.find((item) => item.id === id)).filter((item) => item !== undefined);
  const shown = allTypes || known.length === 0 ? [...known, ...types.filter((item) => !main.includes(item.id))] : known;
  const today = todayKey();
  const todayTimes = timesToday();
  const days = Array.from({ length: 16 }, (_, index) => addDays(today, index)).filter((key) => key !== today || todayTimes.length > 0).slice(0, 12);
  const allTimes = turn ? OUT_TIMES : START_TIMES;
  const times = date === today ? (turn ? allTimes.filter((item) => todayTimes.includes(item)) : todayTimes) : allTimes;
  const ends = readyTimes(turn ? start : "");
  const ready = Boolean(place && service && date && start && times.includes(start) && (!turn || ends.includes(end)));
  const chip = (active: boolean) => cn("rounded-2xl border-2 font-extrabold transition active:scale-[0.95]", active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card");

  const send = async () => {
    setSending(true);
    const result = await requestForPlace({ placeId: place, date, start, serviceId: service, notes, fee, ...(turn ? { turn: { end, items: turnList(chosenPlace?.house) } } : {}) });
    setSending(false);
    if (!result.ok) return void toast.error(result.error);
    void navigate({ to: "/pedido/$id", params: { id: result.id } });
  };

  return (
    <Shell demo={false}>
      <div className="flex flex-1 flex-col bg-foam">
        <StepTop title="Pedir faxina" subtitle={business.name} onBack={onBack} />
        {business.places.length > 1 ? (
          <Section title={`Qual ${info.place}?`} icon={MapPin}>
            <div className="flex flex-col gap-2">
              {business.places.map((item) => (
                <button key={item.id} type="button" aria-pressed={place === item.id} onClick={() => setPlace(item.id)} className={cn(chip(place === item.id), "flex min-h-14 flex-col justify-center px-4 py-2 text-left")}>
                  <span className="text-[18px]">{item.name}</span>
                  <span className="text-[15px] font-bold text-stone">{item.neighborhood}</span>
                </button>
              ))}
            </div>
          </Section>
        ) : null}
        <Section title="O que você precisa?" icon={Sparkles}>
          <div className="flex flex-col gap-2">
            {shown.map((item) => (
              <button key={item.id} type="button" aria-pressed={service === item.id} onClick={() => setService(item.id)} className={cn(chip(service === item.id), "flex min-h-16 items-center gap-3 px-3 py-2 text-left")}>
                <ServiceIcon icon={item.icon} className="size-10" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[18px]">{item.name}</span>
                  <span className="block text-[15px] font-bold text-stone">
                    a partir de {formatBRLShort(item.minPrice)} · umas {item.hours} horas
                  </span>
                </span>
              </button>
            ))}
            {!allTypes && known.length > 0 && types.length > known.length ? (
              <button type="button" onClick={() => setAllTypes(true)} className="min-h-11 text-[16px] font-extrabold text-primary underline underline-offset-4">
                Ver outros serviços
              </button>
            ) : null}
          </div>
        </Section>
        <Section title="Qual dia?">
          <div className="grid grid-cols-4 gap-2">
            {days.map((key) => {
              const day = dayInfo(key);
              return (
                <button key={key} type="button" aria-pressed={key === date} aria-label={day.long} onClick={() => setDate(key)} className={cn(chip(key === date), "flex min-h-[72px] flex-col items-center justify-center")}>
                  <span className="text-[14px]">{key === today ? "Hoje" : key === addDays(today, 1) ? "Amanhã" : day.weekdayShort}</span>
                  <span className="font-display text-[24px] leading-none">{day.day}</span>
                  <span className="text-[12px] text-stone">{day.monthShort}</span>
                </button>
              );
            })}
          </div>
          {date ? (
            <div className="bubble-in flex flex-col gap-3">
              <h3 className="text-[19px] font-extrabold">{turn ? "Que horas o hóspede sai?" : "Que horas a diarista chega?"}</h3>
              {turn ? <p className="-mt-2 text-[16px] font-bold text-stone">{times.length > 0 ? "A diarista chega nessa hora." : "Hoje já não dá tempo. Escolha outro dia."}</p> : null}
              <div className="grid grid-cols-3 gap-2">
                {times.map((item) => (
                  <button key={item} type="button" aria-pressed={item === start} onClick={() => setStart(item)} className={cn(chip(item === start), "min-h-14 text-[19px]")}>
                    {hour(item)}
                  </button>
                ))}
              </div>
              {turn && start && times.includes(start) ? (
                <div className="bubble-in flex flex-col gap-3">
                  <h3 className="text-[19px] font-extrabold">Até que horas precisa ficar pronto?</h3>
                  <p className="-mt-2 text-[16px] font-bold text-stone">Em geral, é a hora que o próximo hóspede entra. Com mais tempo, mais diaristas conseguem ir.</p>
                  <div className="grid grid-cols-3 gap-2">
                    {ends.map((item) => (
                      <button key={item} type="button" aria-label={`Pronto até ${hour(item)}`} aria-pressed={item === end} onClick={() => setEnd(item)} className={cn(chip(item === end), "min-h-14 text-[19px]")}>
                        {hour(item)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </Section>
        {turn ? (
          <Section title="A lista já vai pronta">
            <p className="text-[17px] font-bold">Deixe no imóvel um jogo limpo de cama e toalhas, papel, sabonete e os produtos de limpeza.</p>
            <details className="card-lar p-4">
              <summary className="cursor-pointer text-[17px] font-extrabold">Ver o que a diarista vai fazer</summary>
              <ul className="mt-3 flex flex-col gap-1 text-[16px]">
                {turnList(chosenPlace?.house).map((item) => (
                  <li key={item.id}>
                    • {item.text} <span className="text-stone">({item.room.toLowerCase()})</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[15px] font-bold text-stone">Você pode mudar a lista depois de escolher a diarista. Se já escreveu o combinado deste imóvel, vale o seu. A diarista pode mandar fotos do imóvel, que só você e ela veem.</p>
            </details>
          </Section>
        ) : null}
        <div className="flex flex-col gap-4 px-5 pb-10">
          <Field label="Algum recado para esta faxina?">
            <textarea className={cn(small, "min-h-20 py-3")} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={200} placeholder={business.kind === "temporada" ? "Ex.: entram 4 pessoas, arrumar o sofá-cama" : "Se quiser, escreva aqui"} />
          </Field>
          {fee > 0 ? (
            <p className="rounded-2xl bg-sol-tint p-4 text-[16px] font-bold">
              <strong className="font-extrabold">Taxa do Lustrei: {formatBRLShort(fee)}.</strong> Você paga só quando escolher a diarista. Se a {word} não acontecer, devolvemos. O valor da diarista é à parte.
            </p>
          ) : business.rate > 0 ? (
            <p className="rounded-2xl bg-success-bg p-4 text-[16px] font-bold text-success-deep">
              <strong className="font-extrabold">Esta {word} é sem taxa do Lustrei.</strong> Você paga só o valor da faxina.
            </p>
          ) : null}
          <Button client variant="success" className="min-h-14 text-[18px]" disabled={!ready} sending={sending} onClick={() => void send()}>
            Enviar pedido
          </Button>
          <p className="-mt-1 text-center text-[16px] font-bold">{ready ? "Na próxima tela você espera os preços e escolhe." : turn ? "Escolha o dia e as duas horas." : "Escolha o serviço, o dia e a hora."}</p>
        </div>
      </div>
    </Shell>
  );
}
