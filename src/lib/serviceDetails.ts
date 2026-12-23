// O que cada faxina inclui e o que a cliente precisa contar para a diarista dar o preço certo.
// As respostas viram linhas "Pergunta: resposta" nas observações do pedido, que a diarista lê antes de responder.
import { type HouseDetails, type ServiceType } from "@/lib/model";

export interface ServiceQuestion {
  id: string;
  label: string;
  /** Como a resposta aparece para a diarista ("Produtos: a cliente tem tudo"). */
  short: string;
  options: string[];
  /** Pode marcar mais de uma. A opção `none` desmarca as outras. */
  multi?: boolean;
  none?: string;
}

export interface ServiceGuide {
  includes: string[];
  /** Não entra e não dá para acrescentar. */
  excludes: string[];
  /** all: conta quartos, salas e banheiros. bathrooms: só banheiros. none: não depende da casa. */
  rooms: "all" | "bathrooms" | "none";
  /** Extras que a cliente pode acrescentar (o que já está incluído fica de fora). */
  extras: string[];
  questions: ServiceQuestion[];
}

/** Limite do campo de observações no banco. */
export const NOTES_MAX = 500;
export const MESSAGE_MAX = 300;

const PLACE: ServiceQuestion = { id: "lugar", label: "Que lugar é?", short: "Lugar", options: ["Apartamento", "Casa térrea", "Casa com escada", "Outro lugar"] };
const STATE: ServiceQuestion = { id: "estado", label: "Como está a casa hoje?", short: "Como está", options: ["Em dia", "Sem faxina há um tempo", "Bem suja"] };
const SUPPLIES: ServiceQuestion = {
  id: "produtos",
  label: "Você tem produtos, vassoura, rodo e balde?",
  short: "Produtos",
  options: ["Tenho tudo", "Falta alguma coisa", "Não tenho"],
};
const PETS: ServiceQuestion = { id: "bichos", label: "Tem bicho em casa?", short: "Bichos", options: ["Não tem", "Cachorro", "Gato", "Outro bicho"], multi: true, none: "Não tem" };

const GUIDES: Record<string, ServiceGuide> = {
  padrao: {
    includes: ["Varrer e passar pano na casa toda", "Tirar o pó dos móveis", "Lavar os banheiros", "Limpar a cozinha por fora: pia, fogão e armários"],
    excludes: ["Lavar ou passar roupa"],
    rooms: "all",
    extras: ["louca", "geladeira", "forno", "fogao", "janelas", "varanda", "area_externa"],
    questions: [PLACE, STATE, SUPPLIES, PETS],
  },
  pesada: {
    includes: ["Varrer, passar pano e tirar o pó da casa toda", "Lavar os banheiros", "Limpar a cozinha", "Janelas e vidros", "Azulejos", "Dentro dos armários e da geladeira"],
    excludes: ["Lavar ou passar roupa", "Tirar entulho"],
    rooms: "all",
    extras: ["louca", "forno", "fogao", "varanda", "area_externa"],
    questions: [
      PLACE,
      STATE,
      { id: "azulejo", label: "Onde tem azulejo para lavar?", short: "Azulejo", options: ["Cozinha", "Banheiros", "Área de serviço", "Não tem"], multi: true, none: "Não tem" },
      SUPPLIES,
      PETS,
    ],
  },
  rapida: {
    includes: ["Limpar a cozinha por fora: pia, fogão e armários", "Lavar os banheiros", "Chão da cozinha e dos banheiros"],
    excludes: ["Quartos e salas", "Janelas"],
    rooms: "bathrooms",
    extras: ["louca", "geladeira", "forno", "fogao"],
    questions: [PLACE, SUPPLIES, PETS],
  },
  "pos-obra": {
    includes: ["Tirar o pó de obra do chão, das paredes e dos móveis", "Tirar respingos de tinta e cimento", "Limpar a cozinha e os banheiros"],
    excludes: ["Retirar entulho", "Carregar material"],
    rooms: "all",
    extras: ["janelas", "varanda", "area_externa"],
    questions: [
      PLACE,
      { id: "obra", label: "Como foi a obra?", short: "Obra", options: ["Só pintura", "Reforma de um cômodo", "Reforma da casa toda"] },
      { id: "entulho", label: "O entulho já saiu?", short: "Entulho", options: ["Já saiu tudo", "Sai antes da faxina", "Ainda tem"] },
      SUPPLIES,
    ],
  },
  roupa: {
    includes: ["Passar as roupas da semana", "Dobrar e deixar pronto para guardar"],
    excludes: ["Lavar roupa", "Limpar a casa"],
    rooms: "none",
    extras: [],
    questions: [
      { id: "roupa", label: "Quanta roupa tem para passar?", short: "Roupa", options: ["Até 1 cesto", "2 cestos", "3 cestos ou mais"] },
      { id: "ferro", label: "Você tem ferro e tábua de passar?", short: "Ferro e tábua", options: ["Tenho os dois", "Só o ferro", "Não tenho"] },
      PETS,
    ],
  },
  mudanca: {
    includes: ["Dentro dos armários", "Janelas e vidros", "Cozinha e banheiros", "Chão de todos os cômodos"],
    excludes: ["Carregar móveis e caixas", "Pintura e consertos"],
    rooms: "all",
    extras: ["geladeira", "forno", "varanda", "area_externa"],
    questions: [
      PLACE,
      { id: "vazio", label: "O imóvel vai estar vazio?", short: "Imóvel", options: ["Vazio", "Com alguns móveis", "Todo mobiliado"] },
      { id: "luz", label: "Vai ter água e luz ligadas no dia?", short: "Água e luz", options: ["As duas ligadas", "Falta uma delas", "Não sei"] },
      SUPPLIES,
    ],
  },
  cozinhar: {
    includes: ["Preparar as refeições e marmitas da semana", "Cozinhar na sua cozinha, com os seus ingredientes"],
    excludes: ["Comprar os ingredientes", "Limpar a casa"],
    rooms: "none",
    extras: [],
    questions: [
      { id: "pessoas", label: "É para quantas pessoas?", short: "Pessoas", options: ["1 ou 2", "3 ou 4", "5 ou mais"] },
      { id: "refeicoes", label: "Quantas marmitas ou porções?", short: "Porções", options: ["Até 10", "De 11 a 20", "Mais de 20"] },
      { id: "potes", label: "Você tem potes para guardar?", short: "Potes", options: ["Tenho", "Vou comprar", "Não tenho"] },
      PETS,
    ],
  },
  organizar: {
    includes: ["Arrumar armários, closet e despensa", "Separar, dobrar e guardar no lugar"],
    excludes: ["Faxina da casa", "Montar móveis"],
    rooms: "none",
    extras: [],
    questions: [
      { id: "organizar", label: "O que é para organizar?", short: "Organizar", options: ["Guarda-roupa", "Closet", "Armário da cozinha", "Despensa"], multi: true },
      { id: "tamanho", label: "Quantos armários são?", short: "Quantidade", options: ["1 ou 2", "3 ou 4", "5 ou mais"] },
      PETS,
    ],
  },
  "pos-festa": {
    includes: ["Recolher o lixo, os copos e os pratos", "Lavar a louça da festa", "Limpar a casa ou o salão"],
    excludes: ["Desmontar decoração e brinquedos", "Carregar mesas e cadeiras"],
    rooms: "all",
    extras: ["geladeira", "fogao", "varanda", "area_externa"],
    questions: [
      { id: "festa", label: "Onde foi a festa?", short: "Festa", options: ["Em casa", "No apartamento", "No salão"] },
      { id: "convidados", label: "Quantas pessoas foram?", short: "Pessoas", options: ["Até 20", "De 21 a 50", "Mais de 50"] },
      SUPPLIES,
      PETS,
    ],
  },
};

/** Tipo criado depois no painel: perguntas gerais e a descrição dele. */
export function serviceGuide(type: Pick<ServiceType, "id" | "description">): ServiceGuide {
  return (
    GUIDES[type.id] ?? {
      includes: type.description ? [type.description] : [],
      excludes: [],
      rooms: "all",
      extras: ["louca", "geladeira", "forno", "fogao", "janelas", "varanda", "area_externa"],
      questions: [PLACE, SUPPLIES, PETS],
    }
  );
}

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

/** A casa que vai no pedido: só o que esta faxina usa. */
export function houseFor(guide: ServiceGuide, house: HouseDetails): HouseDetails | null {
  if (guide.rooms === "none") return null;
  const extras = house.extras.filter((item) => guide.extras.includes(item));
  return guide.rooms === "bathrooms" ? { bedrooms: 0, livingRooms: 0, bathrooms: Math.max(1, house.bathrooms), extras } : { ...house, extras };
}
