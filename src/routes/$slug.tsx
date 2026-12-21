import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarCheck2, CalendarClock, Check, CheckCheck, ChevronRight, Clock3, Heart, Home, Repeat2, ShieldCheck, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BrandMark, ClientHomeIllustration, JobDoneIllustration, SentIllustration } from "@/components/lar/illustrations";
import { PixPaymentCard } from "@/components/lar/PixCode";
import { Avatar, Badge, BrandName, Button, Field, inputClass, SampleBadge, Sheet, Stars } from "@/components/lar/ui";
import { CLIENT_DAYS, CLIENT_TIMES, FREQUENCIES, HOUSE_SIZES, enabledServices, formatBRLShort, lowestPrice, type BookingRequest, type ClientStep } from "@/lib/demo";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { useDemo } from "@/lib/demo-store";
import { sendRemoteRequest } from "@/lib/remote";
import { runTransition, type NavDirection } from "@/lib/transitions";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/$slug")({ component: ClientPage });

const REPEAT_STEPS: ClientStep[] = ["repetir", "repetido"];
const STEP_ORDER: ClientStep[] = ["inicio", "dia", "hora", "confirmar", "pronto", "vespera", "depois", "repetir", "repetido"];
const CELEBRATIONS: ClientStep[] = ["pronto", "repetido"];
const REVIEW_TAGS = ["Pontual", "Caprichosa", "Simpática", "Organizada"];

function directionFor(from: ClientStep, to: ClientStep): NavDirection {
  if (CELEBRATIONS.includes(to)) return "up";
  return STEP_ORDER.indexOf(to) < STEP_ORDER.indexOf(from) ? "back" : "forward";
}
const WEEKDAY_NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function addHours(time: string, hours: number): string {
  const [h, m] = time.split(":").map(Number);
  const total = (h ?? 8) + hours;
  return `${Math.min(total, 23)}:${String(m ?? 0).padStart(2, "0")}`;
}

function nextWeek(dayKey: string) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const date = new Date(Date.UTC(y ?? 2026, (m ?? 12) - 1, (d ?? 25) + 7));
  const key = date.toISOString().slice(0, 10);
  const weekday = WEEKDAY_NAMES[date.getUTCDay()] ?? "";
  return { key, label: `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${date.getUTCDate()}`, weekday };
}

function ClientPage() {
  const { slug } = Route.useParams();
  const { state, updateClient, resetClient, addRequest, addReview } = useDemo();
  const [sending, setSending] = useState(false);
  const [vespera, setVespera] = useState<"pergunta" | "aceitou" | "remarcado">("pergunta");
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduled, setRescheduled] = useState<string>("");
  const [tags, setTags] = useState<string[]>([]);
  const [reviewSent, setReviewSent] = useState(false);
  const client = state.client;
  const profile = state.profile;
  const firstName = profile.name.split(" ")[0] ?? "Maria";
  useTitle(`Marcar faxina com a ${firstName} · Lustrei`);

  if (slug !== profile.slug) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-5">
        <div className="card-lar max-w-sm p-8 text-center">
          <h1 className="font-display text-3xl font-extrabold">Link não encontrado</h1>
          <p className="mt-2 text-[17px] text-stone">Confira o link que a diarista mandou.</p>
          <Link to="/" className="mt-4 block font-extrabold text-primary underline">Voltar para o início</Link>
        </div>
      </main>
    );
  }

  const step: ClientStep = client.step === "inicio" && !client.showTouchGuide ? "dia" : client.step;
  const isRepeat = REPEAT_STEPS.includes(step);
  const moveTo = (next: ClientStep, patch: Partial<typeof client> = {}) => {
    runTransition(() => updateClient({ step: next, ...patch }), directionFor(step, next));
    window.scrollTo({ top: 0 });
  };
  const go = (next: ClientStep, patch: Partial<typeof client> = {}, countTouch = true) =>
    moveTo(next, { touches: countTouch ? client.touches + 1 : client.touches, ...patch });
  const blocked = new Set(state.blockedDays);
  const isFree = (day: { key: string; available: boolean }) => day.available && !blocked.has(day.key);
  const lastRequest = state.requests.find((item) => item.id === client.lastRequestId);
  const freeAfter = CLIENT_DAYS.filter((day) => isFree(day) && day.key > client.dayKey).slice(0, 3);

  const size = HOUSE_SIZES.find((item) => item.label === client.size) ?? HOUSE_SIZES[1]!;
  const services = enabledServices(profile);
  const service = services.find((item) => item.id === client.serviceId) ?? services.find((item) => item.id === "padrao") ?? services[0]!;
  const endTime = client.time ? addHours(client.time, service.hours) : client.endTime;

  const buildRequest = (dayKey: string, dayLabel: string): BookingRequest => ({
    id: `pedido-${Date.now().toString(36)}`,
    name: client.name.trim() || "Cliente",
    phone: client.phone,
    dayKey,
    dayLabel,
    time: client.time,
    endTime,
    neighborhood: profile.neighborhoods[0] ?? "Jardim",
    size: size.label,
    rooms: size.rooms,
    frequency: client.frequency,
    value: service.price,
    service: service.name,
    status: "novo",
    createdAt: new Date().toISOString(),
  });

  const submit = async () => {
    setSending(true);
    const request = buildRequest(client.dayKey, client.dayLabel);
    addRequest(request);
    await sendRemoteRequest(profile.slug, request);
    setSending(false);
    go("pronto", { lastRequestId: request.id });
  };

  const confirmRepeat = async () => {
    setSending(true);
    const next = nextWeek(client.dayKey);
    const request = { ...buildRequest(next.key, next.label), frequency: "Repetição" };
    addRequest(request);
    await sendRemoteRequest(profile.slug, request);
    setSending(false);
    go("repetido");
  };

  return (
    <main className="min-h-screen bg-night sm:p-5">
      <div className="relative mx-auto flex min-h-screen w-full max-w-[430px] flex-col overflow-clip bg-foam shadow-float sm:min-h-[900px] sm:rounded-[32px]">
        <header className="vt-header relative z-10 flex items-center justify-between gap-3 bg-night px-4 py-3 text-primary-foreground">
          <Link to="/" className="flex items-center gap-2" aria-label="Início do Lustrei">
            <BrandMark className="size-9" />
            <BrandName compact />
          </Link>
          <SampleBadge dark />
        </header>

        {client.showTouchGuide ? (
          <div className="vt-strip relative z-10 flex items-center justify-between gap-2 bg-sol-tint px-4 py-2 text-[15px] font-extrabold text-warning">
            <span>
              {isRepeat ? "Repetir" : "Primeira faxina"} · {client.touches} {client.touches === 1 ? "toque" : "toques"} · meta {isRepeat ? 2 : 4}
            </span>
            <button type="button" className="min-h-10 rounded-full px-3 underline" onClick={() => updateClient({ showTouchGuide: false })}>
              Esconder
            </button>
          </div>
        ) : null}

        <div key={step} className="vt-screen route-enter flex flex-1 flex-col bg-foam" data-speech>
          {step === "inicio" ? (
            <WhatsAppIntro firstName={firstName} onOpen={() => go("dia")} />
          ) : step === "dia" ? (
            <>
              <ProfileHero firstName={firstName} name={profile.name} neighborhoods={profile.neighborhoods} rate={lowestPrice(profile)} />
              <Section title="Qual dia?" note={`Só dá para tocar nos dias em que a ${firstName} está livre.`}>
                <div className="grid grid-cols-4 gap-2">
                  {CLIENT_DAYS.map((day) => (
                    <button
                      key={day.key}
                      type="button"
                      disabled={!isFree(day)}
                      onClick={() => go("hora", { dayKey: day.key, dayLabel: day.label })}
                      aria-label={`${day.label}${isFree(day) ? ", livre" : ", ocupado"}`}
                      className={cn(
                        "flex min-h-[78px] flex-col items-center justify-center rounded-2xl border-2 transition active:scale-[0.95]",
                        isFree(day) ? "border-mist bg-card text-foreground shadow-[0_2px_0_var(--nevoa)] hover:border-primary" : "border-transparent bg-disabled text-stone/70",
                      )}
                    >
                      <span className="text-[14px] font-extrabold">{day.weekday}</span>
                      <span className="font-display text-[24px] font-extrabold leading-none">{day.day}</span>
                      <span className={cn("text-[12px] font-extrabold", isFree(day) ? "text-success" : "")}>{isFree(day) ? "livre" : "ocupado"}</span>
                    </button>
                  ))}
                </div>
              </Section>
            </>
          ) : step === "hora" ? (
            <>
              <StepTop firstName={firstName} subtitle={client.dayLabel} onBack={() => moveTo("dia")} />
              <Section title={`Que horas a ${firstName} chega?`}>
                <div className="flex flex-col gap-3">
                  {CLIENT_TIMES.map((option) => (
                    <button
                      key={option.time}
                      type="button"
                      onClick={() => go("confirmar", { time: option.time, endTime: option.endTime })}
                      className="flex min-h-[72px] items-center gap-4 rounded-[22px] border-2 border-mist bg-card px-4 text-left shadow-[0_2px_0_var(--nevoa)] transition hover:border-primary active:scale-[0.97]"
                    >
                      <span className="flex size-12 items-center justify-center rounded-full bg-sol-tint text-warning">
                        <Clock3 className="size-6" aria-hidden="true" />
                      </span>
                      <span className="flex-1">
                        <span className="block font-display text-[26px] font-extrabold leading-none">{option.time}</span>
                        <span className="text-[15px] font-bold text-stone">{option.label}</span>
                      </span>
                      <ChevronRight className="size-6 text-stone" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </Section>
            </>
          ) : step === "confirmar" ? (
            <>
              <StepTop firstName={firstName} subtitle="Confira e peça" onBack={() => moveTo("hora")} />
              <div className="flex flex-col gap-5 px-5 pb-8 pt-5">
                <div className="rounded-3xl bg-linear-to-br from-primary to-brand-bright p-5 text-primary-foreground shadow-float">
                  <div className="flex items-center gap-3">
                    <Avatar initial={firstName.slice(0, 1)} name={profile.name} size="sm" verified tone="turquoise" />
                    <div>
                      <p className="font-display text-[26px] font-extrabold leading-tight">{client.dayLabel}, {client.time}</p>
                      <p className="text-[15px] font-bold text-brand-soft">{firstName} · Pix no fim da faxina</p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-end justify-between border-t border-card/25 pt-3">
                    <span className="text-[15px] font-bold text-brand-soft">{service.name} · até {endTime}</span>
                    <span key={service.id} className="confetti-pop font-display text-[34px] font-extrabold leading-none">{formatBRLShort(service.price)}</span>
                  </div>
                </div>
                {services.length > 1 ? (
                  <fieldset>
                    <legend className="mb-2 flex items-center gap-2 text-[16px] font-extrabold">
                      <Sparkles className="size-5 text-primary" aria-hidden="true" />
                      Qual faxina?
                    </legend>
                    <div className="flex flex-col gap-2">
                      {services.map((item) => {
                        const active = item.id === service.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => updateClient({ serviceId: item.id })}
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
                <ChoiceRow label="Tamanho da casa" options={HOUSE_SIZES.map((item) => item.label)} value={client.size} onChange={(value) => updateClient({ size: value })} />
                <ChoiceRow label="Com que frequência?" options={FREQUENCIES} value={client.frequency} onChange={(value) => updateClient({ frequency: value })} />
                <div className="card-lar flex flex-col gap-3 p-4">
                  <p className="text-[15px] font-extrabold text-stone">Só na primeira vez: seu nome e celular. Sem senha e sem cartão.</p>
                  <Field label="Seu nome">
                    <input className={cn(inputClass, "min-h-12 text-[17px]")} value={client.name} onChange={(event) => updateClient({ name: event.target.value })} autoComplete="name" />
                  </Field>
                  <Field label="Seu celular">
                    <input className={cn(inputClass, "min-h-12 text-[17px]")} value={client.phone} onChange={(event) => updateClient({ phone: event.target.value })} inputMode="tel" autoComplete="tel" />
                  </Field>
                </div>
                <Button variant="success" client className="min-h-14 text-[18px]" sending={sending} disabled={!client.name.trim()} icon={<Check className="size-5" aria-hidden="true" />} onClick={submit}>
                  Pedir faxina
                </Button>
              </div>
            </>
          ) : step === "pronto" ? (
            <Celebration
              art={<SentIllustration className="w-full max-w-[300px]" />}
              title="Pedido enviado!"
              text={`A ${firstName} confirma e você recebe o aviso no WhatsApp.`}
              badge={client.showTouchGuide ? `Feito em ${client.touches} toques` : undefined}
            >
              <div
                className={cn(
                  "flex items-center gap-3 rounded-2xl p-4 text-left text-[16px] font-extrabold transition-colors duration-300",
                  lastRequest?.status === "aceito" ? "bg-success-bg text-success-deep" : lastRequest?.status === "recusado" ? "bg-warning-bg text-warning" : "bg-card text-foreground shadow-card",
                )}
                aria-live="polite"
              >
                {lastRequest?.status === "aceito" ? (
                  <Check className="confetti-pop size-6 shrink-0" aria-hidden="true" />
                ) : (
                  <span className="soft-pulse block size-3 shrink-0 rounded-full bg-manga" aria-hidden="true" />
                )}
                <span>
                  {lastRequest?.status === "aceito"
                    ? `A ${firstName} aceitou! ${client.dayLabel}, ${client.time}.`
                    : lastRequest?.status === "recusado"
                      ? `A ${firstName} não pode nesse dia. Escolha outro.`
                      : `Esperando a ${firstName} aceitar. O pedido já aparece no app dela.`}
                </span>
              </div>
              {lastRequest?.status === "recusado" ? (
                <Button client className="min-h-14 text-[18px]" onClick={() => moveTo("dia")}>
                  Escolher outro dia
                </Button>
              ) : (
                <Button client className="min-h-14 text-[18px]" onClick={() => moveTo("vespera")} icon={<ChevronRight className="size-5" aria-hidden="true" />}>
                  Ver o aviso da véspera
                </Button>
              )}
            </Celebration>
          ) : step === "vespera" ? (
            <div className="flex flex-1 flex-col bg-chat">
              <div className="flex items-center gap-3 bg-brand-deep px-4 py-3 text-primary-foreground">
                <Avatar initial={firstName.slice(0, 1)} name={profile.name} size="sm" tone="turquoise" />
                <div>
                  <p className="text-[17px] font-extrabold">{profile.name}</p>
                  <p className="text-[14px] text-brand-soft">pelo Lustrei</p>
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <span className="mx-auto rounded-lg bg-card/80 px-3 py-1 text-[13px] font-bold text-stone">Na véspera, 18h</span>
                <Bubble>
                  <Badge tone="confirmed" client>Confirmada</Badge>
                  <p className="mt-2 text-[16px]">A {firstName} confirmou: amanhã, {client.time}. Ela mesma tocou em Confirmo.</p>
                </Bubble>
                <span className="mx-auto mt-3 rounded-lg bg-card/80 px-3 py-1 text-[13px] font-bold text-stone">E se ela não puder ir?</span>
                <Bubble>
                  <p className="text-[16px]">A {firstName} não vai poder amanhã. Ela indicou a Joana para ir no mesmo horário.</p>
                  <div className="mt-3 flex items-center gap-3 rounded-2xl bg-foam p-3">
                    <Avatar initial="J" name="Joana Lima" size="sm" recommended tone="goiaba" />
                    <div>
                      <p className="text-[17px] font-extrabold">Joana Lima</p>
                      <p className="text-[14px] font-bold text-stone">★ 4,9 · indicada pela {firstName}</p>
                    </div>
                  </div>
                  {vespera === "pergunta" ? (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button variant="success" client onClick={() => setVespera("aceitou")}>Aceitar a Joana</Button>
                      <Button variant="secondary" client onClick={() => setRescheduleOpen(true)}>Remarcar</Button>
                    </div>
                  ) : null}
                </Bubble>
                {vespera === "aceitou" ? (
                  <>
                    <OutBubble>Pode ser a Joana, obrigado!</OutBubble>
                    <Bubble delay>
                      <Badge tone="confirmed" client>Combinado</Badge>
                      <p className="mt-2 text-[16px]">A Joana chega amanhã, {client.time}. O Pix continua direto para quem fizer a faxina.</p>
                    </Bubble>
                  </>
                ) : vespera === "remarcado" ? (
                  <>
                    <OutBubble>Prefiro remarcar com a {firstName}: {rescheduled}.</OutBubble>
                    <Bubble delay>
                      <Badge tone="confirmed" client>Remarcado</Badge>
                      <p className="mt-2 text-[16px]">{rescheduled}, {client.time}, com a {firstName}. Ela já confirmou.</p>
                    </Bubble>
                  </>
                ) : null}
              </div>
              <Sheet open={rescheduleOpen} title={`Remarcar com a ${firstName}`} onClose={() => setRescheduleOpen(false)}>
                <p className="mb-3 text-[16px] font-bold text-stone">Dias em que a {firstName} está livre, no mesmo horário ({client.time}).</p>
                <div className="flex flex-col gap-2">
                  {freeAfter.length === 0 ? (
                    <p className="rounded-2xl bg-warning-bg p-4 text-[16px] font-bold text-warning">A {firstName} não tem dia livre nas próximas semanas.</p>
                  ) : (
                    freeAfter.map((day) => (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() => {
                          setRescheduled(day.label);
                          setRescheduleOpen(false);
                          setVespera("remarcado");
                        }}
                        className="flex min-h-[64px] items-center gap-3 rounded-[20px] border-2 border-mist bg-card px-4 text-left transition hover:border-primary active:scale-[0.97]"
                      >
                        <span className="flex size-11 items-center justify-center rounded-full bg-brand-pale text-primary">
                          <CalendarClock className="size-6" aria-hidden="true" />
                        </span>
                        <span className="flex-1 font-display text-[22px] font-extrabold">{day.label}</span>
                        <ChevronRight className="size-6 text-stone" aria-hidden="true" />
                      </button>
                    ))
                  )}
                </div>
              </Sheet>
              <div className="bg-foam p-4">
                <Button client className="min-h-14 text-[18px]" onClick={() => moveTo("depois")} icon={<ChevronRight className="size-5" aria-hidden="true" />}>
                  Ver depois da faxina
                </Button>
              </div>
            </div>
          ) : step === "depois" ? (
            <div className="flex flex-col gap-5 px-5 pb-8 pt-6">
              <JobDoneIllustration className="mx-auto h-36 w-full max-w-[280px]" />
              <div className="text-center">
                <p className="text-[15px] font-extrabold text-stone">Fim da faxina</p>
                <h1 className="font-display text-[30px] font-extrabold leading-tight">Faxina feita! Pague {formatBRLShort(service.price)} para a {firstName} por Pix.</h1>
              </div>
              <PixPaymentCard pixKey={profile.pixKey} amount={service.price} name={profile.name} client caption={`Pix direto para a ${firstName}. Sem taxa.`} />
              <div className="card-lar flex flex-col items-center gap-3 p-5 text-center">
                <h2 className="font-display text-[24px] font-bold">Como foi?</h2>
                {reviewSent ? (
                  <div className="bubble-in flex flex-col items-center gap-2 text-success-deep">
                    <Heart className="confetti-pop size-10 fill-goiaba text-goiaba" aria-hidden="true" />
                    <p className="text-[17px] font-extrabold">Obrigado! A {firstName} já pode ver sua avaliação.</p>
                  </div>
                ) : (
                  <>
                    <Stars value={client.rating} onChange={(value) => updateClient({ rating: value })} client />
                    {client.rating > 0 ? (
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
                                className={cn(
                                  "min-h-11 rounded-full border-2 px-4 text-[15px] font-extrabold transition active:scale-[0.95]",
                                  on ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card",
                                )}
                              >
                                {on ? "✓ " : ""}
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                        <Button
                          client
                          variant="success"
                          onClick={() => {
                            addReview({
                              name: client.name.trim() || "Cliente",
                              rating: client.rating,
                              quote: tags.length > 0 ? tags.join(", ") + "." : "Gostei da faxina.",
                              tags,
                            });
                            setReviewSent(true);
                          }}
                        >
                          Mandar avaliação
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
              <div className="card-lar flex flex-col gap-3 border-2 border-primary p-5">
                <p className="text-[17px] font-extrabold">Repetir com a {firstName} na semana que vem, mesmo dia e hora?</p>
                <Button client className="min-h-14 text-[18px]" icon={<Repeat2 className="size-5" aria-hidden="true" />} onClick={() => moveTo("repetir", { touches: 1 })}>
                  Repetir
                </Button>
              </div>
            </div>
          ) : step === "repetir" ? (
            <div className="flex flex-1 flex-col gap-5 px-5 pb-8 pt-6">
              <div className="flex items-center gap-2">
                <Repeat2 className="size-6 text-primary" aria-hidden="true" />
                <h1 className="font-display text-[28px] font-extrabold">Repetir com a {firstName}</h1>
              </div>
              <div className="rounded-3xl bg-linear-to-br from-manga to-manga-tint p-5 shadow-float">
                <p className="text-[14px] font-extrabold tracking-wide text-warm-text">SEMANA QUE VEM</p>
                <p className="font-display text-[34px] font-extrabold leading-tight">{nextWeek(client.dayKey).label}, {client.time}</p>
                <p className="mt-1 text-[16px] font-bold text-warm-text">{service.name} · {formatBRLShort(service.price)} por Pix</p>
              </div>
              <ClientHomeIllustration className="mx-auto w-full max-w-[240px]" />
              <Button variant="success" client className="mt-auto min-h-14 text-[18px]" sending={sending} icon={<Check className="size-5" aria-hidden="true" />} onClick={confirmRepeat}>
                Confirmar
              </Button>
            </div>
          ) : (
            <Celebration
              art={<JobDoneIllustration className="w-full max-w-[300px]" />}
              title="Pronto, marcado de novo!"
              text={`${nextWeek(client.dayKey).label}, ${client.time}, com a ${firstName}.`}
              badge={client.showTouchGuide ? `Recontratou em ${client.touches} toques` : undefined}
            >
              <Button variant="secondary" client className="min-h-14 text-[18px]" onClick={() => runTransition(resetClient, "back")}>
                Ver tudo de novo
              </Button>
            </Celebration>
          )}
        </div>
      </div>
    </main>
  );
}

function WhatsAppIntro({ firstName, onOpen }: { firstName: string; onOpen: () => void }) {
  return (
    <div className="flex flex-1 flex-col bg-chat">
      <div className="flex items-center gap-3 bg-brand-deep px-4 py-3 text-primary-foreground">
        <Avatar initial={firstName.slice(0, 1)} name={firstName} size="sm" tone="turquoise" />
        <div>
          <p className="text-[17px] font-extrabold">{firstName}</p>
          <p className="text-[14px] text-brand-soft">Conversa no WhatsApp · simulação</p>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <span className="mx-auto rounded-lg bg-card/80 px-3 py-1 text-[13px] font-bold text-stone">Hoje</span>
        <div className="max-w-[88%] rounded-2xl rounded-tl-sm bg-card p-3 shadow-sm">
          <p className="text-[16px]">Oi! Agora você marca comigo por aqui, sem baixar nada. 😊</p>
          <button
            type="button"
            onClick={onOpen}
            className="mt-3 block w-full overflow-hidden rounded-xl border-2 border-primary bg-foam text-left transition active:scale-[0.97]"
          >
            <div className="flex items-center justify-center bg-linear-to-br from-primary to-brand-bright p-3">
              <ClientHomeIllustration className="h-24" />
            </div>
            <div className="p-3">
              <p className="text-[16px] font-extrabold">Marcar faxina com a {firstName}</p>
              <p className="text-[14px] font-bold text-stone">Lustrei · Agenda aberta · ★ 4,9</p>
              <p className="mt-2 flex items-center gap-1 text-[15px] font-extrabold text-primary">
                Tocar para abrir <ChevronRight className="size-4" aria-hidden="true" />
              </p>
            </div>
          </button>
          <p className="mt-1 text-right text-[12px] text-stone">10:02</p>
        </div>
      </div>
      <p className="bg-foam px-4 py-3 text-center text-[15px] font-bold text-stone">O link é da {firstName}. Ela manda para os clientes dela.</p>
    </div>
  );
}

function ProfileHero({ firstName, name, neighborhoods, rate }: { firstName: string; name: string; neighborhoods: string[]; rate: number }) {
  return (
    <div className="relative overflow-hidden bg-linear-to-br from-primary to-brand-bright px-5 pb-6 pt-5 text-primary-foreground">
      <p className="flex items-center gap-2 text-[15px] font-extrabold text-sol">
        <Sparkles className="size-4" aria-hidden="true" />
        Marcar faxina com a {firstName}
      </p>
      <div className="mt-3 flex items-center gap-4">
        <Avatar initial={firstName.slice(0, 1)} name={name} size="lg" verified tone="turquoise" />
        <div className="min-w-0">
          <h1 className="font-display text-[28px] font-extrabold leading-tight">{name}</h1>
          <p className="text-[15px] font-bold text-brand-soft">{neighborhoods.join(" e ")} · a partir de {formatBRLShort(rate)}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone="verified" client>
              <ShieldCheck className="mr-1 size-4" aria-hidden="true" />
              Verificada
            </Badge>
            <Badge tone="waiting" client>★ 4,9 · 12</Badge>
          </div>
        </div>
      </div>
      <div className="mt-4 rounded-2xl bg-card/15 p-3 text-[15px]">
        <span className="text-sol">★★★★★</span> <strong>Paulo:</strong> “Chega no horário e deixa tudo brilhando.”
      </div>
      <span className="bubble-float pointer-events-none absolute -right-4 top-4 block size-16 rounded-full border-4 border-card/30" aria-hidden="true" />
    </div>
  );
}

function StepTop({ firstName, subtitle, onBack }: { firstName: string; subtitle: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-3 border-b-2 border-mist bg-card px-3 py-2">
      <button type="button" onClick={onBack} className="flex min-h-12 min-w-12 items-center justify-center rounded-full text-primary" aria-label="Voltar">
        <ArrowLeft className="size-6" aria-hidden="true" />
      </button>
      <Avatar initial={firstName.slice(0, 1)} name={firstName} size="sm" verified tone="turquoise" />
      <div>
        <p className="text-[15px] font-bold text-stone">{firstName}</p>
        <p className="text-[17px] font-extrabold">{subtitle}</p>
      </div>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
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
              className={cn(
                "min-h-12 rounded-2xl border-2 px-2 text-[15px] font-extrabold leading-tight transition active:scale-[0.95]",
                active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card text-foreground",
              )}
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

function OutBubble({ children }: { children: ReactNode }) {
  return (
    <div className="bubble-in-right ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-chat-out p-3 shadow-sm">
      <p className="text-[16px]">{children}</p>
      <p className="mt-1 flex items-center justify-end gap-1 text-[12px] text-stone">
        18:02 <CheckCheck className="size-4 text-brand-light" aria-hidden="true" />
      </p>
    </div>
  );
}

function Bubble({ children, delay = false }: { children: ReactNode; delay?: boolean }) {
  return (
    <div className="bubble-in max-w-[92%] rounded-2xl rounded-tl-sm bg-card p-3 shadow-sm" style={delay ? { animationDelay: "450ms" } : undefined}>
      {children}
      <p className="mt-1 flex items-center justify-end gap-1 text-[12px] text-stone">
        {delay ? "18:03" : "18:00"} <CheckCheck className="size-4 text-brand-light" aria-hidden="true" />
      </p>
    </div>
  );
}

function Celebration({ art, title, text, badge, children }: { art: ReactNode; title: string; text: string; badge?: string | undefined; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-5 pb-8 pt-8 text-center">
      {art}
      {badge ? <span className="confetti-pop rounded-2xl bg-success-bg px-4 py-2 text-[17px] font-extrabold text-success-deep">{badge}</span> : null}
      <h1 className="font-display text-[34px] font-extrabold leading-tight">{title}</h1>
      <p className="text-[18px] font-semibold text-stone">{text}</p>
      <div className="flex w-full flex-col gap-3">{children}</div>
    </div>
  );
}
