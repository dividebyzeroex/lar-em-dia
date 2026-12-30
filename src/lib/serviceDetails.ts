// O que cada faxina inclui e o que a cliente precisa contar para a diarista dar o preço certo.
// As respostas viram linhas "Pergunta: resposta" nas observações do pedido, que a diarista lê antes de responder.
import { GUIDES, serviceGuide, type ServiceGuide, type ServiceQuestion } from "../../api/_guias";
import type { HouseDetails } from "@/lib/model";

export { serviceGuide, type ServiceGuide, type ServiceQuestion };

/** Limite do campo de observações no banco. */
export const NOTES_MAX = 500;
export const MESSAGE_MAX = 300;

/** Só dos tipos que têm lista própria: para a diarista, a descrição geral não ajuda. */
export function knownIncludes(serviceId: string): string[] {
  return GUIDES[serviceId]?.includes ?? [];
}

export type Answers = Record<string, string[]>;

export function answered(question: ServiceQuestion, answers: Answers): string[] {
  return (answers[question.id] ?? []).filter((item) => question.options.includes(item));
}

export function toggleAnswer(question: ServiceQuestion, answers: Answers, option: string): Answers {
  const current = answered(question, answers);
  if (!question.multi) return { ...answers, [question.id]: [option] };
  if (current.includes(option)) return { ...answers, [question.id]: current.filter((item) => item !== option) };
  if (option === question.none) return { ...answers, [question.id]: [option] };
  return { ...answers, [question.id]: [...current.filter((item) => item !== question.none), option] };
}

export function buildNotes(guide: ServiceGuide, answers: Answers, message: string): string {
  const lines = guide.questions
    .map((question) => ({ question, values: question.options.filter((option) => answered(question, answers).includes(option)) }))
    .filter((item) => item.values.length > 0)
    .map(({ question, values }) => `${question.short}: ${values.join(", ")}`);
  const text = message.replace(/\s+/g, " ").trim();
  if (text) lines.push(`Recado: ${text}`);
  return lines.join("\n").slice(0, NOTES_MAX);
}

/** Pedido expresso: o passo curto pergunta só o básico. O que é avançado fica num botão; o resto, para depois da escolha. */
export function standardGuide(guide: ServiceGuide): ServiceGuide {
  return { ...guide, questions: guide.questions.filter((question) => !question.tier) };
}

export function advancedQuestions(guide: ServiceGuide): ServiceQuestion[] {
  return guide.questions.filter((question) => question.tier === "advanced");
}

/** Extras do passo curto. Os outros ficam em "Configurações avançadas". */
export const BASIC_EXTRAS = ["area_externa"];

/** Perguntas de depois que o pedido ainda não respondeu (pelas linhas "Pergunta: resposta" das observações). */
export function laterQuestions(guide: ServiceGuide, notes: string): ServiceQuestion[] {
  const lines = notes.split("\n").map((line) => line.trim());
  // Bicho em casa: se ela não contou no pedido, a escolhida precisa saber antes de ir.
  return guide.questions.filter((question) => (question.tier === "later" || question.id === "bichos") && !lines.some((line) => line.startsWith(`${question.short}:`)));
}

/** As linhas das respostas de depois, no mesmo jeito das observações. */
export function laterNotes(questions: ServiceQuestion[], answers: Answers): string {
  return questions
    .map((question) => ({ question, values: question.options.filter((option) => answered(question, answers).includes(option)) }))
    .filter((item) => item.values.length > 0)
    .map(({ question, values }) => `${question.short}: ${values.join(", ")}`)
    .join("\n");
}

/** A casa que vai no pedido: só o que esta faxina usa. */
export function houseFor(guide: ServiceGuide, house: HouseDetails): HouseDetails | null {
  if (guide.rooms === "none") return null;
  const extras = house.extras.filter((item) => guide.extras.includes(item));
  return guide.rooms === "bathrooms" ? { bedrooms: 0, livingRooms: 0, bathrooms: Math.max(1, house.bathrooms), extras } : { ...house, extras };
}
