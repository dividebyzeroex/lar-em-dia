// Expresso só com nome e WhatsApp. Hoje ou amanhã, nome e WhatsApp, e a busca sai. Ela pode sair do celular:
// quando uma diarista puder ir, avisamos no WhatsApp. Bairro, casa e preço ela combina com a diarista que escolher.
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ExpressOrbit } from "@/components/lar/ExpressOrbit";
import { House } from "@/components/lar/House";
import { Scene, sceneLink } from "@/components/lar/Scene";
import { Avatar, Button, Field, inputClass } from "@/components/lar/ui";
import { cancelExpress, expressInfo, whenText, type ExpressInfo, type ExpressRef, type ExpressService } from "@/lib/express";
import { contatoStatus, pickContato, savedContato, saveContato, startContato, type ContatoOffer, type ContatoView } from "@/lib/expressContato";
import { countStep, liveStep } from "@/lib/funnel";
import { getClientMemory } from "@/lib/market";
import { addDays, DEFAULT_HOUSE, hour, maskPhone, mobileProblem, todayKey, whatsappLink } from "@/lib/model";
import { usePush } from "@/lib/push";
import { useTopColor } from "@/lib/useTopColor";
import { cn } from "@/lib/utils";

const quiet = cn(sceneLink, "mx-auto justify-center");
const bigButton = "min-h-16 text-[21px]";
const small = "h-[min(48vw,300px)]";

/** dia e service vêm do "Para quando?" do pedido: com o dia pronto, começa no nome e WhatsApp. */
export function ExpressWhats({ link, dia = "", service = "padrao" }: { link: ExpressRef | null; dia?: string; service?: ExpressService }) {
  const [ref, setRef] = useState<ExpressRef | null>(() => {
    if (link) {
      saveContato(link);
      return link;
    }
    return savedContato();
  });
  const [info, setInfo] = useState<ExpressInfo | null | undefined>(undefined);
  const [date, setDate] = useState(() => (dia === todayKey() || dia === addDays(todayKey(), 1) ? dia : ""));
  const [view, setView] = useState<ContatoView | null>(null);
  const [starting, setStarting] = useState(false);
  const seen = useRef("");

  useEffect(() => {
    countStep("express_abriu");
    void expressInfo().then(setInfo);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    // "contato" agora é a tela do nome e do WhatsApp, que é o que o nome do passo sempre quis dizer.
    if (!ref && date) countStep("express_contato");
    if (!ref && !date) liveStep("express_dia");
  }, [ref, date]);

  const reset = useCallback(() => {
    saveContato(null);
    setRef(null);
    setView(null);
    setDate("");
    seen.current = "";
  }, []);

  const load = useCallback(async () => {
    if (!ref) return;
    const next = await contatoStatus(ref);
    if (next === undefined) return; // Sem internet: tenta de novo em seguida.
    if (!next || next.status === "cancelada") return reset();
    setView(next);
  }, [ref, reset]);

  useEffect(() => {
    if (!ref || view?.status === "fechada") return;
    void load();
    const visible = () => document.visibilityState === "visible" && void load();
    const timer = window.setInterval(visible, 4000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [ref, load, view?.status]);

  const offers = view?.offers ?? [];
  const lastOffer = offers.at(-1)?.id ?? "";
  useEffect(() => {
    if (!lastOffer || seen.current === lastOffer) return;
    seen.current = lastOffer;
    countStep("express_aceitou");
    try {
      navigator.vibrate?.(180);
    } catch {
      // Sem vibração.
    }
  }, [lastOffer]);

  useTopColor(ref && view?.status !== "fechada" ? "diarista" : "cliente");

  const start = async (name: string, phone: string) => {
    setStarting(true);
    const result = await startContato(service, date, name, phone);
    setStarting(false);
    if (!result.ok) {
      toast.error(result.error);
      void expressInfo().then(setInfo);
      return;
    }
    countStep("express_chamou");
    setRef(result.ref);
  };

  const cancel = async () => {
    const open = ref;
    reset();
    if (open) await cancelExpress(open);
  };

  const pick = async (offer: ContatoOffer) => {
    if (!ref) return;
    const result = await pickContato(ref, offer.id);
    if (!result.ok) {
      toast.error(result.error);
      return void load();
    }
    countStep("express_fechou");
    setView(result.view);
  };

  const normal = (
    // Com o dia no endereço, o "Para quando?" não manda de volta para a express.
    <Link to="/pedir" search={{ dia: addDays(todayKey(), 1) }} className="flex min-h-16 w-full items-center justify-center rounded-[18px] bg-primary px-5 text-center text-[20px] font-bold text-primary-foreground">
      Fazer um pedido normal
    </Link>
  );

  // Escolheu: agora é com as duas, no WhatsApp.
  if (view?.status === "fechada" && view.chosen) {
    const { chosen } = view;
    const hello = `Oi, ${chosen.name}! Escolhi você pelo Lustrei para a faxina de ${whenText(view.date)}. Meu nome é ${view.name}. Podemos combinar o bairro, a casa e o valor?`;
    return (
      <Scene live title={`${chosen.name} vai fazer a sua faxina`} text={`${capital(whenText(view.date))}, a partir das ${hour(chosen.arrive)}. Agora vocês combinam o bairro, a casa e o preço no WhatsApp. ${chosen.name} também recebeu o seu número.`} stage={<House house={DEFAULT_HOUSE} shine className="h-[min(62vw,380px)]" />}>
        <div className="grid gap-2">
          {chosen.phone ? (
            <a className="flex min-h-16 items-center justify-center rounded-[18px] bg-primary px-5 text-[21px] font-bold text-primary-foreground" href={whatsappLink(chosen.phone, hello)} target="_blank" rel="noreferrer">
              Chamar {chosen.name} no WhatsApp
            </a>
          ) : null}
          <button type="button" className={quiet} onClick={reset}>
            Fazer outra busca
          </button>
        </div>
      </Scene>
    );
  }

  if (ref || starting) {
    const over = view?.status === "acabou" || (view?.status === "fechada" && !view.chosen);
    const searching = !over && offers.length === 0;
    const stage = (
      <div className={cn("relative", searching ? "h-[min(96vw,430px)]" : small)}>
        <House house={DEFAULT_HOUSE} className={searching ? "absolute inset-x-[15%] bottom-0 top-[26%] lg:inset-x-[20%]" : "h-full"} />
        {searching ? <ExpressOrbit pros={view?.pros ?? info?.pros ?? []} className="absolute inset-0 size-full" /> : null}
      </div>
    );
    let title = "Chamando as diaristas";
    let text: ReactNode = null;
    let body: ReactNode = null;
    if (!view) title = starting ? title : "Abrindo sua busca";
    else if (over) {
      title = "Ninguém pôde ir desta vez";
      text = "Sentimos muito. Tente de novo ou faça um pedido normal.";
      body = (
        <div className="grid gap-3">
          <Button className={bigButton} onClick={reset}>
            Tentar de novo
          </Button>
          {normal}
        </div>
      );
    } else if (offers.length > 0) {
      title = offers.length === 1 ? `${offers[0]!.pro.name} pode ir` : `${offers.length} diaristas podem ir`;
      text = `${capital(whenText(view.date))}. Escolha quem vai. Bairro, casa e preço vocês combinam no WhatsApp.`;
      body = (
        <ul className="border-t-2 border-foreground/25">
          {offers.map((offer) => (
            <OfferRow key={offer.id} offer={offer} onPick={() => pick(offer)} />
          ))}
        </ul>
      );
    } else {
      title = "Procurando sua diarista";
      text = `Chamamos ${view.called} ${view.called === 1 ? "diarista" : "diaristas"} para ${whenText(view.date)}.`;
      body = <Leave reference={ref!} phone={view.phone} />;
    }
    return (
      <Scene
        working
        live
        title={title}
        text={text}
        stage={stage}
        links={
          view && !over ? (
            <button type="button" className={sceneLink} onClick={() => void cancel()}>
              Cancelar
            </button>
          ) : null
        }
      >
        {body}
      </Scene>
    );
  }

  if (info === null || (info && (!info.on || !info.open))) {
    return (
      <Scene
        title={info === null ? "Sem conexão agora" : !info.on ? "Express em pausa" : "A express abre às 7h"}
        text={info === null ? "Confira a internet e tente de novo." : !info.on ? "Você ainda pode pedir uma faxina e escolher o dia." : "A esta hora não chamamos as diaristas. Se preferir, deixe um pedido normal agora."}
        stage={<House house={DEFAULT_HOUSE} className={small} />}
      >
        <div className="grid gap-2">
          {normal}
          {info === null ? (
            <button type="button" className={quiet} onClick={() => void expressInfo().then(setInfo)}>
              Tentar de novo
            </button>
          ) : null}
        </div>
      </Scene>
    );
  }

  if (date) {
    return (
      <Scene
        title="Seu nome e WhatsApp"
        text={`Faxina ${service === "pesada" ? "pesada " : ""}${whenText(date)}. Avisamos no WhatsApp quando uma diarista puder ir.`}
        links={
          <button type="button" onClick={() => setDate("")} className={sceneLink}>
            Voltar
          </button>
        }
        stage={<House house={DEFAULT_HOUSE} className="h-[min(42vw,260px)]" />}
      >
        <ContactForm busy={starting} onSend={(name, phone) => void start(name, phone)} />
      </Scene>
    );
  }

  const today = info?.[service] ?? true;
  const base = todayKey();
  const option = "flex min-h-[86px] items-center justify-center rounded-[18px] bg-night text-white transition active:scale-[0.95]";
  return (
    <Scene title="Faxina express" text="Diarista para hoje ou amanhã. Você deixa nome e WhatsApp e pode sair: avisamos quando uma puder ir." stage={<House house={DEFAULT_HOUSE} className="h-[min(34vw,300px)] lg:h-[min(40vw,420px)]" />}>
      <h2 className="mb-3 text-[24px] font-bold leading-tight tracking-[-0.02em]">Para quando?</h2>
      <div className="grid grid-cols-2 gap-2">
        {today ? (
          <button type="button" className={option} onClick={() => setDate(base)}>
            <span className="text-[26px] font-bold">Hoje</span>
          </button>
        ) : null}
        <button type="button" className={cn(option, today ? "" : "col-span-2")} onClick={() => setDate(addDays(base, 1))}>
          <span className="text-[26px] font-bold">Amanhã</span>
        </button>
      </div>
      {today ? null : <p className="mt-3 text-[16px]">Para hoje já não dá tempo.</p>}
    </Scene>
  );
}

const capital = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);

/** Só nome e WhatsApp. */
function ContactForm({ busy, onSend }: { busy: boolean; onSend: (name: string, phone: string) => void }) {
  const memory = getClientMemory();
  const [name, setName] = useState(memory?.name ?? "");
  const [phone, setPhone] = useState(memory?.phone ?? "");
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const next = { name: name.trim().length < 2 ? "Escreva seu nome." : undefined, phone: mobileProblem(phone) || undefined };
    setErrors(next);
    if (next.name) return document.getElementById("express-nome")?.querySelector("input")?.focus();
    if (next.phone) return document.getElementById("express-whats")?.querySelector("input")?.focus();
    onSend(name, phone);
  };
  return (
    <form onSubmit={send} noValidate className="grid gap-4">
      <div id="express-nome">
        <Field label="Seu nome" error={errors.name}>
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} />
        </Field>
      </div>
      <div id="express-whats">
        <Field label="Seu WhatsApp" error={errors.phone}>
          <input className={inputClass} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
        </Field>
      </div>
      <Button type="submit" sending={busy} className={cn(bigButton, "mt-1")}>
        Chamar as diaristas
      </Button>
      <p className="text-[16px] leading-snug">
        Pedir é grátis. Só a diarista que você escolher vê o seu número. <Link to="/privacidade" target="_blank" className="underline">Privacidade</Link>
      </p>
    </form>
  );
}

/** Enquanto procura: pode sair, avisamos no WhatsApp. */
function Leave({ reference, phone }: { reference: ExpressRef; phone: string }) {
  const push = usePush({ searchId: reference.id, token: reference.token });
  return (
    <div className="grid gap-3">
      <p role="status" className="text-[18px] leading-snug [overflow-wrap:anywhere]">
        <strong className="font-bold">Você pode sair do celular.</strong> Quando uma diarista puder ir, avisamos no seu WhatsApp{phone ? ` ${phone}` : ""}
        {push.state === "ligado" ? " e neste celular" : ""}.
      </p>
      {push.state === "desligado" ? (
        <Button
          variant="secondary"
          sending={push.busy}
          onClick={async () => {
            const result = await push.turnOn();
            if (!result.ok && result.error) toast.error(result.error);
          }}
        >
          Avisar também neste celular
        </Button>
      ) : null}
    </div>
  );
}

function OfferRow({ offer, onPick }: { offer: ContatoOffer; onPick: () => Promise<void> }) {
  const { pro } = offer;
  const [busy, setBusy] = useState(false);
  return (
    <li className="grid gap-3 border-b-2 border-foreground/25 py-4">
      <div className="flex items-center gap-3.5">
        <Avatar initial={pro.name.slice(0, 1)} name={pro.name} photo={pro.photo ?? null} />
        <div className="min-w-0 flex-1">
          <p className="text-[24px] font-bold leading-tight">{pro.name}</p>
          <p className="text-[17px] leading-snug">
            Chega às {hour(offer.arrive)}
            {pro.rating !== null ? `. Nota ${pro.rating.toFixed(1).replace(".", ",")}` : ""}
          </p>
        </div>
      </div>
      <Button
        className="min-h-[58px] text-[20px]"
        sending={busy}
        onClick={async () => {
          setBusy(true);
          await onPick();
          setBusy(false);
        }}
      >
        Escolher {pro.name}
      </Button>
    </li>
  );
}
