// Texto das páginas principais que também vai no HTML pronto (vite.config.ts). Sem importar nada do app.
import { HOOD_PAGES, hoodPath } from "./hoodPages";
import { SERVICE_PAGES, servicePath, type Prices } from "./servicePages";
import { escapeHtml, readyHeader, readyHtml, SITE_PAGES } from "./sitePages";

export const HOME_TITLE = "Sua casa limpa por quem você escolhe";
export const HOME_TEXT = "Monte a casa e veja quanto custa.";

/** "jardinagem, pintura e mais 2": os nomes dos serviços ligados além da faxina, sem encher a tela. */
export function namesOf(names: string[], most = 3): string {
  const low = names.map((name) => name.charAt(0).toLowerCase() + name.slice(1));
  const list = low.length > most ? [...low.slice(0, most), `mais ${low.length - most}`] : low;
  return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} e ${list.at(-1)}`;
}

/** Textos da página inicial quando há serviço além da faxina ligado no painel. */
export const mixedHome = (names: string[]) => ({
  title: "Sua casa cuidada por quem você escolhe",
  text: `Faxina, ${namesOf(names)}. Escolha o serviço e veja quanto custa.`,
  faq: { q: "Vocês fazem só faxina?", a: `Não. Você também pode pedir ${namesOf(names, 10)}. Conte o que precisa e escolha o dia. Você vê o preço antes de fechar.` },
});

/** app/direct: a resposta em cada posição da chave de pagamento do painel. Sem nenhuma, vale "a" nas duas. */
interface Faq {
  q: string;
  a?: string;
  app?: string;
  direct?: string;
}
export type PayMode = "app" | "direct";
/** Sem modo (HTML pronto, que é montado antes de saber da chave): fica de fora o que só vale em uma posição. */
export const faqsFor = (list: readonly Faq[], mode?: PayMode): { q: string; a: string }[] =>
  list.flatMap((item) => {
    const a = (mode && item[mode]) || item.a;
    return a ? [{ q: item.q, a }] : [];
  });

export const HOME_FAQS: readonly Faq[] = [
  { q: "O preço da lista é o final?", a: "É a partir de quanto cada diarista cobra. Ela confirma o preço depois de ver o tamanho da sua casa, e você só fecha se gostar. Quando aparece “Preço a combinar”, ela diz o preço ao responder o seu pedido." },
  { q: "Como sei se a diarista é boa?", a: "No perfil dela você vê as estrelas, os comentários e as recomendações que ela já tem. Quem está começando aparece como “Nova no Lustrei”. O selo “Identidade conferida” mostra quem já teve o documento conferido pela nossa equipe. Ele não é consulta de antecedentes criminais." },
  { q: "E se a diarista não vier?", a: "Avise na página do seu pedido. A gente acha outra, sem você preencher tudo de novo. Se ninguém puder no mesmo dia, você escolhe outro. Se ninguém for, você não paga a faxina.", app: "Avise na página do seu pedido. A gente acha outra, sem você preencher tudo de novo. Se ninguém puder no mesmo dia, você escolhe outro. Se ninguém for, devolvemos tudo." },
  { q: "Já pedi. Onde vejo os preços?", a: "Abra esta página no mesmo celular em que você pediu: aparece um aviso no alto com o seu pedido. Se preferir, toque no botão do e-mail que mandamos para você." },
  { q: "Preciso criar conta ou baixar aplicativo?", a: "Não. Você pede aqui mesmo, pelo celular, sem senha e sem cartão." },
  { q: "Quanto custa pedir?", a: "Nada. Você só paga a faxina, e vê o preço antes de fechar." },
  { q: "Como eu pago a faxina?", direct: "Direto para a diarista, no Pix, depois que ela termina. A chave dela aparece no seu pedido. O Lustrei não cobra nada de você.", app: "Aqui no Lustrei, no Pix ou no cartão, na hora de fechar com a diarista. O dinheiro fica com o Lustrei, e ela só recebe depois da faxina." },
  { q: "O preço pode mudar depois?", direct: "O preço é o que a diarista respondeu e você aceitou. Se precisar de algo a mais no dia, combine antes com ela.", app: "Não. O valor que você vê ao lado do nome da diarista é o que você paga no Pix. No cartão são 3% a mais, e a tela mostra o total. Pagou, está pago: ninguém pode cobrar mais nada. Pedido para o mesmo dia já aparece com 20% a mais, e para o dia seguinte ou fim de semana, com 10%." },
  { q: "Paguei e desisti. E agora?", app: "Até 10 minutos depois de pagar, ou até 24 horas antes da faxina, devolvemos tudo. Entre 24 e 3 horas antes, ficam 20% da faxina, no máximo R$ 40. Com menos de 3 horas, o valor não volta, porque a diarista reservou o dia. Se ela faltar, devolvemos tudo." },
  { q: "Preciso escolher a diarista?", a: "Só se quiser. Depois de enviar o pedido, toque em “Escolher por mim” e diga até quanto quer pagar. A gente escolhe, manda o nome e o preço dela, e você ainda pode trocar. Não custa nada." },
  { q: "Quanto tempo demora para receber um preço?", a: "Depende de quem está livre no dia. O pedido fica aberto por até 1 dia, e avisamos no seu e-mail quando chegar o primeiro preço. Quem pede com alguns dias de antecedência dá mais tempo para as diaristas responderem." },
  { q: "Errei alguma coisa no pedido. E agora?", a: "Abra o seu pedido. Telefone e e-mail você corrige ali mesmo. Se errou o dia ou o tipo de faxina, toque em “Cancelar pedido” e faça outro. Não paga nada por isso." },
  { q: "Posso pedir faxina para a casa dos meus pais?", a: "Pode. Você pede e paga pelo celular, de onde estiver. Avisamos quando a diarista chegar e quando ela terminar." },
];

export const SHORT_STEPS = [
  { title: "Peça", text: "Conte como é a casa e escolha o dia." },
  { title: "Escolha", text: "Veja o preço e o perfil de cada diarista." },
  { title: "Combine e pronto", text: "Você vê o preço e como pagar antes de fechar." },
];

export const PRO_GOOD = [
  { title: "Pedidos de faxina em São Paulo", text: "Chegam só nos dias em que você está livre." },
  { title: "Você vê quanto recebe", text: "O preço é seu, e a tela mostra quanto entra para você antes de aceitar." },
  { title: "Ninguém cobra barato demais", text: "Cada faxina tem um preço mínimo. Ninguém derruba o seu preço." },
  { title: "Clientes fixas", text: "Quem gosta do seu trabalho pode querer você toda semana ou a cada 15 dias. Você decide se aceita." },
  { title: "Traga sua boa fama", text: "Clientes antigas recomendam você por um link. Assim o seu perfil já começa com boas palavras." },
  { title: "Suas estrelas ajudam", text: "Cliente feliz dá estrelas. Com mais estrelas, você é mais escolhida." },
  { title: "Alguém acompanha você", text: "Escolha uma pessoa de confiança para ver se você chegou e saiu bem. E tem botão de ajuda durante a faxina." },
  { title: "Agenda pronta", text: "Faxina marcada já entra na agenda, com endereço e telefone." },
  { title: "Teve um imprevisto?", text: "Você pode passar a faxina para uma amiga de confiança." },
];

/** O que ela ganha, com o item do dinheiro conforme a chave de pagamento. */
const PRO_MONEY: Record<PayMode, { title: string; text: string }> = {
  app: { title: "Você não corre atrás de pagamento", text: "A cliente paga antes, ao Lustrei. Depois da faxina, você recebe por Pix, já sem a taxa de 15%: em até 3 dias úteis se ela pagou no Pix, ou cerca de 30 dias se foi no cartão. E vê o valor antes de aceitar." },
  direct: { title: "O dinheiro é todo seu", text: "A cliente paga no Pix, direto para você. O Lustrei não fica com nada da faxina." },
};
export const proGood = (mode: PayMode) => PRO_GOOD.map((item, index) => (index === 1 ? PRO_MONEY[mode] : item));

/** Agenda grátis (/agenda-gratis): o que funciona sem plano. Só entra aqui o que o app faz hoje. */
export const AGENDA_TITLE = "Suas clientes e seus ganhos num lugar só.";
export const AGENDA_TEXT = "Você já é profissional. Agora com agenda e cobrança no celular, de graça.";
export const AGENDA_GOOD = [
  { title: "Agenda que se completa sozinha", text: "Anote a cliente fixa uma vez. Toda semana ou a cada 15 dias, a faxina já aparece no dia certo." },
  { title: "Ficha de cada cliente", text: "Endereço, telefone e recados, como onde fica a chave. Só você vê os recados." },
  { title: "Cobrança pronta", text: "O app monta o Pix com o valor certo. Você manda no WhatsApp ou mostra o QR code." },
  { title: "Quanto você ganhou", text: "Veja o que já recebeu, o que falta cobrar e o que vem pela frente." },
  { title: "Comprovante de trabalho", text: "Um PDF com suas faxinas e seus ganhos, para mostrar quando pedirem." },
];
export const AGENDA_FAQS: readonly Faq[] = [
  { q: "É grátis mesmo?", a: "É. Agenda, clientes, cobrança por Pix, ganhos e comprovante não custam nada. O plano pago é só para quem quer receber pedidos de clientes novas." },
  { q: "Vocês ficam com parte do meu dinheiro?", a: "Das suas clientes, não. O Pix sai delas direto para a sua conta.", app: "Das suas clientes, não. O Pix sai delas direto para a sua conta. A taxa de 15% é só nos pedidos que chegam pelo Lustrei." },
  { q: "Minha cliente precisa baixar alguma coisa?", a: "Não. Ela recebe a sua mensagem no WhatsApp, como sempre." },
  { q: "Vocês vão falar com as minhas clientes?", a: "Não. As clientes que você anota são só suas. Não mandamos propaganda para elas nem mostramos para outras diaristas." },
];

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
    readyHeader(true, HOME_TITLE, HOME_TEXT, "/pedir", "Pedir faxina") +
    main([
      `<p>Diarista na cidade de São Paulo. Pedir é grátis.</p>`,
      `<h2>Se a diarista não for, a gente acha outra</h2><p>Se ninguém puder no mesmo dia, você escolhe outro. Se ninguém for, você não paga a faxina.</p>`,
      `<h2>Como funciona</h2>${pairs(SHORT_STEPS)}`,
      services(prices),
      `<h2>Dúvidas</h2>${pairs(faqsFor(HOME_FAQS).map(({ q, a }) => ({ title: q, text: a })))}`,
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
  if (key === "express") {
    return main([
      `<h1 class="font-display text-[34px] font-extrabold leading-tight">Faxina express em São Paulo</h1>`,
      `<p>Diarista para hoje ou amanhã, na cidade de São Paulo. Você deixa nome e WhatsApp e pode sair: avisamos quando uma diarista puder ir. Pedir é grátis.</p>`,
      `<h2>Como funciona</h2>${pairs([
        { title: "Escolha o dia", text: "Hoje ou amanhã. Chamamos as diaristas das 7h às 21h30." },
        { title: "Veja quem pode ir", text: "Cada diarista diz a que horas chega, e você escolhe quem vai." },
        { title: "Combine no WhatsApp", text: "Bairro, tamanho da casa e preço vocês combinam direto." },
      ])}`,
      `<p><a href="/pedir">Quero escolher outro dia e comparar preços</a></p>`,
    ]);
  }
  if (key === "souDiarista") {
    return (
      readyHeader(false, "Mais faxinas, com preço justo.", "Trabalhe como diarista em São Paulo. Os primeiros dias são grátis.", "/comecar", "Começar grátis") +
      main([`<h2>O que você ganha</h2>${pairs(PRO_GOOD)}`, `<p><a href="/">Página inicial</a></p>`])
    );
  }
  if (key === "agenda") {
    return (
      readyHeader(false, AGENDA_TITLE, AGENDA_TEXT, "/comecar", "Começar grátis") +
      main([`<h2>O que você faz de graça</h2>${pairs(AGENDA_GOOD)}`, `<h2>Dúvidas</h2>${pairs(faqsFor(AGENDA_FAQS).map(({ q, a }) => ({ title: q, text: a })))}`, `<p><a href="/sou-diarista">Quero receber pedidos de faxina</a></p>`])
    );
  }
  if (key === "temporada") {
    return (
      readyHeader(true, "Limpeza entre um hóspede e outro.", "Você diz até que horas o imóvel precisa ficar pronto. As diaristas mandam o preço, e você escolhe quem vai.", "/meu-negocio?tipo=temporada", "Pedir a primeira limpeza") +
      main([`<p>Para quem anuncia no Airbnb, no Booking e em outros sites, na cidade de São Paulo. A primeira limpeza não tem taxa do Lustrei.</p>`])
    );
  }
  if (key === "negocios") {
    return (
      readyHeader(true, "Faxina para o seu negócio, sem correr atrás.", "Escritório, consultório, loja, imobiliária e imóvel de temporada, na cidade de São Paulo.", "/meu-negocio", "Começar") +
      main([`<p>Cadastre o local uma vez, peça em poucos toques, veja o preço e o perfil de cada diarista e escolha quem vai.</p>`])
    );
  }
  if (key === "empresas") {
    return (
      readyHeader(true, "Indique diaristas e ganhe por cada uma que assinar.", "Parceria gratuita para condomínios, imobiliárias e administradoras.", "/parceiro", "Quero ser parceiro") +
      main([`<p><a href="/negocios">Preciso de faxina para a minha empresa</a></p>`])
    );
  }
  return "";
}
