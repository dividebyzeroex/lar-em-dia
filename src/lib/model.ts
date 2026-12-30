// Tipos e regras do Lustrei, iguais no modo demonstração e no modo real.

import { publicOrigin } from "./host";
import { CLEANING_EXTRAS, isNewTrade } from "../../api/_guias";

export { CATEGORIES, CLEANING_EXTRAS, FREQUENCIES, PROFESSIONS, START_TIMES, categoryOf, isCleaning, isNewTrade, professionOf } from "../../api/_guias";

export type JobStatus = "esperando" | "confirmada" | "falta" | "paga" | "cancelada";
export type RequestStatus = "aberto" | "aceito" | "cancelado";
export type PixKeyType = "cpf" | "celular" | "email" | "aleatoria";
export type PlanStatus = "trial" | "active" | "overdue" | "canceled";

export interface Slot {
  start: string;
  end: string;
  label: string;
}

export interface Colleague {
  name: string;
  phone: string;
  note?: string;
}

export type ServiceIconName =
  | "sparkles" | "brush" | "hammer" | "shirt" | "chef" | "truck" | "pot" | "boxes" | "party" | "key"
  | "drill" | "sprout" | "roller" | "plug" | "droplets" | "wrench" | "sofa" | "dog" | "gem";
export const SERVICE_ICONS: ServiceIconName[] = ["sparkles", "brush", "hammer", "shirt", "chef", "truck", "pot", "boxes", "party", "drill", "sprout", "roller", "plug", "droplets", "wrench", "sofa", "dog", "gem"];

/** Um tipo de faxina que a diarista oferece, com preço e duração. */
export interface Service {
  id: string;
  name: string;
  description: string;
  hours: number;
  price: number;
  enabled: boolean;
  icon: ServiceIconName;
}

export interface Profile {
  id: string;
  name: string;
  phone: string;
  slug: string;
  neighborhoods: string[];
  /** Outras cidades que ela atende (cada uma inteira). */
  extraCities: string[];
  dailyRate: number;
  pixKey: string;
  pixKeyType: PixKeyType;
  pixCity: string;
  workDays: number[];
  slots: Slot[];
  maxPerDay: number;
  colleagues: Colleague[];
  services: Service[];
  city: string;
  /** Suspensa pelo Lustrei: não recebe pedidos. */
  blockedAt?: string | null;
  planStatus: PlanStatus;
  trialEndsAt: string | null;
  /** Só faz serviço ainda desligado no painel: os dias grátis estão parados. */
  trialPausedAt?: string | null;
  paidUntil: string | null;
  /** Problema na última cobrança (cartão recusado etc.). Some quando ela paga. */
  paymentIssue: string | null;
  /** Assinatura cancelada que ainda vale até esta data. */
  cancelAt: string | null;
  referredBy: string | null;
  createdAt: string;
  /** Diarista Fundadora (cadastrou-se antes de a cidade abrir). */
  founder?: boolean;
  /** Cidade ainda em pré-lançamento: sem pedidos e sem cobrança. */
  launch?: LaunchInfo | null;
}

export interface LaunchInfo {
  city: string;
  /** Bairros que já aceitam pedidos (modo piloto). */
  pilot: string[];
  goal: number;
  count: number;
  /** Número dela na lista (null se o cadastro não está completo). */
  position: number | null;
  founderDays: number;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  address: string;
  neighborhood: string;
  notes: string;
  createdAt: string;
}

export interface Job {
  id: string;
  clientId: string | null;
  requestId: string | null;
  /** Cliente fixa anotada pela diarista: a agenda se completa sozinha. */
  repeatId?: string | null;
  clientName: string;
  clientPhone: string;
  date: string;
  start: string;
  end: string;
  address: string;
  neighborhood: string;
  value: number;
  status: JobStatus;
  size: string;
  rooms: number;
  frequency: string;
  arrivedAt: string | null;
  paidAt: string | null;
  colleague: string | null;
  service: string | null;
  notes: string;
  house?: HouseDetails | null;
  /** A cliente confirmou pelo app que vai estar em casa. */
  clientConfirmedAt?: string | null;
  /** Depois do dia, a cliente disse se a faxina aconteceu. */
  clientReport?: "feita" | "nao_veio" | null;
  /** Até quando a cliente pode conferir o WhatsApp (a diarista não conseguiu falar com ela). */
  contactUntil?: string | null;
  /** A cliente conferiu o WhatsApp depois do aviso da diarista. */
  contactOkAt?: string | null;
  /** A cliente avisou que a diarista ainda não chegou. */
  clientWaitingAt?: string | null;
  /** A diarista avisou que está a caminho e a que horas chega. */
  etaAt?: string | null;
  /** Faxina para outra pessoa: quem abre a porta. Vazio quando é quem pediu. */
  receiverName?: string;
  receiverPhone?: string;
  /** Desconto da cliente: ela paga menos e o Lustrei completa no Pix da diarista. */
  clientDiscount?: number;
  /** A cliente já pagou no app: quanto a diarista recebe e até quando. */
  appPay?: AppPay | null;
}

export interface AppPay {
  amount: number;
  /** Quanto a cliente pagou. */
  price: number;
  method: "pix" | "card";
  /** Data prevista para o Pix do Lustrei (AAAA-MM-DD). */
  by: string;
  /** Quando o Lustrei fez o Pix. */
  paidAt: string | null;
}

/** Na agenda própria: de quantos em quantos dias a faxina volta. */
export const REPEATS = [
  { label: "Só uma vez", every: 0 },
  { label: "Toda semana", every: 7 },
  { label: "A cada 15 dias", every: 14 },
  { label: "A cada 4 semanas", every: 28 },
] as const;

/** Quanto a cliente paga no Pix. */
export const clientPays = (job: Pick<Job, "value" | "clientDiscount">): number => job.value - (job.clientDiscount ?? 0);

/** De quem é a casa: de quem recebe a diarista, não de quem paga de longe. */
export const homeOf = (job: Pick<Job, "clientName" | "receiverName">): string => job.receiverName || job.clientName;

export interface BookingRequest {
  id: string;
  name: string;
  phone: string;
  date: string;
  start: string;
  end: string;
  address: string;
  neighborhood: string;
  size: string;
  rooms: number;
  frequency: string;
  value: number;
  notes: string;
  service: string | null;
  status: RequestStatus;
  createdAt: string;
}

export interface Review {
  id: string;
  name: string;
  rating: number;
  quote: string;
  tags: string[];
  createdAt: string;
}

export const HOUSE_SIZES = [
  { label: "Pequena", rooms: 2, note: "até 2 cômodos" },
  { label: "Média", rooms: 3, note: "3 ou 4 cômodos" },
  { label: "Grande", rooms: 5, note: "5 cômodos ou mais" },
];

// ---------- Detalhes da casa e do que limpar ----------

export interface HouseDetails {
  bedrooms: number;
  livingRooms: number;
  bathrooms: number;
  extras: string[];
}

export const HOUSE_COUNTS = [
  { key: "bedrooms", label: "Quartos", one: "quarto", many: "quartos", min: 0, max: 10 },
  { key: "livingRooms", label: "Salas", one: "sala", many: "salas", min: 0, max: 6 },
  { key: "bathrooms", label: "Banheiros", one: "banheiro", many: "banheiros", min: 1, max: 8 },
] as const;

export const DEFAULT_HOUSE: HouseDetails = { bedrooms: 2, livingRooms: 1, bathrooms: 1, extras: [] };

const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Lê os detalhes vindos do banco; pedidos antigos não têm e voltam null. */
export function houseFromRow(raw: unknown): HouseDetails | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (row.bedrooms === undefined && row.bathrooms === undefined) return null;
  const allowed = new Set<string>(CLEANING_EXTRAS.map((item) => item.id));
  return {
    bedrooms: clampInt(row.bedrooms, 0, 10, 0),
    livingRooms: clampInt(row.living_rooms ?? row.livingRooms, 0, 6, 0),
    bathrooms: clampInt(row.bathrooms, 0, 8, 1),
    extras: Array.isArray(row.extras) ? (row.extras as unknown[]).filter((item): item is string => typeof item === "string" && allowed.has(item)) : [],
  };
}

export function houseToRow(house: HouseDetails) {
  return { bedrooms: house.bedrooms, living_rooms: house.livingRooms, bathrooms: house.bathrooms, extras: house.extras };
}

export function houseRooms(house: HouseDetails): number {
  return Math.max(1, house.bedrooms + house.livingRooms + house.bathrooms);
}

/** Tamanho aproximado, para quem ainda olha "pequena/média/grande". */
export function houseSize(house: HouseDetails): string {
  const rooms = house.bedrooms + house.livingRooms;
  return rooms <= 2 ? "Pequena" : rooms <= 4 ? "Média" : "Grande";
}

export function houseSummary(house: HouseDetails): string {
  return HOUSE_COUNTS.map((item) => {
    const n = house[item.key];
    return n === 0 ? null : `${n} ${n === 1 ? item.one : item.many}`;
  })
    .filter(Boolean)
    .join(" · ");
}

export function extraLabels(house: HouseDetails): string[] {
  return CLEANING_EXTRAS.filter((item) => house.extras.includes(item.id)).map((item) => item.label);
}


export const DEFAULT_SLOTS: Slot[] = [
  { start: "08:00", end: "14:00", label: "Manhã cedo" },
  { start: "09:00", end: "15:00", label: "Manhã" },
  { start: "13:00", end: "18:00", label: "Tarde" },
];

export const DEFAULT_WORK_DAYS = [1, 2, 3, 4, 5, 6];

export const DEFAULT_SERVICES: Service[] = [
  { id: "padrao", name: "Faxina padrão", description: "Limpa a casa toda: chão, pó, cozinha e banheiros.", hours: 6, price: 180, enabled: true, icon: "sparkles" },
  { id: "pesada", name: "Faxina pesada", description: "Janelas, azulejos, dentro do armário e da geladeira.", hours: 8, price: 240, enabled: true, icon: "brush" },
  { id: "rapida", name: "Faxina rápida", description: "Só cozinha e banheiros, para manter a casa em dia.", hours: 4, price: 120, enabled: false, icon: "chef" },
  { id: "pos-obra", name: "Pós-obra", description: "Tira pó de obra, tinta e cimento depois de reforma.", hours: 8, price: 320, enabled: false, icon: "hammer" },
  { id: "roupa", name: "Passar roupa", description: "Passa e dobra as roupas da semana.", hours: 4, price: 100, enabled: false, icon: "shirt" },
];

/** Tipos de faxina que a cliente pode pedir, com o piso de preço do lance (igual à tabela service_types). */
export interface ServiceType {
  id: string;
  name: string;
  description: string;
  hours: number;
  minPrice: number;
  icon: ServiceIconName;
  /** Desligado no painel: some do pedido e de Meus serviços. */
  active?: boolean;
  /** Quantas diaristas ativas oferecem (só a cliente usa). */
  pros?: number;
}

/** Só aparece se o banco não responder. Mudou o preço mínimo no painel: mudar aqui também. */
export const SERVICE_TYPES: ServiceType[] = [
  { id: "padrao", name: "Faxina padrão", description: "Limpa a casa toda: chão, pó, cozinha e banheiros.", hours: 6, minPrice: 210, icon: "sparkles" },
  { id: "pesada", name: "Faxina pesada", description: "Janelas, azulejos, dentro do armário e da geladeira.", hours: 8, minPrice: 300, icon: "brush" },
  { id: "rapida", name: "Faxina rápida", description: "Só cozinha e banheiros, para manter a casa em dia.", hours: 4, minPrice: 140, icon: "chef" },
  { id: "pos-obra", name: "Pós-obra", description: "Tira pó de obra, tinta e cimento depois de reforma.", hours: 8, minPrice: 400, icon: "hammer" },
  { id: "roupa", name: "Passar roupa", description: "Passa e dobra as roupas da semana.", hours: 4, minPrice: 120, icon: "shirt" },
];

/** Serviços além da faxina, iguais à migração 20261230000000_novos_servicos: nascem desligados. */
export const NEW_TRADE_TYPES: ServiceType[] = [
  { id: "montagem", name: "Montagem de móveis", description: "Monta guarda-roupa, cama, rack e outros móveis.", hours: 3, minPrice: 120, icon: "drill", active: false },
  { id: "jardinagem", name: "Jardinagem", description: "Corta a grama, poda e tira o mato do jardim.", hours: 4, minPrice: 200, icon: "sprout", active: false },
  { id: "pintura", name: "Pintura", description: "Pinta paredes e teto. O preço é de um dia de trabalho.", hours: 8, minPrice: 320, icon: "roller", active: false },
  { id: "eletrica", name: "Eletricista", description: "Tomada, chuveiro, luminária, ventilador e disjuntor.", hours: 2, minPrice: 150, icon: "plug", active: false },
  { id: "encanador", name: "Encanador", description: "Vazamento, torneira, descarga e pia entupida.", hours: 2, minPrice: 150, icon: "droplets", active: false },
  { id: "reparos", name: "Marido de aluguel", description: "Quadro, prateleira, cortina, suporte de TV e pequenos consertos.", hours: 3, minPrice: 150, icon: "wrench", active: false },
  { id: "sofa-colchao", name: "Limpeza de sofá e colchão", description: "Lava sofá, colchão e cadeiras com máquina, na sua casa.", hours: 3, minPrice: 150, icon: "sofa", active: false },
  { id: "premium", name: "Faxina premium", description: "Diarista com antecedentes conferidos e experiência em casas de alto padrão.", hours: 8, minPrice: 420, icon: "gem", active: false },
  { id: "passeio-caes", name: "Passeio com cachorro", description: "Busca, passeia uma hora perto de casa e traz de volta.", hours: 1, minPrice: 40, icon: "dog", active: false },
];

// Catálogo vindo do banco (o painel cria e muda tipos); começa com a lista fixa.
let catalog: ServiceType[] = [...SERVICE_TYPES, ...NEW_TRADE_TYPES];

export function setServiceCatalog(list: ServiceType[]): void {
  if (list.length > 0) catalog = list;
}

/** Tipos ligados, na ordem do painel. */
export function activeServiceTypes(): ServiceType[] {
  return catalog.filter((type) => type.active !== false);
}

/** Tipos que um profissional pode oferecer: os ligados e os serviços além da faxina, mesmo desligados (a base se forma antes de a cliente ver). */
export function proServiceTypes(): ServiceType[] {
  return catalog.filter((type) => type.active !== false || isNewTrade(type.id));
}

export function serviceType(id: string | null | undefined): ServiceType | undefined {
  return catalog.find((type) => type.id === id) ?? SERVICE_TYPES.find((type) => type.id === id);
}

/** Limpeza entre um hóspede e outro. Só pela área de empresas: precisa do imóvel cadastrado e da hora limite. */
export const TURN_ID = "troca-hospede";

/** Na agenda só fica o nome do serviço. */
export const isTurn = (service: string | null | undefined) => Boolean(service) && (service === "Troca de hóspede" || service === serviceType(TURN_ID)?.name);

/** No máximo 2 faxinas por semana da mesma diarista para a mesma cliente. */
export const MAX_PER_CLIENT_WEEK = 2;

/**
 * Serviços da diarista: o que ela faz e quanto costuma cobrar, sempre a partir da lista oficial de tipos.
 * O preço de costume nunca fica abaixo do piso.
 */
export function normalizeServices(list: unknown, dailyRate?: number): Service[] {
  const stored = new Map<string, Partial<Service>>();
  if (Array.isArray(list)) for (const item of list as Partial<Service>[]) if (item && typeof item.id === "string") stored.set(item.id, item);
  // Quem ainda não escolheu se faz troca de hóspede recebe os pedidos, se já faz faxina rápida ou padrão (igual ao banco).
  const doesTurn = stored.size === 0 || ["rapida", "padrao"].some((id) => stored.has(id) && stored.get(id)!.enabled !== false);
  const services = proServiceTypes().map((type) => {
    const known = DEFAULT_SERVICES.find((item) => item.id === type.id);
    // O nome, a descrição, as horas e o ícone vêm do catálogo; o preço e o liga/desliga, da diarista.
    const base: Service = {
      id: type.id,
      name: type.name,
      description: type.description,
      hours: type.hours,
      icon: type.icon,
      price: known?.price ?? Math.round(type.minPrice * 1.2 / 10) * 10,
      enabled: known?.enabled ?? type.id === TURN_ID,
    };
    const saved = stored.get(base.id);
    const fallbackPrice = base.id === "padrao" && dailyRate ? dailyRate : base.price;
    const price = Number(saved?.price) || fallbackPrice;
    return { ...base, price: Math.max(type.minPrice, Math.min(2000, price)), enabled: saved ? saved.enabled !== false : stored.size === 0 ? base.enabled : type.id === TURN_ID && doesTurn };
  });
  if (!services.some((service) => service.enabled)) services[0] = { ...services[0]!, enabled: true };
  return services;
}

export function enabledServices(services: Service[]): Service[] {
  const list = services.filter((service) => service.enabled);
  return list.length > 0 ? list : services.slice(0, 1);
}

export function lowestPrice(services: Service[], fallback: number): number {
  const prices = enabledServices(services).map((service) => service.price);
  return prices.length > 0 ? Math.min(...prices) : fallback;
}

/** Hora de término a partir do início e da duração do serviço. */
export function endAfter(start: string, hours: number): string {
  const [h = 8, m = 0] = start.split(":").map(Number);
  const total = Math.min(h + hours, 23);
  return `${String(total).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Reputação pública de uma diarista, mostrada junto do lance. */
export interface ProCard {
  name: string;
  fullName: string;
  slug: string;
  /** Endereço da foto de perfil, se ela colocou. */
  photo?: string | null;
  neighborhoods: string[];
  /** Outras cidades que ela atende. */
  extraCities?: string[];
  rating: number | null;
  reviewCount: number;
  jobsDone: number;
  since: string;
  lastReview: string | null;
  /** Quantas clientes de antes do Lustrei recomendam. */
  references?: number;
  /** Cadastrou-se antes de a cidade abrir. */
  founder?: boolean;
  /** Quando a equipe conferiu o documento dela. Nulo: ainda não conferiu. */
  identityAt?: string | null;
  /** Aprovada pela equipe no Premium. */
  premium?: boolean;
}

export type BidStatus = "ativo" | "aceito" | "perdeu" | "retirado";

/** Pedido aberto visto pela diarista (sem telefone nem endereço da cliente). */
export interface ClientReviewItem {
  rating: number;
  tags: string[];
  quote: string;
  createdAt: string;
}

/** Reputação da cliente como as diaristas veem (sem dizer quem escreveu). */
export interface ClientRep {
  rating: number | null;
  reviewCount: number;
  jobsDone: number;
  since: string | null;
  quotes: ClientReviewItem[];
}

export function clientReviewFromRow(row: Record<string, unknown>): ClientReviewItem {
  return {
    rating: Number(row.rating ?? 0),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    quote: typeof row.quote === "string" ? row.quote : "",
    createdAt: typeof row.created_at === "string" ? row.created_at : "",
  };
}

export function clientRepFromRow(raw: unknown): ClientRep | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  return {
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    reviewCount: Number(row.review_count ?? 0),
    jobsDone: Number(row.jobs_done ?? 0),
    since: (row.since as string | null) ?? null,
    quotes: Array.isArray(row.quotes) ? (row.quotes as Record<string, unknown>[]).map(clientReviewFromRow) : [],
  };
}

/** O que a diarista pode marcar ao avaliar a cliente. */
export const CLIENT_REVIEW_TAGS = ["Pagou certinho", "Casa como descrita", "Educada", "Pontual", "Deixou material", "Volto com gosto"];

export interface FeedItem {
  id: string;
  clientName: string;
  client: ClientRep | null;
  /** Amigas que indicaram esta solicitação para ela. */
  sharedBy: string | null;
  /** A cliente pediu direto para esta diarista. */
  direct?: boolean;
  date: string;
  start: string;
  end: string;
  city: string;
  neighborhood: string;
  size: string;
  rooms: number;
  frequency: string;
  notes: string;
  house: HouseDetails | null;
  serviceId: string;
  service: string;
  minPrice: number;
  hours: number;
  expiresAt: string;
  status: RequestStatus | "expirado";
  bidCount: number;
  inMyArea: boolean;
  /** Pedido de morador de um prédio em que ela está no grupo. */
  building?: string | null;
  /** O Lustrei chamou para um dia que ela não marcou como livre. */
  offDay?: boolean;
  mine: { price: number; message: string; status: BidStatus } | null;
  createdAt: string;
}

/** Início da semana (segunda-feira) de uma data, para o limite por cliente. */
export function weekKey(key: string): string {
  const weekday = weekdayOf(key);
  return addDays(key, weekday === 0 ? -6 : 1 - weekday);
}

export function sameCity(a: string, b: string): boolean {
  const norm = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  return norm(a) !== "" && norm(a) === norm(b);
}

export const REVIEW_TAGS = ["Pontual", "Caprichosa", "Simpática", "Organizada"];

/** Preço do plano mensal, o mesmo usado pela cobrança no servidor. */
export const PLAN_PRICE = Number(import.meta.env.VITE_PLAN_PRICE ?? 59) || 59;
export const TRIAL_DAYS = 7;

// ---------- Datas (sempre no fuso de quem usa o app) ----------

const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEKDAYS_LONG = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function toKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12);
}

export function todayKey(): string {
  return toKey(new Date());
}

export function addDays(key: string, days: number): string {
  const date = fromKey(key);
  date.setDate(date.getDate() + days);
  return toKey(date);
}

export function weekdayOf(key: string): number {
  return fromKey(key).getDay();
}

export function daysBetween(fromKeyValue: string, toKeyValue: string): number {
  return Math.round((fromKey(toKeyValue).getTime() - fromKey(fromKeyValue).getTime()) / 86_400_000);
}

export interface DayInfo {
  key: string;
  weekdayShort: string;
  day: string;
  monthShort: string;
  long: string;
  short: string;
}

export function dayInfo(key: string): DayInfo {
  const date = fromKey(key);
  const weekday = date.getDay();
  const month = MONTHS[date.getMonth()] ?? "";
  return {
    key,
    weekdayShort: WEEKDAYS_SHORT[weekday] ?? "",
    day: String(date.getDate()),
    monthShort: month.slice(0, 3),
    long: `${WEEKDAYS_LONG[weekday]}, ${date.getDate()} de ${month}`,
    short: `${WEEKDAYS_LONG[weekday]}, ${date.getDate()}`,
  };
}

/** "Hoje", "Amanhã" ou "Quinta, 24". */
/** "hoje, às 23h", "amanhã, às 8h30" ou "26/12, às 8h". */
export function momentText(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const sameDay = (other: Date) => at.toDateString() === other.toDateString();
  const now = new Date();
  const when = sameDay(now) ? "hoje" : sameDay(new Date(now.getTime() + 864e5)) ? "amanhã" : at.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return `${when}, às ${at.getHours()}h${at.getMinutes() ? String(at.getMinutes()).padStart(2, "0") : ""}`;
}

export function relativeDay(key: string): string {
  const diff = daysBetween(todayKey(), key);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  if (diff === -1) return "Ontem";
  return dayInfo(key).short;
}

/** "8:00" a partir de "08:00". */
export function hour(time: string): string {
  return time.replace(/^0(\d)/, "$1").slice(0, 5);
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
}

// ---------- Dinheiro ----------

export function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export function formatBRLShort(value: number): string {
  return `R$ ${Math.round(value).toLocaleString("pt-BR")}`;
}

// ---------- Texto ----------

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

export const RESERVED_SLUGS = new Set([
  "api", "diarista", "entrar", "sair", "demo", "guia", "termos", "privacidade", "precos", "ajuda", "admin", "app", "assets", "static", "login", "cadastro", "conta", "lustrei", "suporte", "contato", "blog", "indicacao", "pedir", "pedido", "novo-pin", "pin", "minha-conta", "amigas", "sou-diarista", "agenda-gratis", "diaristas", "comecar", "empresas", "negocios", "meu-negocio", "parceiro", "parceiros", "referencia", "acompanhar", "avisos", "comprovante", "temporada", "excluir-conta", "codigo-de-conduta", "denuncia", "denuncias",
]);

export function validSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug) && !RESERVED_SLUGS.has(slug);
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

const SMALL_WORDS = new Set(["da", "de", "do", "das", "dos", "e"]);

/** Nome como aparece para as clientes: sem e-mail no lugar do nome, e sem TUDO MAIÚSCULO ou tudo minúsculo. */
export function shownName(name: string): string {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean || clean.includes("@")) return "Diarista";
  if (clean !== clean.toUpperCase() && clean !== clean.toLowerCase()) return clean;
  return clean
    .toLowerCase()
    .split(" ")
    .map((word, index) => (index > 0 && SMALL_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

export function initialOf(name: string): string {
  return (name.trim().slice(0, 1) || "?").toUpperCase();
}

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** Formata (11) 91234-5678 enquanto a pessoa digita. */
/** DDDs que existem no Brasil. */
const AREA_CODES = new Set(
  "11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split(" "),
);

/** Número brasileiro sem o +55 nem o zero na frente (o celular costuma preencher sozinho com +55). */
export function nationalDigits(value: string): string {
  let d = onlyDigits(value);
  if (d.startsWith("55") && (value.includes("+") || d.length >= 13)) d = d.slice(2);
  return d.replace(/^0+/, "");
}

/** O que está errado no celular, em palavras simples. Vazio quando pode ser um celular de verdade. */
export function mobileProblem(value: string): string {
  const d = nationalDigits(value);
  if (d.length === 0) return "Escreva o celular com DDD.";
  if (d.length === 8 || (d.length === 9 && d[0] === "9")) return "Faltou o DDD. Em São Paulo é 11.";
  if (d.length >= 2 && !AREA_CODES.has(d.slice(0, 2))) return `O DDD ${d.slice(0, 2)} não existe. Em São Paulo é 11.`;
  if (d.length >= 3 && d[2] !== "9") return "Celular começa com 9 depois do DDD. Confira o número.";
  if (d.length < 11) return "Está faltando número. São 11 com o DDD, por exemplo (11) 91234-5678.";
  if (d.length > 11) return "Tem número a mais. São 11 com o DDD.";
  if (/^(\d)\1{7}$/.test(d.slice(3)) || d.slice(3) === "12345678") return "Esse número parece de exemplo. Escreva o seu.";
  return "";
}

/** Celular ou fixo, com DDD. */
export function phoneProblem(value: string): string {
  const d = nationalDigits(value);
  if (d.length === 0) return "Escreva o telefone com DDD.";
  if (d.length >= 10 && AREA_CODES.has(d.slice(0, 2)) && /^[2-5]/.test(d.slice(2)) && !/^(\d)\1{7}$/.test(d.slice(2))) return d.length === 10 ? "" : "Tem número a mais.";
  return mobileProblem(value);
}

export const isMobile = (value: string | null | undefined): boolean => Boolean(value) && !mobileProblem(value!);
export const telLink = (value: string): string => `tel:+55${nationalDigits(value)}`;

export function maskPhone(value: string): string {
  const d = nationalDigits(value).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function validPhone(value: string): boolean {
  const d = onlyDigits(value);
  return d.length === 10 || d.length === 11;
}

export function referencesText(count: number): string {
  return count === 1 ? "1 cliente antiga recomenda" : `${count} clientes antigas recomendam`;
}

/** Link do WhatsApp para um número brasileiro (ou sem número, para escolher o contato). */
export function whatsappLink(phone: string | null | undefined, text: string): string {
  const digits = onlyDigits(phone ?? "");
  const target = digits.length >= 10 ? (digits.startsWith("55") && digits.length > 11 ? digits : `55${digits}`) : "";
  return `https://wa.me/${target}?text=${encodeURIComponent(text)}`;
}

export function openExternal(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}

export function validCpf(value: string): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i += 1) sum += Number(cpf[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

export function maskCpf(value: string): string {
  const d = onlyDigits(value).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
}

export function getPublicLink(slug: string): string {
  const origin = publicOrigin();
  return `${origin}/${slug}`;
}

// ---------- Pix (BR Code estático, padrão do Banco Central) ----------

export function normalizePixKey(key: string, type: PixKeyType): string {
  const trimmed = key.trim();
  if (type === "cpf") return onlyDigits(trimmed);
  if (type === "celular") {
    const d = onlyDigits(trimmed);
    return d.startsWith("55") && d.length > 11 ? `+${d}` : `+55${d}`;
  }
  if (type === "email") return trimmed.toLowerCase();
  return trimmed.toLowerCase();
}

export function validPixKey(key: string, type: PixKeyType): boolean {
  const trimmed = key.trim();
  if (type === "cpf") return validCpf(trimmed);
  if (type === "celular") return validPhone(trimmed);
  if (type === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed);
}

function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

function pixText(value: string, max: number): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, max);
}

export function buildPixPayload(key: string, amount: number, name: string, city = "SAO PAULO", txid = "LUSTREI"): string {
  const merchant = tlv("00", "br.gov.bcb.pix") + tlv("01", key);
  const partial =
    tlv("00", "01") +
    tlv("26", merchant) +
    tlv("52", "0000") +
    tlv("53", "986") +
    (amount > 0 ? tlv("54", amount.toFixed(2)) : "") +
    tlv("58", "BR") +
    tlv("59", pixText(name, 25) || "LUSTREI") +
    tlv("60", pixText(city, 15) || "SAO PAULO") +
    tlv("62", tlv("05", txid.replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***")) +
    "6304";
  return `${partial}${crc16(partial)}`;
}

// ---------- Plano ----------

export interface PlanInfo {
  status: PlanStatus;
  active: boolean;
  /** Dias até o fim do teste ou do período pago. Negativo se já venceu. */
  daysLeft: number;
  until: string | null;
  label: string;
  /** Pré-lançamento: os dias grátis só começam no primeiro preço enviado ou na primeira faxina fechada. */
  prelaunch?: boolean;
  /** Só faz serviço ainda desligado no painel: os dias grátis estão parados até ele abrir. */
  paused?: boolean;
}

export function planInfo(profile: Pick<Profile, "planStatus" | "trialEndsAt" | "paidUntil"> & Partial<Pick<Profile, "paymentIssue" | "cancelAt" | "launch" | "blockedAt" | "trialPausedAt">> | null): PlanInfo {
  if (!profile) return { status: "trial", active: false, daysLeft: 0, until: null, label: "" };
  if (profile.blockedAt) {
    return { status: profile.planStatus, active: false, daysLeft: 0, until: null, label: "Sua conta está suspensa. Fale com o suporte do Lustrei." };
  }
  if (profile.launch) {
    return { status: "trial", active: true, daysLeft: 999, until: null, prelaunch: true, label: `Grátis: seus ${profile.launch.founderDays} dias ainda não começaram` };
  }
  const today = todayKey();
  const paidUntil = profile.paidUntil?.slice(0, 10) ?? null;
  if (profile.planStatus === "trial" && profile.trialPausedAt && !(paidUntil && paidUntil >= today)) {
    return { status: "trial", active: true, daysLeft: 999, until: null, paused: true, label: "Grátis: seus dias só começam quando o seu serviço abrir para as clientes" };
  }
  const trialUntil = profile.trialEndsAt ? toKey(new Date(profile.trialEndsAt)) : null;
  const short = (key: string) => dayInfo(key).long.split(", ")[1];
  if (paidUntil && paidUntil >= today && profile.planStatus === "overdue") {
    // A renovação falhou, mas ainda está na folga: continua recebendo até pagar ou vencer.
    return { status: "overdue", active: true, daysLeft: daysBetween(today, paidUntil), until: paidUntil, label: `O pagamento do plano não passou. Você recebe pedidos até ${short(paidUntil)}.` };
  }
  if (paidUntil && paidUntil >= today && profile.planStatus !== "canceled") {
    const daysLeft = daysBetween(today, paidUntil);
    if (profile.cancelAt) return { status: "canceled", active: true, daysLeft, until: paidUntil, label: `Plano cancelado. Vale até ${short(paidUntil)}.` };
    return { status: "active", active: true, daysLeft, until: paidUntil, label: `Plano em dia até ${short(paidUntil)}` };
  }
  if (profile.planStatus === "trial" && trialUntil && trialUntil >= today) {
    const daysLeft = daysBetween(today, trialUntil);
    return {
      status: "trial",
      active: true,
      daysLeft,
      until: trialUntil,
      label: daysLeft === 0 ? "Seus dias grátis acabam hoje" : daysLeft === 1 ? "Falta 1 dia grátis" : `Faltam ${daysLeft} dias grátis`,
    };
  }
  if (paidUntil && profile.planStatus === "canceled" && paidUntil >= today) {
    return { status: "canceled", active: true, daysLeft: daysBetween(today, paidUntil), until: paidUntil, label: "Plano cancelado. Vale até o fim do mês já pago." };
  }
  return {
    status: profile.planStatus === "canceled" ? "canceled" : "overdue",
    active: false,
    daysLeft: paidUntil ? daysBetween(today, paidUntil) : trialUntil ? daysBetween(today, trialUntil) : 0,
    until: paidUntil ?? trialUntil,
    label: "Pedidos novos pausados. A agenda continua grátis. Pague o plano para voltar a responder.",
  };
}

// ---------- Contas ----------

/** O que entra para a diarista: paga pelo app, já sem a taxa; direto da cliente, o valor inteiro. */
export const proGets = (job: Pick<Job, "value" | "appPay">): number => job.appPay?.amount ?? (job.value || 0);
/** Quando o dinheiro chegou. Pelo app, só quando o Lustrei fez o Pix. */
export const payBy = (job: Pick<Job, "appPay">): string => (job.appPay ? new Date(`${job.appPay.by}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long" }) : "");
const receivedAt = (job: Job): string | null => (job.appPay ? job.appPay.paidAt : job.status === "paga" ? job.paidAt : null);

export interface Earnings {
  total: number;
  count: number;
  bars: { key: string; label: string; value: number }[];
}

export function getEarnings(jobs: Job[], days = 7): Earnings {
  const today = todayKey();
  const keys = Array.from({ length: days }, (_, index) => addDays(today, index - (days - 1)));
  const paid = jobs.filter((job) => receivedAt(job));
  const byDay = new Map<string, number>();
  for (const job of paid) {
    const key = toKey(new Date(receivedAt(job)!));
    byDay.set(key, (byDay.get(key) ?? 0) + proGets(job));
  }
  const bars = keys.map((key, index) => ({
    key,
    label: index === days - 1 ? "Hoje" : dayInfo(key).weekdayShort,
    value: byDay.get(key) ?? 0,
  }));
  const inRange = paid.filter((job) => keys.includes(toKey(new Date(receivedAt(job)!))));
  return { total: inRange.reduce((sum, job) => sum + proGets(job), 0), count: inRange.length, bars };
}

export interface ToReceive {
  /** Faxinas de hoje em diante, ainda não pagas. */
  scheduled: { total: number; count: number };
  /** Parte das marcadas que cai nos próximos 7 dias (hoje incluso). */
  nextWeek: { total: number; count: number };
  /** Faxinas de dias que já passaram e ainda não foram pagas. */
  overdue: { total: number; count: number; first: Job | null };
  /** Já feitas e pagas no app: o Lustrei ainda vai fazer o Pix. */
  fromLustrei: { total: number; count: number };
}

export function getToReceive(jobs: Job[]): ToReceive {
  const today = todayKey();
  const weekEnd = addDays(today, 6);
  const open = jobs.filter((job) => job.status === "esperando" || job.status === "confirmada");
  const sum = (list: Job[]) => ({ total: list.reduce((total, job) => total + proGets(job), 0), count: list.length });
  const scheduled = open.filter((job) => job.date >= today);
  const overdue = open.filter((job) => job.date < today && !job.appPay).sort((a, b) => a.date.localeCompare(b.date));
  return {
    scheduled: sum(scheduled),
    nextWeek: sum(scheduled.filter((job) => job.date <= weekEnd)),
    overdue: { ...sum(overdue), first: overdue[0] ?? null },
    fromLustrei: sum(jobs.filter((job) => job.appPay && !job.appPay.paidAt && (job.status === "paga" || job.date < today) && job.status !== "falta" && job.status !== "cancelada")),
  };
}

export function ratingSummary(reviews: Review[]): { average: string; count: number } {
  if (reviews.length === 0) return { average: "Novo", count: 0 };
  const avg = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
  return { average: avg.toFixed(1).replace(".", ","), count: reviews.length };
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
