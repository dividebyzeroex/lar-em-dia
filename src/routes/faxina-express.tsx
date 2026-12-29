// Faxina express: um toque em Básica ou Pesada, as fotos das diaristas girando enquanto procura e, quando a
// primeira aceita, nome, preço e hora de chegada. Contato e endereço só na hora de fechar.
import { createFileRoute, Link } from "@tanstack/react-router";
import { Minus, Plus, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ExpressOrbit } from "@/components/lar/ExpressOrbit";
import { useHoods } from "@/components/lar/PlaceFields";
import { addressFormProblem } from "@/lib/address";
import { SERVED_CITY } from "@/lib/coverage";
import { cleanEmail, emailProblem, emailSuggestion } from "@/lib/email";
import { cancelExpress, closeExpress, EXPRESS_SIZE, expressInfo, expressStatus, homeText, savedExpress, saveExpress, sizeExpress, startExpress, type ExpressInfo, type ExpressName, type ExpressOffer, type ExpressRef, type ExpressService, type ExpressView } from "@/lib/express";
import { countStep } from "@/lib/funnel";
import { getClientMemory, getRequest } from "@/lib/market";
import { addDays, formatBRLShort, hour, maskPhone, mobileProblem, todayKey, whatsappLink } from "@/lib/model";
import { findHood, searchHoods } from "@/lib/places";
import { useTitle } from "@/lib/useTitle";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/faxina-express")({ component: ExpressPage });

const FONT = "https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700&display=swap";
const LONELY_MS = 10 * 60_000;
const LABEL: Record<ExpressService, string> = { padrao: "Básica", pesada: "Pesada" };
const main = "min-h-[58px] w-full rounded-full px-5 text-[19px] font-semibold transition active:scale-[0.97] disabled:opacity-50";
const mint = cn(main, "bg-[#5ff0d0] text-[#04211c]");
const quiet = "min-h-12 w-full rounded-full text-[17px] font-medium text-[#b4d3cd] underline-offset-4 hover:underline";
const field = "min-h-[52px] w-full rounded-2xl border-[1.5px] border-[#2f625b] bg-[#0e2422] px-4 text-[18px] font-medium text-[#f3fffc] placeholder:text-[#8fb3ac] focus:border-[#5ff0d0] focus:outline-none";

interface Done {
  requestId: string;
  offer: ExpressOffer;
  phone: string;
}

function ExpressPage() {
  useTitle("Faxina express para hoje · Lustrei");
  const memory = useMemo(() => getClientMemory(), []);
  const hoods = useHoods(SERVED_CITY);
  const [hood, setHood] = useState("");
  const [picking, setPicking] = useState<ExpressService | "trocar" | null>(null);
  const [info, setInfo] = useState<ExpressInfo | null | undefined>(undefined);
  const [ref, setRef] = useState<ExpressRef | null>(() => savedExpress());
  const [view, setView] = useState<ExpressView | null>(null);
  const [starting, setStarting] = useState<ExpressService | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const [patient, setPatient] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const seen = useRef("");

  useEffect(() => {
    countStep("express_abriu");
    if (!document.querySelector(`link[href="${FONT}"]`)) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = FONT;
      document.head.appendChild(link);
    }
    // Atrás da barra do celular, a mesma cor da página.
    const before = [document.documentElement.style.backgroundColor, document.body.style.backgroundColor] as const;
    const theme = document.querySelector('meta[name="theme-color"]');
    const color = theme?.getAttribute("content") ?? null;
    document.documentElement.style.backgroundColor = "#050d0d";
    document.body.style.backgroundColor = "#050d0d";
    theme?.setAttribute("content", "#050d0d");
    return () => {
      document.documentElement.style.backgroundColor = before[0];
      document.body.style.backgroundColor = before[1];
      if (color) theme?.setAttribute("content", color);
    };
  }, []);

  // O bairro do último pedido já vem escolhido.
  useEffect(() => {
    const known = findHood(hoods, memory?.neighborhood ?? "");
    if (known) setHood((value) => value || known.name);
  }, [hoods, memory]);

  const loadInfo = useCallback(async () => setInfo(await expressInfo(hood)), [hood]);
  useEffect(() => {
    if (!ref) void loadInfo();
  }, [ref, loadInfo]);

  const reset = useCallback(() => {
    saveExpress(null);
    setRef(null);
    setView(null);
    setSkipped([]);
    setPicked(null);
    setForm(false);
    setPatient(false);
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
    if (!ref || done) return;
    void load();
    const visible = () => document.visibilityState === "visible" && void load();
    const timer = window.setInterval(visible, 3000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [ref, load, done]);

  const offers = view?.offers ?? [];
  const current = offers.find((offer) => offer.id === picked) ?? offers.find((offer) => !skipped.includes(offer.id)) ?? null;
  const currentId = current?.id ?? "";

  // Alguém aceitou: o celular vibra, se puder.
  useEffect(() => {
    if (!currentId || seen.current === currentId) return;
    seen.current = currentId;
    countStep("express_aceitou");
    try {
      navigator.vibrate?.(180);
    } catch {
      // Sem vibração.
    }
  }, [currentId]);

  const lonely = Boolean(view && view.status === "buscando" && offers.length === 0 && !patient && Date.now() - new Date(view.createdAt).getTime() > LONELY_MS);
  useEffect(() => {
    if (lonely) countStep("express_ninguem");
  }, [lonely]);

  const start = async (service: ExpressService, where = hood) => {
    if (!where) return setPicking(service);
    setPicking(null);
    setStarting(service);
    const result = await startExpress(service, where);
    setStarting(null);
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

  const later = (service: ExpressService) => ({ tipo: service, dia: addDays(todayKey(), 1), ...(view?.neighborhood || hood ? { bairro: view?.neighborhood || hood } : {}) });

  const service = view?.service ?? starting ?? "padrao";
  const winner = done?.offer.pro ?? current?.pro ?? null;
  // Quem aceitou entra sempre no desenho, mesmo que a lista mostre outras.
  const names: ExpressName[] = [...(done ? [done.offer] : offers).map((offer) => ({ name: offer.pro.name, slug: offer.pro.slug, photo: offer.pro.photo ?? null })), ...(view?.pros ?? info?.pros ?? [])].filter((pro, index, all) => all.findIndex((item) => item.slug === pro.slug) === index);

  let panel: ReactNode;
  if (done) panel = <DonePanel done={done} />;
  else if (ref && !view) panel = <Title live>Abrindo sua busca</Title>;
  else if (ref && view && form && current) {
    panel = (
      <CloseForm
        key={current.id}
        reference={ref}
        view={view}
        offer={current}
        onBack={() => setForm(false)}
        onReview={() => {
          setPicked(current.id);
          setForm(false);
          void load();
        }}
        onDone={(requestId) => {
          countStep("express_fechou");
          setDone({ requestId, offer: current, phone: "" });
          setForm(false);
          void getRequest(requestId).then((request) => request && setDone({ requestId, offer: current, phone: request.proPhone }));
        }}
        onLost={() => {
          setForm(false);
          void load();
        }}
      />
    );
  } else if (ref && view && current) {
    const others = offers.filter((offer) => offer.id !== current.id);
    const fits = current.bedrooms >= view.bedrooms && current.bathrooms >= view.bathrooms;
    const keepLooking = () => {
      setSkipped((list) => [...new Set([...list, current.id])]);
      setPicked(null);
    };
    panel =
      current.status === "rever" ? (
        <>
          <Title live>Esperando a {current.pro.name}</Title>
          <Note>Ela está confirmando o valor para {homeText(view.bedrooms, view.bathrooms)}.</Note>
          <Others offers={others} onPick={setPicked} />
          <button type="button" className={quiet} onClick={keepLooking}>
            Esperar outra
          </button>
        </>
      ) : (
        <>
          <p className="text-[18px] text-[#b4d3cd]" role="status">
            {current.pro.name} aceitou e chega às {hour(current.arrive)}
          </p>
          <p className="text-[60px] font-semibold leading-none tracking-[-0.03em]">{formatBRLShort(current.price)}</p>
          <Note>
            Faxina {LABEL[view.service].toLowerCase()}, {homeText(current.bedrooms, current.bathrooms)}
            {current.pro.rating !== null ? `. Nota ${current.pro.rating.toFixed(1).replace(".", ",")}` : ""}. Você paga a ela, no Pix, depois.
          </Note>
          <button
            type="button"
            className={mint}
            onClick={() => {
              setPicked(current.id);
              setForm(true);
            }}
          >
            {fits ? `Fechar com a ${current.pro.name}` : `Quero a ${current.pro.name}`}
          </button>
          <Others offers={others} onPick={setPicked} />
          <button type="button" className={quiet} onClick={keepLooking}>
            Esperar outra
          </button>
        </>
      );
  } else if (ref && view && (view.status === "acabou" || lonely)) {
    panel = (
      <>
        <Title live>{view.status === "acabou" ? "Ninguém pôde ir hoje" : "Ainda ninguém aceitou"}</Title>
        <Note>{view.status === "acabou" ? "Sentimos muito. Peça para amanhã." : "Já faz 10 minutos. Sua busca continua valendo."}</Note>
        <Link to="/pedir" search={later(view.service)} onClick={() => void cancel()} className={cn(mint, "flex items-center justify-center")}>
          Pedir para amanhã
        </Link>
        <button type="button" className={quiet} onClick={() => (view.status === "acabou" ? reset() : setPatient(true))}>
          {view.status === "acabou" ? "Voltar" : "Continuar esperando"}
        </button>
      </>
    );
  } else if (ref && view) {
    panel = (
      <>
        <Title live>Procurando diaristas</Title>
        <Note>
          {offers.length > 0
            ? "Quem já aceitou continua esperando você."
            : `Chamamos ${view.called} ${view.called === 1 ? "diarista livre" : "diaristas livres"} hoje em ${view.neighborhood}. Deixe esta tela aberta.`}
        </Note>
        <Others offers={offers} onPick={setPicked} />
        <button type="button" className={quiet} onClick={() => void cancel()}>
          Cancelar
        </button>
      </>
    );
  } else if (picking) {
    panel = (
      <HoodPicker
        hoods={hoods}
        onClose={() => setPicking(null)}
        onPick={(name) => {
          const next = picking;
          setHood(name);
          setPicking(null);
          if (next !== "trocar") void start(next, name);
        }}
      />
    );
  } else if (info === undefined) panel = <Title>Faxina para hoje</Title>;
  else if (info === null || !info.on || (!info.padrao && !info.pesada)) {
    const early = new Date().getHours() < 7;
    panel = (
      <>
        <Title>{info === null ? "Sem conexão agora" : !info.on ? "Express em pausa" : early ? "Abre às 7h" : "Por hoje, encerrou"}</Title>
        <Note>{info === null ? "Confira a internet e tente de novo." : !info.on ? "Você ainda pode pedir uma faxina e escolher o dia." : early ? "A faxina express é para o mesmo dia." : "Já não dá tempo de terminar uma faxina hoje. A express volta amanhã às 7h."}</Note>
        <Link to="/pedir" search={later("padrao")} className={cn(mint, "flex items-center justify-center")}>
          Pedir para amanhã
        </Link>
        {info === null ? (
          <button type="button" className={quiet} onClick={() => void loadInfo()}>
            Tentar de novo
          </button>
        ) : null}
      </>
    );
  } else {
    panel = (
      <>
        <Title>{starting ? "Chamando diaristas" : "Faxina para hoje"}</Title>
        <div className="mt-1 grid grid-cols-2 gap-3">
          {(["padrao", "pesada"] as const).map((item) => (
            <button
              key={item}
              type="button"
              disabled={!info[item] || starting !== null}
              onClick={() => void start(item)}
              className={cn("min-h-[84px] rounded-[28px] text-[23px] font-semibold leading-tight transition active:scale-[0.96]", !info[item] ? "bg-[#12302d] text-[#b4d3cd]" : item === "padrao" ? "bg-[#5ff0d0] text-[#04211c]" : "bg-[#ff9446] text-[#2a1200]", starting && starting !== item && "opacity-45")}
            >
              {LABEL[item]}
              {info[item] ? null : <span className="block text-[14px] font-medium">encerrou por hoje</span>}
            </button>
          ))}
        </div>
        <Note>Preço para casa de até {homeText(EXPRESS_SIZE.bedrooms, EXPRESS_SIZE.bathrooms)}. Se for maior, a diarista confirma o valor antes. Pedir é grátis.</Note>
      </>
    );
  }

  const compact = form && Boolean(current) && !done;
  const choosing = Boolean(picking) && !ref;
  return (
    <div className="min-h-[100dvh] bg-[#050d0d] text-[#f3fffc]" style={{ fontFamily: 'Outfit, "Nunito Sans", sans-serif' }}>
      <div className={cn("relative mx-auto flex min-h-[100dvh] max-w-[520px] flex-col", !compact && !choosing && "h-[100dvh] min-h-[560px] overflow-hidden")}>
        <header className="relative z-10 flex items-center justify-between gap-3 px-6 pt-4">
          <Link to="/" className="flex min-h-11 items-center text-[20px] font-semibold" aria-label="Lustrei, página inicial">
            lustrei
          </Link>
          {ref || done ? (
            <span className="text-[16px] text-[#b4d3cd]">{view?.neighborhood || hood}</span>
          ) : (
            <button type="button" onClick={() => setPicking("trocar")} className="min-h-11 text-[16px] text-[#b4d3cd] underline underline-offset-4">
              {hood || "Escolher bairro"}
            </button>
          )}
        </header>
        {compact ? (
          <ExpressOrbit pros={names} winner={winner?.slug ?? null} heavy={service === "pesada"} small className="h-[190px] w-full shrink-0" />
        ) : choosing ? null : (
          <ExpressOrbit pros={names} winner={winner?.slug ?? null} searching={(Boolean(ref) && !winner && view?.status !== "acabou") || starting !== null} heavy={service === "pesada" && (Boolean(ref) || starting !== null)} className="absolute inset-0 size-full" />
        )}
        <section className={cn("relative z-10 grid gap-3 px-6 pb-[max(24px,env(safe-area-inset-bottom))] text-center", compact || choosing ? "pt-2" : "mt-auto bg-linear-to-t from-[#050d0d] from-75% to-transparent pt-10")}>{panel}</section>
      </div>
    </div>
  );
}

function Title({ children, live = false }: { children: ReactNode; live?: boolean }) {
  return (
    <h1 className="text-[clamp(28px,8.4vw,38px)] font-semibold leading-[1.06] tracking-[-0.02em]" style={{ fontFamily: "inherit" }} {...(live ? { role: "status" } : {})}>
      {children}
    </h1>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-[16px] leading-snug text-[#b4d3cd]">{children}</p>;
}

/** Quem também aceitou e continua esperando, com o preço de cada uma. */
function Others({ offers, onPick }: { offers: ExpressOffer[]; onPick: (id: string) => void }) {
  if (offers.length === 0) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {offers.slice(0, 4).map((offer) => (
        <button key={offer.id} type="button" onClick={() => onPick(offer.id)} className="min-h-11 rounded-full bg-[#12302d] px-4 text-[16px] font-medium">
          {offer.pro.name}, {offer.status === "rever" ? "confirmando" : formatBRLShort(offer.price)}
        </button>
      ))}
    </div>
  );
}

function HoodPicker({ hoods, onPick, onClose }: { hoods: Parameters<typeof searchHoods>[0]; onPick: (name: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const found = searchHoods(hoods, query, 8);
  return (
    <div className="grid gap-3 pt-6 text-left">
      <div className="flex items-start justify-between gap-3">
        <Title>Em qual bairro?</Title>
        <button type="button" onClick={onClose} aria-label="Fechar" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#12302d]">
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
      <input className={field} value={query} onChange={(event) => setQuery(event.target.value)} autoFocus autoComplete="off" aria-label="Bairro" placeholder="Escreva o bairro" />
      <ul className="grid gap-2">
        {found.map((item) => (
          <li key={item.name}>
            <button type="button" onClick={() => onPick(item.name)} className="min-h-[54px] w-full rounded-2xl bg-[#12302d] px-4 text-left text-[18px] font-medium">
              {item.name}
            </button>
          </li>
        ))}
      </ul>
      {query.trim().length >= 2 && hoods.length > 0 && found.length === 0 ? <Note>Não achamos esse bairro. Atendemos só a cidade de São Paulo.</Note> : null}
    </div>
  );
}

function CloseForm({ reference, view, offer, onBack, onReview, onDone, onLost }: { reference: ExpressRef; view: ExpressView; offer: ExpressOffer; onBack: () => void; onReview: () => void; onDone: (requestId: string) => void; onLost: () => void }) {
  const [draft, setDraft] = useState(() => {
    const memory = getClientMemory();
    // O endereço guardado só serve se for do bairro desta busca.
    const same = memory?.neighborhood === view.neighborhood;
    const sized = view.bedrooms !== EXPRESS_SIZE.bedrooms || view.bathrooms !== EXPRESS_SIZE.bathrooms;
    return {
      name: memory?.name ?? "",
      phone: memory?.phone ?? "",
      email: memory?.email ?? "",
      address: same ? (memory?.address ?? "") : "",
      bedrooms: !sized && same && memory?.house ? memory.house.bedrooms : view.bedrooms,
      bathrooms: !sized && same && memory?.house ? Math.max(1, memory.house.bathrooms) : view.bathrooms,
    };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const bigger = draft.bedrooms > offer.bedrooms || draft.bathrooms > offer.bathrooms;
  const change = (patch: Partial<typeof draft>) => setDraft((value) => ({ ...value, ...patch }));

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!bigger) {
      const problems: Record<string, string> = {
        name: draft.name.trim().length < 2 ? "Escreva seu nome." : "",
        phone: mobileProblem(draft.phone),
        email: draft.email.trim() ? emailProblem(draft.email) : "Escreva seu e-mail.",
        address: addressFormProblem(draft.address),
      };
      setErrors(problems);
      const first = Object.keys(problems).find((key) => problems[key]);
      if (first) {
        document.getElementById(`express-${first}`)?.focus();
        return;
      }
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
    const result = await closeExpress(reference, offer.id, { name: draft.name.trim(), phone: draft.phone, email: cleanEmail(draft.email), address: draft.address.trim() }, view.neighborhood);
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    onDone(result.requestId);
  };

  const hint = emailSuggestion(draft.email);
  const line = (key: "name" | "phone" | "email" | "address", label: string, input: ReactNode) => (
    <label className="grid gap-1 text-[16px] text-[#b4d3cd]">
      {label}
      {input}
      {errors[key] ? <span role="alert" className="text-[16px] font-medium text-[#ffb0a5]">{errors[key]}</span> : null}
    </label>
  );
  return (
    <form onSubmit={(event) => void send(event)} className="grid gap-3 text-left" noValidate>
      <div className="text-center">
        <Title>Fechar com a {offer.pro.name}</Title>
        <p className="mt-1 text-[16px] text-[#b4d3cd]">
          Hoje às {hour(offer.arrive)}, em {view.neighborhood}
        </p>
      </div>
      <Counter label="Quartos" value={draft.bedrooms} min={0} max={10} onChange={(bedrooms) => change({ bedrooms })} />
      <Counter label="Banheiros" value={draft.bathrooms} min={1} max={8} onChange={(bathrooms) => change({ bathrooms })} />
      {bigger ? (
        <Note>
          O preço de {formatBRLShort(offer.price)} vale para até {homeText(offer.bedrooms, offer.bathrooms)}. A {offer.pro.name} confirma o valor da sua casa, e você decide depois.
        </Note>
      ) : (
        <>
          {line("name", "Seu nome", <input id="express-name" className={field} value={draft.name} onChange={(event) => change({ name: event.target.value })} autoComplete="name" maxLength={80} />)}
          {line("phone", "Seu WhatsApp", <input id="express-phone" className={field} value={draft.phone} onChange={(event) => change({ phone: maskPhone(event.target.value) })} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />)}
          {line("email", "Seu e-mail", <input id="express-email" className={field} type="email" value={draft.email} onChange={(event) => change({ email: event.target.value })} autoComplete="email" maxLength={120} />)}
          {hint ? (
            <button type="button" onClick={() => change({ email: hint })} className="min-h-11 text-left text-[16px] font-medium text-[#ffcb45] underline underline-offset-4">
              Não seria {hint}?
            </button>
          ) : null}
          {line("address", "Rua, número e complemento", <input id="express-address" className={field} value={draft.address} onChange={(event) => change({ address: event.target.value })} autoComplete="street-address" maxLength={200} placeholder="Rua das Flores, 120, apto 12" />)}
          <Note>Só a {offer.pro.name} vê seu telefone e seu endereço.</Note>
        </>
      )}
      <button type="submit" disabled={busy} className={mint}>
        {busy ? "Enviando" : bigger ? "Pedir o valor para a minha casa" : `Fechar por ${formatBRLShort(offer.price)}`}
      </button>
      <button type="button" className={quiet} onClick={onBack}>
        Voltar
      </button>
      {bigger ? null : (
        <p className="text-center text-[14px] text-[#b4d3cd]">
          Ao fechar, você aceita os <Link to="/termos" target="_blank" className="underline">termos</Link> e a <Link to="/privacidade" target="_blank" className="underline">privacidade</Link>.
        </p>
      )}
    </form>
  );
}

function Counter({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  const button = "flex size-11 items-center justify-center rounded-full bg-[#1c4540] disabled:opacity-40";
  return (
    <div className="flex items-center justify-between rounded-2xl bg-[#0e2422] py-1.5 pl-4 pr-1.5">
      <span className="text-[18px] font-medium">{label}</span>
      <span className="flex items-center gap-3">
        <button type="button" className={button} disabled={value <= min} aria-label={`Menos ${label.toLowerCase()}`} onClick={() => onChange(value - 1)}>
          <Minus className="size-5" aria-hidden="true" />
        </button>
        <span className="w-6 text-center text-[20px] font-semibold" aria-live="polite">{value}</span>
        <button type="button" className={button} disabled={value >= max} aria-label={`Mais ${label.toLowerCase()}`} onClick={() => onChange(value + 1)}>
          <Plus className="size-5" aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}

function DonePanel({ done }: { done: Done }) {
  const name = done.offer.pro.name;
  return (
    <>
      <Title live>
        {name} vem hoje, às {hour(done.offer.arrive)}
      </Title>
      <Note>Ficou por {formatBRLShort(done.offer.price)}. Agora vocês já podem combinar os detalhes.</Note>
      {done.phone ? (
        <a className={cn(mint, "flex items-center justify-center")} href={whatsappLink(done.phone, `Oi, ${name}! Fechamos a faxina de hoje às ${hour(done.offer.arrive)} pelo Lustrei.`)} target="_blank" rel="noreferrer">
          Falar com a {name}
        </a>
      ) : null}
      <Link to="/pedido/$id" params={{ id: done.requestId }} className={cn(quiet, "flex items-center justify-center")}>
        Ver minha faxina
      </Link>
    </>
  );
}
