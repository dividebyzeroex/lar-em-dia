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

// ---------- Serviços além da faxina ----------
// Cada um nasce desligado no painel. Ligado, a cliente vê mesmo sem profissional cadastrado: o pedido chega à equipe.

const HOME: ServiceQuestion = { id: "lugar", label: "Que lugar é?", short: "Lugar", options: ["Apartamento", "Casa", "Comércio ou escritório"] };
const MATERIAL: ServiceQuestion = {
  id: "material",
  label: "Quem compra o material?",
  short: "Material",
  options: ["Eu já tenho", "Eu compro antes", "Quero que o profissional traga e cobre à parte"],
  tier: "later",
};

Object.assign(GUIDES, {
  montagem: {
    includes: ["Montar os móveis que você escolher", "Fixar na parede, se o móvel pedir", "Deixar o lugar sem as embalagens soltas"],
    excludes: ["Peças que faltarem ou vierem quebradas", "Levar o móvel para outro cômodo ou andar", "Marcenaria sob medida"],
    rooms: "none",
    extras: [],
    questions: [
      {
        id: "moveis",
        label: "O que é para montar?",
        short: "Móveis",
        options: ["Guarda-roupa", "Cama ou berço", "Cômoda ou criado-mudo", "Rack ou painel de TV", "Mesa ou escrivaninha", "Armário de cozinha", "Outro móvel"],
        multi: true,
      },
      { id: "quantos", label: "Quantos móveis são no total?", short: "Quantidade", options: ["1", "2 ou 3", "4 ou mais"] },
      { id: "montar", label: "Os móveis são novos?", short: "Estado", options: ["Novos, na caixa", "Usados, já desmontados", "Usados, precisa desmontar antes"], tier: "advanced" },
      { id: "parede", label: "Algum vai preso na parede?", short: "Parede", options: ["Sim", "Não", "Não sei"], tier: "advanced" },
      HOME,
    ],
  },
  jardinagem: {
    includes: ["Cortar a grama", "Podar plantas e arbustos baixos", "Tirar mato e folhas secas", "Juntar o lixo do jardim em sacos"],
    excludes: ["Árvore alta, acima de 3 metros", "Levar o lixo verde embora", "Paisagismo e plantio novo"],
    rooms: "none",
    extras: [],
    questions: [
      { id: "jardim", label: "Qual o tamanho do jardim?", short: "Jardim", options: ["Pequeno, até 30 m²", "Médio, até 100 m²", "Grande, mais de 100 m²"] },
      { id: "fazer", label: "O que precisa?", short: "Serviço", options: ["Cortar a grama", "Podar", "Limpar o mato", "Cuidar dos vasos"], multi: true },
      { id: "como", label: "Como está o jardim hoje?", short: "Como está", options: ["Bem cuidado", "Sem cuidar há um tempo", "Tomado de mato"], tier: "advanced" },
      { id: "ferramenta", label: "Tem cortador de grama aí?", short: "Cortador", options: ["Tenho", "Não tenho"], tier: "later" },
    ],
  },
  pintura: {
    includes: ["Proteger o chão e os móveis", "Pintar paredes com duas demãos", "Limpar os respingos no fim"],
    excludes: ["Tinta e material", "Infiltração e mofo", "Massa corrida em parede toda, sem combinar antes"],
    rooms: "none",
    extras: [],
    questions: [
      { id: "comodos", label: "Quantos cômodos são?", short: "Cômodos", options: ["1", "2 ou 3", "4 ou mais"] },
      { id: "pintar", label: "O que é para pintar?", short: "Pintar", options: ["Paredes", "Teto", "Portas", "Grades ou portão"], multi: true },
      { id: "parede", label: "Como estão as paredes?", short: "Paredes", options: ["Lisas, só pintar", "Com furos e rachaduras", "Com mofo ou descascando"], tier: "advanced" },
      { id: "cor", label: "A cor vai mudar muito?", short: "Cor", options: ["Mesma cor", "De escura para clara", "De clara para escura"], tier: "advanced" },
      { id: "mobilia", label: "O imóvel vai estar vazio?", short: "Imóvel", options: ["Vazio", "Com móveis"], tier: "later" },
      MATERIAL,
    ],
  },
  eletrica: {
    includes: ["Ver o problema e explicar antes de mexer", "Trocar ou instalar o que você pedir", "Testar tudo funcionando no fim"],
    excludes: ["Material: tomada, chuveiro, fio e disjuntor", "Passar fiação nova pela parede", "Obra de quadro de luz inteiro"],
    rooms: "none",
    extras: [],
    questions: [
      {
        id: "eletrica",
        label: "O que precisa?",
        short: "Serviço",
        options: ["Tomada ou interruptor", "Chuveiro", "Luminária ou lustre", "Ventilador de teto", "Disjuntor caindo", "Não sei o que é"],
        multi: true,
      },
      { id: "quantos", label: "Quantos itens são?", short: "Quantidade", options: ["1", "2 ou 3", "4 ou mais"] },
      { id: "ponto", label: "Já tem fio e ponto no lugar?", short: "Ponto", options: ["Já tem", "Precisa fazer", "Não sei"], tier: "advanced" },
      HOME,
      MATERIAL,
    ],
  },
  encanador: {
    includes: ["Achar de onde vem o problema", "Consertar ou trocar a peça", "Testar sem vazar no fim"],
    excludes: ["Peças e material", "Quebrar e refazer piso ou azulejo", "Caça-vazamento com aparelho"],
    rooms: "none",
    extras: [],
    questions: [
      {
        id: "hidraulica",
        label: "O que precisa?",
        short: "Serviço",
        options: ["Vazamento", "Torneira ou sifão", "Descarga", "Pia ou ralo entupido", "Chuveiro sem água", "Outro problema"],
        multi: true,
      },
      { id: "urgencia", label: "Está vazando agora?", short: "Vazando", options: ["Sim, muita água", "Pinga devagar", "Não está vazando"] },
      HOME,
      MATERIAL,
    ],
  },
  reparos: {
    includes: ["Pequenos consertos da casa", "Furar e fixar na parede", "Levar as próprias ferramentas"],
    excludes: ["Elétrica e encanamento", "Obra e reforma", "Material e peças"],
    rooms: "none",
    extras: [],
    questions: [
      {
        id: "reparos",
        label: "O que precisa?",
        short: "Serviço",
        options: ["Pendurar quadro ou espelho", "Prateleira", "Cortina ou persiana", "Suporte de TV", "Trocar fechadura ou maçaneta", "Outro conserto"],
        multi: true,
      },
      { id: "quantos", label: "Quantos itens são?", short: "Quantidade", options: ["1 ou 2", "3 a 5", "6 ou mais"] },
      HOME,
      MATERIAL,
    ],
  },
  "sofa-colchao": {
    includes: ["Aspirar e lavar com máquina de extração", "Tirar manchas comuns e cheiro", "Deixar secando no lugar"],
    excludes: ["Mancha de tinta ou caneta que não sai", "Impermeabilizar", "Tapete grande de levar embora"],
    rooms: "none",
    extras: [],
    questions: [
      { id: "estofado", label: "O que é para limpar?", short: "Limpar", options: ["Sofá", "Colchão", "Poltrona", "Cadeiras"], multi: true },
      { id: "tamanho", label: "Qual o tamanho do sofá?", short: "Sofá", options: ["2 lugares", "3 lugares", "De canto ou retrátil", "Não é sofá"] },
      { id: "manchas", label: "Tem manchas ou cheiro forte?", short: "Manchas", options: ["Não", "Algumas manchas", "Cheiro de xixi de bicho"], tier: "advanced" },
      PETS,
    ],
  },
  premium: {
    includes: [
      "Tudo da faxina padrão, com mais tempo e capricho",
      "Cuidado com mármore, madeira, inox e roupas delicadas",
      "Diarista com antecedentes e referências conferidos pelo Lustrei",
    ],
    excludes: ["Lavar ou passar roupa", "Limpar lustre e obra de arte de valor sem combinar antes"],
    rooms: "all",
    extras: ["louca", "geladeira", "forno", "fogao", "janelas", "varanda", "area_externa"],
    questions: [
      PLACE,
      { id: "acabamento", label: "O que pede cuidado especial?", short: "Cuidado com", options: ["Mármore ou granito", "Madeira", "Inox", "Prata e cristais", "Roupas delicadas", "Nada especial"], multi: true, none: "Nada especial" },
      STATE,
      PETS,
    ],
  },
  "passeio-caes": {
    includes: ["Buscar o cachorro em casa", "Passear perto de casa, na coleira", "Trazer de volta com água no pote"],
    excludes: ["Banho e tosa", "Levar ao veterinário", "Cuidar em casa por muitas horas"],
    rooms: "none",
    extras: [],
    questions: [
      { id: "caes", label: "Quantos cachorros?", short: "Cachorros", options: ["1", "2", "3 ou mais"] },
      { id: "porte", label: "De que porte?", short: "Porte", options: ["Pequeno", "Médio", "Grande"], multi: true },
      { id: "vezes", label: "Quantos passeios por semana?", short: "Por semana", options: ["Só um passeio", "2 ou 3", "Todo dia"] },
      { id: "jeito", label: "Como ele é na rua?", short: "Na rua", options: ["Calmo", "Puxa a coleira", "Briga com outros cães"], tier: "later" },
    ],
  },
} satisfies Record<string, ServiceGuide>);

/** Grupos de serviço. A faxina é o grupo de sempre: tipo criado no painel sem grupo cai nela. */
export interface ServiceCategory {
  id: string;
  /** Como o grupo aparece no pedido. */
  name: string;
  /** Profissão de quem faz, como ela se apresenta no cadastro. */
  pro: string;
  /** Tipos do grupo, na ordem. */
  services: string[];
  /** É limpeza: o pedido fala de faxina e de diarista. */
  cleaning?: boolean;
  /** Só entra quem a equipe aprova: não aparece como profissão no cadastro. */
  apply?: boolean;
}

export const CATEGORIES: ServiceCategory[] = [
  { id: "faxina", name: "Limpeza da casa", pro: "Diarista", cleaning: true, services: ["padrao", "pesada", "rapida", "pos-obra", "mudanca", "pos-festa", "organizar", "troca-hospede", "roupa", "cozinhar"] },
  { id: "premium", name: "Premium", pro: "Diarista premium", services: ["premium"], cleaning: true, apply: true },
  { id: "montagem", name: "Montagem de móveis", pro: "Montador de móveis", services: ["montagem"] },
  { id: "jardim", name: "Jardim", pro: "Jardineiro", services: ["jardinagem"] },
  { id: "pintura", name: "Pintura", pro: "Pintor", services: ["pintura"] },
  { id: "eletrica", name: "Elétrica", pro: "Eletricista", services: ["eletrica"] },
  { id: "hidraulica", name: "Encanamento", pro: "Encanador", services: ["encanador"] },
  { id: "reparos", name: "Pequenos reparos", pro: "Marido de aluguel", services: ["reparos"] },
  { id: "estofados", name: "Sofá e colchão", pro: "Limpeza de sofá e colchão", services: ["sofa-colchao"] },
  { id: "pets", name: "Cachorro", pro: "Passeador de cães", services: ["passeio-caes"] },
];

/** Profissões do cadastro. Passadeira e cozinheira fazem um tipo só do grupo da faxina. */
export interface Profession {
  id: string;
  label: string;
  /** Tipo principal: é dele o preço que ela conta no cadastro. */
  main: string;
  services: string[];
}

export const PROFESSIONS: Profession[] = [
  { id: "diarista", label: "Diarista", main: "padrao", services: CATEGORIES[0]!.services },
  { id: "passadeira", label: "Passadeira", main: "roupa", services: ["roupa"] },
  { id: "cozinheira", label: "Cozinheira", main: "cozinhar", services: ["cozinhar"] },
  ...CATEGORIES.slice(1).filter((category) => !category.apply).map((category) => ({ id: category.id, label: category.pro, main: category.services[0]!, services: category.services })),
];

export const professionOf = (id: string | null | undefined): Profession => PROFESSIONS.find((item) => item.id === id) ?? PROFESSIONS[0]!;

/** Grupo de um tipo. Sem grupo: faxina. */
export function categoryOf(serviceId: string | null | undefined): ServiceCategory {
  return CATEGORIES.find((category) => category.services.includes(serviceId ?? "")) ?? CATEGORIES[0]!;
}

/** Fora da faxina: a cliente vê o tipo ligado mesmo sem profissional, e o profissional se cadastra mesmo com o tipo desligado. */
export const isNewTrade = (serviceId: string | null | undefined): boolean => categoryOf(serviceId).id !== "faxina";

/** Limpeza (faxina e premium): o pedido fala de faxina e de diarista. */
export const isCleaning = (serviceId: string | null | undefined): boolean => categoryOf(serviceId).cleaning === true;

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
