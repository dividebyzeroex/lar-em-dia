// Regras novas de cobrança pelo Lustrei (proposta de 29/12/2026, ainda na versão de teste):
// a cliente paga no app, a diarista recebe o valor menos a taxa, a desistência tem prazos
// e só perfil completo recebe pedidos. Os números ficam aqui para mudar num lugar só.
import type { Review } from "./model";

/** A partir deste dia, só perfil completo dá lance e aparece na lista. */
export const PROFILE_RULES_FROM = "2027-01-15";
export const MIN_REFERENCES = 2;
export const MIN_RATING = 4.6;
/** A nota só entra na regra depois desta quantidade de avaliações no Lustrei. */
export const REVIEWS_BEFORE_RATING = 5;

const cents = (value: number) => Math.round(value * 100) / 100;

// ---------- Taxa e preço (todos os números para ajustar ficam aqui) ----------
// O preço da diarista é o lance. A taxa do Lustrei sai do lance e nunca fica abaixo de 10%.
// O preço dinâmico entra por cima do lance, no que a cliente paga: metade do acréscimo vai
// para a diarista, para valer a pena pegar faxina para hoje. O mesmo cálculo está no banco
// (public.pay_quote, migração 20261230000000) e é o do banco que vale na cobrança.

export const FEE = {
  /** Nunca abaixo disto. */
  minPct: 10,
  /** Pedido comum, cliente que o Lustrei trouxe. */
  basePct: 15,
  /** Pedido direto pela página da diarista: a cliente é dela. */
  ownClientPct: 10,
  /** Categoria Premium (clientes de alto padrão). */
  premiumPct: 20,
  maxPct: 25,
} as const;

/** Taxa única que a diarista paga para entrar no Premium; cobre a checagem de antecedentes e documentos.
 *  Sugestão, a definir. A mensalidade do Premium só começa quando houver clientes premium pedindo. */
export const PREMIUM_ENTRY_FEE = 120;
/** Id do serviço Premium em service_types (o mesmo da tarefa que cria a categoria). */
export const PREMIUM_SERVICE_ID = "premium";

/** Liga a cobrança pelo app na tela. O banco também precisa de pay_in_app = 1. */
export const PAY_IN_APP = (import.meta.env.VITE_PAGAMENTO_APP as string | undefined) === "1";

/** Acréscimo no preço para a cliente, conforme a procura. */
export const DEMAND = {
  todayPct: 20,
  tomorrowPct: 10,
  weekendPct: 10,
  /** Parte do acréscimo que vai para a diarista. */
  proSharePct: 50,
} as const;

/** O Stripe cobra mais no cartão que no Pix; a diferença vai no preço do cartão. */
export const CARD_EXTRA_PCT = 3;

export type PayMethod = "pix" | "card";

export interface Quote {
  /** O lance da diarista. */
  lance: number;
  feePct: number;
  demandPct: number;
  /** O que a cliente paga. */
  clientPays: number;
  /** O que a diarista recebe depois da faxina. */
  proReceives: number;
  /** O que fica com o Lustrei antes do custo do pagamento. */
  lustrei: number;
}

const clampFee = (pct: number) => Math.min(FEE.maxPct, Math.max(FEE.minPct, pct));

/** Dias entre hoje e a faxina, no fuso de São Paulo. */
function daysAhead(date: string, now: Date): number {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  return Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
}

export function demandPct(date: string, now = new Date()): number {
  const ahead = daysAhead(date, now);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  let pct = ahead <= 0 ? DEMAND.todayPct : ahead === 1 ? DEMAND.tomorrowPct : 0;
  if (weekday === 6 || weekday === 0) pct = Math.max(pct, DEMAND.weekendPct);
  return pct;
}

export function quote(input: { lance: number; date: string; ownClient?: boolean; premium?: boolean; method?: PayMethod; now?: Date }): Quote {
  const feePct = clampFee(input.premium ? FEE.premiumPct : input.ownClient ? FEE.ownClientPct : FEE.basePct);
  const demand = demandPct(input.date, input.now);
  const extra = cents((input.lance * demand) / 100);
  const card = input.method === "card" ? cents(((input.lance + extra) * CARD_EXTRA_PCT) / 100) : 0;
  const clientPays = cents(input.lance + extra + card);
  const proReceives = cents(input.lance * (1 - feePct / 100) + (extra * DEMAND.proSharePct) / 100);
  return { lance: input.lance, feePct, demandPct: demand, clientPays, proReceives, lustrei: cents(clientPays - proReceives) };
}

/** Quanto a diarista recebe de um lance num pedido comum (sem acréscimo). */
export function proReceives(price: number, ownClient = false): number {
  return cents(price * (1 - clampFee(ownClient ? FEE.ownClientPct : FEE.basePct) / 100));
}

export const feePercentText = `${FEE.basePct}%`;

export function formatMoney(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

// ---------- Desistência da cliente ----------

/** Prazo em que a cliente desiste sem pagar nada logo depois de pagar. */
export const GRACE_MINUTES = 10;
export const FREE_UNTIL_HOURS = 24;
export const LATE_HOURS = 3;
export const MID_PERCENT = 0.2;
export const MID_CAP = 40;
/** Menos de 3h antes. Proposta: 50%. A outra opção do João é 1 (integral). */
export const LATE_PERCENT = 0.5;

export interface CancelRule {
  when: string;
  pays: string;
}

export function cancelRules(): CancelRule[] {
  return [
    { when: `Até ${GRACE_MINUTES} minutos depois de pagar`, pays: "Nada, devolvemos tudo" },
    { when: `Até ${FREE_UNTIL_HOURS}h antes da faxina`, pays: "Nada, devolvemos tudo" },
    { when: `Entre ${FREE_UNTIL_HOURS}h e ${LATE_HOURS}h antes`, pays: `${Math.round(MID_PERCENT * 100)}% da faxina, no máximo ${formatMoney(MID_CAP)}` },
    { when: `Menos de ${LATE_HOURS}h antes`, pays: LATE_PERCENT >= 1 ? "O valor da faxina" : `${Math.round(LATE_PERCENT * 100)}% da faxina` },
    { when: "A diarista chegou e não conseguiu entrar", pays: "O valor da faxina" },
  ];
}

/** Quanto a cliente paga se desistir agora. A multa vai para a diarista, que perdeu o dia. */
export function cancelCharge(price: number, startsAt: Date, now: Date, paidAt?: Date | null, proArrived = false): number {
  if (proArrived) return price;
  if (paidAt && now.getTime() - paidAt.getTime() <= GRACE_MINUTES * 60_000) return 0;
  const hours = (startsAt.getTime() - now.getTime()) / 3_600_000;
  if (hours >= FREE_UNTIL_HOURS) return 0;
  if (hours >= LATE_HOURS) return cents(Math.min(price * MID_PERCENT, MID_CAP));
  return cents(price * LATE_PERCENT);
}

// ---------- Perfil da diarista ----------

export interface ProfileFacts {
  photo: boolean;
  identity: boolean;
  references: number;
  reviews: Review[];
}

export interface ProfileItem {
  id: "foto" | "identidade" | "referencias" | "nota";
  label: string;
  done: boolean;
  detail: string;
}

export function ratingAverage(reviews: Review[]): number | null {
  if (reviews.length === 0) return null;
  return reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
}

export function profileItems(facts: ProfileFacts): ProfileItem[] {
  const average = ratingAverage(facts.reviews);
  const counted = facts.reviews.length >= REVIEWS_BEFORE_RATING;
  const ratingOk = !counted || (average ?? 0) > MIN_RATING;
  const left = Math.max(0, MIN_REFERENCES - facts.references);
  return [
    { id: "foto", label: "Foto de rosto", done: facts.photo, detail: facts.photo ? "Pronta" : "Uma foto sua, de frente e com boa luz" },
    { id: "identidade", label: "Identidade conferida", done: facts.identity, detail: facts.identity ? "Selo no seu perfil" : "A equipe confere seu documento por vídeo" },
    {
      id: "referencias",
      label: `${MIN_REFERENCES} recomendações de clientes`,
      done: left === 0,
      detail: left === 0 ? `${facts.references} publicadas` : `Falta${left > 1 ? "m" : ""} ${left}. Mande o link para uma cliente antiga`,
    },
    {
      id: "nota",
      label: `Nota acima de ${MIN_RATING.toFixed(1).replace(".", ",")}`,
      done: ratingOk,
      detail: !counted
        ? `Conta a partir da ${REVIEWS_BEFORE_RATING}ª avaliação. Você tem ${facts.reviews.length}`
        : `Sua nota: ${(average ?? 0).toFixed(1).replace(".", ",")}`,
    },
  ];
}

export function profileReady(facts: ProfileFacts): boolean {
  return profileItems(facts).every((item) => item.done);
}

export function rulesStarted(now = new Date()): boolean {
  return now.toISOString().slice(0, 10) >= PROFILE_RULES_FROM;
}

export const rulesDateText = new Date(`${PROFILE_RULES_FROM}T12:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
