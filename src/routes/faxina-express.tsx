// Faxina express: o dia, o bairro, e pronto. A casa já vem montada, e quem quiser muda. As diaristas livres giram em volta da casa
// enquanto procura e, quando uma aceita, aparecem nome, preço e hora. O WhatsApp entra enquanto ela espera; e-mail e endereço, só ao fechar.
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { EmailField } from "@/components/lar/ContactCard";
import { ReserveForm, ReserveScreen } from "@/components/lar/ExpressReserve";
import { ExpressOrbit } from "@/components/lar/ExpressOrbit";
import { ExpressWhats } from "@/components/lar/ExpressWhats";
import { contatoStatus, savedContato } from "@/lib/expressContato";
import { House } from "@/components/lar/House";
import { HouseStart, Round, shownHouse } from "@/components/lar/HouseStart";
import { HoodHelp } from "@/components/lar/HoodHelp";
import { NeighborhoodSelect, useHoods } from "@/components/lar/PlaceFields";
import { Scene, sceneLink } from "@/components/lar/Scene";
import { Avatar, Button, Field, inputClass } from "@/components/lar/ui";
import { addressFormProblem } from "@/lib/address";
import { SERVED_CITY } from "@/lib/coverage";
import { cleanEmail, emailProblem } from "@/lib/email";
import { cancelExpress, checkExpress, closeExpress, expressInfo, expressStatus, homeText, payExpress, reachExpress, renewExpress, savedExpress, savedReach, saveExpress, sizeExpress, startExpress, whenText, type ExpressInfo, type ExpressOffer, type ExpressRef, type ExpressService, type ExpressView } from "@/lib/express";
import { countStep, liveStep } from "@/lib/funnel";
import { getClientMemory, getRequest, getServiceTypes } from "@/lib/market";
import { addDays, dayInfo, DEFAULT_HOUSE, formatBRLShort, hour, maskPhone, mobileProblem, todayKey, whatsappLink, type HouseDetails, type ServiceType } from "@/lib/model";
import { sureHood } from "@/lib/hoodGuess";
import { findHood } from "@/lib/places";
import { usePush } from "@/lib/push";
import { draftHouse, saveDraftHouse } from "@/lib/requestDraft";
import { reserveDay, reserveFits, reserveInfo, savedReserve, saveReserve, type ReserveInfo } from "@/lib/reserve";
import { SITE_PAGES } from "@/lib/sitePages";
import { usePageMeta } from "@/lib/usePageMeta";
import { useTopColor } from "@/lib/useTopColor";
import { CancelRulesBox } from "@/components/lar/CancelRules";
import { formatMoney, type PayMethod } from "@/lib/rules";
import { cn } from "@/lib/utils";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

interface Search {
  busca?: string;
  /** Reserva com preço fechado, já paga ou esperando o Pix. */
  reserva?: string;
  t?: string;
  /** Voltou do pagamento pelo app. */
  pago?: "ok";
  tipo?: ExpressService;
  dia?: string;
  quartos?: number;
  banheiros?: number;
  bairro?: string;
}

const count = (value: unknown, min: number, max: number): number | undefined => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

export const Route = createFileRoute("/faxina-express")({
  // O e-mail "alguém aceitou" abre a busca em qualquer celular (busca e t). O resto vem de quem já montou a casa em /pedir.
  validateSearch: (search: Record<string, unknown>): Search => {
    if (typeof search.busca === "string" && uuid.test(search.busca) && typeof search.t === "string" && uuid.test(search.t)) return { busca: search.busca, t: search.t, ...(search.pago === "ok" ? { pago: "ok" as const } : {}) };
    if (typeof search.reserva === "string" && uuid.test(search.reserva) && typeof search.t === "string" && uuid.test(search.t)) return { reserva: search.reserva, t: search.t, ...(search.pago === "ok" ? { pago: "ok" as const } : {}) };
    const quartos = count(search.quartos, 0, 10);
    const banheiros = count(search.banheiros, 1, 8);
    return {
      ...(search.tipo === "padrao" || search.tipo === "pesada" ? { tipo: search.tipo } : {}),
      ...(typeof search.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.dia) && search.dia >= todayKey() ? { dia: search.dia } : {}),
      ...(quartos !== undefined && search.quartos !== undefined ? { quartos } : {}),
      ...(banheiros !== undefined && search.banheiros !== undefined ? { banheiros } : {}),
      ...(typeof search.bairro === "string" && search.bairro ? { bairro: search.bairro.slice(0, 60) } : {}),
    };
  },
  component: ExpressPage,
});

const LONELY_MS = 10 * 60_000;
const quiet = cn(sceneLink, "mx-auto justify-center");
const bigButton = "min-h-16 text-[21px]";

interface Done {
  requestId: string;
  offer: ExpressOffer;
  phone: string;
  date: string;
}

/** Começa pelo dia. "casa" só abre por "Mudar"; "bairro" chama as diaristas. */
type Step = "dia" | "casa" | "bairro" | "reserva";

/** Busca nova: só nome e WhatsApp. Quem já estava no meio de uma busca antiga (ou de uma reserva) continua nela. */
function ExpressPage() {
  usePageMeta(SITE_PAGES.express);
  const search = Route.useSearch();
  const link = search.busca && search.t ? { id: search.busca, token: search.t } : null;
  const [mode, setMode] = useState<"whats" | "antigo" | null>(() => {
    if (search.reserva) return "antigo";
    if (link) return null;
    if (savedContato()) return "whats";
    if (savedExpress() || savedReserve()) return "antigo";
    return "whats";
  });
  useEffect(() => {
    if (mode !== null || !link) return;
    void contatoStatus(link).then((view) => setMode(view ? "whats" : "antigo"));
  }, [mode, link]);
  if (mode === null) return <Scene live title="Abrindo sua busca" stage={<House house={DEFAULT_HOUSE} className="h-[min(48vw,300px)]" />}>{null}</Scene>;
  return mode === "whats" ? <ExpressWhats link={link} dia={search.dia ?? ""} service={search.tipo ?? "padrao"} /> : <ExpressLegacy />;
}

function ExpressLegacy() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const memory = useMemo(() => getClientMemory(), []);
  const hoods = useHoods(SERVED_CITY);
  const [hood, setHood] = useState(search.bairro ?? memory?.neighborhood ?? "");
  const known = findHood(hoods, hood)?.name ?? "";
  const [info, setInfo] = useState<ExpressInfo | null | undefined>(undefined);
  const [ref, setRef] = useState<ExpressRef | null>(() => {
    if (!search.busca || !search.t) return savedExpress();
    const linked = { id: search.busca, token: search.t };
    saveExpress(linked);
    return linked;
  });
  // Reserva: o link do e-mail ou a deste celular. Quem abriu o link de uma busca vê a busca.
  const [booked, setBooked] = useState<ExpressRef | null>(() => {
    if (search.busca) return null;
    if (!search.reserva || !search.t) return savedReserve()?.ref ?? null;
    const linked = { id: search.reserva, token: search.t };
    if (savedReserve()?.ref.id !== linked.id) saveReserve({ ref: linked, contact: null });
    return linked;
  });
  const [cameBack] = useState(Boolean(search.reserva) && search.pago === "ok");
  const [reserve, setReserve] = useState<ReserveInfo | null>(null);
  useEffect(() => void reserveInfo().then(setReserve), []);
  const [types, setTypes] = useState<ServiceType[]>([]);
  const [service, setService] = useState<ExpressService>(search.tipo ?? "padrao");
  const [house, setHouse] = useState<HouseDetails>(() => {
    const base = shownHouse(draftHouse() ?? memory?.house ?? DEFAULT_HOUSE);
    return { ...base, ...(search.quartos !== undefined ? { bedrooms: search.quartos } : {}), ...(search.banheiros !== undefined ? { bathrooms: search.banheiros } : {}) };
  });
  const [date, setDate] = useState(search.dia ?? "");
  const [step, setStep] = useState<Step>(search.tipo && search.dia ? "bairro" : "dia");
  const [view, setView] = useState<ExpressView | null>(null);
  const [starting, setStarting] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [patient, setPatient] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const seen = useRef("");
  // Voltou do pagamento: confere até o Stripe confirmar e abre a faxina marcada.
  const [paying, setPaying] = useState(Boolean(search.busca) && search.pago === "ok");
  useEffect(() => {
    if (!paying || !ref) return;
    let alive = true;
    void (async () => {
      for (let round = 0; alive && round < 24; round += 1) {
        const result = await checkExpress(ref);
        if (!alive) return;
        if (result.requestId) {
          countStep("express_fechou");
          return void navigate({ to: "/pedido/$id", params: { id: result.requestId }, replace: true });
        }
        if (result.status !== "pendente") break;
        await new Promise((resolve) => window.setTimeout(resolve, 2500));
      }
      if (!alive) return;
      toast.error("O pagamento ainda não foi confirmado. Se você já pagou, avisamos no seu e-mail assim que cair.");
      setPaying(false);
    })();
    return () => {
      alive = false;
    };
  }, [paying, ref, navigate]);

  useEffect(() => {
    countStep("express_abriu");
    void getServiceTypes().then((all) => setTypes(all.filter((type) => type.id === "padrao" || type.id === "pesada")));
  }, []);

  // O link do e-mail já foi lido: o endereço fica limpo.
  useEffect(() => {
    if (search.busca || search.reserva) void navigate({ to: "/faxina-express", search: {}, replace: true });
  }, [search.busca, search.reserva, navigate]);

  // Preço fechado: só no tamanho e nos dias em que ele vale.
  const fixed = reserveFits(reserve, service, house.bedrooms, house.bathrooms) ? reserve : null;
  // Veio do pedido normal com a casa e o dia prontos: se couber no preço fechado, começa por ele.
  const direct = useRef(Boolean(search.tipo && search.dia));
  useEffect(() => {
    if (!direct.current || !reserve) return;
    direct.current = false;
    if (fixed && reserveDay(fixed, date)) setStep((value) => (value === "bairro" ? "reserva" : value));
  }, [reserve, fixed, date]);
  const forget = useCallback(() => {
    saveReserve(null);
    setBooked(null);
    setStep("dia");
  }, []);

  const loadInfo = useCallback(async () => setInfo(await expressInfo(known)), [known]);
  useEffect(() => {
    if (!ref) void loadInfo();
  }, [ref, loadInfo]);

  useEffect(() => {
    window.scrollTo(0, 0);
    // O nome do passo ficou de quando esta tela pedia o contato: a contagem do painel continua a mesma.
    if (step === "bairro" && !ref) countStep("express_contato");
    if (!ref && step === "dia") liveStep("express_abriu");
    if (ref && picked) liveStep("express_fechar");
  }, [step, ref, picked, done]);

  const reset = useCallback(() => {
    saveExpress(null);
    setRef(null);
    setView(null);
    setPicked(null);
    setPatient(false);
    setStep("dia");
    seen.current = "";
  }, []);

  const load = useCallback(async () => {
    if (!ref) return;
    const next = await expressStatus(ref);
    if (next === undefined) return; // Sem internet: tenta de novo em seguida.
    if (!next || next.status === "cancelada" || next.status === "fechada") return reset();
    setView(next);
  }, [ref, reset]);

  useEffect(() => {
    if (!ref || done || paying) return;
    void load();
    const visible = () => document.visibilityState === "visible" && void load();
    const timer = window.setInterval(visible, 3000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [ref, load, done, paying]);

  const offers = view?.offers ?? [];
  const current = offers.find((offer) => offer.id === picked) ?? null;
  const lastOffer = offers.at(-1)?.id ?? "";

  // Alguém aceitou: o celular vibra, se puder.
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

  const lonely = Boolean(view && view.status === "buscando" && offers.length === 0 && !patient && Date.now() - new Date(view.createdAt).getTime() > LONELY_MS);
  useEffect(() => {
    if (lonely) countStep("express_ninguem");
  }, [lonely]);

  const working = Boolean(ref) && !done && !current;
  useTopColor(working || starting ? "diarista" : "cliente");

  const start = async (place: string) => {
    setStarting(true);
    const result = await startExpress(service, place, date, house);
    setStarting(false);
    if (!result.ok) {
      toast.error(result.error);
      void loadInfo();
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

  const [renewing, setRenewing] = useState(false);
  const renew = async () => {
    if (!ref) return;
    setRenewing(true);
    const result = await renewExpress(ref);
    if (!result.ok) toast.error(result.error);
    setPatient(false);
    await load();
    setRenewing(false);
  };

  const later = (kind: ExpressService) => ({ tipo: kind, dia: view && view.date > todayKey() ? view.date : date > todayKey() ? date : addDays(todayKey(), 1), ...(view?.neighborhood || known ? { bairro: view?.neighborhood || known } : {}) });
  const normal = (kind: ExpressService, onClick?: () => void) => (
    <Link to="/pedir" search={later(kind)} onClick={onClick} className="flex min-h-16 w-full items-center justify-center rounded-[18px] bg-primary px-5 text-center text-[20px] font-bold text-primary-foreground">
      Fazer um pedido normal
    </Link>
  );
  const back = (to: Step) => (
    <button type="button" onClick={() => setStep(to)} className={sceneLink}>
      Voltar
    </button>
  );
  const small = "h-[min(48vw,300px)]";

  if (paying && ref) return <Scene live title="Confirmando o pagamento" text="Leva alguns segundos. Não feche esta tela." stage={<House house={house} className={small} />}>{null}</Scene>;

  if (done) {
    const name = done.offer.pro.name;
    return (
      <Scene live title={`${name} vem ${whenText(done.date)}, às ${hour(done.offer.arrive)}`} text={`Ficou por ${formatBRLShort(done.offer.price)}. Você paga a ela, no Pix, depois da faxina.`} stage={<House house={house} shine className="h-[min(62vw,380px)]" />}>
        <div className="grid gap-2">
          {done.phone ? (
            <a className="flex min-h-16 items-center justify-center rounded-[18px] bg-primary px-5 text-[21px] font-bold text-primary-foreground" href={whatsappLink(done.phone, `Oi, ${name}! Fechamos a faxina pelo Lustrei: ${whenText(done.date)}, às ${hour(done.offer.arrive)}.`)} target="_blank" rel="noreferrer">
              Falar com {name}
            </a>
          ) : null}
          <Link to="/pedido/$id" params={{ id: done.requestId }} className={quiet}>
            Ver minha faxina
          </Link>
        </div>
      </Scene>
    );
  }

  if (ref && view && current) {
    return (
      <CloseForm
        key={current.id}
        reference={ref}
        view={view}
        offer={current}
        onBack={() => setPicked(null)}
        onReview={() => {
          setPicked(null);
          void load();
        }}
        onDone={(requestId, closed) => {
          countStep("express_fechou");
          setHouse((value) => ({ ...value, ...closed }));
          setDone({ requestId, offer: current, phone: "", date: view.date });
          void getRequest(requestId).then((request) => request && setDone({ requestId, offer: current, phone: request.proPhone, date: view.date }));
        }}
        onLost={() => {
          setPicked(null);
          void load();
        }}
      />
    );
  }

  if (booked) return <ReserveScreen reference={booked} returned={cameBack} onReset={forget} />;

  if (ref || starting) {
    const shape = view ? { bedrooms: view.bedrooms, bathrooms: view.bathrooms } : house;
    const over = view?.status === "acabou" && offers.length === 0;
    const searching = !over && offers.length === 0 && !view?.lapsed.length;
    const stage = (
      <div className={cn("relative", searching ? "h-[min(96vw,430px)]" : small)}>
        <House house={shape} className={searching ? "absolute inset-x-[15%] bottom-0 top-[26%] lg:inset-x-[20%]" : "h-full"} />
        {searching ? <ExpressOrbit pros={view?.pros ?? info?.pros ?? []} className="absolute inset-0 size-full" /> : null}
      </div>
    );
    let title = "Chamando as diaristas";
    let text: ReactNode = null;
    let body: ReactNode = null;
    if (!view) title = starting ? title : "Abrindo sua busca";
    else if (offers.length > 0) {
      title = offers.length === 1 ? `${offers[0]!.pro.name} aceitou` : `${offers.length} diaristas aceitaram`;
      text = `Para ${whenText(view.date)}, em ${view.neighborhood}. ${view.status === "buscando" ? "Escolha agora ou espere mais respostas." : "Escolha quem vai."}`;
      body = (
        <>
          <ul className="border-t-2 border-foreground/25">
            {offers.map((offer) => (
              <OfferRow key={offer.id} offer={offer} view={view} onPick={() => setPicked(offer.id)} />
            ))}
          </ul>
          <p className="mt-4 text-[17px] leading-snug">{offers.some(appOf) ? (offers.every(appOf) ? "Este é o valor final, no Pix. Você paga aqui, e a diarista só recebe depois da faxina." : "Algumas recebem pelo app e outras direto, no Pix. Mostramos antes de você fechar.") : "Você paga direto a ela, no Pix, depois da faxina."}</p>
        </>
      );
    } else if (view.lapsed.length > 0) {
      const { lapsed } = view;
      const low = Math.min(...lapsed.map((item) => item.price));
      title = lapsed.length === 1 ? `${lapsed[0]!.name} aceitou, mas o tempo acabou` : `${lapsed.length} diaristas aceitaram, mas o tempo acabou`;
      text = `${lapsed.length === 1 ? "O preço era" : "Os preços começavam em"} ${formatBRLShort(low)}, para ${whenText(view.date)}. ${view.renew ? "Quer que a gente pergunte de novo?" : "Você ainda pode escolher outro dia."}`;
      body = (
        <div className="grid gap-3">
          {view.renew ? (
            <Button className={bigButton} sending={renewing} onClick={() => void renew()}>
              Pedir de novo {lapsed.length === 1 ? `para ${lapsed[0]!.name}` : "para elas"}
            </Button>
          ) : (
            normal(view.service, () => void cancel())
          )}
          <button type="button" className={quiet} onClick={() => void cancel()}>
            Escolher outro dia
          </button>
        </div>
      );
    } else if (over || lonely) {
      title = over ? "Ninguém aceitou desta vez" : "Ainda ninguém aceitou";
      text = over ? "Sentimos muito. Tente outro dia ou faça um pedido normal." : "Já faz 10 minutos. Sua busca continua valendo.";
      body = (
        <div className="grid gap-3">
          {over ? null : <Leave reference={ref!} view={view} onSaved={() => void load()} />}
          {normal(view.service, () => void cancel())}
          <button type="button" className={quiet} onClick={() => (over ? reset() : setPatient(true))}>
            {over ? "Escolher outro dia" : "Continuar esperando"}
          </button>
        </div>
      );
    } else {
      title = "Procurando sua diarista";
      text = `Chamamos ${view.called} ${view.called === 1 ? "diarista" : "diaristas"} em ${view.neighborhood}, para ${whenText(view.date)}.`;
      body = <Leave reference={ref!} view={view} onSaved={() => void load()} />;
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
        stage={<House house={house} className={small} />}
      >
        <div className="grid gap-2">
          {normal(service)}
          {info === null ? (
            <button type="button" className={quiet} onClick={() => void loadInfo()}>
              Tentar de novo
            </button>
          ) : null}
        </div>
      </Scene>
    );
  }

  if (step === "bairro" && date) {
    return (
      <Scene title="Em que bairro?" text={`Faxina ${service === "pesada" ? "pesada" : "padrão"}, ${whenText(date)}, para ${homeText(house.bedrooms, house.bathrooms)}.`} links={back("dia")} stage={<House house={house} className="h-[min(42vw,260px)]" />}>
        <HoodForm hood={hood} onHood={setHood} known={known} onSend={(name) => void start(name)} />
      </Scene>
    );
  }

  if (step === "reserva" && date && fixed) {
    return <ReserveForm info={fixed} date={date} house={house} hood={hood} onHood={setHood} known={Boolean(known)} back={back("dia")} onCompare={() => setStep("bairro")} />;
  }

  if (step === "casa" && types.length > 0) {
    return (
      <Scene title="Como é a sua casa?" links={back("dia")} stage={<House house={house} className={small} />}>
        <HouseStart
          types={types}
          tipo={service}
          onTipo={(id) => setService(id === "pesada" ? "pesada" : "padrao")}
          house={house}
          onHouse={setHouse}
          cta="Pronto"
          onGo={() => {
            saveDraftHouse(house);
            setStep("dia");
          }}
        />
      </Scene>
    );
  }

  const today = info?.[service] ?? true;
  return (
    <Scene
      title="Faxina express"
      text={`Diarista para ${today ? "hoje ou amanhã" : "amanhã"}. A primeira costuma responder em uns 4 minutos.`}
      stage={<House house={house} className="h-[min(34vw,300px)] lg:h-[min(40vw,420px)]" />}
    >
      <div className="mb-5 flex items-center justify-between gap-4 border-b-2 border-foreground/20 pb-3">
        <p className="text-[18px] font-semibold leading-snug">
          Faxina {service === "pesada" ? "pesada" : "padrão"}
          <span className="block font-medium">{homeText(house.bedrooms, house.bathrooms)}</span>
        </p>
        <button type="button" onClick={() => setStep("casa")} className={sceneLink}>
          Mudar
        </button>
      </div>
      <h2 className="mb-3 text-[24px] font-bold leading-tight tracking-[-0.02em]">Para quando?</h2>
      <DayPicker
        today={today}
        fixed={fixed}
        onPick={(day) => {
          setDate(day);
          setStep(fixed && reserveDay(fixed, day) ? "reserva" : "bairro");
        }}
      />
    </Scene>
  );
}

/** O preço fechado que ela paga por aqui. Nulo só com o pagamento pela aplicação desligado no painel. */
const appOf = (offer: ExpressOffer) => offer.app;

/** Uma diarista que aceitou: quem é, quanto e a que horas. */
function OfferRow({ offer, view, onPick }: { offer: ExpressOffer; view: ExpressView; onPick: () => void }) {
  const { pro } = offer;
  const waiting = offer.status === "rever";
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
        {waiting ? null : <strong className="whitespace-nowrap text-[32px] font-bold tracking-[-0.03em]">{formatBRLShort(appOf(offer)?.pix ?? offer.price)}</strong>}
      </div>
      {waiting ? (
        <p className="text-[17px] leading-snug" role="status">Ela está confirmando o valor para {homeText(view.bedrooms, view.bathrooms)}.</p>
      ) : (
        <Button className="min-h-[58px] text-[20px]" onClick={onPick}>
          Fechar com {pro.name}
        </Button>
      )}
    </li>
  );
}

/** Hoje, amanhã ou outro dia, tudo à vista. */
function DayPicker({ today, fixed, onPick }: { today: boolean; fixed: ReserveInfo | null; onPick: (date: string) => void }) {
  const base = todayKey();
  const option = "flex min-h-[70px] flex-col items-center justify-center rounded-[18px] bg-card transition active:scale-[0.95]";
  return (
    <div className="grid grid-cols-4 gap-2">
      {[...(today ? [base] : []), addDays(base, 1)].map((key) => (
        <button key={key} type="button" onClick={() => onPick(key)} className={cn(option, "bg-night text-white", today ? "col-span-2" : "col-span-4")}>
          <span className="text-[25px] font-bold leading-tight">{key === base ? "Hoje" : "Amanhã"}</span>
        </button>
      ))}
      {Array.from({ length: 12 }, (_, index) => addDays(base, index + 2)).map((key) => {
        const info = dayInfo(key);
        return (
          <button key={key} type="button" onClick={() => onPick(key)} aria-label={fixed && reserveDay(fixed, key) ? `${info.long}, preço fechado de ${formatBRLShort(fixed.price)}` : info.long} className={option}>
            <span className="text-[15px] font-medium leading-tight">{info.weekdayShort.toLowerCase()}</span>
            <span className="text-[26px] font-bold leading-none">{info.day}</span>
            {fixed && reserveDay(fixed, key) ? <span className="mt-1 text-[13px] font-bold leading-none text-brand">{formatBRLShort(fixed.price)}</span> : null}
          </button>
        );
      })}
      {fixed ? <p className="col-span-4 mt-1 text-[16px] leading-snug">Nos dias com preço, o valor é fechado e você reserva no Pix. Nos outros, a diarista que aceitar diz o preço.</p> : null}
      {today ? null : <p className="col-span-4 mt-1 text-[16px]">Para hoje já não dá tempo.</p>}
    </div>
  );
}

/** Só o bairro: é o que basta para chamar quem atende ali. Escrito de outro jeito, ela toca no certo e já chama. */
function HoodForm({ hood, onHood, known, onSend }: { hood: string; onHood: (value: string) => void; known: string; onSend: (name: string) => void }) {
  const hoods = useHoods(SERVED_CITY);
  const [empty, setEmpty] = useState(false);
  const [asked, setAsked] = useState("");
  const typed = hood.trim();
  const go = (name: string) => {
    onHood(name);
    onSend(name);
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (known) return onSend(known);
    setEmpty(!typed);
    if (!typed) return document.getElementById("express-bairro")?.querySelector("input")?.focus();
    // A lista não carregou: quem confere é o servidor.
    if (hoods.length === 0) return onSend(typed);
    const sure = sureHood(hoods, typed);
    if (sure) return go(sure.name);
    (document.activeElement as HTMLElement | null)?.blur();
    setAsked(typed);
  };
  const helping = Boolean(asked) && asked === typed && !known;
  return (
    <form onSubmit={send} noValidate className="grid gap-4">
      <div id="express-bairro">
        <NeighborhoodSelect city={SERVED_CITY} value={hood} onChange={onHood} label="Seu bairro" quiet error={empty && !typed ? "Escolha seu bairro." : undefined} />
      </div>
      {helping ? (
        <HoodHelp key={asked} hoods={hoods} text={asked} onPick={go} />
      ) : (
        <Button type="submit" className={cn(bigButton, "mt-1")}>
          Chamar as diaristas
        </Button>
      )}
      <p className="text-[16px] leading-snug">Pedir é grátis. Você vê quem aceitou e o preço antes de deixar seus dados.</p>
    </form>
  );
}

/** Pede para esperar e diz por onde a chamamos se ela sair. Sem contato ainda, pede só o WhatsApp. */
function Leave({ reference, view, onSaved }: { reference: ExpressRef; view: ExpressView; onSaved: () => void }) {
  const push = usePush({ searchId: reference.id, token: reference.token });
  const { email, phone } = view;
  if (!email && !phone) return <PhoneMe reference={reference} onSaved={onSaved} />;
  return (
    <div className="grid gap-3">
      <p role="status" className="text-[18px] leading-snug [overflow-wrap:anywhere]">
        <strong className="font-bold">Fique aqui: a primeira costuma responder em uns 4 minutos.</strong>{" "}
        {email ? `Se precisar sair, avisamos em ${email}` : `Se precisar sair, nossa equipe chama você no WhatsApp ${phone}`}
        {push.state === "ligado" ? " e neste celular" : ""}.
      </p>
      {push.state === "desligado" ? (
        <Button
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

/** As diaristas já foram chamadas: enquanto espera, ela pode deixar o WhatsApp. */
function PhoneMe({ reference, onSaved }: { reference: ExpressRef; onSaved: () => void }) {
  const [phone, setPhone] = useState(() => savedReach().phone);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    const problem = mobileProblem(phone);
    setError(problem);
    if (problem || busy) return;
    setBusy(true);
    const result = await reachExpress(reference, phone);
    setBusy(false);
    if (result.ok) onSaved();
    else setError(result.error);
  };
  return (
    <form onSubmit={(event) => void send(event)} noValidate className="grid gap-3">
      <p className="text-[18px] leading-snug">
        <strong className="font-bold">A primeira costuma responder em uns 4 minutos.</strong> Deixe seu WhatsApp: se você sair daqui, nossa equipe chama você.
      </p>
      <Field label="Seu WhatsApp" error={error || undefined}>
        <input className={inputClass} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
      </Field>
      <Button type="submit" sending={busy} className="min-h-[58px] text-[20px]">
        Avisar no WhatsApp
      </Button>
      <p className="text-[16px] leading-snug">
        As diaristas não veem seu número agora. <Link to="/privacidade" target="_blank" className="underline">Privacidade</Link>
      </p>
    </form>
  );
}

function CloseForm({ reference, view, offer, onBack, onReview, onDone, onLost }: { reference: ExpressRef; view: ExpressView; offer: ExpressOffer; onBack: () => void; onReview: () => void; onDone: (requestId: string, house: { bedrooms: number; bathrooms: number }) => void; onLost: () => void }) {
  const [draft, setDraft] = useState(() => {
    const memory = getClientMemory();
    return {
      name: memory?.name ?? "",
      phone: view.phone || memory?.phone || "",
      email: view.email || memory?.email || "",
      // O endereço guardado só serve se for do bairro desta busca.
      address: memory?.neighborhood === view.neighborhood ? memory.address : "",
      bedrooms: view.bedrooms,
      bathrooms: view.bathrooms,
    };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { name } = offer.pro;
  const app = appOf(offer);
  const method = useRef<PayMethod>("pix");
  const bigger = draft.bedrooms > offer.bedrooms || draft.bathrooms > offer.bathrooms;
  const change = (patch: Partial<typeof draft>) => setDraft((value) => ({ ...value, ...patch }));

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!bigger) {
      const problems: Record<string, string> = {
        address: addressFormProblem(draft.address),
        name: draft.name.trim().length < 2 ? "Escreva seu nome." : "",
        phone: mobileProblem(draft.phone),
        email: draft.email.trim() ? emailProblem(draft.email) : "Escreva seu e-mail.",
      };
      setErrors(problems);
      const first = Object.keys(problems).find((key) => problems[key]);
      if (first) return document.getElementById(`express-${first}`)?.querySelector("input")?.focus();
    }
    setBusy(true);
    if (bigger || draft.bedrooms !== view.bedrooms || draft.bathrooms !== view.bathrooms) {
      const sized = await sizeExpress(reference, offer.id, draft.bedrooms, draft.bathrooms);
      if (!sized.ok) {
        setBusy(false);
        toast.error(sized.error);
        return onLost();
      }
      if (sized.state === "rever") {
        setBusy(false);
        return onReview();
      }
    }
    const contact = { name: draft.name.trim(), phone: draft.phone, email: cleanEmail(draft.email), address: draft.address.trim() };
    if (app) {
      const payment = await payExpress(reference, offer.id, contact, view.neighborhood, method.current);
      if (payment.ok && payment.url) return void window.location.assign(payment.url);
      setBusy(false);
      // O pagamento pelo app foi desligado agora: volta com o preço certo na tela.
      toast.error(payment.ok ? "A forma de pagamento mudou. Confira o preço e feche de novo." : payment.error);
      return onLost();
    }
    const result = await closeExpress(reference, offer.id, contact, view.neighborhood);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    onDone(result.requestId, { bedrooms: draft.bedrooms, bathrooms: draft.bathrooms });
  };

  const error = (key: string) => errors[key] || undefined;
  return (
    <Scene
      title={`Fechar com ${name}`}
      text={`${formatBRLShort(app?.pix ?? offer.price)}, ${whenText(view.date)}, às ${hour(offer.arrive)}, em ${view.neighborhood}.`}
      links={
        <button type="button" onClick={onBack} className={sceneLink}>
          Voltar
        </button>
      }
      stage={<House house={draft} className="h-[min(42vw,260px)]" />}
    >
      <form onSubmit={(event) => void send(event)} className="grid gap-4" noValidate>
        <div>
          <Counter one="quarto" many="quartos" value={draft.bedrooms} min={0} max={10} onChange={(bedrooms) => change({ bedrooms })} />
          <Counter one="banheiro" many="banheiros" value={draft.bathrooms} min={1} max={8} onChange={(bathrooms) => change({ bathrooms })} />
        </div>
        {bigger ? (
          <p className="text-[17px] leading-snug">
            O preço de {formatBRLShort(app?.pix ?? offer.price)} vale para até {homeText(offer.bedrooms, offer.bathrooms)}. {name} confirma o valor da sua casa, e você decide depois.
          </p>
        ) : (
          <>
            <div id="express-address">
              <Field label="Rua, número e complemento" error={error("address")}>
                <input className={inputClass} value={draft.address} onChange={(event) => change({ address: event.target.value })} autoComplete="street-address" maxLength={200} placeholder="Rua das Flores, 120, apto 12" />
              </Field>
            </div>
            <div id="express-name">
              <Field label="Seu nome" error={error("name")}>
                <input className={inputClass} value={draft.name} onChange={(event) => change({ name: event.target.value })} autoComplete="name" maxLength={80} />
              </Field>
            </div>
            <div id="express-phone">
              <Field label="Seu WhatsApp" error={error("phone")}>
                <input className={inputClass} value={draft.phone} onChange={(event) => change({ phone: maskPhone(event.target.value) })} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
              </Field>
            </div>
            <div id="express-email">
              <EmailField value={draft.email} onChange={(email) => change({ email })} error={error("email")} />
            </div>
          </>
        )}
        {app && !bigger ? (
          <>
            <p className="text-[17px] leading-snug">
              Você paga agora, e {name} só recebe depois da faxina. Se ela faltar, devolvemos tudo. O valor é final: ninguém pode cobrar mais nada.
              {app.demand > 0 ? ` O preço já inclui ${app.demand}% a mais pela procura neste dia.` : ""}
            </p>
            <CancelRulesBox />
          </>
        ) : null}
        <Button type="submit" sending={busy} className={bigButton} onClick={() => (method.current = "pix")}>
          {bigger ? "Pedir o valor para a minha casa" : app ? `Pagar ${formatMoney(app.pix)} no Pix` : `Fechar por ${formatBRLShort(offer.price)}`}
        </Button>
        {app && !bigger ? (
          <Button type="submit" variant="secondary" disabled={busy} className={bigButton} onClick={() => (method.current = "card")}>
            Pagar {formatMoney(app.card)} no cartão
          </Button>
        ) : null}
        {bigger ? null : (
          <p className="text-[16px] leading-snug">
            Só {name} vê seu telefone e seu endereço. Ao fechar, você aceita os <Link to="/termos" target="_blank" className="underline">termos</Link> e a <Link to="/privacidade" target="_blank" className="underline">privacidade</Link>.
          </p>
        )}
      </form>
    </Scene>
  );
}

function Counter({ one, many, value, min, max, onChange }: { one: string; many: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b-2 border-foreground/20 py-2.5">
      <strong className="text-[24px] font-bold leading-tight" aria-live="polite">
        {value} {value === 1 ? one : many}
      </strong>
      <span className="flex gap-2">
        <Round label={`Menos ${one}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
          <Minus className="size-6" strokeWidth={3} aria-hidden="true" />
        </Round>
        <Round label={`Mais ${one}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          <Plus className="size-6" strokeWidth={3} aria-hidden="true" />
        </Round>
      </span>
    </div>
  );
}
