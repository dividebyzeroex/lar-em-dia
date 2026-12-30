// E-mails automáticos. O banco põe cada e-mail na fila (email_outbox) e chama esta rota;
// ela pega os pendentes, monta o texto pelo tipo e envia pelo contato@lustrei.com.br.
import { env, fail, json, optoutToken, supabaseRest, validHook } from "./_lib.js";
import { TEAM_SUBJECTS } from "./_guias.js";
import { Mailer, renderMail, SITE, SMTP_PASSWORD, type MailContent } from "./_mail.js";

/** O painel tem endereço próprio. */
const ADMIN_SITE = "https://admin.lustrei.com.br";

type Data = Record<string, unknown>;

interface OutboxRow {
  id: number;
  kind: string;
  ref: string;
  to_email: string;
  data: Data;
}

const s = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "");

function day(value: unknown): string {
  const text = s(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const [y, m, d] = text.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1, d!, 12));
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", timeZone: "UTC" }).format(date);
}

/** Data de um timestamp no horário de Brasília (ex.: 05/01/2027). */
function dateBR(value: unknown): string {
  const text = s(value);
  if (!text) return "";
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" }).format(date);
}

function shortDate(value: unknown): string {
  const text = s(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const [y, m, d] = text.split("-");
  return `${d}/${m}/${y}`;
}

function money(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "";
}

/** O que a cliente paga: o valor menos o desconto que o Lustrei completa. */
const toPay = (d: Data) => Number(d.valor) - (Number(d.desconto) || 0);

/** "hoje, às 23h" ou "26/12, às 8h30", no horário de Brasília. */
function moment(value: unknown): string {
  const date = new Date(s(value));
  if (!s(value) || Number.isNaN(date.getTime())) return "";
  const part = (options: Intl.DateTimeFormatOptions, at = date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...options }).format(at);
  const dayOf = (at: Date) => part({ day: "2-digit", month: "2-digit" }, at);
  const when = dayOf(date) === dayOf(new Date()) ? "hoje" : dayOf(date) === dayOf(new Date(Date.now() + 864e5)) ? "amanhã" : dayOf(date);
  const [h, m] = part({ hour: "2-digit", minute: "2-digit" }).split(":");
  return `${when}, às ${Number(h)}h${m === "00" ? "" : m}`;
}

/** (11) 91234-5678 */
function phone(value: unknown): string {
  const n = s(value).replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : s(value);
}

const hours = (d: Data) => d.troca === true ? `chega às ${s(d.hora)}, pronto até ${s(d.fim)}` : [s(d.hora), s(d.fim)].filter(Boolean).join(" às ");
const place = (d: Data) => [s(d.bairro), s(d.cidade)].filter(Boolean).join(", ");
/** De quem é a casa: de quem recebe a diarista, ou de quem pediu. */
const FLAG_REASONS: Record<string, string> = {
  ofensa: "Ofensa ou ameaça",
  assedio: "Assédio ou conteúdo sexual",
  discriminacao: "Preconceito ou discriminação",
  golpe: "Golpe ou informação falsa",
  conteudo: "Texto ou foto que não pode",
};
const homeOf = (d: Data) => s(d.recebe) || s(d.cliente_primeiro);
const hello = (name: string) => (name ? `Olá, ${name}!` : "Olá!");
/** "amanhã" ou "hoje", como o banco mandou. */
const dayWord = (d: Data) => (s(d.quando) === "dia" ? "hoje" : "amanhã");
const requestLink = (d: Data) => `${SITE}/pedido/${s(d.request_id)}${s(d.token) ? `?t=${s(d.token)}` : ""}`;
const planLink = `${SITE}/diarista/plano`;
const watchUrl = (d: Data): string => `${SITE}/acompanhar/${s(d.codigo)}`;
const watchDetails = (d: Data): [string, string][] => [
  ["Bairro", s(d.bairro)],
  ["Horário", s(d.inicio) ? `${s(d.inicio)} até perto das ${s(d.fim)}` : ""],
];
const REFERENCE_REASON: Record<string, string> = {
  outra_diarista: "O WhatsApp é de outra diarista do Lustrei",
  muitas_diaristas: "O mesmo WhatsApp já respondeu para outras diaristas",
  muitas_juntas: "Muitas respostas em menos de uma hora",
};
const KIND_LABEL: Record<string, string> = {
  condominio: "Condomínio",
  administradora: "Administradora de condomínios",
  imobiliaria: "Imobiliária",
  construtora: "Construtora",
  curso: "Curso ou escola",
  associacao: "Associação, igreja ou ONG",
  loja: "Loja",
  outro: "Outro",
};
const BUSINESS_LABEL: Record<string, string> = { temporada: "Imóvel de temporada", negocio: "Escritório, consultório ou loja", imobiliaria: "Imobiliária" };
const planPrice = money(env.planPrice);

function jobDetails(d: Data, who: "cliente" | "diarista"): [string, string][] {
  return [
    ["Serviço", s(d.servico)],
    ["Imóvel", who === "cliente" ? s(d.lugar) : ""],
    ["Dia", day(d.data)],
    ["Horário", hours(d)],
    who === "cliente" ? ["Diarista", s(d.diarista)] : ["Cliente", s(d.cliente)],
    [who === "cliente" ? "Quem recebe" : "Quem recebe você", [s(d.recebe), s(d.recebe) ? phone(d.recebe_fone) : ""].filter(Boolean).join(" · ")],
    ["Endereço", [s(d.endereco), s(d.bairro)].filter(Boolean).join(" · ")],
    ...((d.pago_app === true && Number(d.preco_cliente) > 0
      ? who === "cliente"
        ? [["Você pagou", money(d.preco_cliente)]]
        : [["A cliente pagou", money(d.preco_cliente)], ["Você recebe", money(d.preco_diarista)]]
      : [["Valor", money(d.valor)]]) as [string, string][]),
    ["Seu WhatsApp", who === "cliente" ? phone(d.whatsapp) : ""],
  ];
}

/** Próximas datas da diarista fixa, por extenso. */
const dates = (d: Data) => (Array.isArray(d.datas) ? d.datas.map((item) => day(item)).filter(Boolean).join("; ") : "");

function fixedDetails(d: Data, who: "cliente" | "diarista"): [string, string][] {
  return [
    ["Serviço", s(d.servico)],
    ["Frequência", s(d.cada)],
    ["Horário", [s(d.hora), s(d.fim)].filter(Boolean).join(" às ")],
    who === "cliente" ? ["Diarista", s(d.diarista)] : ["Cliente", s(d.cliente_primeiro)],
    ["Bairro", s(d.bairro)],
    ["Valor por faxina", money(d.valor)],
    dates(d) ? ["Próximas datas", dates(d)] : ["Primeiro dia", day(d.dia)],
  ];
}

const openJobs = (d: Data): Data[] => (Array.isArray(d.faxinas) ? (d.faxinas as Data[]) : []);

/** Uma pendência do painel em uma frase. */
function pendingText(item: Data): string {
  const client = s(item.cliente) || "cliente";
  const pro = s(item.diarista) || "a diarista";
  switch (s(item.tipo)) {
    case "sem_resposta":
      return `nenhuma diarista respondeu para ${client}`;
    case "sem_escolha":
      return `${client} ainda não escolheu a diarista`;
    case "sem_endereco":
      return `falta o endereço da faxina de ${client} com ${pro}`;
    case "desistiu":
      return `${pro} não vai mais, e ${client} está sem diarista`;
    case "atrasada":
      return `${pro} ainda não marcou a chegada na casa de ${client}`;
    case "avisar_cliente":
      return `falta avisar ${client} que a diarista não vai mais`;
    default:
      return item.so_cliente === true ? `${client} não confirmou que vai estar em casa` : `${pro} não confirmou a faxina de ${client}`;
  }
}

/** Pedido novo, para a equipe: leva ao painel, onde dá para avisar as diaristas no WhatsApp. */
function adminRequest(d: Data, subject: string, title: string): MailContent {
  const pros = Number(d.diaristas);
  const known = d.diaristas !== undefined && Number.isFinite(pros);
  return {
    subject,
    title,
    paragraphs: !known
      ? []
      : pros > 0
        ? [`${pros === 1 ? "1 diarista pode" : `${pros} diaristas podem`} atender. Abra o painel e toque em "Avisar diaristas" para mandar o WhatsApp.`]
        : ["Nenhuma diarista está livre para este pedido. Fale com a cliente para combinar outro dia."],
    details: [
      ["Cliente", s(d.cliente)],
      ["Telefone", s(d.telefone)],
      ["Serviço", s(d.servico)],
      ["Dia", `${day(d.data)}${s(d.hora) ? ` às ${s(d.hora)}` : ""}`],
      ["Local", place(d)],
      ["Tipo", d.direto === true ? `Pedido direto${s(d.diarista) ? ` para ${s(d.diarista)}` : " para uma diarista"}` : "Aberto para as diaristas da região"],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#operar` },
  };
}

/** O texto de cada tipo de e-mail. */
const TEMPLATES: Record<string, (d: Data) => MailContent> = {
  // E-mail avulso escrito pela equipe (o texto vem pronto na fila).
  personalizado: (d) => {
    const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(s).filter(Boolean) : []);
    const pairs = Array.isArray(d.details)
      ? (d.details as unknown[]).filter((pair): pair is [string, string] => Array.isArray(pair) && pair.length === 2).map(([k, v]) => [s(k), s(v)] as [string, string])
      : [];
    const button = d.button as { label?: unknown; url?: unknown } | undefined;
    const url = s(button?.url);
    return {
      subject: s(d.subject) || "Lustrei",
      preview: s(d.preview) || undefined,
      title: s(d.title),
      paragraphs: list(d.paragraphs),
      details: pairs,
      quote: s(d.quote) || undefined,
      button: url.startsWith("https://") && s(button?.label) ? { label: s(button?.label), url } : undefined,
      after: list(d.after),
    };
  },

  // ---------- Empresas que pedem faxina ----------
  empresa_bem_vinda: (d) => {
    const agency = s(d.tipo) === "imobiliaria";
    const word = agency ? "limpeza" : "faxina";
    const days = dateBR(d.teste_ate);
    const free = Number(d.gratis ?? 0);
    const rate = Number(d.por_faxina ?? 0);
    return {
      subject: `${s(d.empresa)}: conta criada no Lustrei`,
      title: "A sua empresa já está no Lustrei",
      greeting: hello(s(d.contato)),
      paragraphs: [
        agency ? "Agora é só cadastrar o imóvel e pedir a limpeza de entrada ou de saída." : "Agora é só cadastrar o local e pedir a faxina.",
        ...(rate > 0
          ? [
              [
                days ? `Até ${days}, você não paga nada ao Lustrei.` : free === 1 ? `A primeira ${word} é sem taxa.` : free > 1 ? `As ${free} primeiras ${word}s são sem taxa.` : "",
                `${days || free > 0 ? "Depois, o" : "O"} Lustrei cobra ${money(rate)} por ${word}, só quando você escolher a diarista. Se a ${word} não acontecer, devolvemos.${d.plano ? "" : " Não tem mensalidade."}`,
              ]
                .filter(Boolean)
                .join(" "),
            ]
          : []),
        `O valor da ${word} é à parte: você vê o preço e como pagar antes de fechar com a diarista.`,
      ],
      button: { label: "Abrir a minha empresa", url: `${SITE}/meu-negocio` },
    };
  },

  empresa_ativa: (d) => ({
    subject: "O plano da sua empresa está ativo",
    title: "Plano ativo",
    greeting: hello(s(d.contato)),
    paragraphs: ["Recebemos o seu pagamento. Você já pode pedir faxina pela área da empresa, inclusive para hoje ou amanhã."],
    details: [
      ["Empresa", s(d.empresa)],
      ["Pago até", shortDate(d.pago_ate)],
    ],
    button: { label: "Pedir uma faxina", url: `${SITE}/meu-negocio` },
  }),

  empresa_falha: (d) => ({
    subject: "Não conseguimos cobrar o plano da sua empresa",
    title: "O pagamento do plano não passou",
    greeting: hello(s(d.contato)),
    paragraphs: [s(d.motivo), "Troque o cartão na área da empresa para continuar com o plano. As faxinas já marcadas continuam valendo."],
    button: { label: "Resolver o pagamento", url: `${SITE}/meu-negocio` },
  }),

  empresa_vence: (d) => ({
    subject: `O plano da sua empresa vai até ${shortDate(d.pago_ate)}`,
    title: "Hora de pagar mais um mês",
    greeting: hello(s(d.contato)),
    paragraphs: [`O mês pago por Pix vai até ${shortDate(d.pago_ate)}. Pague mais um mês para continuar com o plano, sem taxa por faxina. As faxinas já marcadas continuam valendo.`],
    button: { label: "Pagar mais um mês", url: `${SITE}/meu-negocio` },
  }),

  admin_nova_empresa: (d) => ({
    subject: `Empresa nova no Lustrei: ${s(d.empresa)}`,
    title: "Uma empresa se cadastrou",
    paragraphs: ["Vale uma mensagem para saber se ela precisa de ajuda no primeiro pedido."],
    details: [
      ["Empresa", s(d.empresa)],
      ["Tipo", BUSINESS_LABEL[s(d.tipo)] ?? s(d.tipo)],
      ["Contato", s(d.nome_contato)],
      ["Telefone", phone(d.telefone)],
      ["E-mail", s(d.email)],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#crescer` },
  }),

  admin_empresa_pagou: (d) => ({
    subject: `${s(d.empresa)} pagou o primeiro mês: ${money(d.valor)}`,
    title: "Uma empresa assinou",
    details: [
      ["Empresa", s(d.empresa)],
      ["Tipo", BUSINESS_LABEL[s(d.tipo)] ?? s(d.tipo)],
      ["Valor", money(d.valor)],
      ["Pago até", shortDate(d.pago_ate)],
    ],
    paragraphs: [],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#crescer` },
  }),

  // ---------- Taxa do pedido ----------
  taxa_escolha: (d) => ({
    subject: "Taxa paga. Agora escolha outra diarista",
    title: "A diarista que você escolheu não pode mais ir",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [`Recebemos os ${money(d.valor)}. Escolha outra diarista, sem pagar de novo. Se ninguém fizer a faxina, devolvemos o valor.`],
    details: [
      ["Serviço", s(d.servico)],
      ["Dia", day(d.data)],
      ["Horário", hours(d)],
    ],
    button: { label: "Escolher a diarista", url: requestLink(d) },
  }),

  taxa_devolvida: (d) => ({
    subject: `Devolvemos ${money(d.valor)} para você`,
    title: `Devolvemos os ${money(d.valor)}`,
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      `${s(d.motivo) || "A faxina não aconteceu."} Por isso, a taxa volta para você.`,
      "No Pix, o dinheiro costuma cair no mesmo dia. No cartão, aparece em até duas faturas, conforme o banco.",
    ],
    details: [
      ["Serviço", s(d.servico)],
      ["Dia", day(d.data)],
      ["Valor", money(d.valor)],
    ],
    button: { label: "Ver o pedido", url: requestLink(d) },
  }),

  admin_taxa_erro: (d) => ({
    subject: "Uma devolução de taxa não passou",
    title: "A devolução da taxa falhou",
    paragraphs: ["O sistema tenta mais algumas vezes. Se continuar, faça a devolução no Stripe ou toque em Devolver no painel, em Crescer."],
    details: [
      ["Valor", money(d.valor)],
      ["Motivo", s(d.motivo)],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#crescer` },
  }),

  // ---------- Parceiros (empresas) ----------
  admin_novo_parceiro: (d) => ({
    subject: `Nova empresa parceira para aprovar: ${s(d.empresa)}`,
    title: "Uma empresa quer ser parceira",
    paragraphs: ["Confira os dados e aprove (ou recuse) no painel, em Crescer → Empresas parceiras."],
    details: [
      ["Empresa", s(d.empresa)],
      ["Tipo", KIND_LABEL[s(d.tipo)] ?? s(d.tipo)],
      ["CNPJ", s(d.cnpj)],
      ["Responsável", s(d.nome_contato)],
      ["Telefone", s(d.telefone)],
      ["E-mail", s(d.email)],
      ["Cidade", s(d.cidade)],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#crescer` },
  }),

  parceiro_recebido: (d) => ({
    subject: "Recebemos o cadastro da sua empresa no Lustrei",
    preview: "Em até 1 dia útil você recebe a resposta.",
    title: "Recebemos o seu cadastro",
    greeting: hello(s(d.contato)),
    paragraphs: [
      `Recebemos o cadastro de ${s(d.empresa)} como parceira do Lustrei. A nossa equipe confere os dados e responde em até 1 dia útil.`,
      "Assim que aprovarmos, você recebe o seu link, o QR code e o cartaz para divulgar.",
    ],
    button: { label: "Ver meu painel de parceiro", url: `${SITE}/parceiro` },
  }),

  parceiro_aprovado: (d) => {
    const price = Number(d.preco) || env.planPrice;
    const rate = Number(d.taxa) || 0;
    const rate10 = Number(d.taxa10) || rate;
    return {
      subject: `${s(d.empresa)} agora é parceira do Lustrei`,
      preview: "Seu link e o cartaz já estão prontos.",
      title: "Parceria aprovada!",
      paragraphs: [
        `${s(d.contato) || "Olá"}, ${s(d.empresa)} já pode indicar diaristas para o Lustrei.`,
        "Divulgue o seu link ou o cartaz com QR code. A diarista que se cadastrar por ele ganha 30 dias grátis, e você recebe um valor único quando ela pagar a primeira mensalidade. O pagamento é feito uma vez por diarista, não é mensal.",
      ],
      details: [
        ["Seu link", `lustrei.com.br/p/${s(d.codigo)}`],
        ["Por diarista, uma vez", `${money((price * rate) / 100)} (${rate}% da 1ª mensalidade)`],
        ["A partir da 10ª", `${money((price * rate10) / 100)} (${rate10}%)`],
        ["Quando libera", "Depois de 30 dias do primeiro pagamento dela"],
      ],
      button: { label: "Pegar meu link e o cartaz", url: `${SITE}/parceiro` },
    };
  },

  parceiro_nova_indicada: (d) => ({
    subject: `${s(d.diarista) || "Uma diarista"} se cadastrou pelo seu link`,
    title: "Nova diarista pelo seu link",
    paragraphs: [
      `${s(d.contato) || "Olá"}, ${s(d.diarista) || "uma diarista"} criou a conta no Lustrei pelo link de ${s(d.empresa)}.`,
      "Ela começa com 30 dias grátis. Quando ela pagar a primeira mensalidade e passarem 30 dias, o seu valor é liberado, se ela estiver usando o Lustrei. É um pagamento único por diarista.",
    ],
    button: { label: "Acompanhar no painel", url: `${SITE}/parceiro` },
  }),

  parceiro_diarista_no_predio: (d) => ({
    subject: `${s(d.diarista) || "Uma diarista"} entrou no grupo de ${s(d.empresa)}`,
    title: "Nova diarista do prédio",
    paragraphs: [
      `${s(d.contato) || "Olá"}, ${s(d.diarista) || "uma diarista"} entrou no grupo de diaristas de ${s(d.empresa)} e já aparece na página dos moradores, com os dias livres dela.`,
      Number(d.vagas) > 0 ? `Ainda há ${Number(d.vagas)} vaga(s) no grupo.` : "Todas as vagas do grupo estão preenchidas.",
      "Se algum morador relatar falta ou problema, avise o Lustrei: a nossa equipe cuida disso.",
    ],
    button: { label: "Ver a página dos moradores", url: `${SITE}/c/${s(d.codigo)}` },
  }),

  parceiro_comissao_liberada: (d) => ({
    subject: `${money(d.valor)} liberados para ${s(d.empresa)}`,
    title: "Valor liberado",
    paragraphs: [
      `${s(d.contato) || "Olá"}, o valor pela indicação de ${s(d.diarista) || "uma diarista"} foi liberado. É um pagamento único por diarista.`,
      "O pagamento sai por Pix no fechamento do mês (dia 5), quando o total liberado passa de R$ 50.",
    ],
    details: [["Valor", money(d.valor)]],
    button: { label: "Ver meu extrato", url: `${SITE}/parceiro` },
  }),

  parceiro_pagamento: (d) => ({
    subject: `Pagamos ${money(d.valor)} para ${s(d.empresa)}`,
    title: "Pagamento feito",
    paragraphs: [`${s(d.contato) || "Olá"}, enviamos o Pix da sua parte das indicações. Obrigado pela parceria!`],
    details: [
      ["Valor", money(d.valor)],
      ["Chave Pix", s(d.pix)],
    ],
    button: { label: "Ver meu extrato", url: `${SITE}/parceiro` },
  }),

  indicacao_premio_liberado: (d) => ({
    subject: `${money(d.valor)} da sua indicação liberados`,
    title: `Seu prêmio de ${money(d.valor)} foi liberado`,
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      `${s(d.amiga) || "A colega"} que você indicou pagou a mensalidade e já está trabalhando pelo Lustrei. O seu prêmio foi liberado.`,
      "O Pix sai no fechamento do mês, na chave Pix do seu perfil. Obrigado por indicar!",
    ],
    details: [["Prêmio", money(d.valor)]],
    button: { label: "Ver minhas indicações", url: `${SITE}/diarista/indicar` },
  }),

  indicacao_premio_pago: (d) => ({
    subject: `Enviamos ${money(d.valor)} das suas indicações`,
    title: "Seu prêmio foi pago",
    greeting: hello(s(d.primeiro)),
    paragraphs: ["Enviamos o Pix dos prêmios das colegas que você indicou. Continue indicando: cada amiga que pagar rende mais um prêmio."],
    details: [
      ["Valor", money(d.valor)],
      ["Chave Pix", s(d.pix)],
    ],
    button: { label: "Indicar mais colegas", url: `${SITE}/diarista/indicar` },
  }),

  indicacao_bonus: (d) => ({
    subject: `Você ganhou mais ${money(d.valor)} de bônus`,
    title: `Bônus de ${money(d.valor)} liberado`,
    greeting: hello(s(d.primeiro)),
    paragraphs: [`A sua ${s(d.n)}ª colega indicada já conta, e isso rende um bônus além do prêmio dela.`, "O Pix sai no fechamento do mês, na chave Pix do seu perfil. Obrigado por indicar!"],
    details: [["Bônus", money(d.valor)]],
    button: { label: "Ver minhas indicações", url: `${SITE}/diarista/indicar` },
  }),

  // ---------- Promoções ----------
  promo_credito: (d) => ({
    subject: `Você ganhou ${money(d.valor)} na próxima faxina`,
    title: `${money(d.valor)} para a sua próxima faxina`,
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      `${s(d.amiga) || "A amiga"} que você indicou já fez a primeira faxina pelo Lustrei. Obrigado!`,
      `O desconto entra sozinho na sua próxima faxina, se você pedir com este mesmo celular${dateBR(d.ate) ? ` até ${dateBR(d.ate)}` : ""}. A diarista recebe o valor inteiro: o Lustrei completa.`,
    ],
    details: [["Desconto", money(d.valor)]],
    button: { label: "Pedir faxina", url: `${SITE}/pedir` },
  }),

  promo_pix_pago: (d) => ({
    subject: `Enviamos ${money(d.valor)} das suas faxinas com desconto`,
    title: "O Lustrei completou o valor",
    greeting: hello(s(d.primeiro)),
    paragraphs: ["Algumas clientes tinham desconto de indicação e pagaram um pouco menos. Enviamos a diferença no seu Pix, para você receber o valor inteiro."],
    details: [
      ["Valor", money(d.valor)],
      ["Chave Pix", s(d.pix)],
    ],
    button: { label: "Abrir meu Lustrei", url: `${SITE}/diarista` },
  }),

  repasse_mes: (d) => ({
    subject: "Você ganhou 1 mês grátis",
    title: "Seu mês grátis chegou",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      "Três clientes que você passou para uma amiga já fizeram a faxina pelo Lustrei. Obrigado por não deixar ninguém na mão!",
      d.cartao === true ? "O desconto de um mês entra sozinho na sua próxima mensalidade no cartão." : "Já somamos 30 dias ao seu plano.",
    ],
    button: { label: "Ver meu plano", url: `${SITE}/diarista/plano` },
  }),

  // ---------- Cadastro ----------
  boas_vindas_cliente: (d) => ({
    subject: `Boas-vindas ao Lustrei${s(d.primeiro) ? `, ${s(d.primeiro)}` : ""}!`,
    title: "Sua conta está pronta",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      "Para pedir uma faxina é simples: diga o dia e o que precisa. As diaristas que podem ir mandam o preço, e você escolhe quem vai, vendo o preço e o perfil de cada uma.",
      "Você vê o preço e como pagar antes de fechar.",
    ],
    button: { label: "Pedir uma faxina", url: `${SITE}/pedir` },
  }),

  boas_vindas_diarista: (d) => {
    const city = s(d.cidade);
    const pre = d.pre_lancamento === true;
    // Cidade em que só o cadastro de diaristas abriu (coverage.ts): os pedidos ainda não começaram.
    const soon = pre && city !== "São Paulo";
    const until = dateBR(d.teste_ate);
    return {
      subject: `Boas-vindas ao Lustrei${s(d.primeiro) ? `, ${s(d.primeiro)}` : ""}!`,
      title: "Seu cadastro está feito",
      greeting: hello(s(d.primeiro)),
      paragraphs: [
        soon
          ? `Estamos reunindo as diaristas de ${city}. Os pedidos ainda não começaram, e avisamos você quando abrirem. Seus dias grátis só começam quando você responder ao primeiro pedido.`
          : pre
          ? `Os pedidos já começaram${city ? ` em ${city}` : ""}. Você vê os da cidade toda e responde os que puder fazer. Seus dias grátis só começam quando você responder ao primeiro pedido.`
          : until
            ? `Seus dias grátis vão até ${until}. Nesse tempo você recebe e responde pedidos sem pagar nada.`
            : "Agora você já pode receber pedidos de faxina.",
        "Para começar bem:",
      ],
      details: [
        ["1", "Confira seus serviços, seus preços, os bairros que atende e os dias em que trabalha."],
        ["2", soon ? "Ligue os avisos no celular para saber no dia da abertura." : "Ligue os avisos no celular para saber dos pedidos na hora."],
        ["3", soon ? `Chame colegas de ${city}. Quanto mais diaristas, mais cedo os pedidos começam.` : "Responda os pedidos com o seu preço. A cliente escolhe quem vai."],
      ],
      button: { label: "Abrir o Lustrei", url: `${SITE}/diarista` },
      after: s(d.slug) ? [`Seu link para mandar para as suas clientes: ${SITE.replace(/^https:\/\//, "")}/${s(d.slug)}`] : [],
    };
  },

  admin_nova_cliente: (d) => ({
    subject: `Nova cliente com conta: ${s(d.nome) || "sem nome"}`,
    title: "Uma cliente criou conta",
    paragraphs: [],
    details: [
      ["Nome", s(d.nome)],
      ["E-mail", s(d.email)],
      ["Telefone", s(d.telefone)],
      ["Local", place(d)],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#pessoas` },
  }),

  admin_nova_diarista: (d) => ({
    subject: `Nova diarista: ${s(d.nome) || "sem nome"}${s(d.cidade) ? ` (${s(d.cidade)})` : ""}`,
    title: "Uma diarista se cadastrou",
    paragraphs: d.pre_lancamento === true ? ["É de uma cidade em pré-lançamento."] : [],
    details: [
      ["Nome", s(d.nome)],
      ["E-mail", s(d.email)],
      ["Telefone", s(d.telefone)],
      ["Cidade", s(d.cidade)],
      ["Veio de", s(d.origem)],
      ["Perfil", s(d.slug) ? `${SITE}/${s(d.slug)}` : ""],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#pessoas` },
  }),

  admin_novo_pedido: (d) => adminRequest(d, `Novo pedido de faxina: ${s(d.cliente) || "sem nome"}${s(d.bairro) ? ` em ${s(d.bairro)}` : ""}`, "Chegou um pedido de faxina"),

  admin_cobrou_fora: (d) => ({
    subject: `Cliente diz que ${s(d.diarista) || "a diarista"} cobrou por fora`,
    title: "Cobrança por fora",
    paragraphs: [
      `${s(d.cliente) || "A cliente"} avisou que ${s(d.diarista) || "a diarista"} pediu dinheiro além do que ela já pagou.`,
      ...(s(d.recado) ? [`Recado: ${s(d.recado)}`] : []),
      d.ja_pago === true ? "Você já tinha feito o Pix desta faxina. Converse com as duas para resolver." : "O pagamento da diarista está parado no painel até você conferir.",
    ],
    details: [["Dia da faxina", day(d.data)]],
    button: { label: "Conferir no painel", url: `${ADMIN_SITE}/admin#dia/pagar` },
  }),

  admin_devolver: () => ({
    subject: "Uma devolução precisa de você",
    title: "O Stripe não conseguiu devolver",
    paragraphs: ["Quase sempre é falta de saldo no Stripe. O sistema tenta mais algumas vezes. Se não passar, devolva por Pix e marque no painel."],
    button: { label: "Ver a devolução", url: `${ADMIN_SITE}/admin#dia/pagar` },
  }),

  admin_pagar_diarista: (d) => ({
    subject: Number(d.quantas) === 1 ? "Uma diarista para pagar" : `${s(d.quantas)} diaristas para pagar`,
    title: "Tem Pix para fazer",
    paragraphs: ["A faxina foi feita e a cliente já pagou no app. No painel estão o valor, a chave Pix e o dia em que o dinheiro cai no seu banco."],
    button: { label: "Ver quem pagar", url: `${ADMIN_SITE}/admin#dia/pagar` },
  }),

  admin_garantia_erro: (d) => ({
    subject: "Uma devolução da garantia não passou",
    title: "A devolução da primeira mensalidade falhou",
    paragraphs: ["O sistema tenta de novo todo dia, por 30 dias. Se continuar falhando, faça a devolução direto no Stripe."],
    details: [
      ["Conta", s(d.id)],
      ["Motivo", s(d.motivo)],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#pessoas` },
  }),

  admin_novo_cliente: (d) => adminRequest(d, `Cliente nova pediu faxina: ${s(d.cliente) || "sem nome"}${s(d.bairro) ? ` em ${s(d.bairro)}` : ""}`, "Primeiro pedido de uma cliente nova"),

  // ---------- Pedido ----------
  pedido_recebido: (d) => ({
    subject: `Recebemos seu pedido de ${s(d.servico).toLowerCase() || "faxina"} para ${day(d.data)}`,
    title: "Recebemos o seu pedido",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      d.direto === true && s(d.diarista_primeiro)
        ? `Seu pedido foi enviado para ${s(d.diarista_primeiro)}. Assim que ela mandar o preço, avisamos você.`
        : d.automatico === true
          ? "Seu pedido já foi enviado para as diaristas da sua região. O Lustrei escolhe por você, dentro do valor que você marcou. Mandamos o nome, o preço e o perfil dela, e você ainda pode trocar antes de confirmar."
          : "Seu pedido já foi enviado para as diaristas da sua região. Quando chegarem os preços, você vê o valor e o perfil de cada uma e escolhe quem vai.",
    ],
    details: [
      ["Serviço", s(d.servico)],
      ["Dia", day(d.data)],
      ["Horário", hours(d)],
      ["Local", place(d)],
      ["Seu WhatsApp", phone(d.whatsapp)],
    ],
    button: { label: "Ver meu pedido", url: requestLink(d) },
    after: s(d.whatsapp) ? ["Confira o seu WhatsApp: é por ele que a diarista fala com você. Se estiver errado, corrija na tela do pedido."] : [],
  }),

  pedido_novo: (d) => ({
    subject: `${d.hoje === true ? "Para hoje: pedido" : "Pedido"} de faxina${s(d.bairro) ? ` em ${s(d.bairro)}` : ""}: ${day(d.data)}`,
    title: d.hoje === true ? "Faxina para hoje: você pode ir?" : d.reaberto === true ? "Uma faxina precisa de diarista" : "Pedido de faxina para você",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      d.reaberto === true
        ? d.hoje === true
          ? "Uma cliente ficou sem diarista e precisa de alguém ainda hoje. Se puder ir, responda logo com o seu preço. A cliente escolhe quem vai."
          : "Uma cliente ficou sem diarista e o pedido abriu de novo. Se quiser fazer, responda com o seu preço. A cliente escolhe quem vai."
        : "Chegou um pedido de faxina que combina com você. Se quiser fazer, responda com o seu preço. A cliente escolhe quem vai.",
    ],
    details: [
      ["Serviço", s(d.servico)],
      ["Dia", day(d.data)],
      ["Horário", hours(d)],
      ["Local", place(d)],
    ],
    button: { label: "Ver e responder", url: `${SITE}/diarista/pedido/${s(d.request_id)}` },
    after: ["Para saber na hora, ligue os avisos no celular: abra o Lustrei e toque em \"Quero ser avisada\"."],
  }),

  express_novo: (d) => {
    const when = s(d.quando) || "hoje";
    return {
      subject: `Faxina para ${when}${s(d.bairro) ? ` em ${s(d.bairro)}` : ""}: você pode ir?`,
      title: `Faxina para ${when}: você pode ir?`,
      greeting: hello(s(d.primeiro)),
      paragraphs: ["Uma cliente está procurando agora. Se puder ir, abra e aceite com o seu preço e a hora que você chega. Quem aceita primeiro aparece primeiro."],
      details: [
        ["Serviço", s(d.servico)],
        ["Dia", when],
        ["Bairro", s(d.bairro)],
        ["Chegada", s(d.chegada) ? `a partir das ${s(d.chegada)}` : ""],
      ],
      button: { label: "Ver e aceitar", url: `${SITE}/diarista/express/${s(d.busca)}` },
      after: ["Para saber na hora, ligue os avisos no celular: abra o Lustrei e toque em \"Quero ser avisada\"."],
    };
  },

  // Reserva: a cliente já pagou, e o valor e a hora são fixos.
  express_paga: (d) => ({
    subject: `Faxina já paga${s(d.bairro) ? ` em ${s(d.bairro)}` : ""}: você recebe ${money(d.recebe)}`,
    title: "Uma faxina já paga. Você pode ir?",
    greeting: hello(s(d.primeiro)),
    paragraphs: ["A cliente já pagou ao Lustrei. A primeira diarista que aceitar fica com a faxina."],
    details: [
      ["Você recebe", money(d.recebe)],
      ["A cliente pagou", money(d.valor)],
      ["Dia", s(d.quando)],
      ["Chegada", s(d.chegada)],
      ["Bairro", s(d.bairro)],
      ["Casa", `até ${s(d.quartos)} quartos e ${s(d.banheiros)} banheiro`],
    ],
    button: { label: "Ver e aceitar", url: `${SITE}/diarista/express/${s(d.busca)}` },
    after: ["Só aceite se puder ir nesse dia e nessa hora."],
  }),

  // A cliente voltou depois que a proposta venceu.
  express_volta: (d) => ({
    subject: "A cliente voltou: você ainda pode ir?",
    title: "A cliente voltou. Você ainda pode ir?",
    greeting: hello(s(d.primeiro)),
    paragraphs: ["Você tinha aceitado esta faxina, e a cliente quer saber se ainda dá. Abra e confirme o seu preço."],
    details: [
      ["Dia", s(d.quando)],
      ["Bairro", s(d.bairro)],
    ],
    button: { label: "Ver e confirmar", url: `${SITE}/diarista/express/${s(d.busca)}` },
  }),

  reserva_paga: (d) => ({
    subject: "Recebemos seu Pix. Faxina reservada",
    title: "Sua faxina está reservada",
    greeting: hello(s(d.primeiro)),
    paragraphs: [`Já estamos chamando as diaristas. Confirmamos o nome de quem vai até as ${s(d.ate)}. Se não conseguirmos, devolvemos tudo em até 3 dias úteis, sem você precisar pedir.`],
    details: [
      ["Você pagou", money(d.valor)],
      ["Dia", s(d.quando)],
      ["Chegada", s(d.chegada)],
      ["Bairro", s(d.bairro)],
    ],
    button: { label: "Acompanhar a reserva", url: `${SITE}/faxina-express?reserva=${s(d.reserva)}&t=${s(d.token)}` },
  }),

  // Acabou o prazo ou ela cancelou. O dinheiro ainda vai voltar.
  reserva_fim: (d) => ({
    subject: s(d.motivo) === "cliente" ? "Reserva cancelada" : "Não conseguimos uma diarista para esse dia",
    title: s(d.motivo) === "cliente" ? "Sua reserva foi cancelada" : "Nenhuma diarista pôde ir",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      ...(s(d.motivo) === "cliente" ? [] : ["Sentimos muito. Chamamos as diaristas livres, e nenhuma pôde ir nesse dia."]),
      `Vamos devolver ${money(d.valor)}, o valor inteiro, em até 3 dias úteis. Você não precisa pedir.`,
    ],
    details: [
      ["Dia pedido", s(d.quando)],
      ["Bairro", s(d.bairro)],
    ],
    button: { label: "Pedir preços para outro dia", url: `${SITE}/pedir?tipo=padrao&bairro=${encodeURIComponent(s(d.bairro))}` },
    after: ["Avisamos por aqui quando a devolução sair. Se a equipe chamar você no WhatsApp para combinar o Pix, ela nunca pede senha nem código."],
  }),

  reserva_devolvida: (d) => ({
    subject: "Devolvemos o seu Pix",
    title: "Devolvemos o seu Pix",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      "O valor inteiro da sua reserva já foi devolvido.",
      d.por_fora === true ? "Fizemos um Pix para a chave que você combinou com a equipe." : "Costuma cair no mesmo dia, na conta de onde o Pix saiu.",
    ],
    details: [
      ["Valor devolvido", money(d.valor)],
      ["Dia pedido", s(d.quando)],
      ["Bairro", s(d.bairro)],
    ],
    button: { label: "Pedir preços para outro dia", url: `${SITE}/pedir?tipo=padrao&bairro=${encodeURIComponent(s(d.bairro))}` },
    after: ["Pedir é grátis."],
  }),

  express_aceite: (d) => ({
    subject: `${s(d.diarista)} ${d.confirmou === true ? "confirmou o valor da" : "aceitou a"} sua faxina`,
    title: `${s(d.diarista)} ${d.confirmou === true ? "confirmou o valor da" : "aceitou a"} sua faxina`,
    paragraphs: ["Falta só você confirmar. Abra, confira o preço e feche."],
    details: [
      ["Diarista", s(d.diarista)],
      ["Preço", money(d.valor)],
      ["Dia", s(d.quando)],
      ["Chegada", s(d.chegada)],
      ["Bairro", s(d.bairro)],
    ],
    button: { label: "Ver e fechar", url: `${SITE}/faxina-express?busca=${s(d.busca)}&t=${s(d.token)}` },
    after: [`Ela espera a sua resposta por ${d.hoje === true ? "20 minutos" : "até 6 horas"}. Depois disso, a agenda dela fica livre de novo.`],
  }),

  // A proposta está perto de vencer, e a cliente não voltou.
  express_lembrete: (d) => ({
    subject: `${s(d.diarista)} ainda espera a sua resposta`,
    title: `${s(d.diarista)} ainda espera você`,
    paragraphs: ["A proposta vence logo. Se você ainda quer a faxina, abra e feche agora."],
    details: [
      ["Diarista", s(d.diarista)],
      ["Preço", money(d.valor)],
      ["Dia", s(d.quando)],
      ["Chegada", s(d.chegada)],
      ["Bairro", s(d.bairro)],
    ],
    button: { label: "Ver e fechar", url: `${SITE}/faxina-express?busca=${s(d.busca)}&t=${s(d.token)}` },
    after: ["Se não quiser mais, não precisa fazer nada. A agenda dela fica livre de novo."],
  }),

  // A busca acabou sem fechar.
  express_fim: (d) => ({
    subject: d.houve === true ? "Sua busca de faxina terminou" : "Ninguém aceitou a sua faxina desta vez",
    title: d.houve === true ? "O tempo da proposta acabou" : "Ninguém aceitou desta vez",
    paragraphs: [
      d.houve === true
        ? d.volta === true
          ? "Teve diarista que aceitou, mas o tempo da proposta acabou. Se você ainda precisa da faxina, dá para perguntar de novo a quem aceitou, com um toque."
          : "A diarista esperou a sua resposta, e a agenda dela já ficou livre de novo. Se você ainda precisa da faxina, faça um pedido normal: as diaristas mandam o preço e você escolhe com calma."
        : "Sentimos muito. Chamamos as diaristas livres, e nenhuma pôde ir. Você pode fazer um pedido normal: as diaristas têm mais tempo para mandar o preço, e você escolhe.",
    ],
    details: [
      ["Dia pedido", s(d.quando)],
      ["Bairro", s(d.bairro)],
    ],
    button: d.volta === true && s(d.fim_token) ? { label: "Pedir de novo a elas", url: `${SITE}/faxina-express?busca=${s(d.busca)}&t=${s(d.fim_token)}` } : { label: "Fazer um pedido normal", url: `${SITE}/pedir?tipo=${encodeURIComponent(s(d.tipo))}&dia=${encodeURIComponent(s(d.dia))}&bairro=${encodeURIComponent(s(d.bairro))}` },
    after: ["Pedir é grátis."],
  }),

  // Novidade mandada a pedido do João. Quem já liga os avisos não recebe o passo a passo.
  express_novidade: (d) => ({
    subject: "Novidade: faxina para hoje, com o seu preço",
    title: "Agora chegam faxinas para o mesmo dia",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      "O Lustrei tem uma novidade: a Faxina express. A cliente pede uma faxina para hoje, e chamamos as diaristas do bairro que estão com o dia livre na agenda.",
      "Quando a chamada chegar, você vê o tipo de faxina e o bairro, confere o seu preço e diz a hora que chega. Se quiser ir, toque em Aceitar. A faxina só fica marcada quando a cliente fecha com você.",
      "As chamadas chegam das 7h até 12h45. Se não puder ir, é só não aceitar.",
      ...(d.avisos === true
        ? ["Seus avisos do celular já estão ligados. Deixe também seus preços e seus dias livres em dia."]
        : ["Quem aceita primeiro aparece primeiro para a cliente. Por isso, vale ligar os avisos do celular. Toque no botão abaixo, entre na sua conta e ligue em \"Avisos no celular\". Se o celular perguntar, toque em Permitir."]),
    ],
    button: d.avisos === true ? { label: "Conferir meus preços", url: `${SITE}/diarista/servicos` } : { label: "Ligar meus avisos", url: `${SITE}/diarista/conta` },
    after: d.avisos === true ? [] : ["No iPhone, primeiro coloque o Lustrei na tela de início: abra o site no Safari, toque em Compartilhar e em Adicionar à Tela de Início. Abra o Lustrei por lá e ligue os avisos.", "Ficou com dúvida? Responda este e-mail."],
  }),

  express_rever: (d) => ({
    subject: "Confirme o valor da faxina",
    title: "A casa é maior: confirme o valor",
    greeting: hello(s(d.primeiro)),
    paragraphs: ["A cliente quer fechar com você e contou o tamanho da casa. Confirme o preço ou mude, e ela já pode fechar."],
    details: [
      ["Bairro", s(d.bairro)],
      ["Quartos", s(d.quartos)],
      ["Banheiros", s(d.banheiros)],
    ],
    button: { label: "Confirmar o valor", url: `${SITE}/diarista/express/${s(d.busca)}` },
  }),

  faxinas_abertas: (d) => {
    const jobs = openJobs(d);
    const one = jobs.length === 1 ? jobs[0]! : null;
    const off = jobs.some((job) => job.fora === true);
    return {
      subject: one ? `Faxina${s(one.bairro) ? ` em ${s(one.bairro)}` : ""}: ${day(one.data)}` : `${jobs.length} faxinas esperando diarista`,
      title: one ? "Tem uma faxina esperando diarista" : `Tem ${jobs.length} faxinas esperando diarista`,
      greeting: hello(s(d.primeiro)),
      paragraphs: [one ? "Você pode ir? Toque no botão e mande o seu preço. A cliente escolhe quem vai." : "Veja as que você pode fazer. Toque no botão e mande o seu preço. A cliente escolhe quem vai."],
      details: jobs.map((job): [string, string] => [
        day(job.data),
        [s(job.servico), hours(job), s(job.bairro)].filter(Boolean).join(" · ") + (job.fora === true ? " (fora dos seus dias)" : ""),
      ]),
      button: one ? { label: "Ver e dar meu preço", url: `${SITE}/diarista/pedido/${s(one.id)}` } : { label: "Ver as faxinas", url: `${SITE}/diarista/pedidos` },
      after: off ? ["“Fora dos seus dias” quer dizer que você não marcou esse dia como dia de trabalho. Só responda se puder ir."] : [],
    };
  },

  pedido_direto: (d) => ({
    subject: `${s(d.cliente_primeiro) || "Uma cliente"} pediu faxina direto para você`,
    title: `${s(d.cliente_primeiro) || "Uma cliente"} escolheu você`,
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [`${s(d.cliente_primeiro) || "Uma cliente"} quer que você faça a faxina. Responda com o seu preço ou avise que não pode nesse dia.`],
    details: [
      ["Serviço", s(d.servico)],
      ["Dia", day(d.data)],
      ["Horário", hours(d)],
      ["Local", place(d)],
    ],
    button: { label: "Ver o pedido", url: `${SITE}/diarista/pedido/${s(d.request_id)}` },
  }),

  primeira_resposta: (d) => ({
    subject: "Chegou um preço para a sua faxina",
    title: "Chegou o primeiro preço",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      `Uma diarista mandou o preço para o seu pedido de ${s(d.servico).toLowerCase() || "faxina"} ${day(d.data)}.`,
      "Veja o preço e o perfil dela. Outras diaristas ainda podem mandar o preço delas.",
    ],
    button: { label: "Ver os preços", url: requestLink(d) },
  }),

  auto_escolhida: (d) => {
    const name = s(d.diarista_primeiro);
    return {
      subject: `Escolhemos ${name} para a sua faxina de ${day(d.data)}`,
      title: d.outra === true ? `Agora quem vai é ${name}` : `Escolhemos ${name} para você`,
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [
        ...(d.outra === true ? ["A diarista de antes não pode mais, ou o preço dela mudou. Escolhemos outra."] : []),
        ...(d.no_app === true
          ? ["Falta só pagar, no Pix ou no cartão. A faxina fica marcada assim que o pagamento cair.", "Quer outra diarista? No mesmo botão você vê as outras e troca."]
          : [`Se estiver bom para você, não precisa fazer nada. A faxina fica marcada ${moment(d.ate)}.`, "Quer outra diarista? Toque no botão antes desse horário para ver as outras e trocar."]),
      ],
      details: [
        ["Diarista", s(d.diarista)],
        [d.no_app === true ? "Valor final no Pix" : "Preço", money(d.preco)],
        ["Dia", day(d.data)],
        ["Horário", hours(d)],
        ["Trocar até", d.no_app === true ? "" : moment(d.ate)],
      ],
      button: { label: d.no_app === true ? "Pagar e marcar" : "Ver ou trocar", url: requestLink(d) },
      after: [`${d.no_app === true ? "A diarista só recebe depois da faxina. Se ela faltar, devolvemos tudo." : "O pagamento é direto para a diarista, no Pix, depois da faxina."} Seu endereço só vai para ela quando a faxina ficar marcada.`],
    };
  },

  // Escolha automática com pagamento no app: a faxina só fica marcada depois que ela paga.
  auto_pagar: (d) => ({
    subject: `Falta pagar para marcar com ${s(d.diarista_primeiro) || "a diarista"}`,
    title: `Escolhemos ${s(d.diarista_primeiro) || "sua diarista"}. Falta só pagar`,
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: ["A faxina fica marcada assim que você pagar, no Pix ou no cartão.", "A diarista só recebe depois da faxina. Se ela faltar, devolvemos tudo."],
    details: [
      ["Diarista", s(d.diarista_primeiro)],
      ["Preço no Pix", money(d.preco)],
      ["Dia", day(d.data)],
      ["Horário", hours(d)],
    ],
    button: { label: "Pagar e marcar", url: requestLink(d) },
    after: ["Se preferir outra diarista, é só escolher na mesma tela."],
  }),

  auto_sem_valor: (d) => ({
    subject: `Nenhum preço coube no seu valor para ${day(d.data)}`,
    title: "Nenhum preço coube no seu valor",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      `Você marcou até ${money(d.maximo)}. O menor preço que chegou é ${money(d.menor)}.`,
      "Você pode aumentar o valor ou ver os preços e escolher. Se chegar um preço que cabe, escolhemos e avisamos você.",
    ],
    details: [
      ["Dia", day(d.data)],
      ["Horário", hours(d)],
    ],
    button: { label: "Ver os preços", url: requestLink(d) },
  }),

  lembrete_escolha: (d) => {
    const service = s(d.servico).toLowerCase() || "faxina";
    // Mandado pelo painel: diz quantas propostas esperam e até quando.
    const n = Number(d.propostas) || 0;
    const waiting = n === 1 ? "1 preço" : `${n} preços`;
    const again = Number(d.vez) === 2;
    return {
      subject: n ? `Você tem ${waiting} para a faxina de ${day(d.data)}` : again ? `Falta escolher a diarista para ${day(d.data)}` : `Já tem diarista para a sua faxina de ${day(d.data)}`,
      title: n ? `Você tem ${waiting} esperando` : again ? "Falta escolher a diarista" : "Já tem diarista disponível",
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [
        n
          ? `Veja o preço e o perfil de cada diarista e escolha quem vai fazer a sua ${service}. A faxina só fica marcada quando você escolhe.`
          : again
            ? `Sua ${service} de ${day(d.data)} ainda não está marcada. Para marcar, escolha a diarista.`
            : `Tem diarista disponível para a sua ${service} de ${day(d.data)}. Veja o preço e o perfil e escolha quem vai.`,
        "Mudou de ideia? Na mesma tela dá para cancelar o pedido.",
      ],
      details: n
        ? [
            ["Dia", day(d.data)],
            ["Horário", hours(d)],
            [n === 1 ? "Preço" : "A partir de", money(d.menor)],
            ["Escolha até", moment(d.prazo)],
          ]
        : [],
      button: { label: "Ver e escolher", url: requestLink(d) },
    };
  },

  prazo_acabando: (d) => {
    const n = Number(d.propostas) || 1;
    const last = d.final === true;
    return {
      subject: `${last ? "Último aviso: escolha" : "Escolha"} a diarista até ${moment(d.prazo)}`,
      title: last ? "Último aviso para escolher" : "O prazo para escolher está acabando",
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [
        `${n === 1 ? "1 diarista espera" : `${n} diaristas esperam`} a sua resposta para a faxina de ${day(d.data)}. Ela só fica marcada quando você escolhe.`,
        ...(last ? ["Se você não escolher até lá, o pedido fecha e a faxina não acontece."] : []),
        "Mudou de ideia? Na mesma tela dá para cancelar o pedido.",
      ],
      details: [["Escolha até", moment(d.prazo)]],
      button: { label: "Ver e escolher", url: requestLink(d) },
    };
  },

  prazo_maior: (d) => {
    const n = Number(d.propostas) || 1;
    return {
      subject: `Você tem mais tempo para escolher a diarista de ${day(d.data)}`,
      title: "Demos mais tempo para você escolher",
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [
        `Seu pedido continua aberto e ${n === 1 ? "1 diarista ainda espera" : `${n} diaristas ainda esperam`} a sua resposta. Veja o preço e as avaliações e escolha quem vai.`,
        "Mudou de ideia? Na mesma tela dá para cancelar o pedido.",
      ],
      details: [["Escolha até", moment(d.prazo)]],
      button: { label: "Ver e escolher", url: requestLink(d) },
    };
  },

  pedido_lembrete: (d) => ({
    subject: `Ainda dá tempo: faxina${s(d.bairro) ? ` em ${s(d.bairro)}` : ""}, ${day(d.data)}`,
    title: "Este pedido ainda está aberto",
    greeting: hello(s(d.primeiro)),
    paragraphs: ["Este pedido de faxina ainda está aberto. Se quiser fazer, responda com o seu preço."],
    details: [
      ["Serviço", s(d.servico)],
      ["Dia", day(d.data)],
      ["Horário", hours(d)],
      ["Local", place(d)],
    ],
    button: { label: "Ver e responder", url: `${SITE}/diarista/pedido/${s(d.request_id)}` },
    after: ["Para saber na hora, ligue os avisos no celular: abra o Lustrei e toque em \"Quero ser avisada\"."],
  }),

  direto_lembrete: (d) => ({
    subject: `${s(d.cliente_primeiro) || "Uma cliente"} espera a sua resposta`,
    title: `${s(d.cliente_primeiro) || "Uma cliente"} espera a sua resposta`,
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [`${s(d.cliente_primeiro) || "Uma cliente"} pediu faxina direto para você. Responda com o seu preço ou avise que não pode nesse dia.`],
    details: [
      ["Serviço", s(d.servico)],
      ["Dia", day(d.data)],
      ["Horário", hours(d)],
      ["Local", place(d)],
    ],
    button: { label: "Responder", url: `${SITE}/diarista/pedido/${s(d.request_id)}` },
  }),

  pedido_cancelado: (d) => ({
    subject: "Seu pedido de faxina foi cancelado",
    title: "Pedido cancelado",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      `O pedido de ${s(d.servico).toLowerCase() || "faxina"} para ${day(d.data)} foi cancelado.`,
      "Se ainda precisar, é só pedir de novo.",
    ],
    button: { label: "Pedir de novo", url: `${SITE}/pedir` },
  }),

  // ---------- Faxina marcada ----------
  agendado_cliente: (d) => ({
    subject: `Faxina marcada: ${day(d.data)}${s(d.hora) ? ` às ${s(d.hora)}` : ""}`,
    title: `${s(d.diarista_primeiro) || "Sua diarista"} vai fazer sua faxina`,
    paragraphs: ["Está tudo certo. Guarde os dados:"],
    details: jobDetails(d, "cliente"),
    button: { label: "Ver minha faxina", url: requestLink(d) },
    after: [...(s(d.whatsapp) ? ["A diarista fala com você pelo WhatsApp acima. Se estiver errado, corrija na tela da faxina."] : []), `Na véspera, confirme na mesma tela que ${d.empresa === true ? "está tudo certo para a diarista entrar" : `${s(d.recebe) || "você"} vai estar em casa`}.${s(d.recebe) ? ` Você acompanha de longe: avisamos quando a diarista chegar e quando terminar.` : ""} ${d.pago_app === true ? "A faxina já está paga, e esse é o valor final. Se pedirem mais dinheiro, não pague e avise a gente. Se a diarista faltar, devolvemos tudo." : "O pagamento é direto para a diarista, no Pix."}`],
  }),

  agendado_diarista: (d) => ({
    subject: `Faxina confirmada: ${day(d.data)}${s(d.hora) ? ` às ${s(d.hora)}` : ""}`,
    title: `Você foi escolhida${s(d.cliente_primeiro) ? ` por ${s(d.cliente_primeiro)}` : ""}!`,
    paragraphs: ["A faxina já está na sua agenda."],
    details: jobDetails(d, "diarista"),
    button: { label: "Ver na agenda", url: `${SITE}/diarista/faxina/${s(d.job_id)}` },
    after: [...(s(d.recebe) ? [`Quem abre a porta é ${s(d.recebe)}. Quem pediu ${d.pago_app === true ? "" : "e paga pelo Pix "}é ${s(d.cliente_primeiro)}, de longe.`] : []), ...(d.pago_app === true ? ["A cliente já pagou no app. Se foi no Pix, fazemos o seu em até 3 dias úteis depois da faxina. Se foi no cartão, cerca de 30 dias depois que ela pagou. A data está na tela da faxina. Não cobre nada por fora: isso segura o seu Pix e pode suspender a sua conta."] : []), "Na véspera, confirme pelo app que você vai."],
  }),

  endereco_diarista: (d) => ({
    subject: `Endereço da faxina de ${day(d.data)}${s(d.hora) ? ` às ${s(d.hora)}` : ""}`,
    title: "O endereço da faxina chegou",
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [`${s(d.cliente_primeiro) || "A cliente"} informou o endereço da faxina. Ele já está na sua agenda.`],
    details: jobDetails(d, "diarista"),
    button: { label: "Ver na agenda", url: `${SITE}/diarista/faxina/${s(d.job_id)}` },
  }),

  troca_diarista: (d) => ({
    subject: `Sua faxina de ${day(d.data)} vai ser feita por ${s(d.diarista_primeiro) || "outra diarista"}`,
    title: `${s(d.diarista_primeiro) || "Outra diarista"} vai fazer a sua faxina`,
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      `A diarista que você escolheu passou a faxina para uma colega de confiança: ${s(d.diarista) || "outra diarista"}. O dia, o horário e o valor continuam os mesmos.`,
    ],
    details: jobDetails(d, "cliente"),
    button: { label: "Ver minha faxina", url: requestLink(d) },
  }),

  cancelado_cliente: (d) => ({
    subject: `Sua faxina de ${day(d.data)} foi cancelada`,
    title: "Faxina cancelada",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      `A faxina marcada para ${day(d.data)}${s(d.hora) ? ` às ${s(d.hora)}` : ""} com ${s(d.diarista_primeiro) || "a diarista"} foi cancelada. Pedimos desculpas pelo transtorno.`,
      "Se ainda precisar, é só pedir de novo.",
    ],
    button: { label: "Pedir de novo", url: `${SITE}/pedir` },
  }),

  desistencia_cliente: (d) => {
    const pro = s(d.diarista_primeiro) || "Sua diarista";
    const answers = Number(d.respostas) || 0;
    const next =
      s(d.hoje_as)
        ? `Toque no botão para tentar outra diarista ainda hoje, às ${s(d.hoje_as)}, ou para escolher outro dia. Não precisa preencher tudo de novo.`
        : d.reaberto !== true
        ? "Toque no botão para escolher outro dia. O mesmo pedido vai para as outras diaristas, sem preencher tudo de novo."
        : answers > 0
          ? "Seu pedido já está aberto de novo e já tem diarista que pode ir. Toque no botão para ver o preço e escolher."
          : "Seu pedido já está aberto de novo e estamos chamando outras diaristas. Avisamos por aqui quando a primeira responder. Se preferir, escolha outro dia na mesma tela.";
    return {
      subject: `${pro} não vai conseguir ir: sua faxina de ${day(d.data)}`,
      title: `${s(d.diarista_primeiro) || "A diarista"} não vai conseguir ir`,
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [
        `${pro} avisou que não vai conseguir fazer a sua faxina de ${day(d.data)}${s(d.hora) ? `, às ${s(d.hora)}` : ""}. Sentimos muito.`,
        ...(s(d.colega) ? [`Ela indicou ${s(d.colega)}. Se quiser, combine pelo WhatsApp.`] : []),
        next,
      ],
      button: { label: s(d.hoje_as) ? "Resolver agora" : d.reaberto !== true ? "Escolher outro dia" : answers > 0 ? "Ver e escolher" : "Acompanhar meu pedido", url: requestLink(d) },
    };
  },

  admin_desistencia: (d) => {
    const client = s(d.cliente) || "a cliente";
    return {
      subject: d.faltou === true ? `${s(d.diarista) || "Uma diarista"} não chegou na casa de ${client}` : `${s(d.diarista) || "Uma diarista"} desistiu da faxina de ${client}`,
      title: d.faltou === true ? "Uma diarista não chegou" : "Uma diarista desistiu",
      paragraphs: [
        d.reaberto === true
          ? "O pedido já reabriu e as outras diaristas estão sendo chamadas."
          : s(d.hoje_as)
            ? `A faxina é hoje. Pelo link, ${client} pode tentar outra diarista para hoje, às ${s(d.hoje_as)}, ou escolher outro dia.`
            : `A faxina é hoje, então o pedido só reabre quando ${client} escolher outro dia pelo link.`,
        d.faltou === true
          ? `${client} está acompanhando pela tela do pedido. Se ninguém responder logo, vale ligar.`
          : d.avisada === true
          ? `${client} já recebeu o aviso. Se a faxina está perto, vale ligar.`
          : `${client} não tem e-mail nem aviso no celular. No painel, em "Precisa de você", o WhatsApp já está pronto para você avisar.`,
      ],
      details: [
        ["Cliente", client],
        ["Diarista", s(d.diarista)],
        ["Dia", day(d.data)],
        ["Horário", hours(d)],
        ["Bairro", s(d.bairro)],
      ],
      button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#operar` },
    };
  },

  cancelado_diarista: (d) => ({
    subject: `Faxina cancelada: ${day(d.data)}`,
    title: "Faxina cancelada",
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [`A faxina com ${s(d.cliente_primeiro) || "a cliente"} de ${day(d.data)}${s(d.hora) ? ` às ${s(d.hora)}` : ""} foi cancelada e saiu da sua agenda.`],
    button: { label: "Ver minha agenda", url: `${SITE}/diarista/agenda` },
  }),

  finalizado_cliente: (d) => ({
    subject: `Como foi a faxina com ${s(d.diarista_primeiro) || "a diarista"}?`,
    title: `Como foi a faxina com ${s(d.diarista_primeiro) || "a diarista"}?`,
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      "Obrigado por usar o Lustrei!",
      `Conte como foi a faxina com ${s(d.diarista_primeiro) || "a diarista"}. Leva menos de um minuto e ajuda outras clientes a escolher.`,
    ],
    button: { label: "Avaliar a faxina", url: requestLink(d) },
    after: s(d.slug)
      ? [`Gostou? Peça de novo com ela: ${SITE}/pedir?diarista=${s(d.slug)}`]
      : [],
  }),

  nova_avaliacao: (d) => {
    const stars = Number(d.nota) || 0;
    return {
      subject: `Nova avaliação: ${stars} de 5 estrelas`,
      title: stars >= 4 ? `Parabéns, ${s(d.primeiro) || "diarista"}!` : hello(s(d.primeiro)),
      paragraphs: [`${s(d.cliente_primeiro) || "Uma cliente"} avaliou sua faxina com ${stars} de 5 estrelas.`],
      quote: s(d.comentario) || undefined,
      button: s(d.slug) ? { label: "Ver meu perfil", url: `${SITE}/${s(d.slug)}` } : undefined,
    };
  },

  referencia_recebida: (d) => ({
    subject: `${s(d.cliente_primeiro) || "Uma cliente"} recomendou você`,
    title: `${s(d.cliente_primeiro) || "Uma cliente"} recomendou você`,
    greeting: hello(s(d.primeiro)),
    paragraphs: ["A referência já aparece no seu perfil. Quem pede faxina vê que clientes antigas confiam no seu trabalho.", "Quanto mais referências, mais fácil a primeira cliente do Lustrei escolher você."],
    quote: s(d.comentario) || undefined,
    button: { label: "Pedir outra referência", url: `${SITE}/diarista/referencias` },
  }),

  admin_referencia: (d) => ({
    subject: `Referência para conferir: ${s(d.diarista)}`,
    title: "Uma referência espera a sua conferência",
    paragraphs: ["Ela só aparece no perfil depois que você publicar, em Pessoas → Referências de clientes antigas."],
    details: [
      ["Diarista", s(d.diarista)],
      ["Quem respondeu", s(d.cliente)],
      ["Motivo", REFERENCE_REASON[s(d.motivo)] ?? s(d.motivo)],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#pessoas` },
  }),

  // ---------- Segurança da diarista ----------
  seguranca_ligada: (d) => ({
    subject: `Você acompanha as faxinas de ${s(d.diarista)}`,
    title: "Avisos ligados",
    greeting: hello(s(d.primeiro)),
    paragraphs: [`Vamos avisar você por e-mail quando ${s(d.diarista)} chegar a uma faxina, sair bem ou pedir ajuda.`, "O Lustrei não é serviço de emergência. Em perigo, ligue 190."],
    button: { label: "Ver as faxinas de hoje", url: watchUrl(d) },
  }),

  seguranca_chegou: (d) => ({
    subject: `${s(d.diarista)} chegou à faxina às ${s(d.hora)}`,
    title: `${s(d.diarista)} chegou`,
    greeting: hello(s(d.primeiro)),
    paragraphs: ["Vamos avisar quando a saída for marcada."],
    details: watchDetails(d),
    button: { label: "Acompanhar", url: watchUrl(d) },
  }),

  seguranca_saiu: (d) => ({
    subject: `${s(d.diarista)} saiu bem da faxina às ${s(d.hora)}`,
    title: `${s(d.diarista)} saiu bem`,
    greeting: hello(s(d.primeiro)),
    paragraphs: [`${s(d.diarista)} marcou que saiu bem da faxina às ${s(d.hora)}.`],
    details: watchDetails(d),
    button: { label: "Ver as faxinas de hoje", url: watchUrl(d) },
  }),

  seguranca_sem_saida: (d) => ({
    subject: `${s(d.diarista)} ainda não marcou a saída da faxina`,
    title: "A saída ainda não foi marcada",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      `A faxina de ${s(d.diarista)} já devia ter terminado, e a saída não foi marcada. Pode ser só esquecimento ou uma faxina mais longa.`,
      "Que tal ligar para saber se está tudo bem?",
    ],
    details: [...watchDetails(d), ["Telefone", s(d.telefone)]],
    button: { label: "Acompanhar", url: watchUrl(d) },
  }),

  seguranca_ajuda: (d) => ({
    subject: `URGENTE: ${s(d.diarista)} pediu ajuda`,
    title: `${s(d.diarista)} pediu ajuda às ${s(d.hora)}`,
    greeting: hello(s(d.primeiro)),
    paragraphs: ["Ligue agora. Se ninguém atender ou houver perigo, ligue 190 e passe o endereço abaixo."],
    details: [
      ["Telefone", s(d.telefone)],
      ["Endereço da faxina", s(d.endereco)],
      ["Bairro", s(d.bairro)],
    ],
    button: { label: "Abrir agora", url: watchUrl(d) },
  }),

  seguranca_tudo_bem: (d) => ({
    subject: `Está tudo bem com ${s(d.diarista)}`,
    title: "Está tudo bem",
    greeting: hello(s(d.primeiro)),
    paragraphs: [d.por === "equipe" ? `A equipe do Lustrei falou com ${s(d.diarista)} às ${s(d.hora)}, e está tudo bem.` : `${s(d.diarista)} avisou às ${s(d.hora)} que está tudo bem agora.`],
    button: { label: "Acompanhar", url: watchUrl(d) },
  }),

  seguranca_pergunta: (d) => ({
    subject: "Já saiu bem da faxina?",
    title: "Já saiu bem da faxina?",
    greeting: hello(s(d.primeiro)),
    paragraphs: [`Abra a faxina e toque em "Saí bem". Se você não marcar, avisamos ${s(d.confianca)} daqui a cerca de uma hora.`],
    button: { label: "Marcar que saí bem", url: `${SITE}/diarista/faxina/${s(d.faxina)}` },
  }),

  admin_ajuda: (d) => ({
    subject: `URGENTE: ${s(d.diarista)} pediu ajuda`,
    title: `${s(d.diarista)} pediu ajuda às ${s(d.hora)}`,
    paragraphs: ["Ligue agora. Se não atender ou houver perigo, ligue 190 e passe o endereço."],
    details: [
      ["Telefone da diarista", s(d.telefone)],
      ["Endereço da faxina", s(d.endereco)],
      ["Cliente", s(d.cliente)],
      ["Telefone da cliente", s(d.telefone_cliente)],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#operar` },
  }),

  admin_denuncia: (d) => ({
    subject: `Nova denúncia sobre ${s(d.denunciada) || "uma pessoa"}`,
    title: "Chegou uma denúncia",
    paragraphs: ["Leia no painel e decida o que fazer. A pessoa denunciada não foi avisada."],
    details: [
      ["Sobre", `${s(d.denunciada) || "Sem nome"} (${s(d.lado)})`],
      ["Motivo", FLAG_REASONS[s(d.motivo)] ?? "Outro problema"],
      ["Relato", s(d.relato) || "Sem relato escrito"],
      ["De", s(d.quem_lado) === "visitante" ? "Alguém sem conta" : `${s(d.quem) || "Sem nome"} (${s(d.quem_lado)})`],
    ],
    button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#dia` },
  }),

  // ---------- Diarista fixa ----------
  fixa_convite: (d) => ({
    subject: Number(d.vez) === 2 ? `${s(d.cliente_primeiro)} ainda espera a sua resposta` : `${s(d.cliente_primeiro)} quer você ${s(d.cada)}`,
    preview: `Faxina garantida na sua agenda, por ${money(d.valor)}.`,
    title: `${s(d.cliente_primeiro)} quer você ${s(d.cada)}`,
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [
      `${s(d.cliente_primeiro)} gostou do seu trabalho e quer que você seja a diarista fixa da casa.`,
      "Se você aceitar, os dias entram sozinhos na sua agenda. Você pode parar quando quiser.",
    ],
    details: fixedDetails(d, "diarista"),
    button: { label: "Responder", url: `${SITE}/diarista` },
    after: ["O convite vale por 3 dias."],
  }),

  fixa_aceita_cliente: (d) => ({
    subject: `${s(d.diarista_primeiro)} agora é sua diarista fixa`,
    title: "Suas próximas faxinas estão marcadas",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [`${s(d.diarista_primeiro)} aceitou o seu convite. Os dias já estão reservados na agenda dela, e você não precisa pedir de novo.`],
    details: fixedDetails(d, "cliente"),
    button: { label: "Ver as datas", url: requestLink(d) },
    after: ["Avisamos na véspera de cada faxina. Na mesma tela você pode pular um dia, até dois dias antes, ou parar quando quiser.", "O pagamento continua direto para ela, no Pix, depois de cada faxina."],
  }),

  fixa_aceita_diarista: (d) => ({
    subject: `${s(d.cliente_primeiro)} agora é sua cliente fixa`,
    title: "As faxinas já estão na sua agenda",
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [`Você vai à casa de ${s(d.cliente_primeiro)} ${s(d.cada)}. As próximas datas entram sozinhas na sua agenda.`],
    details: fixedDetails(d, "diarista"),
    button: { label: "Ver minha agenda", url: `${SITE}/diarista/agenda` },
    after: ["Na véspera de cada faxina, confirme pelo app que você vai. Se um dia não puder, avise naquela faxina, e a gente ajuda a cliente."],
  }),

  fixa_recusada: (d) => ({
    subject: `${s(d.diarista_primeiro)} não pode ser sua diarista fixa agora`,
    title: d.sem_resposta === true ? `${s(d.diarista_primeiro)} não respondeu ao convite` : `${s(d.diarista_primeiro)} não pode ser fixa agora`,
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      d.sem_resposta === true ? `O convite para ${s(d.diarista_primeiro)} venceu sem resposta.` : `${s(d.diarista_primeiro)} viu o seu convite, mas não consegue assumir dias fixos neste momento.`,
      "Você pode pedir uma faxina para o dia que precisar. Outras diaristas também respondem com o preço delas.",
    ],
    button: { label: "Solicitar faxina", url: `${SITE}/pedir` },
  }),

  fixa_pulada: (d) => ({
    subject: d.voltou === true ? `${s(d.cliente_primeiro)} vai precisar, sim, em ${day(d.dia)}` : `${s(d.cliente_primeiro)} não vai precisar em ${day(d.dia)}`,
    title: d.voltou === true ? "O dia voltou para a sua agenda" : "Um dia ficou livre na sua agenda",
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [
      d.voltou === true
        ? `${s(d.cliente_primeiro)} marcou de novo a faxina de ${day(d.dia)}, às ${s(d.hora)}.`
        : `${s(d.cliente_primeiro)} não vai precisar da faxina de ${day(d.dia)}. As outras datas continuam marcadas.`,
    ],
    button: { label: "Ver minha agenda", url: `${SITE}/diarista/agenda` },
  }),

  fixa_sem_vaga: (d) => ({
    subject: `${s(d.diarista_primeiro)} não pode em ${day(d.dia)}`,
    title: "Um dia ficou sem faxina",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [`${s(d.diarista_primeiro)}, sua diarista fixa, não está livre em ${day(d.dia)}. As outras datas continuam normais.`, "Se quiser, peça outra diarista só para esse dia. Não precisa preencher nada de novo."],
    button: { label: "Pedir outra nesse dia", url: requestLink(d) },
  }),

  fixa_encerrada_cliente: (d) => ({
    subject: `As faxinas fixas com ${s(d.diarista_primeiro)} foram encerradas`,
    title: "Suas faxinas fixas foram encerradas",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      s(d.quem) === "diarista" ? `${s(d.diarista_primeiro)} avisou que não vai continuar como sua diarista fixa.` : `A equipe do Lustrei encerrou as faxinas fixas com ${s(d.diarista_primeiro)}.`,
      dates(d) ? `Continuam marcadas: ${dates(d)}.` : "Não ficou nenhuma data marcada.",
      "Quando quiser, peça uma faxina. Outras diaristas da região respondem com o preço.",
    ],
    button: { label: "Solicitar faxina", url: `${SITE}/pedir` },
  }),

  fixa_encerrada_diarista: (d) => ({
    subject: `As faxinas fixas com ${s(d.cliente_primeiro)} foram encerradas`,
    title: "Os dias voltaram a ficar livres",
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [
      s(d.quem) === "cliente" ? `${s(d.cliente_primeiro)} encerrou as faxinas fixas com você.` : `A equipe do Lustrei encerrou as faxinas fixas com ${s(d.cliente_primeiro)}.`,
      dates(d) ? `Continuam na sua agenda: ${dates(d)}.` : "Não ficou nenhuma data marcada.",
      "Os outros dias já estão livres para novas faxinas.",
    ],
    button: { label: "Ver pedidos", url: `${SITE}/diarista/pedidos` },
  }),

  // ---------- Véspera ----------
  vespera_cliente: (d) => ({
    subject: `Amanhã tem faxina${s(d.hora) ? ` às ${s(d.hora)}` : ""}`,
    title: "Sua faxina é amanhã",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [`${s(d.diarista_primeiro) || "Sua diarista"} vai amanhã, ${day(d.data)}${s(d.hora) ? `, às ${s(d.hora)}` : ""}. Confirme pela página do pedido que ${d.empresa === true ? "está tudo certo para a diarista entrar" : `${s(d.recebe) || "você"} vai estar em casa`}.`],
    details: jobDetails(d, "cliente"),
    button: { label: "Confirmar", url: requestLink(d) },
  }),

  vespera_diarista: (d) => ({
    subject: `Amanhã: faxina${s(d.hora) ? ` às ${s(d.hora)}` : ""} ${s(d.recebe) ? `na casa de ${s(d.recebe)}` : `com ${s(d.cliente_primeiro) || "sua cliente"}`}`,
    title: "Você tem faxina amanhã",
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: ["Você tem faxina amanhã. Confirme pelo app que você vai.", ...(d.combinado === true ? ["A cliente deixou o combinado da casa: o que fazer em cada cômodo e os cuidados. Leia no app antes de ir."] : [])],
    details: jobDetails(d, "diarista"),
    button: { label: "Confirmar que vou", url: `${SITE}/diarista/faxina/${s(d.job_id)}` },
  }),

  // Segundo lembrete: às 20h da véspera e às 6h30 do dia, só para quem não confirmou.
  confirma_diarista: (d) => ({
    subject: `Você vai? Faxina ${dayWord(d)}${s(d.hora) ? ` às ${s(d.hora)}` : ""}`,
    title: `Você vai à faxina de ${dayWord(d)}?`,
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [`A faxina de ${dayWord(d)} na casa de ${homeOf(d) || "sua cliente"} ainda está sem a sua confirmação. Toque no botão e confirme que você vai.`, "Se não puder ir, avise agora pelo app, para dar tempo de achar outra diarista."],
    details: jobDetails(d, "diarista"),
    button: { label: "Confirmar que vou", url: `${SITE}/diarista/faxina/${s(d.job_id)}` },
  }),

  confirma_cliente: (d) => ({
    subject: d.empresa === true ? `Tudo certo para a faxina de ${dayWord(d)}${s(d.hora) ? ` às ${s(d.hora)}` : ""}?` : `${s(d.recebe) || "Você"} vai estar em casa ${dayWord(d)}${s(d.hora) ? ` às ${s(d.hora)}` : ""}?`,
    title: d.empresa === true ? `Tudo certo para a faxina de ${dayWord(d)}?` : `${s(d.recebe) || "Você"} vai estar em casa ${dayWord(d)}?`,
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [`${s(d.diarista_primeiro) || "Sua diarista"} vai ${dayWord(d)}${s(d.hora) ? `, às ${s(d.hora)}` : ""}. ${s(d.recebe) ? `Combine com ${s(d.recebe)} e confirme que vai ter alguém em casa.` : d.empresa === true ? "Confirme que ela vai conseguir entrar no local." : "Confirme que você vai estar em casa."} Leva um segundo.`],
    details: jobDetails(d, "cliente"),
    button: { label: "Confirmar", url: requestLink(d) },
  }),

  falta_endereco: (d) => ({
    subject: `Falta o endereço da sua faxina de ${day(d.data)}`,
    title: "Falta o endereço da faxina",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      `${s(d.diarista_primeiro) || "Sua diarista"} precisa do endereço para chegar. Toque no botão e escreva a rua, o número e, se for prédio, o apartamento.`,
      "Só ela vê o seu endereço.",
    ],
    details: jobDetails(d, "cliente"),
    button: { label: "Informar o endereço", url: requestLink(d) },
  }),

  // ---------- Contato da cliente ----------
  // A diarista não conseguiu falar com ela: confere o número sozinha, sem depender da equipe.
  // ---------- Dia da faxina: chegou? ----------
  atraso_diarista: (d) => {
    const client = s(d.cliente_primeiro) || "Sua cliente";
    const again = Number(d.vez) === 2;
    return {
      subject: again ? `${client} está esperando você` : `Já chegou na casa de ${homeOf(d) || client}?`,
      title: again ? `${client} está esperando você` : "Já chegou na faxina?",
      greeting: hello(s(d.diarista_primeiro)),
      paragraphs: again
        ? [`${client} avisou que você ainda não chegou para a faxina das ${s(d.hora)}. Toque no botão e avise a que horas chega.`, `Com 30 minutos de atraso, ${client} pode chamar outra diarista, e a faxina conta como falta.`]
        : [`A faxina das ${s(d.hora)} já começou e você ainda não marcou a chegada. Se já chegou, toque no botão e depois em "Cheguei".`, "Se vai atrasar, avise na mesma tela a que horas chega. A cliente fica sabendo na hora."],
      details: jobDetails(d, "diarista"),
      button: { label: again ? "Avisar a que horas chego" : "Marcar minha chegada", url: `${SITE}/diarista/faxina/${s(d.job_id)}` },
    };
  },

  atraso_cliente: (d) => {
    const pro = s(d.diarista_primeiro) || "Sua diarista";
    return {
      subject: `${pro} já chegou para a sua faxina?`,
      title: `${pro} já chegou?`,
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [
        `A sua faxina de hoje começava às ${s(d.hora)} e a chegada ainda não foi marcada. Toque no botão e conte se ${pro} chegou.${s(d.recebe) ? ` Fale com ${s(d.recebe)} para saber.` : ""}`,
        "Se não chegou, a gente avisa na hora e ajuda você a chamar outra diarista ou a escolher outro dia, sem preencher nada de novo.",
      ],
      button: { label: "Responder agora", url: requestLink(d) },
    };
  },

  atraso_a_caminho: (d) => {
    const pro = s(d.diarista_primeiro) || "Sua diarista";
    return {
      subject: `${pro} está a caminho e chega por volta das ${s(d.chega)}`,
      title: `${pro} está a caminho`,
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [`${pro} avisou que vai atrasar um pouco e deve chegar por volta das ${s(d.chega)}. A faxina estava marcada para as ${s(d.hora)}.`],
      button: { label: "Acompanhar", url: requestLink(d) },
    };
  },

  longe_chegou: (d) => {
    const pro = s(d.diarista_primeiro) || "A diarista";
    return {
      subject: `${pro} chegou na casa de ${s(d.recebe)}`,
      title: `${pro} chegou`,
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [`${pro} chegou na casa de ${s(d.recebe)} às ${s(d.chegou)}. Avisamos você de novo quando a faxina terminar.`],
      button: { label: "Acompanhar", url: requestLink(d) },
    };
  },

  longe_terminou: (d) => {
    const pro = s(d.diarista_primeiro) || "A diarista";
    return {
      subject: `Faxina pronta na casa de ${s(d.recebe)}`,
      title: "A faxina terminou",
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [`${pro} avisou que terminou a faxina na casa de ${s(d.recebe)}.${d.combinado === true ? " Na página do pedido você vê o que foi feito." : ""}`, d.pago_app === true ? "A faxina já está paga. Você não precisa pagar mais nada." : `Agora é só pagar ${money(toPay(d))} direto para ${pro}, no Pix. A chave está na página do pedido.${Number(d.desconto) > 0 ? ` Já com o seu desconto de ${money(d.desconto)}.` : ""}`],
      button: { label: d.pago_app === true ? "Ver a faxina" : "Ver e pagar", url: requestLink(d) },
      after: ["Depois, conte como foi. Sua avaliação ajuda outras famílias a escolher."],
    };
  },

  // Troca de hóspede: a diarista avisou que terminou.
  imovel_pronto: (d) => {
    const pro = s(d.diarista_primeiro) || "A diarista";
    const left = Number(d.faltam) || 0;
    return {
      subject: `Imóvel pronto${s(d.lugar) ? `: ${s(d.lugar)}` : ""}`,
      title: "O imóvel está pronto",
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [
        `${pro} avisou às ${s(d.pronto)} que terminou${s(d.lugar) ? ` a limpeza de ${s(d.lugar)}` : " a limpeza"}.${left > 0 ? ` ${left === 1 ? "Uma tarefa da lista ficou" : `${left} tarefas da lista ficaram`} sem marcar: confira antes do próximo hóspede.` : " Todas as tarefas da lista foram marcadas."}`,
        ...(s(d.recado) ? [`Recado de ${pro}: ${s(d.recado)}`] : []),
        `Na página do pedido você vê a lista e as fotos, se ${pro} mandar.${d.pago_app === true ? " A limpeza já está paga." : ` Lá também está a chave Pix para pagar ${money(toPay(d))} direto para ${pro}.`}`,
      ],
      button: { label: d.pago_app === true ? "Ver a faxina" : "Ver e pagar", url: requestLink(d) },
    };
  },

  dia_livre: (d) => {
    const pro = s(d.diarista) || "Uma diarista";
    return {
      subject: `${pro} está livre ${day(d.data)}`,
      title: `${pro} tem um dia livre`,
      greeting: hello(s(d.primeiro)),
      paragraphs: [`${pro} está livre ${day(d.data)} e atende${s(d.bairro) ? ` ${s(d.bairro)}` : " o seu bairro"}. Quer uma faxina nesse dia? Conte como é a casa, e ${pro} responde com o preço.`],
      button: { label: `Pedir para ${pro}`, url: `${SITE}/pedir?diarista=${s(d.slug)}&dia=${s(d.data)}` },
      after: [`Veja as avaliações: ${SITE}/${s(d.slug)}`],
    };
  },

  atraso_trocada: (d) => {
    const client = s(d.cliente_primeiro) || "A cliente";
    return {
      subject: `Faxina de ${client}: marcada como falta`,
      title: "Esta faxina saiu da sua agenda",
      greeting: hello(s(d.diarista_primeiro)),
      paragraphs: [
        `${client} avisou que você não chegou para a faxina de ${day(d.data)}${s(d.hora) ? `, às ${s(d.hora)}` : ""}. Por isso, a faxina saiu da sua agenda e contou como falta.`,
        "Se foi engano, fale com o suporte pelo link no fim deste e-mail. A equipe confere o que aconteceu.",
        "Quando não puder ir, avise pelo app antes do horário, em \"Não vou conseguir ir\". Assim dá tempo de achar outra diarista.",
      ],
      button: { label: "Ver minha agenda", url: `${SITE}/diarista/agenda` },
    };
  },

  hoje_sem_diarista: (d) => ({
    subject: "Não conseguimos uma diarista para hoje",
    title: "Não conseguimos uma diarista para hoje",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: ["Sentimos muito. Chamamos as diaristas livres perto de você, mas não fechou a tempo para hoje.", "Seu pedido está guardado. Escolha outro dia e chamamos as diaristas de novo, sem preencher nada."],
    button: { label: "Escolher outro dia", url: requestLink(d) },
  }),

  contato_confira: (d) => {
    const pro = s(d.diarista_primeiro) || "Sua diarista";
    const until = moment(d.prazo);
    return {
      subject: Number(d.vez) === 2 ? `Último aviso: confira seu WhatsApp para manter a faxina de ${day(d.data)}` : `${pro} não conseguiu falar com você: confira seu WhatsApp`,
      title: Number(d.vez) === 2 ? "Sua faxina depende desta confirmação" : "Seu WhatsApp está certo?",
      greeting: hello(s(d.cliente_primeiro)),
      paragraphs: [
        `${pro} tentou falar com você sobre a faxina de ${day(d.data)}${s(d.hora) ? `, às ${s(d.hora)}` : ""}, e não conseguiu. Confira se este é o seu número. Se estiver errado, corrija na mesma tela.`,
        until ? `Para manter a faxina, confirme até ${until}. Depois disso, ela é desmarcada e a diarista fica livre.` : "",
      ].filter(Boolean),
      details: [["WhatsApp informado", phone(d.whatsapp)]],
      button: { label: "Conferir meu WhatsApp", url: requestLink(d) },
    };
  },

  contato_parado: (d) => ({
    subject: `Sua faxina de ${day(d.data)} foi desmarcada: falta confirmar o seu WhatsApp`,
    title: "Sua faxina foi desmarcada",
    greeting: hello(s(d.cliente_primeiro)),
    paragraphs: [
      `${s(d.diarista_primeiro) || "A diarista"} não conseguiu falar com você, e a faxina de ${day(d.data)} foi desmarcada.`,
      "Seu pedido está guardado. Confirme o seu WhatsApp e ele volta para as diaristas, sem preencher tudo de novo. Se o dia já passou, é só escolher outro.",
    ],
    details: [["WhatsApp informado", phone(d.whatsapp)]],
    button: { label: "Confirmar e retomar o pedido", url: requestLink(d) },
  }),

  contato_conferido: (d) => ({
    subject: `${s(d.cliente_primeiro) || "A cliente"} conferiu o WhatsApp: fale com ela`,
    title: "Tente falar de novo",
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [`${s(d.cliente_primeiro) || "A cliente"} conferiu o número de WhatsApp dela. O contato certo já está na sua agenda, e a faxina continua marcada.`],
    details: jobDetails(d, "diarista"),
    button: { label: "Abrir a faxina", url: `${SITE}/diarista/faxina/${s(d.job_id)}` },
  }),

  contato_liberada: (d) => ({
    subject: `Faxina de ${day(d.data)} desmarcada: seu dia está livre`,
    title: "Seu dia está livre de novo",
    greeting: hello(s(d.diarista_primeiro)),
    paragraphs: [
      `${s(d.cliente_primeiro) || "A cliente"} não confirmou o contato a tempo, e a faxina de ${day(d.data)}${s(d.hora) ? `, às ${s(d.hora)}` : ""}, saiu da sua agenda.`,
      "Isso não conta como falta. Você já pode responder outros pedidos para esse dia.",
    ],
    button: { label: "Ver pedidos", url: `${SITE}/diarista/pedidos` },
  }),

  admin_precisa_voce: (d) => {
    const items = (Array.isArray(d.itens) ? d.itens : []) as Data[];
    return {
      subject: items.length === 1 ? `Precisa de você: ${pendingText(items[0]!)}` : `Precisa de você: ${items.length} pendências`,
      title: "Tem coisa parada no Lustrei",
      paragraphs: ["No painel, cada pendência já tem o WhatsApp com a mensagem pronta."],
      details: items.map((item): [string, string] => [`${day(item.data)}${s(item.hora) ? `, ${s(item.hora)}` : ""}`, `${pendingText(item)}${s(item.bairro) ? ` (${s(item.bairro)})` : ""}`]),
      button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#dia` },
    };
  },

  // A IA do WhatsApp passou o caso para a equipe.
  admin_recado_ia: (d) => {
    const subject = TEAM_SUBJECTS[s(d.assunto)] ?? "Outro assunto";
    return {
      subject: `${d.teste === true ? "[Teste] " : ""}${d.urgente === true ? "Urgente: " : "WhatsApp: "}${subject}${s(d.nome) ? `, ${s(d.nome)}` : ""}`,
      title: d.urgente === true ? "Um caso urgente no WhatsApp" : "Um caso do WhatsApp para você",
      paragraphs: ["A IA do atendimento passou esta conversa para a equipe e disse que vocês continuam por lá.", s(d.resumo)],
      details: [
        ["Assunto", subject],
        ...(s(d.nome) ? [["Nome", s(d.nome)] as [string, string]] : []),
        ["WhatsApp", s(d.telefone) || "Não informado"],
      ],
      button: { label: "Abrir o painel", url: `${ADMIN_SITE}/admin#dia` },
    };
  },

  admin_resumo: (d) => {
    const list = (value: unknown): Data[] => (Array.isArray(value) ? (value as Data[]) : []);
    const items = list(d.itens);
    const jobs = list(d.faxinas);
    const lost = list(d.fechados);
    const past = (d.ontem ?? {}) as Data;
    const failed = Number(d.emails_erro) || 0;
    const todayJobs = jobs.filter((job) => s(job.data) === s(d.data));
    const count = (value: unknown, one: string, many: string) => `${Number(value) || 0} ${Number(value) === 1 ? one : many}`;
    const news = [
      [past.pedidos, "pedido novo", "pedidos novos"],
      [past.propostas, "proposta", "propostas"],
      [past.marcadas, "faxina marcada", "faxinas marcadas"],
      [past.diaristas, "diarista nova", "diaristas novas"],
    ].flatMap(([n, one, many]) => (Number(n) > 0 ? [count(n, String(one), String(many))] : []));
    return {
      subject: `${items.length ? `${count(items.length, "coisa precisa", "coisas precisam")} de você` : "Nada depende de você agora"} · ${count(todayJobs.length, "faxina", "faxinas")} hoje`,
      title: items.length ? "Bom dia! O que depende de você" : "Bom dia! Nada depende de você agora",
      paragraphs: [
news.length ? `Ontem: ${news.join(", ")}.` : "Ontem não teve pedido, proposta nem cadastro novo.",
        ...(jobs.length ? [] : ["Nenhuma faxina hoje nem amanhã."]),
        ...(failed ? [`${count(failed, "e-mail não saiu", "e-mails não saíram")} nas últimas 24 horas. Veja em Ajustes, no painel.`] : []),
      ],
      details: [
        ...items.map((item): [string, string] => ["Precisa de você", `${pendingText(item)}, ${day(item.data)}${s(item.hora) ? ` às ${s(item.hora)}` : ""}`]),
        ...jobs.map((job): [string, string] => [
          `${s(job.data) === s(d.data) ? "Hoje" : "Amanhã"}, ${s(job.hora)}`,
          `${s(job.diarista)} na casa de ${s(job.cliente)}${s(job.bairro) ? ` (${s(job.bairro)})` : ""}${job.confirmada === true ? "" : ", falta a diarista confirmar"}`,
        ]),
        ...lost.map((item): [string, string] => ["Fechou sem diarista", `${s(item.cliente)}, ${day(item.data)}${s(item.bairro) ? ` (${s(item.bairro)})` : ""}`]),
      ],
      button: { label: "Abrir o Meu dia", url: `${ADMIN_SITE}/admin#dia` },
    };
  },

  // ---------- Plano da diarista ----------
  gratis_comecou: (d) => {
    const days = s(d.dias) || "30";
    const until = dateBR(d.teste_ate);
    return {
      subject: `Seus ${days} dias grátis no Lustrei começaram`,
      title: `Seus ${days} dias grátis começaram`,
      greeting: hello(s(d.primeiro)),
      paragraphs: [
        `Você já começou a responder pedidos ou fechou faxina pelo Lustrei. Por isso, seus ${days} dias grátis começaram a contar e vão até ${until}.`,
        ...(d.mudou === true ? ["No seu cadastro, dissemos que esses dias só começariam na abertura oficial. A regra mudou: agora eles começam com o primeiro trabalho, com o prazo inteiro para você."] : []),
        `Até ${until}, você recebe pedidos sem pagar nada. Depois, para continuar recebendo, o plano custa ${planPrice} por mês, no Pix ou no cartão. Se no primeiro mês pago não chegar nenhum pedido, devolvemos o dinheiro.`,
        "Você não precisa fazer nada agora. Nada é cobrado se você não assinar, e avisamos 3 dias antes de acabar.",
      ],
      button: { label: "Ver meu plano", url: planLink },
    };
  },

  teste_acabando: (d) => ({
    subject: "Seus dias grátis acabam em 3 dias",
    title: "Seus dias grátis acabam em 3 dias",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      `Seus dias grátis no Lustrei vão até ${dateBR(d.teste_ate)}.`,
      `Para continuar, pague o plano: ${planPrice} por mês, no Pix ou no cartão. Se não chegar nenhum pedido no seu primeiro mês, devolvemos o dinheiro.`,
    ],
    button: { label: "Pagar o plano", url: planLink },
  }),

  teste_acabou: (d) => ({
    subject: "Seus dias grátis acabaram",
    title: "Seus dias grátis acabaram",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      "Seus dias grátis no Lustrei acabaram. Para responder pedidos, agora é preciso pagar o plano.",
      `O plano custa ${planPrice} por mês, no Pix ou no cartão. Se não chegar nenhum pedido no seu primeiro mês, devolvemos o dinheiro.`,
    ],
    button: { label: "Pagar o plano", url: planLink },
  }),

  pagamento_recebido: (d) => ({
    subject: "Pagamento recebido. Obrigado!",
    title: "Pagamento recebido",
    greeting: hello(s(d.primeiro)),
    paragraphs: [`Recebemos o pagamento do seu plano. Ele está ativo até ${shortDate(d.pago_ate)} e os pedidos continuam chegando normalmente.`],
    button: { label: "Ver meu plano", url: planLink },
  }),

  pagamento_falhou: (d) => ({
    subject: "Não conseguimos cobrar seu plano",
    title: "Não conseguimos cobrar o seu plano",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      `Tivemos um problema com o pagamento do seu plano${s(d.motivo) ? `: ${s(d.motivo)}` : "."}`,
      "Para não parar de receber pedidos, confira a forma de pagamento.",
    ],
    button: { label: "Resolver agora", url: planLink },
  }),

  garantia_devolvida: (d) => ({
    subject: "Devolvemos sua primeira mensalidade",
    title: "Devolvemos a sua mensalidade",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      "Como não chegou nenhum pedido no seu primeiro mês, devolvemos o valor da mensalidade, como prometido.",
      "A devolução pode levar alguns dias para aparecer na sua conta ou no seu cartão.",
    ],
    button: { label: "Ver meu plano", url: planLink },
  }),

  conta_suspensa: (d) => ({
    subject: "Sua conta no Lustrei foi suspensa",
    title: "Sua conta foi suspensa",
    greeting: hello(s(d.primeiro)),
    paragraphs: [
      `Sua conta foi suspensa e, por enquanto, você não recebe pedidos${s(d.motivo) ? `. Motivo: ${s(d.motivo)}` : "."}`,
      "Para entender ou resolver, fale com a gente pelo WhatsApp.",
    ],
  }),

  conta_reativada: (d) => ({
    subject: "Sua conta no Lustrei foi reativada",
    title: "Sua conta está ativa de novo",
    greeting: hello(s(d.primeiro)),
    paragraphs: ["Sua conta está ativa de novo e você já pode receber pedidos."],
    button: { label: "Abrir o Lustrei", url: `${SITE}/diarista` },
  }),
};

export const EMAIL_KINDS = Object.keys(TEMPLATES);

export function renderOutbox(kind: string, data: Data, unsubscribe = ""): { subject: string; html: string; text: string } | null {
  const template = TEMPLATES[kind];
  if (!template) return null;
  const content = template(data);
  const footer = kind.startsWith("admin_")
    ? "Aviso automático para a equipe."
    : kind.startsWith("seguranca_") && kind !== "seguranca_pergunta"
    ? "Você recebe porque ligou os avisos na página de acompanhamento. Para desligar, abra a mesma página."
    : kind === "dia_livre"
    ? `Você recebe porque ligou os avisos de dia livre. <a href="${SITE}/avisos/${encodeURIComponent(s(data.codigo))}" style="color:inherit">Desligar os avisos</a>`
    : unsubscribe
    ? `Você recebe porque é diarista no Lustrei. <a href="${unsubscribe}" style="color:inherit">Não quero mais receber estes e-mails</a>`
    : "Mensagem automática sobre os seus pedidos e a sua conta no Lustrei.";
  const mail = renderMail(content, footer);
  // A versão só de texto não tem rodapé: o link para desligar vai no fim.
  if (kind === "dia_livre") mail.text += `\nDesligar os avisos: ${SITE}/avisos/${s(data.codigo)}`;
  if (unsubscribe) mail.text += `\nNão quer mais receber estes e-mails? ${unsubscribe}`;
  return { subject: content.subject, ...mail };
}

async function done(id: number, ok: boolean, error?: string): Promise<void> {
  await supabaseRest("rpc/email_done", { method: "POST", body: JSON.stringify({ p_id: id, p_ok: ok, p_error: error ?? null }) });
}

export async function POST(request: Request): Promise<Response> {
  if (!env.serviceKey) return fail("Não configurado.", 503);
  if (!(await validHook(request))) return fail("Sem acesso.", 403);
  if (!SMTP_PASSWORD) return fail("Senha do e-mail não configurada.", 503);

  const started = Date.now();
  const mailer = new Mailer();
  let sent = 0;
  let failed = 0;
  try {
    while (Date.now() - started < 25_000) {
      const rows = await supabaseRest<OutboxRow[]>("rpc/email_claim", { method: "POST", body: JSON.stringify({ p_limit: 10 }) });
      if (!rows.length) break;
      for (const row of rows) {
        const unsubscribe = row.kind === "faxinas_abertas" || row.kind === "express_novidade" ? `${SITE}/api/email?sair=${encodeURIComponent(row.to_email)}&t=${optoutToken(row.to_email)}` : "";
        const mail = renderOutbox(row.kind, row.data ?? {}, unsubscribe);
        if (!mail) {
          await done(row.id, false, `modelo desconhecido: ${row.kind}`);
          failed += 1;
          continue;
        }
        try {
          // Só cópia em Enviados de um e-mail que já saiu (data.copia_de = quando saiu).
          if (typeof row.data?.copia_de === "string") {
            await mailer.copyOnly({ to: row.to_email, subject: mail.subject, text: mail.text, html: mail.html }, new Date(row.data.copia_de));
            await done(row.id, true);
            sent += 1;
            continue;
          }
          await mailer.send({
            to: row.to_email,
            subject: mail.subject,
            text: mail.text,
            html: mail.html,
            ...(unsubscribe ? { headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
          });
          await done(row.id, true);
          sent += 1;
        } catch (error) {
          console.error("[emails]", row.kind, row.id, error);
          await done(row.id, false, (error as Error).message);
          failed += 1;
        }
      }
    }
  } finally {
    await mailer.close();
  }
  return json({ ok: true, sent, failed });
}
