// Título, descrição e endereço oficial das páginas que o Google deve mostrar separadas da tela inicial.
// Saem em dois lugares: na tela (usePageMeta) e no HTML pronto de cada página (vite.config.ts).
// Página nova aqui também precisa entrar no rewrite do vercel.json e no public/sitemap.xml.
export interface SitePage {
  path: string;
  title: string;
  description: string;
}

export const SITE_PAGES = {
  home: {
    path: "/",
    title: "Diarista em São Paulo: veja o preço e escolha quem vai · Lustrei",
    description: "Peça uma faxina na cidade de São Paulo, veja o preço de cada diarista e escolha quem vai. Pedir é grátis. É diarista? Receba pedidos de clientes perto de você.",
  },
  souDiarista: {
    path: "/sou-diarista",
    title: "Trabalhe como diarista em São Paulo · Lustrei",
    description: "É diarista? Receba pedidos de faxina em São Paulo nos dias em que você está livre. Você dá o seu preço e recebe por Pix depois da faxina. Os primeiros dias são grátis.",
  },
  agenda: {
    path: "/agenda-gratis",
    title: "Agenda grátis para diarista: clientes, cobrança e ganhos · Lustrei",
    description: "Diarista, organize suas clientes no celular, de graça: agenda que se repete, cobrança por Pix pronta, quanto você ganhou e comprovante de trabalho em PDF.",
  },
  negocios: {
    path: "/negocios",
    title: "Faxina para empresas em São Paulo · Lustrei",
    description: "Faxina para escritório, consultório, loja, imobiliária e imóvel de temporada em São Paulo. Você vê o preço de cada diarista e escolhe quem vai.",
  },
  temporada: {
    path: "/temporada",
    title: "Limpeza entre hóspedes em São Paulo · Lustrei",
    description: "Aluga por temporada em São Paulo? Diga até que horas o imóvel precisa ficar pronto, veja o preço das diaristas e escolha quem faz a limpeza entre um hóspede e outro.",
  },
  pedir: {
    path: "/pedir",
    title: "Pedir faxina em São Paulo · Lustrei",
    description: "Peça uma faxina em São Paulo em poucos toques. Monte a casa, escolha o dia e receba o preço das diaristas. Pedir é grátis, sem senha e sem cartão.",
  },
  express: {
    path: "/faxina-express",
    title: "Faxina express em São Paulo: diarista para hoje ou amanhã · Lustrei",
    description: "Precisa de diarista para hoje ou amanhã em São Paulo? Deixe nome e WhatsApp. Avisamos quando uma diarista puder ir, e você escolhe quem vai. Pedir é grátis.",
  },
  empresas: {
    path: "/empresas",
    title: "Parceria para condomínios e imobiliárias · Lustrei",
    description: "Condomínios, imobiliárias e administradoras indicam diaristas para o Lustrei e recebem por cada uma que assinar. A parceria é gratuita.",
  },
  termos: { path: "/termos", title: "Termos de uso · Lustrei", description: "As regras do Lustrei para clientes, diaristas, empresas e parceiros." },
  privacidade: { path: "/privacidade", title: "Política de privacidade · Lustrei", description: "Quais dados o Lustrei usa, para quê, com quem compartilha e como pedir para apagar." },
  conduta: { path: "/codigo-de-conduta", title: "Código de conduta · Lustrei", description: "O que esperamos de clientes e diaristas: respeito, segurança e combinado cumprido." },
  excluir: { path: "/excluir-conta", title: "Excluir minha conta · Lustrei", description: "Como apagar sua conta e seus dados do Lustrei." },
} satisfies Record<string, SitePage>;

export const escapeHtml = (value: string): string => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Troca no HTML do site o que é próprio da página. `extra` entra no <head>, logo depois do endereço oficial. */
export function pageHtml(index: string, page: SitePage, site: string, extra = ""): string {
  const url = `${site}${page.path}`;
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const swaps: [RegExp, string][] = [
    [/<title>[^<]*<\/title>/, `<title>${title}</title>`],
    [/<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${description}" />`],
    [/<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />${extra}`],
    [/<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${title}" />`],
    [/<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${description}" />`],
  ];
  return swaps.reduce((html, [pattern, value]) => {
    if (!pattern.test(html)) throw new Error(`Página ${page.path}: não achei ${pattern} no index.html`);
    return html.replace(pattern, () => value);
  }, index);
}

/** Topo do HTML pronto, com a mesma cor do topo da tela. */
export const readyHeader = (dark: boolean, title: string, text: string, link: string, label: string) =>
  `<header class="${dark ? "lado-cliente" : "lado-diarista"} bg-foam px-5 pb-8 pt-10 text-foreground"><div class="mx-auto max-w-3xl"><h1 class="font-display text-[36px] font-bold leading-none">${escapeHtml(title)}</h1><p class="mt-4 text-[20px] font-semibold">${escapeHtml(text)}</p><p class="mt-7"><a class="flex min-h-16 max-w-md items-center justify-center rounded-[18px] bg-primary px-4 text-[22px] font-bold text-primary-foreground" href="${link}">${escapeHtml(label)}</a></p></div></header>`;

/** Página com texto: o Google lê sem precisar abrir o app. O React troca este texto pela tela assim que carrega. */
export function readyHtml(index: string, page: SitePage, site: string, body: string, data: object[] = []): string {
  const root = '<div id="root"></div>';
  if (!index.includes(root)) throw new Error(`Página ${page.path}: não achei #root no index.html`);
  const extra = data.length ? `\n    <script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>` : "";
  return pageHtml(index, page, site, extra).replace(root, () => `<div id="root">${body}</div>`);
}

/** O painel instala como outro app: nome, ícone e manifesto próprios, e fora do Google. */
export function adminHtml(index: string): string {
  const swaps: [RegExp, string][] = [
    [/<title>[^<]*<\/title>/, "<title>Painel do Lustrei</title>"],
    [/<link rel="canonical" href="[^"]*"\s*\/?>/, `<meta name="robots" content="noindex" />`],
    [/<link rel="manifest" href="[^"]*"\s*\/?>/, `<link rel="manifest" href="/painel.webmanifest" />`],
    [/<link rel="apple-touch-icon" href="[^"]*"\s*\/?>/, `<link rel="apple-touch-icon" href="/painel-apple.png" />`],
    [/<meta name="apple-mobile-web-app-title" content="[^"]*"\s*\/?>/, `<meta name="apple-mobile-web-app-title" content="Painel" />`],
    [/<meta name="theme-color" content="[^"]*"\s*\/?>/, `<meta name="theme-color" content="#EFFAF7" />`],
  ];
  return swaps.reduce((html, [pattern, value]) => {
    if (!pattern.test(html)) throw new Error(`Painel: não achei ${pattern} no index.html`);
    return html.replace(pattern, () => value);
  }, index);
}
