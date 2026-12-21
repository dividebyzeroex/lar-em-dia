import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, CalendarCheck2, Check, ChevronRight, Clock3, Heart, Home, Loader2, MessageCircle, ShieldCheck, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BrandMark, JobDoneIllustration, SentIllustration } from "@/components/lar/illustrations";
import { PixPaymentCard } from "@/components/lar/PixCode";
import { Avatar, Badge, BrandName, Button, Field, inputClass, SampleBadge, Stars } from "@/components/lar/ui";
import { DEMO_SLUG } from "@/lib/demo";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import {
  FREQUENCIES,
  HOUSE_SIZES,
  REVIEW_TAGS,
  dayInfo,
  endAfter,
  firstName,
  formatBRLShort,
  hour,
  lowestPrice,
  maskPhone,
  openExternal,
  relativeDay,
  todayKey,
  validPhone,
  whatsappLink,
  type Slot,
} from "@/lib/model";
import { bookableDays, createBooking, getBooking, getClientMemory, getPublicProfile, submitReview, type BookingView, type PublicProfile } from "@/lib/public";
import { demoChosen, liveEnabled } from "@/lib/supabase";
import { runTransition } from "@/lib/transitions";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/$slug")({
  validateSearch: (search: Record<string, unknown>): { pedido?: string } => {
    const pedido = search["pedido"];
    return typeof pedido === "string" ? { pedido } : {};
  },
  component: ClientPage,
});

type Step = "dia" | "hora" | "confirmar";

function Shell({ children, demo }: { children: ReactNode; demo: boolean }) {
  return (
    <main className="min-h-screen bg-night sm:p-5">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-clip bg-foam shadow-float sm:min-h-[900px] sm:rounded-[32px]">
        <header className="vt-header relative z-10 flex items-center justify-between gap-3 bg-night px-4 py-3 text-primary-foreground">
          <Link to="/" className="flex items-center gap-2" aria-label="Conheça o Lustrei">
            <BrandMark className="size-9" />
            <BrandName compact />
          </Link>
          {demo ? <SampleBadge dark /> : null}
        </header>
        {children}
      </div>
    </main>
  );
}

function ClientPage() {
  const { slug } = Route.useParams();
  const { pedido } = Route.useSearch();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  const demo = !liveEnabled || (demoChosen() && slug === DEMO_SLUG);
  const proFirst = profile ? firstName(profile.name) : "";
  useTitle(profile ? `Marcar faxina com ${proFirst} · Lustrei` : "Lustrei");

  const load = useCallback(() => getPublicProfile(slug).then(setProfile), [slug]);
  useEffect(() => {
    void load();
  }, [load]);

  if (profile === undefined) {
    return (
      <Shell demo={demo}>
        <div className="flex flex-1 items-center justify-center text-primary" role="status">
          <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          <span className="sr-only">Carregando</span>
        </div>
      </Shell>
    );
  }

  if (profile === null) {
    return (
      <Shell demo={demo}>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <h1 className="font-display text-3xl font-extrabold">Link não encontrado</h1>
          <p className="text-[17px] text-stone">Confira o link que a diarista mandou.</p>
          <Link to="/" className="mt-2 font-extrabold text-primary underline">
            Conhecer o Lustrei
          </Link>
        </div>
      </Shell>
    );
  }

  if (pedido) {
    return (
      <Shell demo={demo}>
        <BookingStatus slug={slug} id={pedido} profile={profile} onNew={() => navigate({ to: "/$slug", params: { slug }, search: {} })} />
      </Shell>
    );
  }

  return (
    <Shell demo={demo}>
      <BookingFlow
        slug={slug}
        profile={profile}
        onSent={(id) => {
          void load();
          void navigate({ to: "/$slug", params: { slug }, search: { pedido: id } });
        }}
      />
    </Shell>
  );
}

// ---------- Pedir faxina ----------

function BookingFlow({ slug, profile, onSent }: { slug: string; profile: PublicProfile; onSent: (id: string) => void }) {
  const memory = getClientMemory(slug);
  const [step, setStep] = useState<Step>("dia");
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [size, setSize] = useState("Média");
  const [frequency, setFrequency] = useState(FREQUENCIES[0]!);
  const [name, setName] = useState(memory?.name ?? "");
  const [phone, setPhone] = useState(memory?.phone ?? "");
  const [address, setAddress] = useState(memory?.address ?? "");
  const [neighborhood, setNeighborhood] = useState(memory?.neighborhood ?? profile.neighborhoods[0] ?? "");
  const [notes, setNotes] = useState("");
  const [serviceId, setServiceId] = useState(() => (profile.services.find((item) => item.id === "padrao") ?? profile.services[0])?.id ?? null);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const first = firstName(profile.name);
  const service = profile.services.find((item) => item.id === serviceId) ?? profile.services[0] ?? null;
  const price = service?.price ?? profile.dailyRate;
  const endTime = slot ? (service ? endAfter(slot.start, service.hours) : slot.end) : "";
  const days = bookableDays(profile);
  const anyFree = days.some((day) => day.free);

  const moveTo = (next: Step, back = false) => {
    runTransition(() => setStep(next), back ? "back" : "forward");
    window.scrollTo({ top: 0 });
  };

  const submit = async () => {
    const next: Record<string, string> = {};
    if (name.trim().length < 2) next.name = "Escreva seu nome.";
    if (!validPhone(phone)) next.phone = "Confira o celular com DDD.";
    setErrors(next);
    if (Object.keys(next).length > 0 || !slot) return;
    setSending(true);
    const sizeInfo = HOUSE_SIZES.find((item) => item.label === size) ?? HOUSE_SIZES[1]!;
    const result = await createBooking(slug, {
      name: name.trim(),
      phone,
      date,
      start: slot.start,
      end: endTime,
      size: sizeInfo.label,
      rooms: sizeInfo.rooms,
      frequency,
      address: address.trim(),
      neighborhood,
      notes: notes.trim(),
      serviceId: service?.id ?? null,
    });
    setSending(false);
    if (!result.ok) {
      toast.error(result.error);
      if (result.error.includes("dia")) moveTo("dia", true);
      return;
    }
    onSent(result.saved.id);
  };

  if (!profile.accepting) {
    return (
      <div className="flex flex-1 flex-col">
        <ProfileHero profile={profile} />
        <div className="flex flex-col gap-3 p-5">
          <p className="rounded-2xl bg-warning-bg p-4 text-[17px] font-bold text-warning">A agenda online de {first} está fechada no momento. Fale direto com ela para marcar.</p>
        </div>
      </div>
    );
  }

  return (
    <div key={step} className="vt-screen route-enter flex flex-1 flex-col bg-foam" data-speech>
      {step === "dia" ? (
        <>
          <ProfileHero profile={profile} />
          {memory && memory.bookings.length > 0 ? (
            <div className="px-5 pt-4">
              <Link
                to="/$slug"
                params={{ slug }}
                search={{ pedido: memory.bookings[0]!.id }}
                className="flex min-h-[64px] items-center gap-3 rounded-[20px] border-2 border-primary bg-card px-4 text-[17px] font-extrabold text-primary"
              >
                <CalendarCheck2 className="size-6" aria-hidden="true" />
                <span className="flex-1">Ver meu último pedido</span>
                <ChevronRight className="size-5" aria-hidden="true" />
              </Link>
            </div>
          ) : null}
          <Section title="Qual dia?" note={anyFree ? `Só dá para tocar nos dias em que ${first} está livre.` : undefined}>
            {anyFree ? (
              <div className="grid grid-cols-4 gap-2">
                {days.map((day) => {
                  const info = dayInfo(day.key);
                  return (
                    <button
                      key={day.key}
                      type="button"
                      disabled={!day.free}
                      onClick={() => {
                        setDate(day.key);
                        moveTo("hora");
                      }}
                      aria-label={`${info.long}${day.free ? ", livre" : ", ocupado"}`}
                      className={cn(
                        "flex min-h-[78px] flex-col items-center justify-center rounded-2xl border-2 transition active:scale-[0.95]",
                        day.free ? "border-mist bg-card text-foreground shadow-[0_2px_0_var(--nevoa)] hover:border-primary" : "border-transparent bg-disabled text-stone/70",
                      )}
                    >
                      <span className="text-[14px] font-extrabold">{info.weekdayShort}</span>
                      <span className="font-display text-[24px] font-extrabold leading-none">{info.day}</span>
                      <span className={cn("text-[12px] font-extrabold", day.free ? "text-success" : "")}>{day.free ? "livre" : info.monthShort}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-2xl bg-warning-bg p-4 text-[17px] font-bold text-warning">{first} não tem dias livres nas próximas semanas. Fale direto com ela.</p>
            )}
          </Section>
        </>
      ) : step === "hora" ? (
        <>
          <StepTop name={first} subtitle={dayInfo(date).long} onBack={() => moveTo("dia", true)} />
          <Section title={`Que horas ${first} chega?`}>
            <div className="flex flex-col gap-3">
              {profile.slots.map((option) => (
                <button
                  key={`${option.start}-${option.end}`}
                  type="button"
                  onClick={() => {
                    setSlot(option);
                    moveTo("confirmar");
                  }}
                  className="flex min-h-[72px] items-center gap-4 rounded-[22px] border-2 border-mist bg-card px-4 text-left shadow-[0_2px_0_var(--nevoa)] transition hover:border-primary active:scale-[0.97]"
                >
                  <span className="flex size-12 items-center justify-center rounded-full bg-sol-tint text-warning">
                    <Clock3 className="size-6" aria-hidden="true" />
                  </span>
                  <span className="flex-1">
                    <span className="block font-display text-[26px] font-extrabold leading-none">{hour(option.start)}</span>
                    <span className="text-[15px] font-bold text-stone">{option.label}</span>
                  </span>
                  <ChevronRight className="size-6 text-stone" aria-hidden="true" />
                </button>
              ))}
            </div>
          </Section>
        </>
      ) : (
        <>
          <StepTop name={first} subtitle="Confira e peça" onBack={() => moveTo("hora", true)} />
          <div className="flex flex-col gap-5 px-5 pb-8 pt-5">
            <div className="rounded-3xl bg-linear-to-br from-primary to-brand-bright p-5 text-primary-foreground shadow-float">
              <p className="font-display text-[26px] font-extrabold leading-tight">
                {dayInfo(date).short}, {hour(slot?.start ?? "")}
              </p>
              <p className="text-[15px] font-bold text-brand-soft">{first} · Pix no fim da faxina</p>
              <div className="mt-4 flex items-end justify-between border-t border-card/25 pt-3">
                <span className="text-[15px] font-bold text-brand-soft">{service ? `${service.name} · ` : ""}até {hour(endTime)}</span>
                <span key={service?.id} className="confetti-pop font-display text-[34px] font-extrabold leading-none">{formatBRLShort(price)}</span>
              </div>
            </div>
            {profile.services.length > 1 ? (
              <fieldset>
                <legend className="mb-2 flex items-center gap-2 text-[16px] font-extrabold">
                  <Sparkles className="size-5 text-primary" aria-hidden="true" />
                  Qual faxina?
                </legend>
                <div className="flex flex-col gap-2">
                  {profile.services.map((item) => {
                    const active = item.id === service?.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setServiceId(item.id)}
                        className={cn(
                          "flex min-h-[64px] items-center gap-3 rounded-[20px] border-2 bg-card px-3 text-left transition active:scale-[0.97]",
                          active ? "border-primary bg-brand-pale" : "border-mist",
                        )}
                      >
                        <ServiceIcon icon={item.icon} className="size-10" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[16px] font-extrabold">{active ? "✓ " : ""}{item.name}</span>
                          <span className="block text-[14px] font-bold text-stone">{item.hours} horas</span>
                        </span>
                        <span className="font-display text-[22px] font-extrabold text-primary">{formatBRLShort(item.price)}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ) : null}
            <ChoiceRow label="Tamanho da casa" options={HOUSE_SIZES.map((item) => item.label)} value={size} onChange={setSize} />
            <ChoiceRow label="Com que frequência?" options={FREQUENCIES} value={frequency} onChange={setFrequency} />
            <div className="card-lar flex flex-col gap-3 p-4">
              <p className="text-[15px] font-extrabold text-stone">Seus dados. Sem senha e sem cartão.</p>
              <Field label="Seu nome" error={errors.name}>
                <input className={cn(inputClass, "min-h-12 text-[17px]")} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} />
              </Field>
              <Field label="Seu celular (WhatsApp)" error={errors.phone}>
                <input className={cn(inputClass, "min-h-12 text-[17px]")} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
              </Field>
              {profile.neighborhoods.length > 1 ? (
                <Field label="Bairro">
                  <select className={cn(inputClass, "min-h-12 text-[17px]")} value={neighborhood} onChange={(event) => setNeighborhood(event.target.value)}>
                    {profile.neighborhoods.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Field label="Endereço (opcional)">
                <input className={cn(inputClass, "min-h-12 text-[17px]")} value={address} onChange={(event) => setAddress(event.target.value)} autoComplete="street-address" maxLength={200} placeholder="Rua, número, apto" />
              </Field>
              <Field label="Recado para a diarista (opcional)">
                <input className={cn(inputClass, "min-h-12 text-[17px]")} value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={300} placeholder="Ex.: tenho um gato, a chave fica na portaria" />
              </Field>
            </div>
            <Button variant="success" client className="min-h-14 text-[18px]" sending={sending} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void submit()}>
              Pedir faxina
            </Button>
            <p className="text-center text-[13px] text-stone">
              Ao pedir, você concorda em compartilhar esses dados com {first}. <Link to="/privacidade" className="underline">Privacidade</Link>
            </p>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- Acompanhar o pedido ----------

function BookingStatus({ slug, id, profile, onNew }: { slug: string; id: string; profile: PublicProfile; onNew: () => void }) {
  const token = getClientMemory(slug)?.bookings.find((item) => item.id === id)?.token ?? null;
  const [booking, setBooking] = useState<BookingView | null | undefined>(undefined);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [quote, setQuote] = useState("");
  const [sending, setSending] = useState(false);
  const first = firstName(profile.name);

  const load = useCallback(async () => {
    if (!token) {
      setBooking(null);
      return;
    }
    setBooking(await getBooking(slug, id, token));
  }, [slug, id, token]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    const onVisible = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onVisible);
    };
  }, [load]);

  if (booking === undefined) {
    return (
      <div className="flex flex-1 items-center justify-center text-primary" role="status">
        <Loader2 className="size-10 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  if (booking === null) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="font-display text-3xl font-extrabold">Pedido não encontrado neste celular</h1>
        <p className="text-[17px] text-stone">Abra pelo mesmo celular em que você fez o pedido, ou faça um novo.</p>
        <Button client onClick={onNew}>
          Marcar faxina com {first}
        </Button>
      </div>
    );
  }

  const today = todayKey();
  const when = `${relativeDay(booking.date)}, ${hour(booking.start)}`;
  const due = booking.status === "aceito" && booking.date <= today && booking.jobStatus !== "falta" && booking.jobStatus !== "cancelada";
  const paid = booking.jobStatus === "paga";
  const canReview = (due || paid) && !booking.reviewed;

  const sendReview = async () => {
    setSending(true);
    const ok = await submitReview(slug, id, token!, rating, tags, quote.trim() || (tags.length ? `${tags.join(", ")}.` : ""));
    setSending(false);
    if (!ok) return toast.error("Não conseguimos enviar agora. Tente de novo.");
    void load();
  };

  return (
    <div className="flex flex-1 flex-col gap-4 px-5 pb-8 pt-6" data-speech>
      {booking.status === "novo" ? (
        <Celebration art={<SentIllustration className="w-full max-w-[260px]" />} title="Pedido enviado!" text={`${when}. Assim que ${first} aceitar, aparece aqui.`}>
          <StatusLine tone="wait">Esperando {first} responder. Pode fechar esta página: o link guarda seu pedido.</StatusLine>
        </Celebration>
      ) : booking.status === "recusado" ? (
        <Celebration art={<SentIllustration className="w-full max-w-[220px]" />} title={`${first} não pode nesse dia`} text="Escolha outro dia livre na agenda dela.">
          <Button client className="min-h-14 text-[18px]" onClick={onNew}>
            Escolher outro dia
          </Button>
        </Celebration>
      ) : booking.jobStatus === "falta" ? (
        <Celebration art={<SentIllustration className="w-full max-w-[220px]" />} title={`${first} não vai conseguir ir`} text={booking.colleague ? `Ela indicou a ${booking.colleague}. Combine pelo WhatsApp ou remarque.` : "Combine um novo dia com ela."}>
          <Button client className="min-h-14 text-[18px]" onClick={onNew}>
            Remarcar
          </Button>
        </Celebration>
      ) : booking.jobStatus === "cancelada" ? (
        <Celebration art={<SentIllustration className="w-full max-w-[220px]" />} title="Faxina cancelada" text="Escolha outro dia livre na agenda.">
          <Button client className="min-h-14 text-[18px]" onClick={onNew}>
            Marcar outro dia
          </Button>
        </Celebration>
      ) : paid ? (
        <Celebration art={<JobDoneIllustration className="w-full max-w-[260px]" />} title="Faxina feita e paga!" text={`Obrigado por chamar ${first}.`}>
          {null}
        </Celebration>
      ) : due ? (
        <>
          <div className="text-center">
            <JobDoneIllustration className="mx-auto h-32 w-full max-w-[260px]" />
            <h1 className="mt-2 font-display text-[28px] font-extrabold leading-tight">
              Pague {formatBRLShort(booking.value)} para {first} por Pix
            </h1>
          </div>
          {booking.pixKey ? (
            <PixPaymentCard pixKey={booking.pixKey} pixKeyType={booking.pixKeyType} amount={booking.value} name={booking.proName} city={booking.pixCity} client caption={`Pix direto para ${first}. Sem taxa.`} demo={!liveEnabled || slug === DEMO_SLUG} />
          ) : null}
        </>
      ) : (
        <Celebration art={<JobDoneIllustration className="w-full max-w-[260px]" />} title={`${first} aceitou!`} text={`${dayInfo(booking.date).long}, das ${hour(booking.start)} às ${hour(booking.end)}.`}>
          <StatusLine tone="ok">{booking.jobStatus === "confirmada" ? `${first} confirmou. Até lá!` : `Confirmado. ${first} manda uma mensagem na véspera.`}</StatusLine>
        </Celebration>
      )}

      {canReview ? (
        <div className="card-lar flex flex-col items-center gap-3 p-5 text-center">
          <h2 className="font-display text-[24px] font-bold">Como foi a faxina?</h2>
          <Stars value={rating} onChange={setRating} client />
          {rating > 0 ? (
            <div className="bubble-in flex w-full flex-col gap-3">
              <div className="flex flex-wrap justify-center gap-2">
                {REVIEW_TAGS.map((tag) => {
                  const on = tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setTags((current) => (on ? current.filter((item) => item !== tag) : [...current, tag]))}
                      className={cn("min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold transition active:scale-[0.95]", on ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card")}
                    >
                      {on ? "✓ " : ""}
                      {tag}
                    </button>
                  );
                })}
              </div>
              <input className={cn(inputClass, "min-h-12 text-[16px]")} value={quote} onChange={(event) => setQuote(event.target.value)} maxLength={300} placeholder="Quer deixar um comentário? (opcional)" aria-label="Comentário" />
              <Button client variant="success" sending={sending} onClick={() => void sendReview()}>
                Mandar avaliação
              </Button>
            </div>
          ) : null}
        </div>
      ) : booking.reviewed ? (
        <div className="bubble-in flex items-center justify-center gap-2 rounded-2xl bg-success-bg p-4 text-[17px] font-extrabold text-success-deep">
          <Heart className="size-6 fill-goiaba text-goiaba" aria-hidden="true" /> Obrigado pela avaliação!
        </div>
      ) : null}

      {booking.status === "aceito" && booking.proPhone ? (
        <Button client variant="secondary" icon={<MessageCircle className="size-5" aria-hidden="true" />} onClick={() => openExternal(whatsappLink(booking.proPhone, `Oi ${first}! Aqui é ${firstName(booking.name)}, sobre a faxina de ${when.toLowerCase()}.`))}>
          Falar com {first} no WhatsApp
        </Button>
      ) : null}
      {booking.status !== "recusado" && booking.jobStatus !== "falta" && booking.jobStatus !== "cancelada" ? (
        <Button client variant={paid ? "primary" : "ghost"} onClick={onNew}>
          {paid ? `Marcar de novo com ${first}` : "Marcar outra faxina"}
        </Button>
      ) : null}
    </div>
  );
}

// ---------- Pedaços da tela ----------

function ProfileHero({ profile }: { profile: PublicProfile }) {
  const first = firstName(profile.name);
  const review = profile.reviews.find((item) => item.quote);
  return (
    <div className="relative overflow-hidden bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-5 text-primary-foreground">
      <p className="flex items-center gap-2 text-[15px] font-extrabold text-sol">
        <Sparkles className="size-4" aria-hidden="true" />
        Marcar faxina com {first}
      </p>
      <div className="mt-3 flex items-center gap-4">
        <Avatar initial={first.slice(0, 1)} name={profile.name} size="lg" verified tone="turquoise" />
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-extrabold leading-tight">{profile.name}</h1>
          <p className="text-[15px] font-bold text-brand-soft">
            {profile.neighborhoods.join(" · ")} · {profile.services.length > 1 ? "a partir de " : ""}{formatBRLShort(lowestPrice(profile.services, profile.dailyRate))}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone="verified" client>
              <ShieldCheck className="mr-1 size-4" aria-hidden="true" />
              Pix direto, sem taxa
            </Badge>
            {profile.rating.count > 0 ? (
              <Badge tone="waiting" client>
                ★ {profile.rating.average} · {profile.rating.count}
              </Badge>
            ) : null}
          </div>
        </div>
      </div>
      {review ? (
        <div className="mt-4 rounded-2xl bg-card/15 p-3 text-[15px]">
          <span className="text-sol">{"★".repeat(review.rating)}</span> <strong>{review.name}:</strong> “{review.quote}”
        </div>
      ) : null}
      <span className="bubble-float pointer-events-none absolute -right-4 top-4 block size-16 rounded-full border-4 border-card/30" aria-hidden="true" />
    </div>
  );
}

function StepTop({ name, subtitle, onBack }: { name: string; subtitle: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-3 border-b-2 border-mist bg-card px-3 py-2">
      <button type="button" onClick={onBack} className="flex min-h-12 min-w-12 items-center justify-center rounded-full text-primary" aria-label="Voltar">
        <ArrowLeft className="size-6" aria-hidden="true" />
      </button>
      <Avatar initial={name.slice(0, 1)} name={name} size="sm" verified tone="turquoise" />
      <div>
        <p className="text-[15px] font-bold text-stone">{name}</p>
        <p className="text-[17px] font-extrabold">{subtitle}</p>
      </div>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string | undefined; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 px-5 pb-8 pt-5">
      <h2 className="flex items-center gap-2 font-display text-[26px] font-extrabold">
        <CalendarCheck2 className="size-6 text-primary" aria-hidden="true" />
        {title}
      </h2>
      {children}
      {note ? <p className="text-[15px] font-bold text-stone">{note}</p> : null}
    </section>
  );
}

function ChoiceRow({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (value: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 flex items-center gap-2 text-[16px] font-extrabold">
        <Home className="size-5 text-primary" aria-hidden="true" />
        {label}
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {options.map((option) => {
          const active = option === value;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option)}
              className={cn("min-h-12 rounded-2xl border-2 px-2 text-[15px] font-extrabold leading-tight transition active:scale-[0.95]", active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card text-foreground")}
            >
              {active ? "✓ " : ""}
              {option}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function StatusLine({ tone, children }: { tone: "wait" | "ok"; children: ReactNode }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl p-4 text-left text-[16px] font-extrabold", tone === "ok" ? "bg-success-bg text-success-deep" : "bg-card text-foreground shadow-card")} aria-live="polite">
      {tone === "ok" ? <Check className="confetti-pop size-6 shrink-0" aria-hidden="true" /> : <span className="soft-pulse block size-3 shrink-0 rounded-full bg-manga" aria-hidden="true" />}
      <span>{children}</span>
    </div>
  );
}

function Celebration({ art, title, text, children }: { art: ReactNode; title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-4 pt-4 text-center">
      {art}
      <h1 className="font-display text-[32px] font-extrabold leading-tight">{title}</h1>
      <p className="text-[18px] font-semibold text-stone">{text}</p>
      <div className="flex w-full flex-col gap-3">{children}</div>
    </div>
  );
}
