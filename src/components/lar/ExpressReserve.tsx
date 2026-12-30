// Reserva na express, do lado da cliente: preço fechado, Pix, e o nome da diarista em até 2 horas. Sem ninguém, o dinheiro volta.
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { CancelRulesBox } from "@/components/lar/CancelRules";
import { EmailField } from "@/components/lar/ContactCard";
import { ExpressOrbit } from "@/components/lar/ExpressOrbit";
import { House } from "@/components/lar/House";
import { HoodHelp } from "@/components/lar/HoodHelp";
import { NeighborhoodSelect, useHoods } from "@/components/lar/PlaceFields";
import { sureHood } from "@/lib/hoodGuess";
import { Pill, Scene, sceneLink } from "@/components/lar/Scene";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { addressFormProblem } from "@/lib/address";
import { SERVED_CITY } from "@/lib/coverage";
import { cleanEmail, emailProblem } from "@/lib/email";
import { homeText, keepRequest, savedReach, whenText, type ExpressRef } from "@/lib/express";
import { countStep, liveStep } from "@/lib/funnel";
import { getClientMemory } from "@/lib/market";
import { formatBRLShort, hour, maskPhone, mobileProblem, type HouseDetails } from "@/lib/model";
import { cancelReserve, checkReserve, payReserveAgain, reserveStatus, savedReserve, saveReserve, startReserve, type ReserveInfo, type ReserveView } from "@/lib/reserve";
import { formatMoney } from "@/lib/rules";
import { cn } from "@/lib/utils";

const big = "min-h-16 text-[21px]";
const clock = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

const KEYS = ["bairro", "address", "name", "phone", "email"] as const;
type Key = (typeof KEYS)[number];

export function ReserveForm({ info, date, house, hood, onHood, known, back, onCompare }: { info: ReserveInfo; date: string; house: HouseDetails; hood: string; onHood: (value: string) => void; known: boolean; back: ReactNode; onCompare: () => void }) {
  const [draft, setDraft] = useState(() => {
    const memory = getClientMemory();
    const reach = savedReach();
    return { name: memory?.name ?? "", phone: reach.phone, email: reach.email, address: memory?.address ?? "" };
  });
  const [arrive, setArrive] = useState(info.times.includes("09:00") ? "09:00" : (info.times[0] ?? ""));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const hoods = useHoods(SERVED_CITY);
  const [asked, setAsked] = useState("");
  useEffect(() => liveStep("express_reserva"), []);
  const change = (patch: Partial<typeof draft>) => setDraft((value) => ({ ...value, ...patch }));

  const problems: Record<Key, string> = {
    // A lista não carregou: quem confere é o servidor.
    bairro: known || (hood.trim() && (hoods.length === 0 || sureHood(hoods, hood))) ? "" : hood.trim() ? "Escolha o seu bairro aqui embaixo." : "Escolha seu bairro.",
    address: addressFormProblem(draft.address),
    name: draft.name.trim().length < 2 ? "Escreva seu nome." : "",
    phone: mobileProblem(draft.phone),
    email: draft.email.trim() ? emailProblem(draft.email) : "Escreva seu e-mail.",
  };
  const shown = (key: Key) => (tried && problems[key] ? problems[key] : undefined);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setTried(true);
    if (problems.bairro) setAsked(hood);
    const first = KEYS.find((key) => problems[key]);
    if (first === "bairro" && hood.trim()) {
      // Opções para tocar: o teclado sai da frente.
      (document.activeElement as HTMLElement | null)?.blur();
      return document.getElementById("reserva-bairro")?.scrollIntoView({ block: "center" });
    }
    if (first) return document.getElementById(`reserva-${first}`)?.querySelector("input")?.focus();
    setBusy(true);
    setRefused("");
    const result = await startReserve({ neighborhood: known ? hood : (sureHood(hoods, hood)?.name ?? hood), date, arrive, bedrooms: house.bedrooms, bathrooms: house.bathrooms, name: draft.name.trim(), phone: draft.phone, email: cleanEmail(draft.email), address: draft.address.trim() });
    if (result.ok) return window.location.assign(result.url);
    setBusy(false);
    setRefused(result.error);
  };

  return (
    <Scene title={`Preço fechado: ${formatBRLShort(info.price)}`} text={`Faxina padrão, ${whenText(date)}, para ${homeText(house.bedrooms, house.bathrooms)}. Ninguém pode cobrar mais nada.`} links={back} stage={<House house={house} className="h-[min(42vw,260px)]" />}>
      <form onSubmit={(event) => void send(event)} noValidate className="grid gap-4">
        <ol className="grid gap-1.5 rounded-[22px] bg-card p-4 text-[17px] leading-snug">
          <li><strong>1.</strong> Você paga no Pix e a faxina fica reservada.</li>
          <li><strong>2.</strong> Chamamos as diaristas e confirmamos o nome em até 2 horas.</li>
          <li><strong>3.</strong> Se nenhuma puder, devolvemos tudo em até 3 dias úteis.</li>
        </ol>
        <div>
          <p className="mb-2 text-[17px] font-bold">Que horas ela chega?</p>
          <div className="flex flex-wrap gap-1.5">
            {info.times.map((time) => (
              <Pill key={time} on={time === arrive} onClick={() => setArrive(time)}>
                {hour(time)}
              </Pill>
            ))}
          </div>
        </div>
        <div id="reserva-bairro">
          <NeighborhoodSelect city={SERVED_CITY} value={hood} onChange={onHood} label="Seu bairro" quiet error={shown("bairro")} />
          {shown("bairro") && hood.trim() && asked === hood ? <div className="mt-3"><HoodHelp key={hood} hoods={hoods} text={hood} onPick={onHood} /></div> : null}
        </div>
        <div id="reserva-address">
          <Field label="Rua, número e complemento" error={shown("address")}>
            <input className={inputClass} value={draft.address} onChange={(event) => change({ address: event.target.value })} autoComplete="street-address" maxLength={200} placeholder="Rua das Flores, 120, apto 12" />
          </Field>
        </div>
        <div id="reserva-name">
          <Field label="Seu nome" error={shown("name")}>
            <input className={inputClass} value={draft.name} onChange={(event) => change({ name: event.target.value })} autoComplete="name" maxLength={80} />
          </Field>
        </div>
        <div id="reserva-phone">
          <Field label="Seu WhatsApp" error={shown("phone")}>
            <input className={inputClass} value={draft.phone} onChange={(event) => change({ phone: maskPhone(event.target.value) })} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
          </Field>
        </div>
        <div id="reserva-email">
          <EmailField value={draft.email} onChange={(email) => change({ email })} error={shown("email")} />
        </div>
        {refused ? <p role="alert" className="rounded-2xl bg-error-bg p-3 text-[17px] font-bold text-error-deep">{refused}</p> : null}
        <Button type="submit" sending={busy} className={big}>
          Pagar {formatMoney(info.price)} no Pix
        </Button>
        <button type="button" onClick={onCompare} className={cn(sceneLink, "mx-auto justify-center")}>
          Prefiro comparar preços
        </button>
        <CancelRulesBox />
        <p className="text-[16px] leading-snug">
          Enquanto não houver diarista confirmada, você pode cancelar e recebe tudo de volta, em até 3 dias úteis. Seu telefone e seu endereço vão só para a diarista confirmada e para a equipe do Lustrei. Ao pagar, você aceita os{" "}
          <Link to="/termos" target="_blank" className="underline">termos</Link> e a <Link to="/privacidade" target="_blank" className="underline">privacidade</Link>.
        </p>
      </form>
    </Scene>
  );
}

/** Depois do Pix: esperando a diarista, confirmada ou devolvida. */
export function ReserveScreen({ reference, returned, onReset }: { reference: ExpressRef; returned: boolean; onReset: () => void }) {
  const [view, setView] = useState<ReserveView | null | undefined>(undefined);
  const [checking, setChecking] = useState(returned);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    const next = await reserveStatus(reference);
    if (next === undefined) return;
    if (next === null) return onReset();
    setView(next);
  }, [reference, onReset]);

  // Voltou do Pix: confere direto no Stripe, sem esperar o aviso.
  useEffect(() => {
    if (!returned) return;
    let alive = true;
    void (async () => {
      for (let round = 0; alive && round < 20; round += 1) {
        await checkReserve(reference);
        const next = await reserveStatus(reference);
        if (!alive) return;
        if (next) setView(next);
        if (next && next.status !== "pendente") break;
        await new Promise((resolve) => window.setTimeout(resolve, 2500));
      }
      if (alive) setChecking(false);
    })();
    return () => {
      alive = false;
    };
  }, [returned, reference]);

  useEffect(() => {
    void load();
    const visible = () => document.visibilityState === "visible" && void load();
    const timer = window.setInterval(visible, 5000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [load]);

  const status = view?.status;
  const request = view?.request ?? null;
  useEffect(() => {
    if (status === "paga") liveStep("express_reservou");
    if (status !== "confirmada" || !request || !view) return;
    // A partir daqui é uma faxina como as outras: a tela do pedido abre neste celular.
    const memory = getClientMemory();
    const saved = savedReserve();
    const contact = (saved?.ref.id === reference.id ? saved.contact : null) ?? { name: memory?.name ?? "", phone: memory?.phone ?? "", email: memory?.email ?? "", address: memory?.address ?? "" };
    keepRequest(request, contact, view.neighborhood);
    saveReserve(null);
    countStep("express_fechou");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, request?.id]);

  if (!view) return <Scene title="Abrindo sua reserva" live>{null}</Scene>;
  const house = { bedrooms: view.bedrooms, bathrooms: view.bathrooms };
  const small = <House house={house} className="h-[min(50vw,300px)]" />;
  const what = `${whenText(view.date)}, às ${hour(view.arrive)}, em ${view.neighborhood}`;

  if (view.status === "confirmada") {
    return (
      <Scene live title={`${view.pro || "A diarista"} vai fazer a sua faxina`} text={`Confirmada para ${what}. Está paga: não pague mais nada.`} stage={<House house={house} shine className="h-[min(56vw,320px)]" />}>
        {request ? (
          <Link to="/pedido/$id" params={{ id: request.id }} className="flex min-h-16 items-center justify-center rounded-[18px] bg-primary px-5 text-[21px] font-bold text-primary-foreground">
            Ver minha faxina
          </Link>
        ) : null}
      </Scene>
    );
  }

  if (view.status === "devolver" || view.status === "devolvida") {
    const sent = view.status === "devolvida";
    return (
      <Scene live title={view.reason === "cliente" ? "Reserva cancelada" : "Nenhuma diarista pôde ir"} text={`${view.reason === "cliente" ? "" : "Sentimos muito. "}${sent ? `Já devolvemos ${formatMoney(view.price)}.` : `Você recebe ${formatMoney(view.price)} de volta em até 3 dias úteis. Avisamos no seu e-mail.`}`} stage={small}>
        <div className="grid gap-3">
          <Link to="/pedir" search={{ tipo: "padrao", bairro: view.neighborhood }} onClick={onReset} className="flex min-h-16 items-center justify-center rounded-[18px] bg-primary px-5 text-[20px] font-bold text-primary-foreground">
            Pedir preços para outro dia
          </Link>
          <button type="button" onClick={onReset} className={cn(sceneLink, "mx-auto justify-center")}>
            Começar de novo
          </button>
        </div>
      </Scene>
    );
  }

  if (view.status === "pendente") {
    const again = async () => {
      setBusy(true);
      const result = await payReserveAgain(reference);
      if (result.ok) return window.location.assign(result.url);
      setBusy(false);
      toast.error(result.error);
    };
    return (
      <Scene live title={checking ? "Conferindo o seu Pix" : "O Pix ainda não caiu"} text={checking ? "Leva alguns segundos." : `Sua faxina de ${what} só fica reservada depois do pagamento. Se você já pagou, esta tela muda sozinha.`} stage={small}>
        {checking ? null : (
          <div className="grid gap-3">
            <Button className={big} sending={busy} onClick={() => void again()}>
              Pagar {formatMoney(view.price)} no Pix
            </Button>
            <button type="button" onClick={onReset} className={cn(sceneLink, "mx-auto justify-center")}>
              Desistir
            </button>
          </div>
        )}
      </Scene>
    );
  }

  const cancel = async () => {
    setBusy(true);
    const done = await cancelReserve(reference);
    setBusy(false);
    setAsking(false);
    if (!done) toast.error("Não deu para cancelar agora. Atualize a página e confira a reserva.");
    void load();
  };
  return (
    <Scene
      working
      live
      title="Faxina reservada"
      text={`Recebemos seu Pix de ${formatMoney(view.price)}. Agora estamos confirmando a diarista.`}
      stage={
        <div className="relative h-[min(96vw,430px)]">
          <House house={house} className="absolute inset-x-[15%] bottom-0 top-[26%] lg:inset-x-[20%]" />
          <ExpressOrbit pros={view.pros} className="absolute inset-0 size-full" />
        </div>
      }
    >
      <div className="grid gap-4">
        <p className="text-[19px] leading-snug">
          <strong className="font-bold">Você sabe o nome até as {clock(view.deadline)}.</strong> Chamamos {view.called} {view.called === 1 ? "diarista" : "diaristas"} para {what}. Se nenhuma puder, devolvemos tudo em até 3 dias úteis.
        </p>
        <p className="text-[17px] leading-snug">Pode fechar esta tela: mandamos a confirmação por e-mail, e a equipe tem o seu WhatsApp.</p>
        <button type="button" onClick={() => setAsking(true)} className={cn(sceneLink, "mx-auto justify-center")}>
          Cancelar a reserva
        </button>
      </div>
      <Sheet open={asking} title="Cancelar a reserva?" onClose={() => setAsking(false)}>
        <p className="mb-4 text-[17px]">Paramos de procurar e devolvemos {formatMoney(view.price)} em até 3 dias úteis.</p>
        <div className="grid gap-2">
          <Button client variant="secondary" onClick={() => setAsking(false)}>Continuar esperando</Button>
          <Button client sending={busy} onClick={() => void cancel()}>Cancelar e receber de volta</Button>
        </div>
      </Sheet>
    </Scene>
  );
}
