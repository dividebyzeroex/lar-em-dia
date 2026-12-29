// Regras novas de cobrança pelo Lustrei (proposta de 29/12/2026, ainda na versão de teste):
// a cliente paga no app, a diarista recebe o valor menos a taxa, a desistência tem prazos
// e só perfil completo recebe pedidos. Os números ficam aqui para mudar num lugar só.
import type { Review } from "./model";

/** Parte do Lustrei em cada faxina paga pelo app. A diarista recebe o resto. */
export const LUSTREI_FEE = 0.15;

/** A partir deste dia, só perfil completo dá lance e aparece na lista. */
export const PROFILE_RULES_FROM = "2027-01-15";
export const MIN_REFERENCES = 2;
export const MIN_RATING = 4.6;
/** A nota só entra na regra depois desta quantidade de avaliações no Lustrei. */
export const REVIEWS_BEFORE_RATING = 5;

const cents = (value: number) => Math.round(value * 100) / 100;

/** Quanto a diarista recebe de um preço. */
export function proReceives(price: number): number {
  return cents(price * (1 - LUSTREI_FEE));
}

export const feePercentText = `${Math.round(LUSTREI_FEE * 100)}%`;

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
