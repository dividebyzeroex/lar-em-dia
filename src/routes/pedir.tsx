import { AddressParts } from "@/components/lar/AddressCard";
import { FriendInviteNote } from "@/components/lar/ClientPromo";
import { residentMemory } from "@/lib/partners";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { SiteNotice } from "@/components/lar/SiteNotice";
import { Building2, Check, ChevronRight, Clock3, MessageCircle, MessageSquareText, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ChoiceRow, ProSummary, Section, Shell, StepTop } from "@/components/lar/ClientShell";
import { AskDetails, askScreens } from "@/components/lar/AskDetails";
import { HousePicker } from "@/components/lar/HouseDetails";
import { IncludedList, QuestionField, RequestNotes, SuppliesNote } from "@/components/lar/RequestDetails";
import { FilledNotice, FreeRequest } from "@/components/lar/FreeRequest";
import { CepField, CityPicker, NeighborhoodSelect } from "@/components/lar/PlaceFields";
import { addressFromCep } from "@/lib/address";
import { Waitlist } from "@/components/lar/Waitlist";
import { ServiceIcon } from "@/components/lar/ServiceIcon";
import { Button, Field, inputClass, Sheet } from "@/components/lar/ui";
import { ReceiverFields, receiverNameProblem, receiverPhoneProblem, WhoFor } from "@/components/lar/Receiver";
import { EmailField } from "@/components/lar/ContactCard";
import { cleanEmail, emailProblem, emailSuggestion } from "@/lib/email";
import { getClientAccount } from "@/lib/clientAccount";
import { clientAccess, saveTeamDraft, teamDraft, type ClientAccess, type FilledRequest } from "@/lib/freeRequest";
import { clientLoginText } from "@/lib/loginId";
import { isServedCity, SERVED_CITY } from "@/lib/coverage";
import { findHood, isWholeCity, neighborhoodsOf } from "@/lib/places";
import { findPrelaunch, notOpenYet, prelaunchCities, type PrelaunchCity } from "@/lib/launch";
import { createOpenRequest, createRequestForClient, getClientMemory, getPublicProfile, getServiceTypes, isDemoMarket, type PublicProfile } from "@/lib/market";
import { addDays, CATEGORIES, categoryOf, dayInfo, extraLabels, isCleaning, isNewTrade, FREQUENCIES, formatBRLShort, hour, houseRooms, houseSize, houseSummary, MAX_PER_CLIENT_WEEK, relativeDay, SERVICE_TYPES, START_TIMES, todayKey, TURN_ID, firstName, whatsappLink, mobileProblem, onlyDigits, maskPhone, type HouseDetails, type ServiceType } from "@/lib/model";
import { DAYS_AHEAD } from "../../api/_guias";
import { advancedQuestions, answered, BASIC_EXTRAS, buildNotes, toggleAnswer, houseFor, MESSAGE_MAX, serviceGuide, standardGuide, type Answers } from "@/lib/serviceDetails";
import { timesToday } from "@/lib/days";
import { countStep } from "@/lib/funnel";
import { SITE_PAGES } from "@/lib/sitePages";
import { usePageMeta } from "@/lib/usePageMeta";
import { House } from "@/components/lar/House";
import { HouseStart, shownHouse } from "@/components/lar/HouseStart";
import { Pill, Scene, sceneLink } from "@/components/lar/Scene";
import { DRAFT_KEY } from "@/lib/requestDraft";
import { useAppSettings } from "@/lib/settings";
import { useTopColor } from "@/lib/useTopColor";
import { cn } from "@/lib/utils";

type Step = "tipo" | "detalhes" | "quando" | "rumo" | "dados";
const STEPS: Step[] = ["tipo", "detalhes", "quando", "rumo", "dados"];

// Ninguém começa com uma casa pronta: a cliente conta os cômodos dela.
const EMPTY_HOUSE: HouseDetails = { bedrooms: 0, livingRooms: 0, bathrooms: 0, extras: [] };

interface Draft {
  house?: HouseDetails;
  answers?: Answers;
  message?: string;
  date?: string;
  start?: string;
  frequency?: string;
  /** Faxina na casa de outra pessoa. */
  other?: boolean;
  receiverName?: string;
  receiverPhone?: string;
  neighborhood?: string;
  address?: string;
}
const HABITS_KEY = "lustrei-casa-respostas";
/** Respostas que não mudam de um pedido para o outro. */
const HABITS = ["lugar", "bichos", "ferro", "potes"];

const rooms = (house: HouseDetails) => house.bedrooms + house.livingRooms + house.bathrooms;
const homeOnly = (house: HouseDetails | undefined): HouseDetails => (house ? { ...house, extras: [] } : EMPTY_HOUSE);

function readJson<T extends object>(storage: "localStorage" | "sessionStorage", key: string): Partial<T> {
  try {
    const parsed: unknown = JSON.parse(window[storage].getItem(key) ?? "null");
    return parsed && typeof parsed === "object" ? (parsed as Partial<T>) : {};
  } catch {
    return {};
  }
}

function saveJson(storage: "localStorage" | "sessionStorage", key: string, value: object | null): void {
  try {
    if (value) window[storage].setItem(key, JSON.stringify(value));
    else window[storage].removeItem(key);
  } catch {
    // Sem armazenamento: só não guarda o rascunho.
  }
}

export const Route = createFileRoute("/pedir")({
  validateSearch: (search: Record<string, unknown>): { tipo?: string; diarista?: string; passo?: Step; pergunta?: string; equipe?: boolean; para?: "outra"; dia?: string; bairro?: string } => ({
    ...(typeof search.tipo === "string" ? { tipo: search.tipo } : {}),
    ...(typeof search.diarista === "string" && /^[a-z0-9-]{2,40}$/.test(search.diarista) ? { diarista: search.diarista } : {}),
    // O painel pede no lugar da cliente: nada deste aparelho entra no pedido nem fica guardado.
    ...(search.equipe === true || search.equipe === "true" ? { equipe: true } : {}),
    // Faxina na casa de outra pessoa (os pais, por exemplo), já marcada.
    ...(search.para === "outra" ? { para: "outra" as const } : {}),
    // Dia livre que a diarista avisou: já sai escolhido.
    ...(typeof search.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.dia) ? { dia: search.dia } : {}),
    // Bairro escolhido na página inicial.
    ...(typeof search.bairro === "string" && search.bairro.trim().length >= 2 && search.bairro.length <= 60 ? { bairro: search.bairro.trim() } : {}),
    // O passo fica no endereço: o botão voltar do celular volta um passo, sem sair do pedido.
    ...(STEPS.includes(search.passo as Step) ? { passo: search.passo as Step } : {}),
    // Dentro do passo 2, uma pergunta por tela: ela também fica no endereço.
    ...(typeof search.pergunta === "string" && /^[a-z]{2,12}$/.test(search.pergunta) ? { pergunta: search.pergunta } : {}),
  }),
  component: PedirPage,
});

/** Entrar ou sair do pedido em nome da cliente começa um formulário novo. */
function PedirPage() {
  const { equipe } = Route.useSearch();
  return <Pedir key={equipe ? "equipe" : "cliente"} />;
}

function Pedir() {
  usePageMeta(SITE_PAGES.pedir);
  useTopColor("cliente");
  const { express } = useAppSettings();
  const { tipo, diarista, passo, pergunta, equipe, para, dia, bairro } = Route.useSearch();
  const demo = isDemoMarket();
  const team = Boolean(equipe) && !demo;
  const navigate = useNavigate();
  const memory = team ? null : getClientMemory();
  const [fromChat] = useState<FilledRequest | null>(() => (team ? teamDraft() : null));
  // Morador que veio da página do condomínio: endereço do prédio já preenchido.
  const [resident] = useState(() => (team ? null : residentMemory()));
  const sameBuilding = Boolean(resident && memory?.neighborhood === resident.neighborhood && memory.address);
  const [types, setTypes] = useState<ServiceType[]>(SERVICE_TYPES);
  // Se o celular fechar a página no meio, o que ela já contou continua aqui.
  const [draft] = useState<Draft>(() =>
    team ? { ...fromChat, house: { ...EMPTY_HOUSE, ...fromChat?.house } } : readJson<Draft>("sessionStorage", DRAFT_KEY),
  );
  const [date, setDate] = useState(dia && dia > todayKey() && dia <= addDays(todayKey(), DAYS_AHEAD) ? dia : draft.date && draft.date >= todayKey() ? draft.date : "");
  // Chegou com o dia pronto (da express para o pedido normal, por exemplo): hoje e amanhã não mandam de volta para a express.
  const [cameWithDay] = useState(Boolean(dia));
  const [start, setStart] = useState(draft.start ?? "");
  // Na casa de outra pessoa, nada da casa de quem pede entra no pedido.
  const [other, setOther] = useState(para === "outra" || draft.other === true);
  const sameHome = (draft.other ?? false) === other;
  const their = memory?.other;
  const [receiverName, setReceiverName] = useState(draft.receiverName ?? (other ? (their?.name ?? "") : ""));
  const [receiverPhone, setReceiverPhone] = useState(draft.receiverPhone ?? (other ? maskPhone(their?.phone ?? "") : ""));
  const [house, setHouse] = useState<HouseDetails>((sameHome && draft.house) || homeOnly(other ? their?.house : memory?.house));
  const [answers, setAnswers] = useState<Answers>(() => ({ ...(team || other ? {} : (readJson<Answers>("localStorage", HABITS_KEY) as Answers)), ...(sameHome ? draft.answers : {}) }));
  const [frequency, setFrequency] = useState(draft.frequency ?? FREQUENCIES[0]!);
  const [city, setCity] = useState(fromChat?.city || resident?.city || memory?.city || "");
  // Bairro escolhido na página inicial vale mais que o guardado; o endereço guardado só serve se for do mesmo bairro.
  const known = resident?.neighborhood || memory?.neighborhood || "";
  const home = bairro || known;
  const own = useRef({
    neighborhood: home,
    address: bairro && bairro !== known ? "" : sameBuilding || !resident ? (memory?.address ?? "") : resident.street ? `${resident.street}, apto ` : "",
    house: homeOnly(memory?.house),
  });
  const [neighborhood, setNeighborhood] = useState(fromChat?.neighborhood || (other ? (draft.neighborhood ?? their?.neighborhood ?? "") : own.current.neighborhood));
  const [address, setAddress] = useState(fromChat?.address || (other ? (draft.address ?? their?.address ?? "") : own.current.address));
  const [name, setName] = useState(fromChat?.name ?? memory?.name ?? "");
  const [phone, setPhone] = useState(fromChat?.phone ?? memory?.phone ?? "");
  const [email, setEmail] = useState(fromChat?.email ?? memory?.email ?? "");
  // Preenchido pelo texto livre: o aviso no alto pede para conferir.
  const [filled, setFilled] = useState(team);
  const [clientLink, setClientLink] = useState("");
  const [access, setAccess] = useState<ClientAccess | null>(null);
  const [message, setMessage] = useState(draft.message ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  // Pedido de menos de um dia: atalho para a espera, para ninguém pedir duas vezes sem querer.
  const recent = memory?.requests.find((item) => Date.now() - new Date(item.createdAt).getTime() < 864e5);
  // Cidades em pré-lançamento: a cliente entra na lista de espera.
  const [prelaunch, setPrelaunch] = useState<PrelaunchCity[]>([]);
  const [otherCity, setOtherCity] = useState(false);
  // Bairro que a lista de espera confirmou como atendido (nome escrito de outro jeito).
  const [clearedArea, setClearedArea] = useState("");
  // Pedido direto para uma diarista (link da página dela).
  const [directPro, setDirectPro] = useState<PublicProfile | null>(null);

  useEffect(() => {
    if (!diarista) return setDirectPro(null);
    void getPublicProfile(diarista).then((found) => {
      if (!found || !found.active) {
        if (found) toast(`${found.fullName.split(" ")[0]} não está recebendo pedidos agora. Você pode pedir para as diaristas da região.`);
        return setDirectPro(null);
      }
      if (!isDemoMarket() && ![found.city, ...(found.extraCities ?? [])].some(isServedCity)) {
        toast(`O Lustrei ainda não recebe pedidos em ${found.city}.`);
        return setDirectPro(null);
      }
      setDirectPro(found);
      setCity((value) => value || found.city);
    });
  }, [diarista]);

  useEffect(() => {
    // Cidade toda no piloto: a cliente pede normalmente, sem escolher bairro antes.
    void prelaunchCities().then((list) => setPrelaunch(list.filter((item) => !isWholeCity(item.pilot))));
  }, []);

  // Já sabemos o bairro (pedido anterior, conta ou página do prédio) e ele é atendido: não pergunta de novo.
  const knownArea = Boolean(findPrelaunch(prelaunch, city)) && !notOpenYet(prelaunch, city, neighborhood);
  useEffect(() => {
    if (knownArea) setOtherCity(true);
  }, [knownArea]);

  // Só atendemos São Paulo: a última tela não pergunta a cidade.
  useEffect(() => {
    if (!city && !diarista && !team) setCity(SERVED_CITY);
  }, [city, diarista, team]);

  const otherRef = useRef(other);
  useEffect(() => {
    void getServiceTypes().then((list) => setTypes(list.filter((item) => item.id !== TURN_ID)));
    // Cliente com conta: o pedido já sai preenchido com os dados dela.
    if (team) return;
    void getClientAccount().then((account) => {
      if (!account) return;
      setName((value) => value || account.name);
      setPhone((value) => value || account.phone);
      setEmail((value) => value || account.email);
      setCity((value) => value || account.city);
      const mine = own.current;
      const place = !mine.neighborhood || mine.neighborhood === account.neighborhood ? account.address : "";
      own.current = { neighborhood: mine.neighborhood || account.neighborhood, address: mine.address || place, house: rooms(mine.house) === 0 && account.house ? homeOnly(account.house) : mine.house };
      if (otherRef.current) return;
      setNeighborhood((value) => value || account.neighborhood);
      setAddress((value) => value || place);
      const saved = account.house;
      if (saved) setHouse((value) => (rooms(value) === 0 ? { ...saved, extras: value.extras } : value));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Troca a casa do pedido. O que ela mesma escreveu fica; o que veio preenchido sai com a casa. */
  const pickHome = (next: boolean) => {
    if (next === other) return;
    setOther(next);
    otherRef.current = next;
    if (team) return;
    const theirs = { neighborhood: their?.neighborhood ?? "", address: their?.address ?? "", house: homeOnly(their?.house) };
    const [from, to] = next ? [own.current, theirs] : [theirs, own.current];
    const same = (a: HouseDetails, b: HouseDetails) => a.bedrooms === b.bedrooms && a.livingRooms === b.livingRooms && a.bathrooms === b.bathrooms;
    setNeighborhood((value) => (!value || value === from.neighborhood ? to.neighborhood : value));
    setAddress((value) => (!value.trim() || value === from.address ? to.address : value));
    setHouse((value) => (rooms(value) === 0 || same(value, from.house) ? { ...to.house, extras: value.extras } : value));
    const habits = readJson<Answers>("localStorage", HABITS_KEY) as Answers;
    setAnswers((value) => {
      const kept = { ...value };
      if (next) for (const key of HABITS) if (JSON.stringify(kept[key]) === JSON.stringify(habits[key])) delete kept[key];
      return next ? kept : { ...habits, ...kept };
    });
    if (next) {
      setReceiverName((value) => value || (their?.name ?? ""));
      setReceiverPhone((value) => value || maskPhone(their?.phone ?? ""));
    }
  };

  const offered = directPro ? types.filter((item) => directPro.services.some((service) => service.id === item.id)) : types;
  const shownTypes = offered.length > 0 ? offered : types;
  // A mais pedida abre a lista.
  const typeList = [...shownTypes].sort((a, b) => Number(b.id === "padrao") - Number(a.id === "padrao"));
  // Um grupo por tipo de profissional, a faxina primeiro.
  const typeGroups = CATEGORIES.map((category) => ({ ...category, types: typeList.filter((item) => categoryOf(item.id).id === category.id) })).filter((group) => group.types.length > 0);
  const chosenType = types.find((item) => item.id === tipo);
  const type = chosenType ?? types[0]!;
  // Fora da faxina, o pedido fala de profissional e de serviço.
  const trade = !isCleaning(type.id);
  const words = trade
    ? { pro: "o profissional", Pro: "O profissional", pros: "os profissionais", job: "o serviço" }
    : { pro: "a diarista", Pro: "A diarista", pros: "as diaristas", job: "a faxina" };
  // Repetir faz sentido na faxina, no jardim e no passeio do cachorro.
  const repeats = !trade || type.id === "jardinagem" || type.id === "passeio-caes";
  // Com serviços além da faxina ligados, o começo do pedido fala de serviço e separa por grupo.
  const mixed = shownTypes.some((item) => isNewTrade(item.id));
  // Tem serviço que não é limpeza: o começo fala de serviço e de profissional.
  const beyond = shownTypes.some((item) => !isCleaning(item.id));
  const shownFrequency = repeats ? frequency : FREQUENCIES[0]!;
  const fullGuide = serviceGuide(type);
  // Pedido expresso: aqui só o básico. O avançado fica num botão, sem ser obrigatório; o resto vem depois da escolha.
  const guide = standardGuide(fullGuide);
  const advanced = advancedQuestions(fullGuide);
  const basicExtras = guide.extras.filter((id) => BASIC_EXTRAS.includes(id));
  const moreExtras = guide.extras.filter((id) => !BASIC_EXTRAS.includes(id));
  const directFirst = directPro ? directPro.fullName.trim().split(/\s+/)[0] : "";
  const today = todayKey();
  const tomorrow = addDays(today, 1);
  const days = Array.from({ length: DAYS_AHEAD }, (_, index) => addDays(today, index + 1));
  // Hoje: só no pedido aberto a todas (uma diarista só pode não ver a tempo).
  const todayTimes = demo || directPro || diarista ? [] : timesToday();
  const times = date === today ? todayTimes : START_TIMES;
  const whenOk = Boolean(date && start) && times.includes(start);

  const detailErrors: Record<string, string> = {};
  if (guide.rooms === "all" && (house.bathrooms < 1 || house.bedrooms + house.livingRooms < 1)) detailErrors.casa = "Conte os quartos, as salas e os banheiros no botão +.";
  if (guide.rooms === "bathrooms" && house.bathrooms < 1) detailErrors.casa = "Conte os banheiros no botão +.";
  for (const question of guide.questions) if (answered(question, answers).length === 0) detailErrors[question.id] = "Toque em uma opção.";
  const missing = Object.keys(detailErrors).length;
  const detailed = missing === 0;

  // Nunca pula um passo sem resposta, mesmo abrindo o endereço direto.
  const wanted: Step = !chosenType ? "tipo" : (passo ?? "detalhes");
  const step: Step = wanted === "tipo" || wanted === "detalhes" ? wanted : !detailed ? "detalhes" : (wanted === "dados" || wanted === "rumo") && !whenOk ? "quando" : wanted;

  // Quem tem pressa pode ir pela express, que atende só hoje e amanhã. Só quando o pedido cabe nela.
  const clock = new Date().getHours() + new Date().getMinutes() / 60;
  const rushDay = (key: string) =>
    express && !team && !demo && !directPro && !diarista && !other && ["padrao", "pesada"].includes(type.id) && frequency === FREQUENCIES[0] &&
    house.extras.length === 0 && !message.trim() && clock >= 7 && clock < 21.5 && key <= tomorrow && (key !== today || clock < (type.id === "pesada" ? 10.75 : 12.75));
  const canRush = rushDay(date);
  const goExpress = (key: string) =>
    void navigate({ to: "/faxina-express", search: { tipo: type.id === "pesada" ? "pesada" : "padrao", dia: key, quartos: house.bedrooms, banheiros: house.bathrooms, ...(neighborhood ? { bairro: neighborhood } : {}) } });

  // Quem está contando pela primeira vez responde uma pergunta por tela. Quem volta para mudar algo
  // (ou já tem quase tudo preenchido) vê as respostas juntas, numa página só.
  const screens = askScreens(guide);
  const together = team || filled;
  const asking = step !== "detalhes" || together ? "" : pergunta && screens.includes(pergunta) ? pergunta : missing > 1 ? "inicio" : "";
  const askIndex = screens.indexOf(asking);
  const guided = useRef(false);
  if (asking) guided.current = true;

  useEffect(() => {
    if (!team) saveJson("sessionStorage", DRAFT_KEY, { house, answers, message, date, start, frequency, other, receiverName, receiverPhone, ...(other ? { neighborhood, address } : {}) } satisfies Draft);
  }, [team, house, answers, message, date, start, frequency, other, receiverName, receiverPhone, neighborhood, address]);

  const goTo = (next: Step, service = tipo, back = false, smooth = true, question = "") => {
    setErrors({});
    void navigate({
      to: "/pedir",
      search: { ...(service && next !== "tipo" ? { tipo: service } : {}), ...(diarista ? { diarista } : {}), ...(team ? { equipe: true } : {}), ...(next === "tipo" ? {} : { passo: next }), ...(question ? { pergunta: question } : {}) },
      replace: back,
      ...(smooth ? {} : { viewTransition: false }),
    });
  };

  // Endereço adiantado (pedido preenchido por texto, link antigo): fica no passo que falta, sem pular sozinho quando ela responder.
  useEffect(() => {
    if (step !== wanted) goTo(step, tipo, true, false);
    // Fixa a pergunta no endereço, para a tela não mudar de jeito no meio das respostas.
    else if (asking && asking !== pergunta) goTo("detalhes", tipo, true, false, asking);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passo, tipo, pergunta]);

  useEffect(() => {
    if (!team) countStep(asking && asking !== "inicio" ? `pergunta_${asking}` : step === "rumo" ? "quando" : step);
  }, [team, step, asking]);

  /** O texto livre virou pedido: só entra o que ela contou; o que falta, cada passo pergunta. */
  const applyFilled = (got: FilledRequest) => {
    const service = shownTypes.some((item) => item.id === got.service) ? got.service! : undefined;
    setHouse((value) => ({ ...value, ...got.house }));
    setAnswers((value) => ({ ...value, ...got.answers }));
    if (got.date && days.includes(got.date)) setDate(got.date);
    if (got.start) setStart(got.start);
    if (got.frequency) setFrequency(got.frequency);
    if (got.message) setMessage(got.message);
    if (got.neighborhood) {
      setCity(got.city ?? "");
      setNeighborhood(got.neighborhood);
      setAddress(got.address ?? (got.neighborhood === neighborhood ? address : ""));
    } else if (got.address) setAddress(got.address);
    if (got.name) setName((value) => value || got.name!);
    if (got.phone) setPhone((value) => value || got.phone!);
    if (got.email) setEmail((value) => value || got.email!);
    setFilled(true);
    window.scrollTo({ top: 0 });
    if (!service) return void toast("Entendemos quase tudo. Agora escolha o tipo de faxina.");
    // Vai até o fim ou para no primeiro passo que ainda falta responder.
    goTo("dados", service);
  };

  /** Mostra os erros e leva a tela até o primeiro. */
  const showErrors = (found: Record<string, string>) => {
    setErrors(found);
    window.setTimeout(() => {
      const ids = new Set(Object.keys(found).map((key) => `campo-${key}`));
      const first = [...document.querySelectorAll<HTMLElement>("[id^='campo-']")].find((item) => ids.has(item.id));
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
  };

  const finishDetails = () => {
    if (!detailed) {
      if (!asking) return showErrors(detailErrors);
      return goTo("detalhes", tipo, false, true, screens.find((id) => detailErrors[id]) ?? "inicio");
    }
    if (!team && !other) saveJson("localStorage", HABITS_KEY, { ...readJson("localStorage", HABITS_KEY), ...Object.fromEntries(HABITS.filter((key) => answers[key]?.length).map((key) => [key, answers[key]!])) });
    goTo(whenOk ? "dados" : "quando");
  };

  const contactErrors: Record<string, string> = {};
  if (!isServedCity(city)) contactErrors.city = "Por enquanto, os pedidos são só na cidade de São Paulo.";
  if (neighborhood.trim().length < 2) contactErrors.neighborhood = other ? "Escreva o bairro." : "Escreva seu bairro.";
  if (other && receiverNameProblem(receiverName)) contactErrors.recebe = receiverNameProblem(receiverName);
  if (other && receiverPhoneProblem(receiverPhone)) contactErrors.recebeFone = receiverPhoneProblem(receiverPhone);
  // O endereço completo não entra no pedido: ele é pedido quando a cliente escolhe a diarista, e só ela vê.
  if (name.trim().length < 2) contactErrors.name = "Escreva seu nome.";
  if (mobileProblem(phone)) contactErrors.phone = mobileProblem(phone);
  if (emailProblem(email) && !(team && !email.trim())) contactErrors.email = emailProblem(email);

  // O aviso some assim que a resposta fica certa.
  const shownError = (key: string) => (errors[key] ? (detailErrors[key] ?? contactErrors[key]) : undefined);
  const requestHouse = houseFor(guide, house);
  const requestNotes = buildNotes(fullGuide, answers, message);

  // Contato já usado num pedido deste aparelho: não pergunta de novo.
  const contactKnown = Boolean(memory?.requests.length) && onlyDigits(memory?.phone ?? "") === onlyDigits(phone) && memory?.email === cleanEmail(email);

  const review = () => {
    if (Object.keys(contactErrors).length > 0) return showErrors(contactErrors);
    // Só para quando o e-mail parece escrito errado. O número já foi conferido acima.
    if (contactKnown || (!team && !emailSuggestion(email))) return void submit();
    setChecking(true);
  };

  const fixContact = (field: "phone" | "email") => {
    setChecking(false);
    window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(`#campo-${field} input`);
      input?.scrollIntoView({ block: "center" });
      input?.focus();
    }, 50);
  };

  const submit = async () => {
    setChecking(false);
    if (Object.keys(contactErrors).length > 0) return showErrors(contactErrors);
    setErrors({});
    if (notOpenYet(prelaunch, city, neighborhood) && neighborhood.trim() !== clearedArea) {
      setOtherCity(false);
      window.scrollTo({ top: 0 });
      return;
    }
    setSending(true);
    const input = {
      name: name.trim(),
      phone,
      email: cleanEmail(email),
      city: city.trim(),
      neighborhood: neighborhood.trim(),
      address: address.trim(),
      date,
      start,
      serviceId: type.id,
      size: requestHouse ? houseSize(requestHouse) : "",
      rooms: requestHouse ? houseRooms(requestHouse) : 1,
      house: requestHouse,
      homeHouse: guide.rooms === "all" ? house : undefined,
      frequency: shownFrequency,
      notes: requestNotes,
      ...(directPro ? { directSlug: directPro.slug } : {}),
      ...(other ? { receiver: { name: receiverName.trim(), phone: receiverPhone.trim() } } : {}),
    };
    if (team) {
      const made = await createRequestForClient(input, fromChat?.clientId);
      setSending(false);
      if (!made.ok) return void toast.error(made.error);
      setAccess(clientAccess(fromChat?.clientId));
      saveTeamDraft(null);
      setClientLink(made.link);
      window.scrollTo({ top: 0 });
      return;
    }
    const result = await createOpenRequest(input);
    setSending(false);
    if (result.ok) countStep("enviado");
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    saveJson("sessionStorage", DRAFT_KEY, null);
    // Direto para a tela de espera; o "voltar" do celular não reabre o formulário já enviado.
    void navigate({ to: "/pedido/$id", params: { id: result.id }, replace: true });
  };

  if (clientLink) {
    const text = `Oi, ${firstName(name)}! Aqui é do Lustrei. Seu pedido de ${trade ? type.name.toLowerCase() : "faxina"} já está no ar: ${dayInfo(date).long.toLowerCase()}, às ${hour(start)}. Os preços aparecem neste link, e você escolhe quem vai: ${clientLink}${access ? `\n\nVocê também tem uma conta, para ver todos os seus pedidos. ${clientLoginText(access.email, access.pin)}` : ""}`;
    return (
      <Shell demo={demo}>
        <div className="flex flex-1 flex-col gap-4 bg-foam px-5 py-8">
          <h1 className="flex items-center gap-2 font-display text-[28px] font-extrabold leading-tight">
            <Check className="size-8 shrink-0 text-success" aria-hidden="true" /> Pedido no ar
          </h1>
          <p className="text-[17px] font-bold">O pedido já aparece para {words.pros}. Mande o link para {firstName(name)} acompanhar, ver os preços e escolher.</p>
          <p className="whitespace-pre-wrap break-words rounded-2xl bg-card p-4 text-[16px]">{text}</p>
          {access ? <p className="text-[15px] font-bold text-stone">Mande agora: o PIN não aparece de novo.</p> : null}
          <a href={whatsappLink(phone, text)} target="_blank" rel="noreferrer" className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-success px-4 text-[18px] font-extrabold text-primary-foreground">
            <MessageCircle className="size-5" aria-hidden="true" /> Mandar por WhatsApp
          </a>
          <Button
            variant="secondary"
            onClick={() =>
              void navigator.clipboard.writeText(text).then(
                () => toast.success("Mensagem copiada."),
                () => toast.error("Não deu para copiar. Segure o dedo no texto e copie."),
              )
            }
          >
            Copiar a mensagem
          </Button>
          <Button variant="secondary" onClick={() => void navigate({ to: "/admin" })}>
            Voltar ao painel
          </Button>
        </div>
      </Shell>
    );
  }

  // Os avisos ficam sempre depois do topo da tela, para não cortar o cabeçalho ao meio.
  const notices = (
    <>
      {step === "tipo" ? <SiteNotice audience="clientes" className="mx-5 mt-4" /> : null}
      {team ? null : <FriendInviteNote />}
      {recent ? (
        <Link to="/pedido/$id" params={{ id: recent.id }} className="mx-5 mt-4 flex min-h-12 items-center gap-2 rounded-2xl bg-sol-tint px-4 py-3 text-[17px] font-extrabold text-warning">
          <span className="flex-1">Ver o pedido que já enviei</span> <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
        </Link>
      ) : null}
      {resident && !other ? (
        <p className="mx-5 mt-4 flex items-center gap-2 rounded-2xl bg-brand-pale px-4 py-3 text-[16px] font-extrabold text-primary">
          <Building2 className="size-5 shrink-0" aria-hidden="true" /> Pedido de morador: {resident.name}
        </p>
      ) : null}
    </>
  );

  const contactSheet = (
    <Sheet open={checking} title="Seu contato está certo?" onClose={() => setChecking(false)}>
      <div className="flex flex-col gap-4">
        <ContactCheck label="WhatsApp" text={`Confira número por número. ${words.Pro} fala com você por ele.`} onFix={() => fixContact("phone")}>
          <span className="whitespace-nowrap text-[27px]">{maskPhone(phone)}</span>
        </ContactCheck>
        {email.trim() ? <ContactCheck label="E-mail" text={emailSuggestion(email) ? `Não seria ${emailSuggestion(email)}?` : "Os avisos do pedido chegam nele."} warn={Boolean(emailSuggestion(email))} onFix={() => fixContact("email")}>
          <span className="break-all text-[20px]">{cleanEmail(email)}</span>
        </ContactCheck> : null}
        <Button client variant="success" className="min-h-14 text-[18px]" sending={sending} icon={<Check className="size-5" aria-hidden="true" />} onClick={() => void submit()}>
          Está certo, enviar pedido
        </Button>
      </div>
    </Sheet>
  );
  const petQuestion = advanced.find((question) => question.id === "bichos");

  // A cliente vê a casa em todas as telas. A equipe, que pede no lugar dela, usa o formulário direto.
  const waiting = prelaunch.length > 0 && !otherCity;
  if (!team && !waiting && step !== "detalhes") {
    const back = (to: Step) => (
      <button type="button" onClick={() => goTo(to, to === "tipo" ? undefined : tipo, true)} className={sceneLink}>
        Voltar
      </button>
    );
    const stage = (className: string) => (guide.rooms === "none" ? null : <House house={shownHouse(house)} pets={answers.bichos ?? []} bathroomsOnly={guide.rooms === "bathrooms"} className={className} />);
    const small = "h-[min(48vw,300px)]";

    if (step === "tipo") {
      const from = shownTypes.find((item) => item.id === tipo) ?? typeList[0]!;
      return (
        <PickType
          key={diarista ?? "todas"}
          types={typeList}
          first={from.id}
          house={house}
          onHouse={setHouse}
          title={directPro ? `Faxina com ${directFirst}` : beyond ? "O que você precisa?" : "Monte a sua casa"}
          text={directPro ? "Só ela recebe o pedido. Ela responde com o preço, e você confirma." : `${beyond ? "Os profissionais" : "As diaristas"} mandam o preço, e você escolhe quem vai.`}
          links={
            <Link to="/minha-conta" className={sceneLink}>
              {memory && memory.requests.length > 0 ? "Meus pedidos" : "Já tenho conta"}
            </Link>
          }
          notices={notices}
          onGo={(id) => {
            const next = serviceGuide(types.find((item) => item.id === id) ?? type);
            if (next.rooms !== "none") {
              countStep("detalhes");
              setHouse((value) => shownHouse(value));
            }
            goTo(next.rooms === "none" ? "detalhes" : "quando", id);
          }}
        >
          {directPro ? (
            <div className="mb-5 rounded-[22px] bg-card p-4">
              <ProSummary pro={directPro} />
              <button type="button" onClick={() => void navigate({ to: "/pedir", search: { ...(tipo ? { tipo } : {}) }, replace: true })} className={cn(sceneLink, "mt-1")}>
                Prefiro ver todas as diaristas
              </button>
            </div>
          ) : (
            <FreeRequest known={[name]} onFilled={applyFilled} onFailed={(text) => setMessage((value) => value || text.trim().slice(0, MESSAGE_MAX))} />
          )}
        </PickType>
      );
    }

    if (step === "quando") {
      const pick = (key: string) => {
        setDate(key);
        const hours = key === today ? todayTimes : START_TIMES;
        if (!hours.includes(start)) setStart(hours.includes("08:00") ? "08:00" : (hours[0] ?? ""));
      };
      const dayButton = "flex min-h-[70px] flex-col items-center justify-center rounded-[18px] bg-card transition active:scale-[0.95]";
      return (
        <Scene title="Para quando?" links={back(asking || guide.rooms === "none" ? "detalhes" : "tipo")} stage={stage(small)}>
          <div className="grid grid-cols-4 gap-2">
            {[...(todayTimes.length > 0 ? [today] : []), tomorrow].map((key) => {
              // Hoje e amanhã vão direto para a express, quando o pedido cabe nela.
              const rush = !cameWithDay && rushDay(key);
              const on = key === date;
              return (
                <button key={key} type="button" aria-pressed={rush ? undefined : on} onClick={() => (rush ? goExpress(key) : pick(key))} className={cn(dayButton, todayTimes.length > 0 ? "col-span-2" : "col-span-4", on && "bg-night text-white")}>
                  <span className="text-[25px] font-bold leading-tight">{key === today ? "Hoje" : "Amanhã"}</span>
                  {rush ? <span className="text-[16px] font-medium leading-tight">express</span> : null}
                </button>
              );
            })}
            {days.slice(1).map((key) => {
              const info = dayInfo(key);
              return (
                <button key={key} type="button" aria-pressed={key === date} aria-label={info.long} onClick={() => pick(key)} className={cn(dayButton, key === date && "bg-night text-white")}>
                  <span className="text-[15px] font-medium leading-tight">{info.weekdayShort.toLowerCase()}</span>
                  <span className="text-[26px] font-bold leading-none">{info.day}</span>
                </button>
              );
            })}
          </div>
          {date ? (
            <div className="bubble-in">
              <h2 className="mb-2 mt-6 text-[21px] font-bold">Que horas {words.pro} chega?</h2>
              <div className="flex flex-wrap gap-1.5">
                {times.map((time) => (
                  <Pill key={time} on={time === start} onClick={() => setStart(time)}>
                    {hour(time)}
                  </Pill>
                ))}
              </div>
              {repeats ? (
                <>
                  <h2 className="mb-2 mt-6 text-[21px] font-bold">Com que frequência?</h2>
                  <div className="flex flex-wrap gap-1.5">
                    {FREQUENCIES.map((item) => (
                      <Pill key={item} on={item === frequency} onClick={() => setFrequency(item)}>
                        {item}
                      </Pill>
                    ))}
                  </div>
                  {frequency !== FREQUENCIES[0] ? <p className="mt-2 text-[16px] leading-snug">Este pedido marca só a primeira. Depois dela, você deixa as próximas marcadas com a mesma diarista, até {MAX_PER_CLIENT_WEEK} por semana.</p> : null}
                </>
              ) : null}
            </div>
          ) : null}
          <div className="sticky bottom-0 z-10 mt-4 bg-foam pb-[max(14px,env(safe-area-inset-bottom))] pt-3 lg:static">
            <button type="button" disabled={!whenOk} onClick={() => goTo(canRush ? "rumo" : "dados")} className="min-h-16 w-full rounded-[18px] bg-primary px-5 text-[21px] font-bold text-primary-foreground transition active:scale-[0.98] disabled:opacity-35">
              {whenOk ? `${relativeDay(date)}, às ${hour(start)}` : "Escolha o dia"}
            </button>
          </div>
        </Scene>
      );
    }

    if (step === "rumo") {
      const choice = "grid gap-1 rounded-[20px] px-5 py-[18px] text-left transition active:scale-[0.98]";
      return (
        <Scene title="Tem pressa ou quer comparar?" links={back("quando")} stage={stage(small)}>
          <div className="grid gap-2.5">
            <button
              type="button"
              className={cn(choice, "bg-night text-white")}
              onClick={() => goExpress(date)}
            >
              <span className="text-[25px] font-bold leading-tight tracking-[-0.02em]">Quero resolver já</span>
              <span className="text-[17px] leading-snug">A primeira que aceitar aparece com o preço. Você só confirma.</span>
            </button>
            <button type="button" className={cn(choice, "bg-card")} onClick={() => goTo("dados")}>
              <span className="text-[25px] font-bold leading-tight tracking-[-0.02em]">Quero comparar</span>
              <span className="text-[17px] leading-snug">Várias mandam o preço, e você escolhe com calma, em até 1 dia.</span>
            </button>
          </div>
        </Scene>
      );
    }

    return (
      <Scene title={directPro ? `Para onde vai a resposta de ${directFirst}?` : "Para onde mandamos os preços?"} links={back(canRush ? "rumo" : "quando")} stage={stage("h-[min(42vw,260px)]")}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            review();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex items-start justify-between gap-3 text-[17px] font-medium leading-snug">
            <p>
              {type.name}, {relativeDay(date).toLowerCase()}, às {hour(start)}
              {shownFrequency === FREQUENCIES[0] ? "" : `, ${shownFrequency.toLowerCase()}`}. A partir de {formatBRLShort(type.minPrice)}.
            </p>
            <button type="button" onClick={() => goTo("detalhes", tipo)} className={cn(sceneLink, "-mt-2.5 shrink-0")}>
              Mudar ou acrescentar
            </button>
          </div>
          {other ? (
            <div className="rounded-[22px] bg-card p-4">
              <p className="mb-2 text-[17px] font-bold">Quem vai estar em casa?</p>
              <ReceiverFields name={receiverName} phone={receiverPhone} onName={setReceiverName} onPhone={setReceiverPhone} nameError={shownError("recebe")} phoneError={shownError("recebeFone")} />
            </div>
          ) : null}
          {isServedCity(city) ? null : (
            <div id="campo-city">
              <CityPicker value={city} onChange={setCity} error={shownError("city") ?? (city.trim() ? contactErrors.city : undefined)} />
            </div>
          )}
          <div id="campo-neighborhood">
            <NeighborhoodSelect city={city} value={neighborhood} onChange={setNeighborhood} label={other ? (trade ? "Bairro do serviço" : "Bairro da faxina") : "Seu bairro"} error={shownError("neighborhood")} />
          </div>
          <div id="campo-name">
            <Field label="Seu nome" error={shownError("name")}>
              <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} />
            </Field>
          </div>
          <div id="campo-phone">
            <Field label="Seu WhatsApp" error={shownError("phone")}>
              <input className={inputClass} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
            </Field>
          </div>
          <div id="campo-email">
            <EmailField value={email} onChange={setEmail} error={shownError("email")} />
          </div>
          {petQuestion ? (
            <div>
              <p className="mb-2 text-[17px] font-bold">Tem bicho em casa?</p>
              <div className="flex flex-wrap gap-1.5">
                {petQuestion.options.map((option) => (
                  <Pill key={option} on={answered(petQuestion, answers).includes(option)} onClick={() => setAnswers(toggleAnswer(petQuestion, answers, option))}>
                    {option}
                  </Pill>
                ))}
              </div>
            </div>
          ) : null}
          <Button type="submit" className="mt-1 min-h-16 text-[22px]" sending={sending}>
            {directPro ? `Pedir para ${directFirst}` : "Pedir os preços"}
          </Button>
          <p className="text-[16px] leading-snug">
            Pedir é grátis, sem senha e sem cartão. {words.pros[0]!.toUpperCase()}{words.pros.slice(1)} veem só seu primeiro nome, o bairro e {trade ? "o que você contou" : "a casa"}. {other ? "Telefones, endereço e o nome de quem recebe" : "Telefone e endereço"} vão só para quem você escolher.
          </p>
          <p className="text-[15px]">
            Ao pedir, você aceita os <Link to="/termos" className="underline">termos</Link> e a <Link to="/privacidade" className="underline">privacidade</Link>.
          </p>
        </form>
        {contactSheet}
      </Scene>
    );
  }

  return (
    <Shell demo={demo}>
      <div key={step} className="vt-screen route-enter flex flex-1 flex-col bg-foam" data-speech>
        {prelaunch.length > 0 && !otherCity ? (
          <>
          <Waitlist
            cities={prelaunch}
            initial={{ name, phone, city, neighborhood }}
            serviceId={tipo}
            onOpenCity={(chosen, area) => {
              if (chosen) setCity(chosen);
              if (area) {
                setNeighborhood(area);
                setClearedArea(area);
              }
              setOtherCity(true);
            }}
          />
            {notices}
          </>
        ) : step === "tipo" ? (
          <>
            <h1 className="px-5 pt-6 font-display text-[28px] font-extrabold leading-tight">{name.trim() ? `Pedido para ${firstName(name)}` : "Pedido para a cliente"}</h1>
            {notices}
            <FilledNotice missing={0} team />
            <div className="flex flex-col gap-3 px-5 pb-8 pt-4">
              {typeGroups.map((group) => (
                <div key={group.id} className="flex flex-col gap-2" role="group" aria-label={mixed ? group.name : "Tipo de faxina"}>
                  {mixed ? <h2 className="mt-2 px-1 font-display text-[20px] font-extrabold">{group.name}</h2> : null}
                  {group.types.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => goTo("detalhes", item.id)}
                        className="flex min-h-[76px] items-center gap-3 rounded-[22px] border-2 border-mist bg-card px-3 py-2.5 text-left transition hover:border-primary active:scale-[0.97]"
                      >
                        <ServiceIcon icon={item.icon} className="size-11" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[18px] font-extrabold">{item.name}</span>
                          {item.id === "padrao" ? <span className="my-0.5 inline-block rounded-full bg-sol px-2.5 py-0.5 text-[14px] font-extrabold text-night">Na dúvida, é esta</span> : null}
                          <span className="block text-[15px] font-bold leading-snug text-stone">{item.description}</span>
                          <span className="mt-0.5 flex items-center gap-1 text-[14px] font-extrabold text-primary">
                            <Clock3 className="size-4" aria-hidden="true" /> {item.hours === 1 ? "Uma hora" : `Umas ${item.hours} horas`}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-[12px] font-extrabold text-stone">a partir de</span>
                          <span className="font-display text-[20px] font-extrabold text-primary">{formatBRLShort(item.minPrice)}</span>
                        </span>
                      </button>
                  ))}
                </div>
              ))}
              <p className="flex items-start gap-2 rounded-2xl bg-card p-3 text-[15px] font-bold text-stone">
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                Existe um valor mínimo para cada {beyond ? "serviço" : "faxina"}, para ninguém trabalhar por menos do que vale.
              </p>
            </div>
          </>
        ) : asking ? (
          <>
            <StepTop
              title={type.name}
              subtitle={askIndex > 0 ? `Pergunta ${askIndex} de ${screens.length - 1}` : "Sobre a faxina"}
              onBack={() => (askIndex > 0 ? goTo("detalhes", tipo, true, true, screens[askIndex - 1]) : goTo("tipo", undefined, true))}
            />
            <Progress done={1 + (askIndex + 1) / screens.length} />
            {asking === "inicio" ? notices : null}
            <AskDetails
              type={type}
              guide={guide}
              advanced={advanced}
              asking={asking}
              house={house}
              onHouse={setHouse}
              answers={answers}
              onAnswers={setAnswers}
              message={message}
              onMessage={setMessage}
              other={other}
              onOther={pickHome}
              houseError={detailErrors.casa}
              onNext={() => goTo("detalhes", tipo, false, true, screens[askIndex + 1] ?? "mais")}
              onFinish={finishDetails}
            />
          </>
        ) : step === "detalhes" ? (
          <>
            <StepTop title={trade ? "Do que você precisa?" : "Como é a faxina?"} subtitle={type.name} onBack={() => (whenOk && !team ? goTo("dados", tipo, true) : goTo("tipo", undefined, true))} />
            {team ? <Progress done={2} /> : null}
            {notices}
            {filled ? <FilledNotice missing={missing} team={team} /> : null}
            <div className="flex flex-col gap-4 px-5 pb-8 pt-5">
              <section className="card-lar flex flex-col gap-3 p-4">
                <div className="flex items-center gap-3">
                  <ServiceIcon icon={type.icon} className="size-11" />
                  <div>
                    <h1 className="font-display text-[24px] font-extrabold leading-tight">{type.name}</h1>
                    <p className="text-[15px] font-bold text-stone">
                      Umas {type.hours} horas · <span className="whitespace-nowrap">a partir de {formatBRLShort(type.minPrice)}</span>
                    </p>
                  </div>
                </div>
                <IncludedList guide={guide} />
                {guide.rooms !== "none" ? <SuppliesNote /> : null}
              </section>
              <WhoFor other={other} onChange={pickHome} team={team} />
              {/* A casinha acompanha a página: muda na hora, em qualquer pergunta. */}
              {guide.rooms !== "none" && !team ? (
                <div className="sticky top-0 z-10 -mx-5 overflow-hidden bg-foam px-5 pb-[5px] pt-2">
                  <House house={house} pets={answers.bichos ?? []} bathroomsOnly={guide.rooms === "bathrooms"} className="h-[150px] [@media(max-height:700px)]:h-[110px]" />
                </div>
              ) : null}
              {guide.rooms !== "none" ? (
                <div id="campo-casa" className="scroll-mt-40">
                  <HousePicker value={house} onChange={setHouse} bathroomsOnly={guide.rooms === "bathrooms"} extras={basicExtras} error={shownError("casa")} />
                </div>
              ) : null}
              {guide.questions.map((question) => (
                <QuestionField key={question.id} question={question} answers={answers} onChange={setAnswers} error={shownError(question.id)} />
              ))}
              {advanced.length > 0 || moreExtras.length > 0 ? (
                <details className="card-lar p-4" open={advanced.some((question) => answered(question, answers).length > 0) || house.extras.some((id) => moreExtras.includes(id))}>
                  <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[17px] font-extrabold text-primary">
                    <ChevronRight className="size-5" aria-hidden="true" /> Configurações avançadas
                  </summary>
                  <p className="mt-1 text-[15px] font-bold text-stone">Se quiser, conte mais. Ajuda {words.pro} a dar o preço certo.</p>
                  <div className="mt-3 flex flex-col gap-4">
                    {advanced.map((question) => (
                      <QuestionField key={question.id} question={question} answers={answers} onChange={setAnswers} />
                    ))}
                    {moreExtras.length > 0 ? <HousePicker part="extras" value={house} onChange={setHouse} extras={moreExtras} /> : null}
                  </div>
                </details>
              ) : null}
              <label className="card-lar flex flex-col gap-2 p-4 text-[17px] font-extrabold">
                <span className="flex items-center gap-2">
                  <MessageSquareText className="size-5 text-primary" aria-hidden="true" /> Quer explicar mais alguma coisa?
                </span>
                <span className="text-[15px] font-bold text-stone">Conte do seu jeito. Ajuda {words.pro} a dar o preço.</span>
                <textarea
                  className={cn(inputClass, "min-h-28 py-3 text-[17px]")}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  maxLength={MESSAGE_MAX}
                  rows={3}
                  placeholder={guide.rooms === "none" ? "Ex.: as camisas são de linho" : "Ex.: 2 suítes em cima, cozinha grande, quero lavar o chão da sala"}
                />
              </label>
              {Object.keys(errors).some((key) => shownError(key)) ? (
                <p role="alert" className="rounded-2xl bg-error-bg p-3 text-[16px] font-bold text-error-deep">
                  Falta responder {Object.keys(detailErrors).length === 1 ? "uma pergunta" : `${Object.keys(detailErrors).length} perguntas`} aqui em cima.
                </p>
              ) : null}
              <Button client className="min-h-14 text-[18px]" icon={<ChevronRight className="size-5" aria-hidden="true" />} onClick={finishDetails}>
                {whenOk && !team ? "Pronto" : "Escolher o dia"}
              </Button>
            </div>
          </>
        ) : step === "quando" ? (
          <>
            <StepTop title="Dia e horário" subtitle={`Passo 3 de 4 · ${type.name}`} onBack={() => goTo("detalhes", tipo, true, true, guided.current ? "mais" : "")} />
            <Progress done={3} />
            <div className="px-5 pt-5">
              {repeats ? <ChoiceRow label="Com que frequência?" options={FREQUENCIES} value={frequency} onChange={setFrequency} /> : null}
              {repeats && frequency !== "Só uma vez" ? (
                <p className="mt-2 rounded-2xl bg-card p-3 text-[15px] font-bold text-stone">
                  {trade
                    ? "Este pedido marca só a primeira vez. Depois dela, você combina as próximas com o mesmo profissional."
                    : `Este pedido marca só a primeira faxina. Depois dela, você pode deixar as próximas marcadas com a mesma diarista, até ${MAX_PER_CLIENT_WEEK} por semana.`}
                </p>
              ) : null}
            </div>
            <Section title="Qual dia?">
              <div className={cn("mb-2 grid gap-2", todayTimes.length > 0 && "grid-cols-2")}>
                {[...(todayTimes.length > 0 ? [today] : []), tomorrow].map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={key === date}
                    onClick={() => setDate(key)}
                    className={cn(
                      "flex min-h-[72px] flex-col items-center justify-center rounded-2xl border-2 px-2 py-2 transition active:scale-[0.95]",
                      key === date ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card",
                    )}
                  >
                    <span className="text-[20px] font-extrabold leading-tight">{key === today ? "Hoje" : "Amanhã"}</span>
                    <span className="text-[15px] font-bold text-stone">{dayInfo(key).short}</span>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {days.slice(1).map((key) => {
                  const info = dayInfo(key);
                  const active = key === date;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDate(key)}
                      aria-label={info.long}
                      className={cn(
                        "flex min-h-[72px] flex-col items-center justify-center rounded-2xl border-2 transition active:scale-[0.95]",
                        active ? "border-primary bg-brand-pale text-brand-deep" : "border-mist bg-card",
                      )}
                    >
                      <span className="text-[14px] font-extrabold">{info.weekdayShort}</span>
                      <span className="font-display text-[24px] font-extrabold leading-none">{info.day}</span>
                      <span className="text-[12px] font-extrabold text-stone">{info.monthShort}</span>
                    </button>
                  );
                })}
              </div>
            </Section>
            {date ? (
              <section className="bubble-in flex flex-col gap-3 px-5 pb-8">
                <h2 className="flex items-center gap-2 font-display text-[24px] font-extrabold">
                  <Clock3 className="size-6 text-primary" aria-hidden="true" /> Que horas {words.pro} chega?
                </h2>
                <div className="grid grid-cols-3 gap-2">
                  {times.map((time) => (
                    <button
                      key={time}
                      type="button"
                      onClick={() => {
                        setStart(time);
                        goTo("dados");
                      }}
                      className={cn("min-h-14 rounded-2xl border-2 text-[20px] font-extrabold transition active:scale-[0.95]", time === start ? "border-primary bg-brand-pale" : "border-mist bg-card")}
                    >
                      {hour(time)}
                    </button>
                  ))}
                </div>
                <p className="text-[15px] font-bold text-stone">{type.name} leva umas {type.hours} horas.</p>
                {whenOk ? (
                  <Button client className="min-h-14 text-[18px]" icon={<ChevronRight className="size-5" aria-hidden="true" />} onClick={() => goTo("dados")}>
                    Continuar
                  </Button>
                ) : null}
              </section>
            ) : null}
          </>
        ) : (
          <>
            <StepTop title="Bairro e contato" subtitle="Passo 4 de 4" onBack={() => goTo("quando", tipo, true)} />
            <Progress done={4} />
            <FilledNotice missing={0} team />
            <div className="flex flex-col gap-5 px-5 pb-8 pt-5">
              <WhoFor other={other} onChange={pickHome} team />
              {other ? (
                <div className="card-lar flex flex-col gap-3 p-4">
                  <p className="text-[15px] font-extrabold text-stone">Quem vai estar em casa?</p>
                  <ReceiverFields name={receiverName} phone={receiverPhone} onName={setReceiverName} onPhone={setReceiverPhone} nameError={shownError("recebe")} phoneError={shownError("recebeFone")} />
                </div>
              ) : null}
              <div className="card-lar flex flex-col gap-3 p-4">
                <p className="text-[15px] font-extrabold text-stone">Onde é {words.job}?</p>
                <CepField
                  inputClassName="min-h-12 text-[17px]"
                  onFound={(info) => {
                    setCity(info.city);
                    void neighborhoodsOf(info.city).then((list) => setNeighborhood(findHood(list, info.neighborhood)?.name ?? info.neighborhood));
                    setAddress((value) => addressFromCep(value, info.street));
                  }}
                />
                <div id="campo-city">
                  <CityPicker value={city} onChange={setCity} error={shownError("city") ?? (city.trim() ? contactErrors.city : undefined)} inputClassName="min-h-12 text-[17px]" />
                </div>
                <div id="campo-neighborhood">
                  <NeighborhoodSelect city={city} value={neighborhood} onChange={setNeighborhood} error={shownError("neighborhood")} inputClassName="min-h-12 text-[17px]" />
                </div>
                <div id="campo-address">
                  <AddressParts value={address} onChange={setAddress} auto={false} />
                  <p className="mt-2 text-[15px] font-bold text-stone">Se não souber agora, a cliente põe quando escolher {words.pro}.</p>
                </div>
                <p className="mt-2 text-[15px] font-extrabold text-stone">Dados da cliente</p>
                <div id="campo-name">
                  <Field label="Nome" error={shownError("name")}>
                    <input className={cn(inputClass, "min-h-12 text-[17px]")} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" maxLength={80} />
                  </Field>
                </div>
                <div id="campo-phone">
                  <Field label="Celular (WhatsApp)" error={shownError("phone")}>
                    <input className={cn(inputClass, "min-h-12 text-[17px]")} value={phone} onChange={(event) => setPhone(maskPhone(event.target.value))} inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" />
                  </Field>
                </div>
                <div id="campo-email">
                  <EmailField value={email} onChange={setEmail} error={shownError("email")} label="E-mail (se tiver)" />
                </div>
              </div>
              <section className="card-lar flex flex-col gap-3 p-4" aria-labelledby="resumo-titulo">
                <h2 id="resumo-titulo" className="text-[18px] font-extrabold">Confira o pedido</h2>
                <SummaryRow label={type.name} onEdit={() => goTo("detalhes", tipo, true)}>
                  {requestHouse ? <span className="block">{houseSummary(requestHouse)}</span> : null}
                  {requestHouse && requestHouse.extras.length > 0 ? <span className="block">Também: {extraLabels(requestHouse).join(", ").toLowerCase()}</span> : null}
                </SummaryRow>
                <SummaryRow label={`${dayInfo(date).long}, às ${hour(start)}`} onEdit={() => goTo("quando", tipo, true)}>
                  <span className="block">{shownFrequency}</span>
                </SummaryRow>
                <RequestNotes notes={requestNotes} title="O que você contou" />
              </section>
              <p className="rounded-2xl bg-card px-4 py-3 text-[16px] font-bold">
                <span className="font-extrabold">A partir de {formatBRLShort(type.minPrice)}.</span> O preço final é uma estimativa e pode mudar conforme os adicionais que você escolheu.
              </p>
              {guide.rooms !== "none" ? <SuppliesNote /> : null}
              <Button client className="min-h-14 text-[18px]" sending={sending} icon={<Check className="size-5" aria-hidden="true" />} onClick={review}>
                {trade ? "Enviar aos profissionais" : "Enviar às diaristas"}
              </Button>
              <p className="-mt-2 text-center text-[16px] font-bold">Na próxima tela você manda o link para a cliente.</p>
            </div>
          </>
        )}
      </div>
      {contactSheet}
    </Shell>
  );
}

function ContactCheck({ label, text, warn, onFix, children }: { label: string; text: string; warn?: boolean; onFix: () => void; children: ReactNode }) {
  return (
    <div className="rounded-3xl bg-brand-pale p-4 text-brand-deep">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-extrabold">{label}</span>
        <button type="button" onClick={onFix} aria-label={`Corrigir ${label}`} className="min-h-11 px-2 text-[16px] font-extrabold text-primary underline underline-offset-4">
          Corrigir
        </button>
      </div>
      <p className="font-display font-extrabold leading-tight">{children}</p>
      <p className={cn("mt-1 text-[15px] font-bold", warn && "break-all text-error-deep")}>{text}</p>
    </div>
  );
}

/** Primeira tela: o tipo e a casa. O tipo só vai para o endereço quando ela segue. */
function PickType({ types, first, house, onHouse, title, text, links, notices, onGo, children }: { types: ServiceType[]; first: string; house: HouseDetails; onHouse: (house: HouseDetails) => void; title: string; text: string; links: ReactNode; notices: ReactNode; onGo: (id: string) => void; children: ReactNode }) {
  const [tipo, setTipo] = useState(first);
  const current = types.some((item) => item.id === tipo) ? tipo : types[0]!.id;
  const rooms = serviceGuide(types.find((item) => item.id === current)!).rooms;
  return (
    <Scene title={title} text={text} links={links} notices={notices} stage={<House house={shownHouse(house)} bathroomsOnly={rooms === "bathrooms"} className="h-[min(56vw,360px)]" />}>
      <HouseStart types={types} tipo={current} onTipo={setTipo} house={house} onHouse={onHouse} cta={rooms === "none" ? "Continuar" : "Escolher o dia"} onGo={() => onGo(current)} />
      <div className="mt-8">{children}</div>
    </Scene>
  );
}

/** `plain`: sem a faixa branca, quando não há uma barra de título logo acima. */
function Progress({ done, plain = false }: { done: number; plain?: boolean }) {
  return (
    <div className={cn("flex gap-1.5 px-5", plain ? "pt-6" : "bg-card pb-3 pt-1")} role="progressbar" aria-label="Andamento do pedido" aria-valuemin={0} aria-valuemax={4} aria-valuenow={Math.floor(done)}>
      {[1, 2, 3, 4].map((item) => (
        <span key={item} className="h-2 flex-1 overflow-hidden rounded-full bg-mist">
          <span className="block h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(1, done - item + 1)) * 100}%` }} />
        </span>
      ))}
    </div>
  );
}

function SummaryRow({ label, onEdit, children }: { label: string; onEdit: () => void; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-mist/70 pb-3">
      <div className="min-w-0 flex-1">
        <p className="text-[17px] font-extrabold">{label}</p>
        <div className="text-[15px] font-bold text-stone">{children}</div>
      </div>
      <button type="button" onClick={onEdit} aria-label={`Mudar ${label}`} className="min-h-11 shrink-0 px-2 text-[16px] font-extrabold text-primary underline underline-offset-4">
        Mudar
      </button>
    </div>
  );
}
