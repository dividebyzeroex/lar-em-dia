export const DEMO_STORAGE_KEY = "lustrei-demo-v1";

export type JobStatus = "confirmada" | "esperando" | "falta" | "paga";
export type RequestStatus = "novo" | "aceito" | "recusado";
export type ClientStep =
  | "inicio"
  | "dia"
  | "hora"
  | "confirmar"
  | "pronto"
  | "vespera"
  | "depois"
  | "repetir"
  | "repetido";

export type ServiceIcon = "sparkles" | "brush" | "hammer" | "shirt" | "chef";

export interface Service {
  id: string;
  name: string;
  description: string;
  hours: number;
  price: number;
  enabled: boolean;
  icon: ServiceIcon;
}

export interface Profile {
  registered: boolean;
  name: string;
  phone: string;
  neighborhoods: string[];
  dailyRate: number;
  pixKey: string;
  slug: string;
  services: Service[];
}

export const DEFAULT_SERVICES: Service[] = [
  { id: "padrao", name: "Faxina padrão", description: "Limpa a casa toda: chão, pó, cozinha e banheiros.", hours: 6, price: 180, enabled: true, icon: "sparkles" },
  { id: "pesada", name: "Faxina pesada", description: "Janelas, azulejos, dentro do armário e da geladeira.", hours: 8, price: 240, enabled: true, icon: "brush" },
  { id: "rapida", name: "Faxina rápida", description: "Só cozinha e banheiros, para manter a casa em dia.", hours: 4, price: 120, enabled: false, icon: "chef" },
  { id: "pos-obra", name: "Pós-obra", description: "Tira pó de obra, tinta e cimento depois de reforma.", hours: 8, price: 320, enabled: false, icon: "hammer" },
  { id: "roupa", name: "Passar roupa", description: "Passa e dobra as roupas da semana.", hours: 4, price: 100, enabled: false, icon: "shirt" },
];

export function enabledServices(profile: Profile): Service[] {
  const list = profile.services.filter((service) => service.enabled);
  return list.length > 0 ? list : profile.services.slice(0, 1);
}

export function lowestPrice(profile: Profile): number {
  return Math.min(...enabledServices(profile).map((service) => service.price));
}

export interface Job {
  id: string;
  requestId?: string;
  clientName: string;
  dayKey: string;
  dayLabel: string;
  time: string;
  endTime: string;
  address: string;
  neighborhood: string;
  value: number;
  status: JobStatus;
  size: string;
  rooms: number;
  frequency: string;
  arrived: boolean;
  paid: boolean;
  colleague?: string;
  service?: string;
}

export interface BookingRequest {
  id: string;
  name: string;
  phone: string;
  dayKey: string;
  dayLabel: string;
  time: string;
  endTime: string;
  neighborhood: string;
  size: string;
  rooms: number;
  frequency: string;
  value: number;
  status: RequestStatus;
  createdAt: string;
  service?: string;
}

export interface ClientFlow {
  step: ClientStep;
  touches: number;
  showTouchGuide: boolean;
  dayKey: string;
  dayLabel: string;
  time: string;
  endTime: string;
  size: string;
  frequency: string;
  name: string;
  phone: string;
  rating: number;
  lastRequestId?: string;
  serviceId?: string;
}

export interface Review {
  name: string;
  rating: number;
  quote: string;
  tags?: string[];
}

export interface DemoState {
  profile: Profile;
  jobs: Job[];
  requests: BookingRequest[];
  client: ClientFlow;
  planPaid: boolean;
  blockedDays: string[];
  newReviews: Review[];
}

export interface DemoDay {
  key: string;
  weekday: string;
  day: string;
  month: string;
  label: string;
  available: boolean;
}

export const WEEK_DAYS: DemoDay[] = [
  { key: "2026-12-21", weekday: "Seg", day: "21", month: "dez", label: "Segunda, 21 de dezembro", available: true },
  { key: "2026-12-22", weekday: "Ter", day: "22", month: "dez", label: "Terça, 22 de dezembro", available: true },
  { key: "2026-12-23", weekday: "Qua", day: "23", month: "dez", label: "Quarta, 23 de dezembro", available: true },
  { key: "2026-12-24", weekday: "Qui", day: "24", month: "dez", label: "Quinta, 24 de dezembro", available: true },
  { key: "2026-12-25", weekday: "Sex", day: "25", month: "dez", label: "Sexta, 25 de dezembro", available: true },
  { key: "2026-12-26", weekday: "Sáb", day: "26", month: "dez", label: "Sábado, 26 de dezembro", available: true },
  { key: "2026-12-27", weekday: "Dom", day: "27", month: "dez", label: "Domingo, 27 de dezembro", available: true },
];

export const CLIENT_DAYS: DemoDay[] = [
  { key: "2026-12-22", weekday: "Ter", day: "22", month: "dez", label: "Terça, 22", available: false },
  { key: "2026-12-23", weekday: "Qua", day: "23", month: "dez", label: "Quarta, 23", available: true },
  { key: "2026-12-24", weekday: "Qui", day: "24", month: "dez", label: "Quinta, 24", available: false },
  { key: "2026-12-25", weekday: "Sex", day: "25", month: "dez", label: "Sexta, 25", available: true },
  { key: "2026-12-26", weekday: "Sáb", day: "26", month: "dez", label: "Sábado, 26", available: true },
  { key: "2026-12-27", weekday: "Dom", day: "27", month: "dez", label: "Domingo, 27", available: false },
  { key: "2026-12-28", weekday: "Seg", day: "28", month: "dez", label: "Segunda, 28", available: false },
  { key: "2026-12-29", weekday: "Ter", day: "29", month: "dez", label: "Terça, 29", available: true },
  { key: "2026-12-30", weekday: "Qua", day: "30", month: "dez", label: "Quarta, 30", available: true },
  { key: "2026-12-31", weekday: "Qui", day: "31", month: "dez", label: "Quinta, 31", available: false },
  { key: "2027-01-01", weekday: "Sex", day: "1", month: "jan", label: "Sexta, 1", available: true },
  { key: "2027-01-02", weekday: "Sáb", day: "2", month: "jan", label: "Sábado, 2", available: true },
  { key: "2027-01-03", weekday: "Dom", day: "3", month: "jan", label: "Domingo, 3", available: false },
  { key: "2027-01-04", weekday: "Seg", day: "4", month: "jan", label: "Segunda, 4", available: true },
];

export const CLIENT_TIMES = [
  { time: "8:00", endTime: "14:00", label: "Manhã cedo" },
  { time: "9:00", endTime: "15:00", label: "Manhã" },
  { time: "13:00", endTime: "18:00", label: "Tarde" },
];

export const HOUSE_SIZES = [
  { label: "Pequena", rooms: 2, note: "até 2 cômodos" },
  { label: "Média", rooms: 3, note: "3 ou 4 cômodos" },
  { label: "Grande", rooms: 5, note: "5 cômodos ou mais" },
];

export const FREQUENCIES = ["Só uma vez", "Toda semana", "A cada 15 dias"];

export const COLLEAGUES = [
  { name: "Joana Lima", initial: "J", rating: "4,9", line: "Atende Vila Nova · chega no horário" },
  { name: "Rita Alves", initial: "R", rating: "4,8", line: "Atende Jardim · capricha nos detalhes" },
  { name: "Sônia Reis", initial: "S", rating: "4,7", line: "Atende Centro · tem carro próprio" },
];

export const REVIEWS: Review[] = [
  { name: "Paulo", rating: 5, quote: "Chega no horário e deixa tudo brilhando." },
  { name: "Ana", rating: 5, quote: "Confio na Maria. Minha casa fica leve." },
  { name: "Carla", rating: 5, quote: "Explicou tudo e foi muito cuidadosa." },
];

export function createSeedState(): DemoState {
  return {
    profile: {
      registered: true,
      name: "Maria Souza",
      phone: "(11) 90000-0000",
      neighborhoods: ["Jardim", "Vila Nova"],
      dailyRate: 180,
      pixKey: "maria.exemplo@lustrei.test",
      slug: "maria",
      services: DEFAULT_SERVICES,
    },
    jobs: [
      {
        id: "ana-hoje",
        clientName: "Ana",
        dayKey: "2026-12-21",
        dayLabel: "Segunda, 21",
        time: "8:00",
        endTime: "14:00",
        address: "Rua das Acácias, 120",
        neighborhood: "Jardim",
        value: 180,
        status: "confirmada",
        size: "Média",
        rooms: 3,
        frequency: "Toda semana",
        arrived: false,
        paid: false,
        service: "Faxina padrão",
      },
      {
        id: "paulo-amanha",
        clientName: "Paulo",
        dayKey: "2026-12-22",
        dayLabel: "Terça, 22",
        time: "8:00",
        endTime: "13:00",
        address: "Rua do Bosque, 45",
        neighborhood: "Vila Nova",
        value: 160,
        status: "esperando",
        size: "Pequena",
        rooms: 2,
        frequency: "A cada 15 dias",
        arrived: false,
        paid: false,
        service: "Faxina rápida",
      },
      {
        id: "ana-quinta",
        clientName: "Ana",
        dayKey: "2026-12-24",
        dayLabel: "Quinta, 24",
        time: "8:00",
        endTime: "14:00",
        address: "Rua das Acácias, 120",
        neighborhood: "Jardim",
        value: 180,
        status: "confirmada",
        size: "Média",
        rooms: 3,
        frequency: "Toda semana",
        arrived: false,
        paid: false,
      },
    ],
    requests: [
      {
        id: "carla-sexta",
        name: "Carla",
        phone: "(11) 97777-0000",
        dayKey: "2026-12-25",
        dayLabel: "Sexta-feira, 25",
        time: "9:00",
        endTime: "15:00",
        neighborhood: "Jardim",
        size: "Média",
        rooms: 3,
        frequency: "A cada 15 dias",
        value: 240,
        status: "novo",
        createdAt: "2026-12-21T07:30:00",
        service: "Faxina pesada",
      },
    ],
    client: {
      step: "inicio",
      touches: 0,
      showTouchGuide: true,
      dayKey: "",
      dayLabel: "",
      time: "",
      endTime: "",
      size: "Média",
      frequency: "Só uma vez",
      name: "Beatriz",
      phone: "(11) 98888-0000",
      rating: 0,
    },
    planPaid: false,
    blockedDays: [],
    newReviews: [],
  };
}

export function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export function formatBRLShort(value: number): string {
  return `R$ ${Math.round(value).toLocaleString("pt-BR")}`;
}

export function getPublicLink(slug = "maria"): string {
  if (typeof window === "undefined") return `https://lustrei.example/${slug}`;
  return `${window.location.origin}/${slug}`;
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

export function buildPixPayload(key: string, amount: number, name: string): string {
  const merchant = tlv("00", "BR.GOV.BCB.PIX") + tlv("01", key);
  const partial =
    tlv("00", "01") +
    tlv("26", merchant) +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", amount.toFixed(2)) +
    tlv("58", "BR") +
    tlv("59", name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").slice(0, 25)) +
    tlv("60", "SAO PAULO") +
    tlv("62", tlv("05", "LUSTREI")) +
    "6304";
  return `${partial}${crc16(partial)}`;
}

export function getEarnings(state: DemoState): { total: number; count: number; bars: number[] } {
  const paidJobs = state.jobs.filter((job) => job.paid);
  const extra = paidJobs.reduce((sum, job) => sum + job.value, 0);
  return {
    total: 720 + extra,
    count: 4 + paidJobs.length,
    bars: [180, 0, 180, 180, 0, 180, paidJobs.some((job) => job.id === "ana-hoje") ? 180 : 0],
  };
}

export interface ClientInfo {
  slug: string;
  name: string;
  initial: string;
  tone: "manga" | "turquoise" | "goiaba";
  since: string;
  days: string;
  address: string;
  cleanings: number;
  received: number;
  rating: string;
  note: string;
  warning?: string;
  history: { date: string; value: number }[];
}

export const CLIENTS: ClientInfo[] = [
  {
    slug: "ana",
    name: "Ana",
    initial: "A",
    tone: "manga",
    since: "Cliente desde março",
    days: "Segunda e quinta, 8h",
    address: "Rua das Acácias, 120 · Jardim",
    cleanings: 64,
    received: 11520,
    rating: "5,0",
    note: "Tem um cachorro calmo, o Biscoito. A chave fica com o porteiro.",
    warning: "A casa da Ana já tem 2 dias por semana. Um terceiro dia pode virar vínculo de empregada doméstica.",
    history: [
      { date: "Quinta, 17 de dezembro", value: 180 },
      { date: "Segunda, 14 de dezembro", value: 180 },
      { date: "Quinta, 10 de dezembro", value: 180 },
    ],
  },
  {
    slug: "paulo",
    name: "Paulo",
    initial: "P",
    tone: "turquoise",
    since: "Cliente desde agosto",
    days: "Terça, a cada 15 dias",
    address: "Rua do Bosque, 45 · Vila Nova",
    cleanings: 9,
    received: 1440,
    rating: "4,9",
    note: "Apartamento pequeno. Prefere produtos sem cheiro forte.",
    history: [
      { date: "Terça, 8 de dezembro", value: 160 },
      { date: "Terça, 24 de novembro", value: 160 },
    ],
  },
  {
    slug: "carla",
    name: "Carla",
    initial: "C",
    tone: "goiaba",
    since: "Cliente nova",
    days: "Ainda sem dia fixo",
    address: "Jardim · endereço combinado no pedido",
    cleanings: 0,
    received: 0,
    rating: "Novo",
    note: "Chegou pelo seu link.",
    history: [],
  },
];

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
