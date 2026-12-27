// Páginas por bairro (/faxina/moema). O texto daqui sai em dois lugares: na tela e no HTML que o Google lê (vite.config.ts).
// Cada bairro tem texto próprio e verdadeiro. Não copie o de outro trocando só o nome: o Google trata isso como spam.
export interface HoodPage {
  slug: string;
  /** Nome igual ao da lista de bairros do banco. */
  name: string;
  /** "em Moema", "na Vila Clementino". */
  where: string;
  intro: string;
  tipsTitle: string;
  tips: { title: string; text: string }[];
  /** Vizinhos com página, por slug. */
  near: string[];
}

export const HOOD_PAGES: HoodPage[] = [
  {
    slug: "moema",
    name: "Moema",
    where: "em Moema",
    intro: "Veja quem atende Moema e está livre no dia que você precisa. Escolha uma diarista ou peça o preço para todas.",
    tipsTitle: "Faxina em apartamento: o que combinar antes",
    tips: [
      { title: "Avise a portaria", text: "Muitos prédios pedem o nome e o documento de quem vai entrar. Deixe a entrada liberada na véspera, com o nome da diarista." },
      { title: "Confira o horário do condomínio", text: "Alguns prédios têm hora para barulho, para usar o elevador de serviço e para descer o lixo. Marque a chegada já pensando nisso." },
      { title: "Fale das janelas", text: "Limpar o vidro por fora, em andar alto, é perigoso e não faz parte da faxina. Conte se quer só o lado de dentro." },
    ],
    near: ["indianopolis", "vila-nova-conceicao", "planalto-paulista"],
  },
  {
    slug: "vila-clementino",
    name: "Vila Clementino",
    where: "na Vila Clementino",
    intro: "Mora, estuda ou trabalha perto dos hospitais da Vila Clementino? Veja quem está livre e marque a faxina para o dia da sua folga.",
    tipsTitle: "Para quem tem pouco tempo em casa",
    tips: [
      { title: "Apartamento pequeno também vale", text: "Quarto e sala ou estúdio: conte só os cômodos que existem. Se quiser apenas cozinha e banheiro, escolha a Faxina rápida." },
      { title: "Plantão no dia da faxina", text: "Se você não vai estar em casa, combine com a diarista quem abre a porta e como ela devolve a chave." },
      { title: "Divide o apartamento?", text: "Diga no recado quais quartos entram na faxina. Assim ela dá o preço certo e não mexe no que é dos outros." },
    ],
    near: ["moema", "indianopolis", "planalto-paulista"],
  },
  {
    slug: "vila-nova-conceicao",
    name: "Vila Nova Conceição",
    where: "na Vila Nova Conceição",
    intro: "Conte o tamanho da casa ou do apartamento na Vila Nova Conceição, veja quem está livre e receba o preço antes de marcar.",
    tipsTitle: "Casa grande ou com acabamento delicado",
    tips: [
      { title: "Conte todos os banheiros", text: "Suítes, lavabo e banheiro de serviço mudam o tempo da faxina. Conte cada um para o preço vir certo." },
      { title: "Mármore, madeira e inox", text: "Diga no recado o que é delicado e deixe separado o produto que você usa. Produto errado mancha." },
      { title: "Muito para um dia só?", text: "Peça a Faxina pesada, ou divida em dois dias: um para a parte social e outro para os quartos." },
    ],
    near: ["moema", "indianopolis", "vila-clementino"],
  },
  {
    slug: "indianopolis",
    name: "Indianópolis",
    where: "em Indianópolis",
    intro: "Em Indianópolis tem prédio e tem sobrado, e a faxina muda de um para o outro. Conte como é a sua casa e veja quem está livre.",
    tipsTitle: "Prédio ou sobrado: o que muda",
    tips: [
      { title: "Sobrado tem escada", text: "Escolha “Casa com escada” no pedido. Subir e descer com balde leva mais tempo, e a diarista já considera isso." },
      { title: "Escreva Indianópolis ou Moema?", text: "O bairro fica no distrito de Moema, e muita gente usa os dois nomes. No pedido, digite o CEP: o bairro aparece sozinho." },
      { title: "Área de serviço e quintal", text: "Quintal ou área externa é um extra. Marque no pedido se quiser incluir." },
    ],
    near: ["moema", "planalto-paulista", "vila-clementino"],
  },
  {
    slug: "planalto-paulista",
    name: "Planalto Paulista",
    where: "no Planalto Paulista",
    intro: "O Planalto Paulista é um bairro de casas. Veja quem está livre para cuidar da sua, com quintal, escada e tudo.",
    tipsTitle: "Faxina em casa: conte estes detalhes",
    tips: [
      { title: "Quintal, garagem e calçada", text: "A faxina padrão é da parte de dentro. Para lavar fora, marque “Quintal ou área externa” no pedido." },
      { title: "Cachorro solto", text: "Conte que tem bicho em casa. No dia, deixe o cachorro separado até ele conhecer a diarista." },
      { title: "Quem abre o portão", text: "Casa não tem portaria. Combine a hora e quem vai receber. Se for outra pessoa, coloque o nome dela no pedido." },
    ],
    near: ["indianopolis", "moema", "vila-clementino"],
  },
];

export const hoodPage = (slug: string): HoodPage | undefined => HOOD_PAGES.find((page) => page.slug === slug);
export const hoodPath = (page: HoodPage): string => `/faxina/${page.slug}`;
export const hoodTitle = (page: HoodPage): string => `Diarista ${page.where}: veja quem está livre · Lustrei`;
export const hoodDescription = (page: HoodPage): string =>
  `Faxina com diarista ${page.where}, em São Paulo. Veja quem está livre, compare os preços e escolha quem vai. Pedir é grátis e você paga direto para ela, no Pix.`;

export const hoodFaqs = (page: HoodPage): { q: string; a: string }[] => [
  { q: `Quanto custa uma diarista ${page.where}?`, a: "Cada diarista define o próprio preço, conforme o tipo de faxina e o tamanho da casa. Você vê o valor antes de marcar e só fecha se gostar." },
  { q: "Preciso pagar para pedir?", a: "Não. Pedir é grátis. Você paga a faxina direto para a diarista, no Pix, depois que ela termina." },
  { q: "Como sei quem é a diarista?", a: "No perfil dela você vê as avaliações, as referências e, quando a nossa equipe já conferiu o documento, o selo “Identidade conferida”. O selo não é consulta de antecedentes criminais." },
];

const escapeHtml = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Monta o HTML de um bairro a partir do index.html pronto. Se o index.html mudar de jeito, o build para e avisa. */
export function hoodHtml(index: string, page: HoodPage, site: string): string {
  const url = `${site}${hoodPath(page)}`;
  const title = escapeHtml(hoodTitle(page));
  const description = escapeHtml(hoodDescription(page));
  const data = [
    { "@context": "https://schema.org", "@type": "Service", serviceType: "Faxina com diarista", name: `Faxina com diarista ${page.where}`, description: hoodDescription(page), url, provider: { "@type": "Organization", name: "Lustrei", url: site }, areaServed: { "@type": "Place", name: `${page.name}, São Paulo, SP` } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Lustrei", item: `${site}/` }, { "@type": "ListItem", position: 2, name: `Faxina ${page.where}`, item: url }] },
  ];
  const body = [
    `<main class="mx-auto max-w-3xl px-5 py-10">`,
    `<h1 class="font-display text-[38px] font-extrabold leading-tight">Diarista ${escapeHtml(page.where)}</h1>`,
    `<p>${escapeHtml(page.intro)}</p>`,
    `<p><a href="/pedir?bairro=${encodeURIComponent(page.name)}">Pedir faxina ${escapeHtml(page.where)}</a></p>`,
    `<h2>${escapeHtml(page.tipsTitle)}</h2>`,
    ...page.tips.map((tip) => `<h3>${escapeHtml(tip.title)}</h3><p>${escapeHtml(tip.text)}</p>`),
    `<h2>Dúvidas</h2>`,
    ...hoodFaqs(page).map((faq) => `<h3>${escapeHtml(faq.q)}</h3><p>${escapeHtml(faq.a)}</p>`),
    `<p>${page.near.map((slug) => hoodPage(slug)!).map((near) => `<a href="${hoodPath(near)}">Diarista ${escapeHtml(near.where)}</a>`).join(" · ")}</p>`,
    `</main>`,
  ].join("");
  const swaps: [RegExp, string][] = [
    [/<title>[^<]*<\/title>/, `<title>${title}</title>`],
    [/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${description}" />`],
    [/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />\n    <script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`],
    [/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${title}" />`],
    [/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${description}" />`],
    [/<div id="root"><\/div>/, `<div id="root">${body}</div>`],
  ];
  return swaps.reduce((html, [pattern, value]) => {
    if (!pattern.test(html)) throw new Error(`Páginas de bairro: não achei ${pattern} no index.html`);
    return html.replace(pattern, () => value);
  }, index);
}
