// Uma página por tipo de faxina (/servico/faxina-pesada). O texto sai em dois lugares: na tela e no HTML que o Google lê (vite.config.ts).
// O que inclui e o que não inclui vem de api/_guias.ts. Preço e duração vêm do banco. Aqui fica só o texto próprio de cada um.
import { GUIDES } from "../../api/_guias";
import { escapeHtml, readyHtml, type SitePage } from "./sitePages";

export interface ServicePage {
  slug: string;
  /** Igual ao do banco. */
  id: string;
  name: string;
  /** Título da página: o que a pessoa escreve no Google. */
  heading: string;
  intro: string;
  tips: { title: string; text: string }[];
  near: string[];
}

export const SERVICE_PAGES: ServicePage[] = [
  {
    slug: "faxina-padrao",
    id: "padrao",
    name: "Faxina padrão",
    heading: "Faxina padrão em São Paulo",
    intro: "A limpeza da casa toda, para quem quer manter tudo em dia. Conte quantos cômodos tem, veja o preço de cada diarista e escolha quem vai.",
    tips: [
      { title: "Quer geladeira, forno ou janelas?", text: "Não entram na faxina padrão, mas você pode acrescentar no pedido. A diarista já coloca no preço." },
      { title: "Deixe o chão livre", text: "Recolher roupa, brinquedo e louça antes ajuda a faxina a render. O tempo dela vai para a limpeza." },
    ],
    near: ["faxina-pesada", "faxina-rapida", "passar-roupa"],
  },
  {
    slug: "faxina-pesada",
    id: "pesada",
    name: "Faxina pesada",
    heading: "Faxina pesada em São Paulo",
    intro: "Para a casa que está há um tempo sem faxina. Além da limpeza geral, entram janelas, azulejos e o lado de dentro dos armários e da geladeira.",
    tips: [
      { title: "Diga como a casa está hoje", text: "Marque no pedido se está em dia, sem faxina há um tempo ou bem suja. É isso que faz o preço vir certo." },
      { title: "Esvazie a geladeira na véspera", text: "Com pouca coisa dentro, a limpeza é mais rápida e nada fica fora do frio por muito tempo." },
      { title: "Janela em andar alto", text: "O vidro por fora, em prédio, é perigoso e não faz parte. Peça só o lado de dentro." },
    ],
    near: ["faxina-padrao", "limpeza-pos-obra", "limpeza-de-mudanca"],
  },
  {
    slug: "faxina-rapida",
    id: "rapida",
    name: "Faxina rápida",
    heading: "Faxina rápida: só cozinha e banheiros",
    intro: "Para dar conta do que suja mais, entre uma faxina e outra. A diarista limpa a cozinha e os banheiros, em São Paulo.",
    tips: [
      { title: "Combina com casa pequena", text: "Em quarto e sala ou estúdio, cozinha e banheiro costumam ser o que mais pesa na semana." },
      { title: "Precisa da casa toda?", text: "Quartos e salas não entram na rápida. Nesse caso, peça a faxina padrão." },
    ],
    near: ["faxina-padrao", "passar-roupa", "cozinhar-para-a-semana"],
  },
  {
    slug: "limpeza-pos-obra",
    id: "pos-obra",
    name: "Pós-obra",
    heading: "Limpeza pós-obra em São Paulo",
    intro: "Acabou a reforma e ficou pó em tudo? A diarista tira o pó de obra, os respingos de tinta e o cimento, e deixa a casa pronta para usar.",
    tips: [
      { title: "Tire o entulho antes", text: "Retirar entulho e carregar material não fazem parte da limpeza. Combine com o pedreiro ou contrate uma caçamba." },
      { title: "Espere o último acabamento", text: "Lixa, pintura e instalação levantam pó de novo. Marque a limpeza para depois que todos saírem." },
      { title: "Conte o tamanho da obra", text: "Só pintura, um cômodo ou a casa toda: a diferença no tempo é grande, e o preço muda junto." },
    ],
    near: ["limpeza-de-mudanca", "faxina-pesada", "organizacao-de-armarios"],
  },
  {
    slug: "passar-roupa",
    id: "roupa",
    name: "Passar roupa",
    heading: "Passadeira em São Paulo",
    intro: "Alguém para passar e dobrar as roupas da semana na sua casa. Diga quantos cestos são e receba o preço de cada diarista.",
    tips: [
      { title: "Deixe a roupa seca e separada", text: "Lavar não está incluído. Separe o que é delicado e o que vai para o cabide." },
      { title: "Confira o ferro e a tábua", text: "Se você não tiver, marque no pedido. Assim ninguém descobre isso na hora." },
    ],
    near: ["faxina-padrao", "organizacao-de-armarios", "cozinhar-para-a-semana"],
  },
  {
    slug: "limpeza-de-mudanca",
    id: "mudanca",
    name: "Limpeza de mudança",
    heading: "Limpeza de mudança em São Paulo",
    intro: "Para entregar o imóvel limpo ou entrar na casa nova sem susto. Entram os armários por dentro, as janelas, a cozinha e os banheiros.",
    tips: [
      { title: "Peça com o imóvel vazio", text: "Na saída, marque para depois que o caminhão levar tudo. Na entrada, para antes de os móveis chegarem." },
      { title: "Água e luz ligadas", text: "Confira se as duas estarão funcionando no dia. Sem elas, não dá para fazer a limpeza." },
      { title: "Vai devolver as chaves?", text: "Deixe um ou dois dias entre a limpeza e a vistoria, para resolver o que faltar." },
    ],
    near: ["limpeza-pos-obra", "faxina-pesada", "organizacao-de-armarios"],
  },
  {
    slug: "cozinhar-para-a-semana",
    id: "cozinhar",
    name: "Cozinhar para a semana",
    heading: "Cozinheira para preparar as marmitas da semana",
    intro: "Uma diarista vai à sua casa, em São Paulo, e prepara as refeições da semana na sua cozinha, com os seus ingredientes.",
    tips: [
      { title: "Compre os ingredientes antes", text: "A compra não está incluída. Combine o cardápio com ela e deixe tudo em casa no dia." },
      { title: "Alergia ou restrição", text: "Escreva no recado do pedido, para ela saber antes de responder." },
      { title: "Separe os potes", text: "Diga quantas porções quer e veja se há potes e espaço na geladeira ou no freezer." },
    ],
    near: ["faxina-rapida", "passar-roupa", "faxina-padrao"],
  },
  {
    slug: "organizacao-de-armarios",
    id: "organizar",
    name: "Organização de armários",
    heading: "Organização de armários e closet em São Paulo",
    intro: "Guarda-roupa, closet, despensa ou armário da cozinha: a diarista separa, dobra e guarda cada coisa no lugar.",
    tips: [
      { title: "Decida o que vai embora", text: "Separe um saco para doar e outro para jogar fora. Só você sabe o que fica." },
      { title: "Esteja por perto", text: "Ela vai ter dúvida sobre onde guardar. Se não puder ficar, deixe combinado por mensagem." },
    ],
    near: ["passar-roupa", "limpeza-de-mudanca", "faxina-padrao"],
  },
  {
    slug: "limpeza-pos-festa",
    id: "pos-festa",
    name: "Limpeza pós-festa",
    heading: "Limpeza pós-festa em São Paulo",
    intro: "A festa acabou e a bagunça ficou? A diarista recolhe o lixo, lava a louça e limpa a casa ou o salão.",
    tips: [
      { title: "Peça antes da festa", text: "Marque já para o dia seguinte. Domingo e feriado têm menos gente livre." },
      { title: "Veja a regra do salão", text: "Muitos condomínios têm hora para entregar o salão limpo. Coloque esse horário no recado." },
      { title: "Mesas, cadeiras e decoração", text: "Desmontar e carregar não estão incluídos. Combine com quem alugou." },
    ],
    near: ["faxina-pesada", "faxina-padrao", "faxina-rapida"],
  },
];

export const servicePage = (slug: string): ServicePage | undefined => SERVICE_PAGES.find((page) => page.slug === slug);
export const servicePath = (page: ServicePage): string => `/servico/${page.slug}`;
export const serviceMeta = (page: ServicePage): SitePage => ({
  path: servicePath(page),
  title: page.heading.includes("São Paulo") ? `${page.heading} · Lustrei` : `${page.heading} · São Paulo · Lustrei`,
  description: `${page.intro} Pedir é grátis.`,
});
export const serviceLists = (page: ServicePage): { includes: string[]; excludes: string[] } => GUIDES[page.id] ?? { includes: [], excludes: [] };

/** Preço e duração de hoje, lidos do banco na hora do build. Sem eles, a página sai sem preço. */
export type Prices = Map<string, { price: number; hours: number }>;

export function serviceHtml(index: string, page: ServicePage, site: string, prices: Prices): string {
  const meta = serviceMeta(page);
  const now = prices.get(page.id);
  const { includes, excludes } = serviceLists(page);
  const list = (items: string[]) => `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  const url = `${site}${meta.path}`;
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Service",
      serviceType: page.name,
      name: page.heading,
      description: page.intro,
      url,
      provider: { "@type": "Organization", name: "Lustrei", url: `${site}/` },
      areaServed: { "@type": "City", name: "São Paulo" },
      ...(now ? { offers: { "@type": "Offer", priceCurrency: "BRL", priceSpecification: { "@type": "PriceSpecification", minPrice: now.price, priceCurrency: "BRL" } } } : {}),
    },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Lustrei", item: `${site}/` }, { "@type": "ListItem", position: 2, name: page.name, item: url }] },
  ];
  const body = [
    `<main class="mx-auto max-w-3xl px-5 py-10">`,
    `<h1 class="font-display text-[38px] font-extrabold leading-tight">${escapeHtml(page.heading)}</h1>`,
    `<p>${escapeHtml(page.intro)}</p>`,
    now ? `<p>A partir de R$ ${now.price}. Cerca de ${now.hours} horas. Cada diarista define o próprio preço.</p>` : "",
    `<p><a href="/pedir?tipo=${page.id}">Pedir ${escapeHtml(page.name.toLowerCase())}</a></p>`,
    `<h2>O que inclui</h2>${list(includes)}`,
    `<h2>O que não inclui</h2>${list(excludes)}`,
    `<h2>Antes de pedir</h2>`,
    ...page.tips.map((tip) => `<h3>${escapeHtml(tip.title)}</h3><p>${escapeHtml(tip.text)}</p>`),
    `<p>${page.near.map((slug) => servicePage(slug)!).map((near) => `<a href="${servicePath(near)}">${escapeHtml(near.name)}</a>`).join(" · ")}</p>`,
    `</main>`,
  ].join("");
  return readyHtml(index, meta, site, body, data);
}
