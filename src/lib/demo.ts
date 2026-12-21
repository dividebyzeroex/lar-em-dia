// Dados de exemplo da demonstração. As datas acompanham o dia de hoje.
import { addDays, DEFAULT_SERVICES, DEFAULT_SLOTS, normalizeServices, todayKey, type BookingRequest, type Client, type Job, type Profile, type Review } from "./model";
import type { AppData } from "./backend";

export const DEMO_STORAGE_KEY = "lustrei-demo-v2";
export const DEMO_SLUG = "maria";

function at(dayOffset: number, hourValue: number): string {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hourValue, 0, 0, 0);
  return date.toISOString();
}

export function createSeed(): AppData {
  const today = todayKey();
  const profile: Profile = {
    id: "demo",
    name: "Maria Souza",
    phone: "(11) 90000-0000",
    slug: DEMO_SLUG,
    neighborhoods: ["Jardim", "Vila Nova"],
    dailyRate: 180,
    pixKey: "maria.exemplo@lustrei.test",
    pixKeyType: "email",
    pixCity: "São Paulo",
    workDays: [1, 2, 3, 4, 5, 6],
    slots: DEFAULT_SLOTS,
    maxPerDay: 1,
    colleagues: [
      { name: "Joana Lima", phone: "(11) 90000-0001", note: "Atende Vila Nova · chega no horário" },
      { name: "Rita Alves", phone: "(11) 90000-0002", note: "Atende Jardim · capricha nos detalhes" },
    ],
    services: DEFAULT_SERVICES.map((service) => ({ ...service })),
    planStatus: "trial",
    trialEndsAt: at(14, 23),
    paidUntil: null,
    createdAt: at(-30, 9),
  };

  const clients: Client[] = [
    { id: "c-ana", name: "Ana", phone: "(11) 90000-1000", address: "Rua das Acácias, 120", neighborhood: "Jardim", notes: "Tem um cachorro calmo, o Biscoito. A chave fica com o porteiro.", createdAt: at(-280, 9) },
    { id: "c-paulo", name: "Paulo", phone: "(11) 90000-2000", address: "Rua do Bosque, 45", neighborhood: "Vila Nova", notes: "Apartamento pequeno. Prefere produtos sem cheiro forte.", createdAt: at(-130, 9) },
  ];

  const base = { requestId: null, arrivedAt: null, colleague: null, notes: "" };
  const ana = { clientId: "c-ana", clientName: "Ana", clientPhone: clients[0]!.phone, address: clients[0]!.address, neighborhood: "Jardim", value: 180, size: "Média", rooms: 3, frequency: "Toda semana", start: "08:00", end: "14:00", service: "Faxina padrão" };
  const paulo = { clientId: "c-paulo", clientName: "Paulo", clientPhone: clients[1]!.phone, address: clients[1]!.address, neighborhood: "Vila Nova", value: 160, size: "Pequena", rooms: 2, frequency: "A cada 15 dias", start: "08:00", end: "13:00", service: "Faxina padrão" };

  const jobs: Job[] = [
    { ...base, ...ana, id: "j-ana-7", date: addDays(today, -7), status: "paga", paidAt: at(-7, 14) },
    { ...base, ...ana, id: "j-ana-4", date: addDays(today, -4), status: "paga", paidAt: at(-4, 14) },
    { ...base, ...paulo, id: "j-paulo-6", date: addDays(today, -6), status: "paga", paidAt: at(-6, 13) },
    { ...base, ...ana, id: "j-ana-3", date: addDays(today, -3), status: "paga", paidAt: at(-3, 14) },
    { ...base, ...ana, id: "j-ana-hoje", date: today, status: "confirmada", paidAt: null },
    { ...base, ...paulo, id: "j-paulo-amanha", date: addDays(today, 1), status: "esperando", paidAt: null },
    { ...base, ...ana, id: "j-ana-3d", date: addDays(today, 3), status: "confirmada", paidAt: null },
  ];

  const requests: BookingRequest[] = [
    {
      id: "r-carla",
      name: "Carla",
      phone: "(11) 97777-0000",
      date: addDays(today, 4),
      start: "09:00",
      end: "17:00",
      address: "",
      neighborhood: "Jardim",
      size: "Média",
      rooms: 3,
      frequency: "A cada 15 dias",
      value: 240,
      notes: "",
      service: "Faxina pesada",
      status: "novo",
      createdAt: at(0, 7),
    },
  ];

  const reviews: Review[] = [
    { id: "rv-1", name: "Paulo", rating: 5, quote: "Chega no horário e deixa tudo brilhando.", tags: ["Pontual"], createdAt: at(-20, 18) },
    { id: "rv-2", name: "Ana", rating: 5, quote: "Confio na Maria. Minha casa fica leve.", tags: ["Caprichosa"], createdAt: at(-40, 18) },
    { id: "rv-3", name: "Carla", rating: 5, quote: "Explicou tudo e foi muito cuidadosa.", tags: [], createdAt: at(-60, 18) },
  ];

  return { profile, clients, jobs, requests, reviews, blockedDays: [] };
}

export function readDemo(): AppData {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppData;
      if (parsed && Array.isArray(parsed.jobs) && parsed.profile) {
        // Demonstrações salvas antes dos serviços ganham a lista padrão.
        parsed.profile.services = normalizeServices(parsed.profile.services, parsed.profile.dailyRate);
        return parsed;
      }
    }
  } catch {
    // Dados estranhos: recomeça a demonstração.
  }
  const seed = createSeed();
  writeDemo(seed);
  return seed;
}

export function writeDemo(data: AppData): void {
  window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(data));
}
