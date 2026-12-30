// O que cada faxina inclui e as perguntas de cada tipo. Usado pelo site e pela rota /api/pedido-ia.
// Só dados, sem importar nada: roda no navegador e na Vercel.

/** Data da última mudança dos termos. Mudou o texto: mudar aqui, para as pessoas aceitarem de novo. */
export const TERMS_VERSION = "2026-12-28.1";

/** Assuntos que a IA do WhatsApp passa para a equipe. Usado pelo MCP, pelo e-mail e pelo painel. */
export const TEAM_SUBJECTS: Record<string, string> = {
  diarista_nao_chegou: "Diarista não chegou",
  faxina_marcada: "Cancelar ou mudar faxina marcada",
  pin_esquecido: "PIN esquecido",
  dinheiro: "Pagamento, devolução ou prêmio",
  reclamacao: "Reclamação",
  dano_ou_furto: "Dano ou furto",
  perigo: "Perigo, violência ou acidente",
  ajuda_para_pedir: "Precisa de ajuda para pedir",
  ajuda_no_cadastro: "Precisa de ajuda no cadastro",
  dados_pessoais: "Excluir conta ou dados",
  empresa_ou_parceria: "Empresa ou parceria",
  outro: "Outro assunto",
};

export const FREQUENCIES = ["Só uma vez", "Toda semana", "A cada 15 dias"];

/** Horários que a cliente pode escolher para a diarista chegar. */
export const START_TIMES = ["07:00", "08:00", "09:00", "10:00", "13:00", "14:00"];

/** Quantos dias para a frente a cliente pode pedir. */
export const DAYS_AHEAD = 21;

export const CLEANING_EXTRAS = [
  { id: "louca", label: "Lavar a louça" },
  { id: "geladeira", label: "Dentro da geladeira" },
  { id: "forno", label: "Dentro do forno" },
  { id: "fogao", label: "Fogão completo" },
  { id: "janelas", label: "Janelas e vidros" },
  { id: "varanda", label: "Varanda" },
  { id: "area_externa", label: "Quintal ou área externa" },
] as const;

export interface ServiceQuestion {
  id: string;
  label: string;
  /** Como a resposta aparece para a diarista ("Produtos: a cliente tem tudo"). */
  short: string;
  options: string[];
  /** Pode marcar mais de uma. A opção `none` desmarca as outras. */
  multi?: boolean;
  none?: string;
  /** Pedido expresso. Sem nada: no passo curto. advanced: em "Configurações avançadas", sem ser obrigatória.
   * later: não muda o preço, a cliente responde depois de escolher a diarista. */
  tier?: "advanced" | "later";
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

const PLACE: ServiceQuestion = { id: "lugar", label: "Que lugar é?", short: "Lugar", options: ["Apartamento", "Casa térrea", "Casa com escada", "Outro lugar"], tier: "later" };
const STATE: ServiceQuestion = { id: "estado", label: "Como está a casa hoje?", short: "Como está", options: ["Em dia", "Sem faxina há um tempo", "Bem suja"], tier: "advanced" };
const PETS: ServiceQuestion = { id: "bichos", label: "Tem bicho em casa?", short: "Bichos", options: ["Não tem", "Cachorro", "Gato", "Outro bicho"], multi: true, none: "Não tem", tier: "advanced" };

// Produtos de limpeza, vassoura, rodo e balde são da cliente: a diarista não leva, e o pedido avisa.
export const GUIDES: Record<string, ServiceGuide> = {
  padrao: {
    includes: ["Varrer e passar pano na casa toda", "Tirar o pó dos móveis", "Lavar os banheiros", "Limpar a cozinha por fora: pia, fogão e armários"],
    excludes: ["Lavar ou passar roupa"],
    rooms: "all",
    extras: ["louca", "geladeira", "forno", "fogao", "janelas", "varanda", "area_externa"],
    questions: [PLACE, STATE, PETS],
  },
  pesada: {
    includes: ["Varrer, passar pano e tirar o pó da casa toda", "Lavar os banheiros", "Limpar a cozinha", "Janelas e vidros", "Azulejos", "Dentro dos armários e da geladeira"],
    excludes: ["Lavar ou passar roupa", "Tirar entulho"],
    rooms: "all",
    extras: ["louca", "forno", "fogao", "varanda", "area_externa"],
    questions: [
      PLACE,
      STATE,
      { id: "azulejo", label: "Onde tem azulejo para lavar?", short: "Azulejo", options: ["Cozinha", "Banheiros", "Área de serviço", "Não tem"], multi: true, none: "Não tem", tier: "advanced" },
      PETS,
    ],
  },
  rapida: {
    includes: ["Limpar a cozinha por fora: pia, fogão e armários", "Lavar os banheiros", "Chão da cozinha e dos banheiros"],
    excludes: ["Quartos e salas", "Janelas"],
    rooms: "bathrooms",
    extras: ["louca", "geladeira", "forno", "fogao"],
    questions: [PLACE, PETS],
  },
  "pos-obra": {
    includes: ["Tirar o pó de obra do chão, das paredes e dos móveis", "Tirar respingos de tinta e cimento", "Limpar a cozinha e os banheiros"],
    excludes: ["Retirar entulho", "Carregar material"],
    rooms: "all",
    extras: ["janelas", "varanda", "area_externa"],
    questions: [
      PLACE,
      { id: "obra", label: "Como foi a obra?", short: "Obra", options: ["Só pintura", "Reforma de um cômodo", "Reforma da casa toda"], tier: "advanced" },
      { id: "entulho", label: "O entulho já saiu?", short: "Entulho", options: ["Já saiu tudo", "Sai antes da faxina", "Ainda tem"], tier: "advanced" },
    ],
  },
  roupa: {
    includes: ["Passar as roupas da semana", "Dobrar e deixar pronto para guardar"],
    excludes: ["Lavar roupa", "Limpar a casa"],
    rooms: "none",
    extras: [],
    questions: [
      { id: "roupa", label: "Quanta roupa tem para passar?", short: "Roupa", options: ["Até 1 cesto", "2 cestos", "3 cestos ou mais"] },
      { id: "ferro", label: "Você tem ferro e tábua de passar?", short: "Ferro e tábua", options: ["Tenho os dois", "Só o ferro", "Não tenho"], tier: "later" },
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
      { id: "vazio", label: "O imóvel vai estar vazio?", short: "Imóvel", options: ["Vazio", "Com alguns móveis", "Todo mobiliado"], tier: "advanced" },
      { id: "luz", label: "Vai ter água e luz ligadas no dia?", short: "Água e luz", options: ["As duas ligadas", "Falta uma delas", "Não sei"], tier: "later" },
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
      { id: "potes", label: "Você tem potes para guardar?", short: "Potes", options: ["Tenho", "Vou comprar", "Não tenho"], tier: "later" },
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
  "troca-hospede": {
    includes: [
      "Limpar quartos, sala, cozinha e banheiros",
      "Trocar a roupa de cama e as toalhas pelo jogo limpo que fica no imóvel",
      "Lavar a louça que ficou e tirar o lixo",
      "Repor papel higiênico e sabonete que o dono deixar",
      "Conferir se algo quebrou ou foi esquecido",
    ],
    excludes: ["Lavar e passar a roupa de cama", "Faxina pesada"],
    rooms: "all",
    extras: [],
    questions: [],
  },
  "pos-festa": {
    includes: ["Recolher o lixo, os copos e os pratos", "Lavar a louça da festa", "Limpar a casa ou o salão"],
    excludes: ["Desmontar decoração e brinquedos", "Carregar mesas e cadeiras"],
    rooms: "all",
    extras: ["geladeira", "fogao", "varanda", "area_externa"],
    questions: [
      { id: "festa", label: "Onde foi a festa?", short: "Festa", options: ["Em casa", "No apartamento", "No salão"], tier: "later" },
      { id: "convidados", label: "Quantas pessoas foram?", short: "Pessoas", options: ["Até 20", "De 21 a 50", "Mais de 50"], tier: "advanced" },
      PETS,
    ],
  },
};

/** Tipo criado depois no painel: perguntas gerais e a descrição dele. */
export function serviceGuide(type: { id: string; description: string }): ServiceGuide {
  return (
    GUIDES[type.id] ?? {
      includes: type.description ? [type.description] : [],
      excludes: [],
      rooms: "all",
      extras: ["louca", "geladeira", "forno", "fogao", "janelas", "varanda", "area_externa"],
      questions: [PLACE, PETS],
    }
  );
}
