// Texto das páginas principais que também vai no HTML pronto (vite.config.ts). Sem importar nada do app.
import { HOOD_PAGES, hoodPath } from "./hoodPages";
import { SERVICE_PAGES, servicePath, type Prices } from "./servicePages";
import { escapeHtml, readyHtml, SITE_PAGES } from "./sitePages";

export const HOME_TITLE = "Escolha quem vai limpar sua casa";
export const HOME_TEXT = "Veja o preço antes. Pague direto para a diarista, no Pix, depois da faxina.";

export const HOME_FAQS: { q: string; a: string }[] = [
  { q: "O preço da lista é o final?", a: "É a partir de quanto cada diarista cobra. Ela confirma o preço depois de ver o tamanho da sua casa, e você só fecha se gostar. Quando aparece “Preço a combinar”, ela diz o preço ao responder o seu pedido." },
  { q: "Como sei se a diarista é boa?", a: "No perfil dela você vê as estrelas, os comentários e as recomendações que ela já tem. Quem está começando aparece como “Nova no Lustrei”. O selo “Identidade conferida” mostra quem já teve o documento conferido pela nossa equipe. Ele não é consulta de antecedentes criminais." },
  { q: "E se a diarista não vier?", a: "Avise na página do seu pedido. A gente acha outra, sem você preencher tudo de novo. Se ninguém puder no mesmo dia, você escolhe outro. Você só paga depois da faxina." },
  { q: "Já pedi. Onde vejo os preços?", a: "Abra esta página no mesmo celular em que você pediu: aparece um aviso no alto com o seu pedido. Se preferir, toque no botão do e-mail que mandamos para você." },
  { q: "Preciso criar conta ou baixar aplicativo?", a: "Não. Você pede aqui mesmo, pelo celular, sem senha e sem cartão." },
  { q: "Quanto custa pedir?", a: "Nada. Você só paga a faxina, direto para a diarista, depois que ela termina. Vale para qualquer dia, até para hoje e amanhã." },
  { q: "Preciso escolher a diarista?", a: "Só se quiser. No fim do pedido, toque em “O Lustrei escolhe por mim” e diga até quanto quer pagar. A gente escolhe, manda o nome e o preço dela, e você ainda pode trocar. Não custa nada." },
  { q: "Quanto tempo demora para receber um preço?", a: "Depende de quem está livre no dia. O pedido fica aberto por até 1 dia, e avisamos no seu e-mail quando chegar o primeiro preço. Quem pede com alguns dias de antecedência dá mais tempo para as diaristas responderem." },
  { q: "Errei alguma coisa no pedido. E agora?", a: "Abra o seu pedido. Telefone e e-mail você corrige ali mesmo. Se errou o dia ou o tipo de faxina, toque em “Cancelar pedido” e faça outro. Não paga nada por isso." },
  { q: "Posso pedir faxina para a casa dos meus pais?", a: "Pode. Você pede e paga pelo celular, de onde estiver. Avisamos quando a diarista chegar e quando ela terminar." },
];

export const SHORT_STEPS = [
  { title: "Peça", text: "Conte como é a casa e escolha o dia." },
  { title: "Escolha", text: "Veja o preço e o perfil de cada diarista." },
  { title: "Pague no fim", text: "Direto para ela, no Pix, depois da faxina." },
];

export const PRO_GOOD = [
  { title: "Pedidos de faxina em São Paulo", text: "Chegam só nos dias em que você está livre." },
  { title: "O dinheiro é todo seu", text: "A cliente paga no Pix, direto para você. O Lustrei não fica com nada da faxina." },
  { title: "Ninguém cobra barato demais", text: "Cada faxina tem um preço mínimo. Ninguém derruba o seu preço." },
  { title: "Clientes fixas", text: "Quem gosta do seu trabalho pode querer você toda semana ou a cada 15 dias. Você decide se aceita." },
  { title: "Traga sua boa fama", text: "Clientes antigas recomendam você por um link. Assim o seu perfil já começa com boas palavras." },
  { title: "Suas estrelas ajudam", text: "Cliente feliz dá estrelas. Com mais estrelas, você é mais escolhida." },
  { title: "Alguém acompanha você", text: "Escolha uma pessoa de confiança para ver se você chegou e saiu bem. E tem botão de ajuda durante a faxina." },
  { title: "Agenda pronta", text: "Faxina marcada já entra na agenda, com endereço e telefone." },
  { title: "Teve um imprevisto?", text: "Você pode passar a faxina para uma amiga de confiança." },
];

const open = (dark: boolean, title: string, text: string, link: string, label: string) =>
  `<header class="${dark ? "bg-night" : "bg-primary"} px-5 pb-8 pt-10 text-primary-foreground"><div class="mx-auto max-w-3xl"><h1 class="font-display text-[38px] font-extrabold leading-tight">${escapeHtml(title)}</h1><p class="mt-4 text-[20px] font-semibold">${escapeHtml(text)}</p><p class="mt-7"><a class="flex min-h-16 max-w-md items-center justify-center rounded-2xl bg-manga px-4 text-[22px] font-extrabold text-night" href="${link}">${escapeHtml(label)}</a></p></div></header>`;
const main = (parts: string[]) => `<main class="mx-auto max-w-3xl px-5 py-10">${parts.join("")}</main>`;
const pairs = (items: { title: string; text: string }[]) => items.map((item) => `<h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.text)}</p>`).join("");

function services(prices: Prices): string {
  return `<h2>Tipos de faxina</h2><ul>${SERVICE_PAGES.map((page) => {
    const now = prices.get(page.id);
    return `<li><a href="${servicePath(page)}">${escapeHtml(page.name)}</a>${now ? `: a partir de R$ ${now.price}` : ""}</li>`;
  }).join("")}</ul>`;
}

export function homeHtml(index: string, site: string, prices: Prices): string {
  const data = [
    { "@context": "https://schema.org", "@type": "Organization", name: "Lustrei", url: `${site}/`, logo: `${site}/icon-512.png`, areaServed: { "@type": "City", name: "São Paulo" } },
    { "@context": "https://schema.org", "@type": "WebSite", name: "Lustrei", url: `${site}/`, inLanguage: "pt-BR" },
  ];
  const body =
    open(true, HOME_TITLE, HOME_TEXT, "/pedir", "Pedir faxina") +
    main([
      `<p>Diarista na cidade de São Paulo. Pedir é grátis.</p>`,
      `<h2>Se a diarista não for, a gente acha outra</h2><p>Se ninguém puder no mesmo dia, você escolhe outro. Só paga depois da faxina.</p>`,
      `<h2>Como funciona</h2>${pairs(SHORT_STEPS)}`,
      services(prices),
      `<h2>Dúvidas</h2>${pairs(HOME_FAQS.map(({ q, a }) => ({ title: q, text: a })))}`,
      `<h2>Veja no seu bairro</h2><ul>${HOOD_PAGES.map((page) => `<li><a href="${hoodPath(page)}">Diarista ${escapeHtml(page.where)}</a></li>`).join("")}</ul>`,
      `<h2>Para diaristas e empresas</h2><ul><li><a href="/sou-diarista">Sou diarista</a></li><li><a href="/negocios">Tenho empresa</a></li><li><a href="/temporada">Alugo por temporada</a></li><li><a href="/empresas">Quero ser parceiro</a></li></ul>`,
    ]);
  return readyHtml(index, SITE_PAGES.home, site, body, data);
}

/** Texto que vai no HTML pronto das outras páginas. Quem não está aqui sai só com título e descrição. */
export function pageBody(key: keyof typeof SITE_PAGES, prices: Prices): string {
  if (key === "pedir") {
    return main([
      `<h1 class="font-display text-[34px] font-extrabold leading-tight">Peça sua faxina</h1>`,
      `<p>Diarista na cidade de São Paulo. Conte como é a casa, escolha o dia e receba o preço de cada diarista. Pedir é grátis, sem senha e sem cartão.</p>`,
      services(prices),
    ]);
  }
  if (key === "souDiarista") {
    return (
      open(false, "Mais faxinas, com preço justo.", "Trabalhe como diarista em São Paulo. Os primeiros dias são grátis.", "/comecar", "Começar grátis") +
      main([`<h2>O que você ganha</h2>${pairs(PRO_GOOD)}`, `<p><a href="/">Página inicial</a></p>`])
    );
  }
  if (key === "temporada") {
    return (
      open(true, "Limpeza entre um hóspede e outro.", "Você diz até que horas o imóvel precisa ficar pronto. As diaristas mandam o preço, e você escolhe quem vai.", "/meu-negocio?tipo=temporada", "Pedir a primeira limpeza") +
      main([`<p>Para quem anuncia no Airbnb, no Booking e em outros sites, na cidade de São Paulo. A primeira limpeza não tem taxa do Lustrei.</p>`])
    );
  }
  if (key === "negocios") {
    return (
      open(true, "Faxina para o seu negócio, sem correr atrás.", "Escritório, consultório, loja, imobiliária e imóvel de temporada, na cidade de São Paulo.", "/meu-negocio", "Começar") +
      main([`<p>Cadastre o local uma vez, peça em poucos toques, veja o preço e o perfil de cada diarista e pague a faxina direto para ela, no Pix.</p>`])
    );
  }
  if (key === "empresas") {
    return (
      open(true, "Indique diaristas e ganhe por cada uma que assinar.", "Parceria gratuita para condomínios, imobiliárias e administradoras.", "/parceiro", "Quero ser parceiro") +
      main([`<p><a href="/negocios">Preciso de faxina para a minha empresa</a></p>`])
    );
  }
  return "";
}
