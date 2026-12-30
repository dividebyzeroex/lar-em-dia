// O leilão de faxinas: a cliente abre um pedido, as diaristas dão lance fechado e a cliente escolhe.
// Funciona no Supabase (de verdade) ou no navegador (demonstração), com as mesmas regras.
import { isPreviewHost, publicOrigin } from "./host";
import { claimFriendCode } from "./promo";
import { inStoreApp } from "./storeApp";
import { reviewFromRow } from "./backend";
import { cleanAddress } from "./address";
import { acceptTermsForRequest } from "./terms";
import { readDemo, writeDemo } from "./demo";
import {
  isNewTrade,
  clientRepFromRow,
  type ClientRep,
  houseFromRow,
  houseRooms,
  houseSize,
  houseToRow,
  type HouseDetails,
  addDays,
  MAX_PER_CLIENT_WEEK,
  normalizeServices,
  ratingSummary,
  sameCity,
  SERVICE_TYPES,
  NEW_TRADE_TYPES,
  setServiceCatalog,
  serviceType,
  todayKey,
  TURN_ID,
  weekdayOf,
  weekKey,
  type BidStatus,
  type FeedItem,
  type JobStatus,
  type PixKeyType,
  type ProCard,
  type RequestStatus,
  type Review,
  type Service,
  type ServiceIconName,
  type ServiceType,
  shownName,
} from "./model";
import { carryHome } from "./home";
import { tagRequest } from "./origin";
import { proPhotoUrl } from "./photo";
import { tagResidentRequest } from "./partners";
import { pushNotify, watchRequestIfSubscribed } from "./push";
import { anonRpc, callApi, liveEnabled, supabase } from "./supabase";

export const isDemoMarket = (): boolean => !liveEnabled;

// ---------- Tipos ----------

export interface OpenRequestInput {
  name: string;
  phone: string;
  email: string;
  city: string;
  neighborhood: string;
  address: string;
  date: string;
  start: string;
  serviceId: string;
  size: string;
  rooms: number;
  frequency: string;
  notes: string;
  /** Nulo quando o serviço não depende da casa (passar roupa, cozinhar). */
  house: HouseDetails | null;
  /** A casa inteira da cliente, guardada para o próximo pedido. */
  homeHouse?: HouseDetails | undefined;
  /** "O Lustrei escolhe por mim": até quanto ela paga. */
  autoMax?: number;
  /** Pedido direto para a diarista deste perfil (slug). */
  directSlug?: string;
  /** Faxina na casa de outra pessoa: quem recebe a diarista. */
  receiver?: Receiver | null;
}

export interface Receiver {
  name: string;
  phone: string;
}

export interface BidView {
  id: string;
  price: number;
  message: string;
  createdAt: string;
  pro: ProCard;
  /** Quanto ela paga pelo app (já com o acréscimo do dia). Nulo: paga direto para a diarista, no Pix. */
  app?: AppPrice | null;
}

export interface AppPrice {
  pix: number;
  card: number;
  /** Acréscimo da procura no dia, em %. */
  demand: number;
}

/** A faxina paga pelo app. */
export interface AppPayment {
  status: "paga" | "liberar" | "liberada" | "devolver" | "devolvida";
  price: number;
  refund: number;
  penalty: number;
  method: "pix" | "card";
  paidAt: string;
  /** Ela avisou que a diarista cobrou por fora. */
  held: boolean;
}

export interface RequestView {
  id: string;
  status: RequestStatus | "expirado";
  date: string;
  start: string;
  end: string;
  value: number | null;
  serviceId: string;
  service: string;
  minPrice: number;
  size: string;
  rooms: number;
  frequency: string;
  city: string;
  address: string;
  neighborhood: string;
  notes: string;
  house: HouseDetails | null;
  name: string;
  phone: string;
  expiresAt: string;
  bids: BidView[];
  pro: ProCard | null;
  proName: string;
  proPhone: string;
  pixKey: string;
  pixKeyType: PixKeyType;
  pixCity: string;
  jobStatus: JobStatus | null;
  colleague: string | null;
  passedBy: string | null;
  reviewed: boolean;
  clientConfirmed?: boolean;
  proConfirmed?: boolean;
  clientReport?: "feita" | "nao_veio" | null;
  directPro?: ProCard | null;
  directDeclined?: boolean;
  /** Primeiro nome da diarista que desistiu, enquanto o pedido está aberto de novo. */
  leftPro?: string;
  /** A diarista não conseguiu falar com ela: "conferir" o número, ou "parado" até confirmar. */
  contactState?: "conferir" | "parado" | null;
  contactDeadline?: string;
  /** Pedido guardado que ficou sem dia: dá para escolher outro. */
  pickDay?: boolean;
  /** Quando a diarista chegou. */
  arrivedAt?: string | null;
  /** A cliente avisou que a diarista ainda não chegou. */
  waitingAt?: string | null;
  /** A diarista está a caminho: a que horas chega. */
  etaAt?: string | null;
  /** Ainda dá para chamar outra diarista hoje, neste horário. */
  todayAt?: string;
  /** O pedido aberto é para hoje mesmo (a diarista não foi). */
  sameDay?: boolean;
  /** Quem recebe a diarista, quando não é quem pediu. */
  receiver?: string;
  receiverPhone?: string;
  /** O Lustrei está escolhendo por ela. */
  auto?: AutoChoice | null;
  /** Paga pelo app. Nulo: o pagamento é direto para a diarista. */
  payment?: AppPayment | null;
  /** Taxa do pedido (empresa ou imobiliária). */
  fee?: RequestFee | null;
  /** Empresa: taxa que só vale se outra faxina for fechada antes desta. */
  waivedFee?: number;
  /** Pedido feito na área de empresas. */
  business?: boolean;
  /** Nome do imóvel ou do local da empresa. */
  place?: string;
}

export interface AutoChoice {
  /** "ligado": esperando preços. "escolhida": ela ainda pode trocar. "sem_valor": nenhum preço coube. */
  state: "ligado" | "escolhida" | "sem_valor";
  max: number;
  bidId: string;
  /** Quando a faxina fica marcada, se ela não trocar. */
  confirmAt: string | null;
  /** Quando o Lustrei escolhe, depois do primeiro preço. */
  pickAt: string | null;
}

export interface RequestFee {
  kind: "urgente" | "imobiliaria" | "empresa";
  amount: number;
  status: "pendente" | "paga" | "devolver" | "devolvida";
}

export interface PublicReference {
  id: string;
  name: string;
  neighborhood: string;
  worked: string;
  tags: string[];
  quote: string;
}

export interface PublicProfile extends ProCard {
  city: string;
  services: Service[];
  active: boolean;
  reviews: Review[];
  /** Clientes de antes do Lustrei que recomendam. Não entram na conta das estrelas. */
  referenceList?: PublicReference[];
}

export type Result = { ok: true } | { ok: false; error: string };

// ---------- Mensagens de erro ----------

const ERRORS: Record<string, string> = {
  amiga_sem_conta: "Esta faxina já foi paga no app. Só dá para passar para uma amiga que também recebe pelo app.",
  sem_pix: "Cadastre a sua chave Pix em Eu, Meus dados. É por ela que o Lustrei paga você.",
  aceite_regras: "As regras de pagamento mudaram. Feche e abra o Lustrei para ler e aceitar.",
  pague_no_app: "Agora a faxina é paga por aqui. Atualize a página para ver o preço e pagar.",
  fixa_pausada: "Para repetir, toque em Pedir de novo com ela.",
  taxa_pendente: "Falta pagar a taxa do Lustrei antes. Atualize a página.",
  premium_experiencia: "Marque a sua experiência e há quanto tempo trabalha em casas assim.",
  premium_falta_conferir: "Antes de aprovar, confira a identidade e o atestado.",
  express_desligada: "A faxina express está parada agora. Faça um pedido normal.",
  express_tarde: "Hoje já não dá tempo para esse tipo de faxina. Escolha outro dia.",
  express_dia: "Escolha um dia, de hoje até 14 dias.",
  express_noite: "As buscas começam às 7h. Se preferir, faça um pedido normal agora.",
  express_bairro: "Escolha o bairro na lista.",
  express_muitas: "Já houve muitas buscas agora há pouco. Faça um pedido normal ou tente mais tarde.",
  express_ninguem: "Nenhuma diarista livre nesse dia, nesse bairro. Escolha outro dia.",
  express_acabou: "Esta busca já acabou. Comece outra.",
  express_tamanho: "Confira os quartos e os banheiros.",
  express_rever: "Falta a diarista confirmar o valor para o tamanho da sua casa.",
  express_hora: "Esse horário já passou. Escolha outro.",
  pessoas_bloqueadas: "Essa diarista não está disponível. Escolha outra.",
  denuncia_motivo: "Marque o que aconteceu.",
  denuncia_limite: "Já recebemos várias denúncias hoje. Escreva para contato@lustrei.com.br.",
  bloqueio_sem_celular: "Falta o celular desta pessoa para bloquear. Mande só a denúncia.",
  bloqueio_sem_conta: "Para bloquear, entre na sua conta.",
  confianca_nome: "Escreva o nome da pessoa.",
  confianca_propria: "Escolha outra pessoa, com o WhatsApp dela.",
  confianca_limite: "Este e-mail já mudou muitas vezes. Peça um link novo.",
  referencia_nome: "Escreva o nome, só com letras.",
  referencia_limite: "Você já mandou muitos links hoje. Tente de novo amanhã.",
  referencia_nao_encontrada: "Este link não vale mais. Peça outro para a diarista.",
  referencia_usada: "Este link já foi respondido. Obrigado!",
  referencia_propria: "A referência precisa ser de outra pessoa, com o WhatsApp dela.",
  referencia_incompleta: "Responda as perguntas para enviar.",
  referencia_contato: "Tire telefone, e-mail e links do comentário.",
  referencia_repetida: "Já recebemos uma referência deste WhatsApp para esta diarista.",
  cedo_para_fixa: "Você pode deixar a diarista fixa depois que ela fizer a primeira faxina.",
  ja_fixa: "Essa diarista já é sua fixa, ou o convite ainda espera resposta.",
  fixa_recusada: "Ela respondeu há pouco que não pode. Tente de novo na semana que vem.",
  plano_encerrado: "Isso já mudou. Atualize a página para ver como ficou.",
  tarde_para_pular: "Já está muito perto do dia. Fale com a diarista pelo WhatsApp.",
  outra_diarista: "Nesse dia quem vai é outra diarista. Para mudar, fale com ela pelo WhatsApp.",
  sem_conta: "Complete seus dados para guardar os pedidos.",
  taxa_mudou: "O valor da taxa mudou agora há pouco. Atualize a página e confira.",
  cedo_para_hoje: "Falta menos de uma hora para esse horário. Escolha outro mais tarde ou amanhã.",
  sem_empresa: "Cadastre a empresa primeiro.",
  empresa_bloqueada: "O acesso da empresa está parado. Fale com o suporte do Lustrei.",
  empresa_tipo_pago: "Para trocar o tipo da empresa com o plano pago, fale com o suporte.",
  empresa_tipo: "Escolha o tipo da empresa.",
  empresa_nome: "Escreva o nome da empresa.",
  empresa_documento: "Confira o CPF ou CNPJ, ou deixe em branco.",
  empresa_sem_fixa: "Por enquanto, a diarista fixa não está disponível para empresas. Peça uma faxina por vez.",
  local_nome: "Dê um nome para o local.",
  local_bairro: "Escolha o bairro do local.",
  local_limite: "Chegou ao limite de 100 locais. Fale com o suporte.",
  hora_pronto: "Escolha até que horas o imóvel precisa ficar pronto.",
  troca_so_empresa: "Troca de hóspede é pedida em lustrei.com.br/temporada, com o imóvel cadastrado.",
  cliente_sem_conta: "Não achamos o cadastro desta cliente. Volte ao painel e tente de novo.",
  local_nao_encontrado: "Esse local não existe mais. Atualize a página.",
  faxina_fechada: "Esta faxina já foi encerrada.",
  pre_lancamento: "Ainda não atendemos o seu bairro. Entre na lista de espera e avisamos você no WhatsApp.",
  cedo_demais: "Você poderá avaliar depois do dia da faxina.",
  abaixo_do_piso: "O preço não pode ficar abaixo do valor mínimo desse tipo de faxina.",
  pedido_fechado: "Esse pedido já foi fechado.",
  dia_ocupado: "Sua agenda está cheia nesse dia.",
  limite_semana: `Essa cliente já tem ${MAX_PER_CLIENT_WEEK} faxinas com você nesta semana. O limite protege você e ela.`,
  plano_pausado: inStoreApp ? "Seu plano está pausado. Por isso não dá para responder agora." : "Seu plano está pausado. Pague o plano para voltar a responder pedidos.",
  fora_da_cidade: "Esse pedido é de outra cidade.",
  servico_nao_oferecido: "Para responder, ligue esse tipo de faxina em Eu → Serviços e preços.",
  sem_perfil: "Complete seu cadastro para responder pedidos.",
  lance_indisponivel: "Essa diarista não pode mais nesse dia. Escolha outra.",
  ja_chegou: "A chegada já foi marcada. Se não chegou ninguém, fale com o suporte.",
  tarde_para_hoje: "Já ficou tarde para chamar outra hoje. Escolha outro dia.",
  espere_um_pouco: "Espere completar 30 minutos de atraso para chamar outra.",
  ainda_cedo: "Ainda não está na hora da faxina.",
  dia_indisponivel: "Escolha um dia a partir de hoje, até 30 dias.",
  valor_invalido: "Confira até quanto você quer pagar. O valor está abaixo do mínimo dessa faxina.",
  automatico_indisponivel: "Neste pedido, quem escolhe a diarista é você.",
  hora_invalida: "Escolha um horário entre 6h e 16h.",
  telefone_invalido: "Confira o telefone com DDD.",
  nome_invalido: "Escreva o nome.",
  cidade_invalida: "Escreva sua cidade.",
  cidade_fechada: "Por enquanto, o Lustrei atende só a cidade de São Paulo.",
  servico_indisponivel: "Esse tipo de faxina não está disponível.",
  limite: "Você já tem pedidos abertos. Escolha a diarista em um deles, ou cancele um, para fazer outro.",
  nao_encontrado: "Pedido não encontrado.",
  email_invalido: "Confira o e-mail, por exemplo nome@gmail.com.",
  endereco_incompleto: "Falta o endereço da faxina. Escreva a rua e o número.",
  muitas_datas: "Você já trocou o dia várias vezes. Fale com o suporte do Lustrei.",
  confirme_contato: "Confirme o seu WhatsApp antes de escolher o dia.",
  muitos_avisos: "Já pedimos três vezes para a cliente conferir o número. Se assim não der, toque em Não vou conseguir ir.",
  muitas_trocas: "Você já trocou o contato várias vezes. Fale com o suporte do Lustrei.",
  telefone_bloqueado: "Não conseguimos registrar o pedido com este celular. Fale com o suporte do Lustrei.",
  diarista_indisponivel: "Essa diarista não está recebendo pedidos agora. Peça para todas as diaristas da região.",
  diarista_outra_cidade: "Essa diarista atende em outra cidade. Confira a cidade ou peça para todas as diaristas da região.",
  dia_ja_avisado: "Você já avisou esse dia.",
  dia_com_faxina: "Você já tem faxina nesse dia ou ele está fechado na agenda.",
  dia_livre_invalido: "Escolha um dia de amanhã até a semana que vem.",
  muitos_dias_livres: "Você já avisou três dias livres nesta semana. Mande para as suas clientes no WhatsApp.",
  falta_bairro: "Complete a cidade e o bairro em Meus dados e minha casa para receber avisos.",
  sem_faxinas_pagas: "Não achamos faxina paga nesse período. Marque como pagas as que você já recebeu.",
  muitos_comprovantes: "Você já fez vários hoje. Tente de novo amanhã.",
  diarista_ocupada: "A agenda dela está cheia nesse dia. Escolha outro dia.",
  pedido_direto: "A cliente pediu direto para você. Se não puder, toque em Não posso.",
};

export function errorMessage(raw: string | undefined | null, fallback = "Não conseguimos agora. Confira a internet e tente de novo."): string {
  if (!raw) return fallback;
  const key = Object.keys(ERRORS).find((code) => raw.includes(code));
  return key ? ERRORS[key]! : fallback;
}

// ---------- Tipos de faxina (com o piso atual) ----------

let typesCache: ServiceType[] | null = null;

/** O painel mudou os tipos de faxina: busca de novo. */
export function clearServiceTypesCache(): void {
  typesCache = null;
}

let typesLoading: Promise<ServiceType[]> | null = null;

/**
 * Tipos que a cliente pode pedir: ligados no painel e oferecidos por pelo menos uma diarista ativa.
 * Também atualiza o catálogo usado em Meus serviços.
 */
export async function getServiceTypes(): Promise<ServiceType[]> {
  if (typesCache) return typesCache;
  if (isDemoMarket()) return SERVICE_TYPES;
  typesLoading ??= (async () => {
    const { data, error } = await supabase!.rpc("public_service_types");
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    if (error || rows.length === 0) return SERVICE_TYPES;
    const all: ServiceType[] = rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      description: String(row.description ?? ""),
      hours: Number(row.hours),
      minPrice: Number(row.min_price),
      icon: String(row.icon ?? "sparkles") as ServiceIconName,
      // Na versão de teste, os serviços novos aparecem mesmo desligados.
      active: row.active !== false || (isPreviewHost && isNewTrade(String(row.id))),
      pros: Number(row.pros ?? 0),
    }));
    // Serviço novo que o banco ainda não tem (antes da migração): entra desligado, igual nasce no banco.
    for (const known of NEW_TRADE_TYPES) if (!all.some((type) => type.id === known.id)) all.push({ ...known, active: isPreviewHost, pros: 0 });
    setServiceCatalog(all);
    const active = all.filter((type) => type.active);
    // Fora da faxina, o tipo ligado aparece mesmo sem profissional: o pedido chega à equipe, que indica alguém.
    const offered = active.filter((type) => (type.pros ?? 0) > 0 || isNewTrade(type.id));
    typesCache = offered.length > 0 ? offered : active;
    return typesCache;
  })().finally(() => {
    typesLoading = null;
  });
  return typesLoading;
}

// ---------- Pedidos lembrados neste celular ----------

const MINE_KEY = "lustrei-meus-pedidos-v2";

export interface SavedRequest {
  id: string;
  token: string;
  createdAt: string;
}

export interface ClientMemory {
  name: string;
  phone: string;
  email?: string;
  city: string;
  neighborhood: string;
  address: string;
  house?: HouseDetails;
  /** A casa da outra pessoa para quem ela já pediu faxina. */
  other?: OtherHome;
  requests: SavedRequest[];
}

export interface OtherHome extends Receiver {
  neighborhood: string;
  address: string;
  house?: HouseDetails;
}

export function getClientMemory(): ClientMemory | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(MINE_KEY) ?? "null") as ClientMemory | null;
    return parsed && Array.isArray(parsed.requests) ? parsed : null;
  } catch {
    return null;
  }
}

function rememberRequest(input: OpenRequestInput, saved: SavedRequest): void {
  const previous = getClientMemory();
  const next: ClientMemory = {
    name: input.name,
    phone: input.phone,
    email: input.email,
    city: input.city,
    // O pedido para outra pessoa não troca o endereço nem a casa de quem pediu.
    neighborhood: input.receiver ? (previous?.neighborhood ?? "") : input.neighborhood,
    address: input.receiver ? (previous?.address ?? "") : input.address,
    ...(input.receiver
      ? { ...(previous?.house ? { house: previous.house } : {}), other: { ...input.receiver, neighborhood: input.neighborhood, address: input.address, ...(input.homeHouse ? { house: input.homeHouse } : {}) } }
      : { ...(input.homeHouse ?? previous?.house ? { house: (input.homeHouse ?? previous?.house)! } : {}), ...(previous?.other ? { other: previous.other } : {}) }),
    requests: [saved, ...(previous?.requests ?? []).filter((item) => item.id !== saved.id)].slice(0, 30),
  };
  window.localStorage.setItem(MINE_KEY, JSON.stringify(next));
}

/** Faxina express fechada: guarda o contato e o pedido, sem mexer na casa que a cliente já contou. */
export function rememberExpress(contact: { name: string; phone: string; email: string; neighborhood: string; address: string }, saved: SavedRequest): void {
  mergeSavedRequests([saved], { ...contact, city: "São Paulo" });
}

/** Junta pedidos vindos da conta (outro aparelho) à memória deste aparelho, para as telas de pedido abrirem. */
export function mergeSavedRequests(items: SavedRequest[], profile?: Partial<Omit<ClientMemory, "requests">>): void {
  const previous = getClientMemory();
  const known = new Map((previous?.requests ?? []).map((item) => [item.id, item]));
  for (const item of items) if (!known.has(item.id)) known.set(item.id, item);
  const requests = [...known.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 60);
  const next: ClientMemory = {
    name: previous?.name ?? "",
    phone: previous?.phone ?? "",
    city: previous?.city ?? "",
    neighborhood: previous?.neighborhood ?? "",
    address: previous?.address ?? "",
    ...(previous?.email ? { email: previous.email } : {}),
    ...(previous?.house ? { house: previous.house } : {}),
    ...(previous?.other ? { other: previous.other } : {}),
    ...profile,
    requests,
  };
  window.localStorage.setItem(MINE_KEY, JSON.stringify(next));
}

export function tokenFor(id: string): string | null {
  return getClientMemory()?.requests.find((item) => item.id === id)?.token ?? null;
}

// ---------- Leitura das respostas do Supabase ----------

type Row = Record<string, unknown>;
const text = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);
const time = (value: unknown): string => text(value).slice(0, 5);

export function proFromRow(row: Row | null | undefined): ProCard | null {
  if (!row) return null;
  return {
    name: shownName(text(row.name)),
    fullName: shownName(text(row.full_name, text(row.name))),
    slug: text(row.slug),
    photo: proPhotoUrl(row.photo),
    neighborhoods: Array.isArray(row.neighborhoods) ? (row.neighborhoods as string[]) : [],
    extraCities: Array.isArray(row.extra_cities) ? (row.extra_cities as string[]) : [],
    rating: row.rating === null || row.rating === undefined ? null : Number(row.rating),
    reviewCount: Number(row.review_count ?? 0),
    jobsDone: Number(row.jobs_done ?? 0),
    since: text(row.since),
    lastReview: (row.last_review as string | null) ?? null,
    founder: row.founder === true,
    identityAt: (row.identity_at as string | null) ?? null,
    premium: row.premium === true,
    references: Number(row.references ?? 0),
  };
}

function publicReferences(raw: unknown): PublicReference[] {
  return (Array.isArray(raw) ? (raw as Row[]) : []).map((row) => ({
    id: text(row.id),
    name: text(row.name),
    neighborhood: text(row.neighborhood),
    worked: text(row.worked),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    quote: text(row.quote),
  }));
}

function feedFromRow(row: Row): FeedItem {
  return {
    id: text(row.id),
    clientName: text(row.client_name),
    client: clientRepFromRow(row.client),
    sharedBy: (row.shared_by as string | null) ?? null,
    direct: row.direct === true,
    date: text(row.date),
    start: time(row.start_time),
    end: time(row.end_time),
    city: text(row.city),
    neighborhood: text(row.neighborhood),
    size: text(row.size, "Média"),
    rooms: Number(row.rooms ?? 3),
    frequency: text(row.frequency, "Só uma vez"),
    notes: text(row.notes),
    house: houseFromRow(row.details),
    serviceId: text(row.service_id),
    service: text(row.service),
    minPrice: Number(row.min_price ?? 0),
    hours: Number(row.hours ?? 6),
    expiresAt: text(row.expires_at),
    status: text(row.status, "aberto") as FeedItem["status"],
    bidCount: Number(row.bid_count ?? 0),
    inMyArea: Boolean(row.in_my_area),
    building: (row.building as string | null) ?? null,
    offDay: row.off_day === true,
    mine: row.mine_status ? { price: Number(row.mine_price), message: text(row.mine_message), status: row.mine_status as BidStatus } : null,
    createdAt: text(row.created_at),
  };
}

// =====================================================================
// Demonstração: um "mercado" guardado no navegador, com diaristas de exemplo
// =====================================================================

const MARKET_KEY = "lustrei-demo-market-v1";
const DEMO_PRO = "demo";

interface DemoBid {
  id: string;
  proId: string;
  price: number;
  message: string;
  status: BidStatus;
  createdAt: string;
}

interface DemoRequest extends OpenRequestInput {
  id: string;
  token: string;
  end: string;
  status: RequestStatus;
  expiresAt: string;
  createdAt: string;
  winner: string | null;
  value: number | null;
  reviewed: boolean;
  bids: DemoBid[];
  /** Pedido de exemplo: a "cliente" escolhe sozinha um lance pouco depois da diarista da demonstração dar o dela. */
  simulated?: boolean;
}

const FAKE_PROS: Record<string, ProCard> = {
  joana: { name: "Joana", identityAt: "2026-12-01T12:00:00Z", fullName: "Joana Lima", slug: "joana", neighborhoods: ["Vila Nova", "Centro"], rating: 4.9, reviewCount: 38, jobsDone: 112, since: "2025-03-10", lastReview: "Muito cuidadosa com as plantas e os bichos." },
  rita: { name: "Rita", fullName: "Rita Alves", slug: "rita", neighborhoods: ["Jardim"], rating: 4.6, reviewCount: 12, jobsDone: 41, since: "2026-02-01", lastReview: "Rápida e caprichosa." },
  cida: { name: "Cida", fullName: "Aparecida Rocha", slug: "cida", neighborhoods: ["Jardim", "Bela Vista"], rating: null, reviewCount: 0, jobsDone: 0, since: "2026-12-01", lastReview: null },
};

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
const iso = (msFromNow: number) => new Date(Date.now() + msFromNow).toISOString();

function endFor(start: string, serviceId: string): string {
  const hours = serviceType(serviceId)?.hours ?? 6;
  const [h = 8, m = 0] = start.split(":").map(Number);
  return `${String(Math.min(h + hours, 23)).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Próximo dia livre da diarista da demonstração a partir de N dias, para os pedidos de exemplo aparecerem para ela. */
function freeDayFrom(days: number, taken: string[]): string {
  let key = addDays(todayKey(), days);
  for (let i = 0; i < 14 && (!demoFreeOn(key) || taken.includes(key)); i += 1) key = addDays(key, 1);
  taken.push(key);
  return key;
}

function seedMarket(): DemoRequest[] {
  const taken: string[] = [];
  const make = (name: string, phone: string, neighborhood: string, days: number, start: string, serviceId: string, house: HouseDetails, frequency: string, notes: string, bids: [string, number, string, number][]): DemoRequest => ({
    id: uid(),
    token: uid(),
    name,
    phone,
    email: "",
    city: "São Paulo",
    neighborhood,
    address: "",
    date: freeDayFrom(days, taken),
    start,
    end: endFor(start, serviceId),
    serviceId,
    size: houseSize(house),
    rooms: houseRooms(house),
    house,
    frequency,
    notes,
    status: "aberto",
    expiresAt: iso(20 * 3600 * 1000),
    createdAt: iso(-2 * 3600 * 1000),
    winner: null,
    value: null,
    reviewed: false,
    simulated: true,
    bids: bids.map(([proId, price, message, minutesAgo]) => ({ id: uid(), proId, price, message, status: "ativo", createdAt: iso(-minutesAgo * 60 * 1000) })),
  });
  return [
    make("Fernanda", "(11) 96666-1000", "Jardim", 2, "08:00", "pesada", { bedrooms: 3, livingRooms: 2, bathrooms: 2, extras: ["geladeira", "forno", "janelas", "varanda"] }, "Só uma vez", "Mudança: preciso de tudo limpo antes de chegarem os móveis.", [["joana", 260, "Levo meus produtos.", 40]]),
    make("Lucas", "(11) 96666-2000", "Vila Nova", 3, "09:00", "padrao", { bedrooms: 1, livingRooms: 1, bathrooms: 1, extras: ["louca"] }, "Toda semana", "Apartamento com um gato.", []),
    make("Beatriz", "(11) 96666-3000", "Bela Vista", 5, "13:00", "rapida", { bedrooms: 2, livingRooms: 1, bathrooms: 2, extras: ["fogao", "louca"] }, "A cada 15 dias", "", [["rita", 120, "", 90], ["cida", 110, "Moro perto.", 20]]),
  ];
}

function readMarket(): DemoRequest[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(MARKET_KEY) ?? "null") as DemoRequest[] | null;
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // Dados estranhos: recomeça.
  }
  const seed = seedMarket();
  writeMarket(seed);
  return seed;
}

function writeMarket(list: DemoRequest[]): void {
  window.localStorage.setItem(MARKET_KEY, JSON.stringify(list));
  window.dispatchEvent(new StorageEvent("storage", { key: MARKET_KEY }));
}

export function resetDemoMarket(): void {
  window.localStorage.removeItem(MARKET_KEY);
}

const visibleBids = (request: DemoRequest) => request.bids.filter((bid) => bid.createdAt <= new Date().toISOString());
const demoOpen = (request: DemoRequest) => request.status === "aberto" && request.expiresAt > new Date().toISOString() && request.date > todayKey();
const demoStatus = (request: DemoRequest): RequestView["status"] => (request.status === "aberto" && !demoOpen(request) ? "expirado" : request.status);

function demoProCard(proId: string): ProCard {
  if (proId !== DEMO_PRO) return FAKE_PROS[proId] ?? FAKE_PROS.cida!;
  const data = readDemo();
  const profile = data.profile!;
  const summary = ratingSummary(data.reviews);
  return {
    name: profile.name.split(" ")[0] ?? profile.name,
    fullName: profile.name,
    slug: profile.slug,
    neighborhoods: profile.neighborhoods,
    rating: summary.count ? Number(summary.average.replace(",", ".")) : null,
    reviewCount: summary.count,
    jobsDone: data.jobs.filter((job) => job.status === "paga").length,
    since: profile.createdAt,
    lastReview: data.reviews.find((review) => review.quote)?.quote ?? null,
  };
}

function demoWeekCount(phone: string, date: string): number {
  const digits = phone.replace(/\D/g, "").slice(-9);
  const week = weekKey(date);
  return readDemo().jobs.filter(
    (job) => job.status !== "cancelada" && job.status !== "falta" && weekKey(job.date) === week && job.clientPhone.replace(/\D/g, "").slice(-9) === digits && digits.length >= 9,
  ).length;
}

function demoFreeOn(date: string): boolean {
  const data = readDemo();
  const profile = data.profile!;
  const taken = data.jobs.filter((job) => job.date === date && job.status !== "cancelada" && job.status !== "falta").length;
  return profile.workDays.includes(weekdayOf(date)) && !data.blockedDays.includes(date) && taken < profile.maxPerDay;
}

function demoDoes(serviceId: string): boolean {
  const profile = readDemo().profile!;
  return normalizeServices(profile.services, profile.dailyRate).some((service) => service.id === serviceId && service.enabled);
}

/** Na demonstração, algumas clientes de exemplo já têm histórico com outras diaristas. */
const DEMO_CLIENT_REPS: Record<string, ClientRep> = {
  Fernanda: {
    rating: 4.8,
    reviewCount: 6,
    jobsDone: 7,
    since: iso(-200 * 24 * 3600 * 1000),
    quotes: [
      { rating: 5, tags: ["Pagou certinho", "Casa como descrita"], quote: "Muito educada, deixou tudo separado.", createdAt: iso(-12 * 24 * 3600 * 1000) },
      { rating: 5, tags: ["Pagou certinho", "Volto com gosto"], quote: "", createdAt: iso(-40 * 24 * 3600 * 1000) },
    ],
  },
  Beatriz: {
    rating: 3.9,
    reviewCount: 3,
    jobsDone: 3,
    since: iso(-90 * 24 * 3600 * 1000),
    quotes: [{ rating: 3, tags: ["Pagou certinho"], quote: "A casa era maior do que o pedido dizia.", createdAt: iso(-20 * 24 * 3600 * 1000) }],
  },
};

function demoClientRep(name: string): ClientRep {
  return DEMO_CLIENT_REPS[name.split(" ")[0] ?? ""] ?? { rating: null, reviewCount: 0, jobsDone: 0, since: null, quotes: [] };
}

function demoFeed(): FeedItem[] {
  const profile = readDemo().profile!;
  const twoWeeks = iso(-14 * 24 * 3600 * 1000);
  return readMarket()
    .filter((request) => {
      const mine = request.bids.find((bid) => bid.proId === DEMO_PRO);
      if (mine) return request.createdAt > twoWeeks;
      return demoOpen(request) && sameCity(request.city, profile.city) && demoDoes(request.serviceId) && demoFreeOn(request.date) && demoWeekCount(request.phone, request.date) < MAX_PER_CLIENT_WEEK;
    })
    .map((request) => {
      const type = serviceType(request.serviceId)!;
      const mine = request.bids.find((bid) => bid.proId === DEMO_PRO);
      return {
        id: request.id,
        clientName: request.name.split(" ")[0] ?? request.name,
        client: demoClientRep(request.name),
        sharedBy: null,
        date: request.date,
        start: request.start,
        end: request.end,
        city: request.city,
        neighborhood: request.neighborhood,
        size: request.size,
        rooms: request.rooms,
        frequency: request.frequency,
        notes: request.notes,
        house: request.house ?? null,
        serviceId: request.serviceId,
        service: type.name,
        minPrice: type.minPrice,
        hours: type.hours,
        expiresAt: request.expiresAt,
        status: demoStatus(request),
        bidCount: visibleBids(request).filter((bid) => bid.status === "ativo").length,
        inMyArea: profile.neighborhoods.some((item) => sameCity(item, request.neighborhood) || sameCity(item, "Cidade toda")),
        mine: mine ? { price: mine.price, message: mine.message, status: mine.status } : null,
        createdAt: request.createdAt,
      } satisfies FeedItem;
    })
    .sort((a, b) => Number(Boolean(a.mine)) - Number(Boolean(b.mine)) || a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

function demoAccept(request: DemoRequest, bid: DemoBid): void {
  // Duas abas abertas podem simular a mesma escolha: a faxina entra na agenda uma vez só.
  if (bid.proId === DEMO_PRO && !readDemo().jobs.some((job) => job.requestId === request.id)) {
    // A diarista da demonstração ganhou: entra na agenda e na lista de clientes dela.
    const data = readDemo();
    const digits = request.phone.replace(/\D/g, "").slice(-9);
    let client = data.clients.find((item) => item.phone.replace(/\D/g, "").slice(-9) === digits);
    if (!client) {
      client = { id: uid(), name: request.name, phone: request.phone, address: request.address, neighborhood: request.neighborhood, notes: request.notes, createdAt: new Date().toISOString() };
      data.clients = [...data.clients, client];
    }
    const type = serviceType(request.serviceId)!;
    data.jobs = [
      ...data.jobs,
      {
        id: uid(), clientId: client.id, requestId: request.id, clientName: request.name, clientPhone: request.phone, date: request.date, start: request.start, end: request.end,
        address: request.address, neighborhood: request.neighborhood, value: bid.price, status: "confirmada", size: request.size, rooms: request.rooms,
        frequency: request.frequency, arrivedAt: null, paidAt: null, colleague: null, service: type.name, notes: request.notes, house: request.house ?? null,
      },
    ];
    data.requests = [
      ...data.requests,
      {
        id: request.id, name: request.name, phone: request.phone, date: request.date, start: request.start, end: request.end, address: request.address, neighborhood: request.neighborhood,
        size: request.size, rooms: request.rooms, frequency: request.frequency, value: bid.price, notes: request.notes, service: type.name, status: "aceito", createdAt: request.createdAt,
      },
    ];
    writeDemo(data);
  }
  request.status = "aceito";
  request.winner = bid.proId;
  request.value = bid.price;
  request.bids = request.bids.map((item) => (item.status === "ativo" ? { ...item, status: item.id === bid.id ? "aceito" : "perdeu" } : item));
}

/** Clientes de exemplo: 20 s depois do lance da diarista da demonstração, escolhem o menor preço. */
function simulateClients(market: DemoRequest[]): boolean {
  const cutoff = new Date(Date.now() - 20_000).toISOString();
  let changed = false;
  for (const request of market) {
    if (!request.simulated || !demoOpen(request)) continue;
    const mine = request.bids.find((bid) => bid.proId === DEMO_PRO && bid.status === "ativo");
    if (!mine || mine.createdAt > cutoff) continue;
    const best = visibleBids(request)
      .filter((bid) => bid.status === "ativo")
      .sort((a, b) => a.price - b.price || Number(b.proId === DEMO_PRO) - Number(a.proId === DEMO_PRO))[0];
    if (!best) continue;
    demoAccept(request, best);
    changed = true;
  }
  return changed;
}

// =====================================================================
// Diarista
// =====================================================================

export async function fetchFeed(demo: boolean): Promise<FeedItem[]> {
  if (demo) {
    const market = readMarket();
    if (simulateClients(market)) writeMarket(market);
    return demoFeed();
  }
  const { data, error } = await supabase!.rpc("pro_feed");
  if (error) throw new Error(error.message);
  return ((data as Row[] | null) ?? []).map(feedFromRow);
}

export async function placeBid(demo: boolean, requestId: string, price: number, message: string): Promise<Result> {
  if (demo) {
    const market = readMarket();
    const request = market.find((item) => item.id === requestId);
    const type = serviceType(request?.serviceId);
    if (!request || !type || !demoOpen(request)) return { ok: false, error: ERRORS.pedido_fechado! };
    if (price < type.minPrice) return { ok: false, error: ERRORS.abaixo_do_piso! };
    const existing = request.bids.find((bid) => bid.proId === DEMO_PRO);
    if (!existing && !demoFreeOn(request.date)) return { ok: false, error: ERRORS.dia_ocupado! };
    if (!existing && demoWeekCount(request.phone, request.date) >= MAX_PER_CLIENT_WEEK) return { ok: false, error: ERRORS.limite_semana! };
    const bid: DemoBid = { id: existing?.id ?? uid(), proId: DEMO_PRO, price: Math.round(price * 100) / 100, message: message.trim().slice(0, 200), status: "ativo", createdAt: new Date().toISOString() };
    request.bids = [...request.bids.filter((item) => item.proId !== DEMO_PRO), bid];
    writeMarket(market);
    return { ok: true };
  }
  const { error } = await supabase!.rpc("place_bid", { p_request: requestId, p_price: price, p_message: message });
  if (error) return { ok: false, error: errorMessage(error.message) };
  pushNotify("resposta", { requestId });
  return { ok: true };
}

/** A diarista não pode atender o pedido direto: a cliente é avisada. */
export async function declineDirect(requestId: string): Promise<Result> {
  if (isDemoMarket()) return { ok: true };
  const { error } = await supabase!.rpc("decline_direct", { p_request: requestId });
  if (error) return { ok: false, error: errorMessage(error.message) };
  pushNotify("direto_recusado", { requestId });
  return { ok: true };
}

export async function withdrawBid(demo: boolean, requestId: string): Promise<Result> {
  if (demo) {
    const market = readMarket();
    const bid = market.find((item) => item.id === requestId)?.bids.find((item) => item.proId === DEMO_PRO && item.status === "ativo");
    if (bid) bid.status = "retirado";
    writeMarket(market);
    return { ok: true };
  }
  const { error } = await supabase!.rpc("withdraw_bid", { p_request: requestId });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

// =====================================================================
// Cliente
// =====================================================================

function openRequestParams(input: OpenRequestInput): Record<string, unknown> {
  return {
    p_name: input.name,
    p_phone: input.phone,
    p_city: input.city,
    p_neighborhood: input.neighborhood,
    p_address: input.address,
    p_date: input.date,
    p_start: input.start,
    p_service: input.serviceId,
    p_size: input.size,
    p_rooms: input.rooms,
    p_frequency: input.frequency,
    p_notes: input.notes,
    p_details: input.house ? houseToRow(input.house) : {},
  };
}

export async function createOpenRequest(input: OpenRequestInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (isDemoMarket()) {
    const type = serviceType(input.serviceId)!;
    const id = uid();
    const token = uid();
    const createdAt = new Date().toISOString();
    // Na demonstração, diaristas de exemplo dão lance aos poucos, como seria de verdade.
    const fake = (proId: string, extra: number, seconds: number, message: string): DemoBid => ({ id: uid(), proId, price: type.minPrice + extra, message, status: "ativo", createdAt: iso(seconds * 1000) });
    const request: DemoRequest = {
      ...input,
      id,
      token,
      end: endFor(input.start, input.serviceId),
      status: "aberto",
      expiresAt: iso(24 * 3600 * 1000),
      createdAt,
      winner: null,
      value: null,
      reviewed: false,
      bids: [fake("joana", 40, 6, "Levo meus produtos e panos."), fake("cida", 10, 14, "Moro perto, chego no horário."), fake("rita", 25, 30, "")],
    };
    writeMarket([request, ...readMarket()]);
    rememberRequest(input, { id, token, createdAt });
    return { ok: true, id };
  }
  const { data, error } = await supabase!.rpc(input.directSlug ? "create_direct_request" : "create_open_request", {
    ...(input.directSlug ? { p_slug: input.directSlug } : {}),
    ...openRequestParams(input),
    ...(!input.directSlug && input.autoMax ? { p_auto: input.autoMax } : {}),
  });
  if (error || !data) return { ok: false, error: errorMessage(error?.message, "Não conseguimos enviar. Confira a internet e tente de novo.") };
  const row = data as { id: string; token: string };
  rememberRequest(input, { id: row.id, token: row.token, createdAt: new Date().toISOString() });
  void tagRequest(row.id, row.token);
  // Convite de uma amiga: reserva o desconto antes de alguém ser escolhida.
  await claimFriendCode(row.id, row.token).catch(() => undefined);
  // Se não salvar, a tela do pedido oferece de novo ("A faxina é na casa de outra pessoa?").
  if (input.receiver) await sendReceiver(row.id, row.token, input.receiver);
  // Antes do aviso às diaristas: o pedido do prédio vai primeiro para o grupo do prédio.
  else await tagResidentRequest(row.id, row.token, input.neighborhood).catch(() => undefined);
  pushNotify("novo_pedido", { id: row.id, token: row.token });
  void watchRequestIfSubscribed(row.id, row.token);
  void carryHome(row.id, row.token).catch(() => undefined);
  void acceptTermsForRequest(row.id, row.token).catch(() => undefined);
  // O pedido já valeu. Se o e-mail não for salvo, a tela de espera pede de novo.
  await setRequestContact(row.id, input.phone, input.email).catch(() => undefined);
  return { ok: true, id: row.id };
}

async function sendReceiver(id: string, token: string, receiver: Receiver | null): Promise<string | null> {
  const params = { p_id: id, p_token: token, p_name: receiver?.name.trim() ?? "", p_phone: receiver?.phone.trim() ?? "" };
  let error = (await supabase!.rpc("request_set_receiver", params)).error;
  // Internet que oscilou: mais uma vez antes de desistir.
  if (error && !error.code) error = (await supabase!.rpc("request_set_receiver", params)).error;
  return error ? error.message : null;
}

/** Quem recebe a diarista na casa. Sem ninguém: a própria pessoa que pediu. */
export async function setRequestReceiver(id: string, receiver: Receiver | null): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  if (isDemoMarket()) {
    writeMarket(readMarket().map((item) => (item.id === id && item.token === token ? { ...item, receiver } : item)));
    return { ok: true };
  }
  const problem = await sendReceiver(id, token, receiver);
  return problem === null ? { ok: true } : { ok: false, error: errorMessage(problem) };
}

/** A diarista terminou: quem pediu de longe fica sabendo. Devolve se avisou agora. */
export async function jobDone(jobId: string): Promise<boolean> {
  if (isDemoMarket()) return false;
  const { data, error } = await supabase!.rpc("job_done", { p_job: jobId });
  return !error && data === true;
}

/** A equipe pede no lugar da cliente (WhatsApp, telefone). Nada fica guardado neste aparelho; volta o link dela. */
export async function createRequestForClient(input: OpenRequestInput, clientId?: string): Promise<{ ok: true; link: string } | { ok: false; error: string }> {
  const { data: made, error } = await supabase!.rpc("admin_open_request", { ...openRequestParams(input), ...(clientId ? { p_client: clientId } : {}) });
  const data = made as { id: string; token: string } | null;
  if (error || !data) return { ok: false, error: errorMessage(error?.message, "Não conseguimos enviar. Confira a internet e tente de novo.") };
  if (input.receiver) await anonRpc("request_set_receiver", { p_id: data.id, p_token: data.token, p_name: input.receiver.name, p_phone: input.receiver.phone });
  if (input.email) await anonRpc("set_request_contact", { p_id: data.id, p_token: data.token, p_phone: input.phone, p_email: input.email });
  pushNotify("novo_pedido", { id: data.id, token: data.token });
  return { ok: true, link: `${publicOrigin()}/pedido/${data.id}?t=${data.token}` };
}

export interface RequestContact {
  phone: string;
  email: string;
}

/** Para onde vão os avisos deste pedido. */
export async function getRequestContact(id: string): Promise<RequestContact | null> {
  const token = tokenFor(id);
  if (!token) return null;
  if (isDemoMarket()) {
    const request = readMarket().find((item) => item.id === id && item.token === token);
    return request ? { phone: request.phone, email: request.email ?? "" } : null;
  }
  const { data, error } = await supabase!.rpc("request_contact", { p_id: id, p_token: token });
  if (error || !data) return null;
  const row = data as Partial<RequestContact>;
  return { phone: row.phone ?? "", email: row.email ?? "" };
}

/** Corrige o WhatsApp e o e-mail do pedido. A diarista escolhida passa a ver o número novo. */
export async function setRequestContact(id: string, phone: string, email: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  const clean = email.trim().toLowerCase();
  if (isDemoMarket()) {
    writeMarket(readMarket().map((item) => (item.id === id && item.token === token ? { ...item, phone, email: clean } : item)));
  } else {
    const { error } = await supabase!.rpc("set_request_contact", { p_id: id, p_token: token, p_phone: phone, p_email: clean });
    if (error) return { ok: false, error: errorMessage(error.message) };
  }
  mergeSavedRequests([], { phone, email: clean });
  return { ok: true };
}

/** "Seu WhatsApp está certo?": confirma o número (corrigido ou não). A diarista é avisada ou o pedido volta. */
export async function confirmRequestContact(id: string, phone: string, email: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  const clean = email.trim().toLowerCase();
  if (isDemoMarket()) return { ok: true };
  const { error } = await supabase!.rpc("confirm_request_contact", { p_id: id, p_token: token, p_phone: phone, p_email: clean });
  if (error) return { ok: false, error: errorMessage(error.message) };
  mergeSavedRequests([], { phone, email: clean });
  return { ok: true };
}

/** Diarista: não consegue falar com a cliente. O Lustrei pede para ela conferir o número. */
export async function reportNoContact(jobId: string): Promise<Result> {
  if (isDemoMarket()) return { ok: true };
  const { error } = await supabase!.rpc("report_no_contact", { p_job: jobId });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** Pedido expresso: as respostas que não mudam o preço, depois da escolha. A diarista escolhida passa a ver. */
export async function addRequestDetails(id: string, lines: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  const text = lines.trim();
  if (!text) return { ok: true };
  if (isDemoMarket()) {
    writeMarket(readMarket().map((item) => (item.id === id && item.token === token ? { ...item, notes: `${item.notes}\n${text}`.trim().slice(0, 500) } : item)));
    return { ok: true };
  }
  const { error } = await supabase!.rpc("request_add_details", { p_id: id, p_token: token, p_lines: text });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** Rua e número da faxina. Se ela já está marcada, a diarista escolhida passa a ver e é avisada. */
export async function setRequestAddress(id: string, value: string, someoneElse = false): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  const address = cleanAddress(value);
  if (isDemoMarket()) {
    writeMarket(readMarket().map((item) => (item.id === id && item.token === token ? { ...item, address } : item)));
  } else {
    const { error } = await supabase!.rpc("set_request_address", { p_id: id, p_token: token, p_address: address });
    if (error) return { ok: false, error: errorMessage(error.message) };
  }
  if (!someoneElse) mergeSavedRequests([], { address });
  return { ok: true };
}

function autoFromRow(row: Row | null | undefined): AutoChoice | null {
  if (!row) return null;
  return { state: text(row.state) as AutoChoice["state"], max: Number(row.max), bidId: text(row.bid), confirmAt: text(row.confirm_at) || null, pickAt: text(row.pick_at) || null };
}

/** "O Lustrei escolhe por mim": liga ou muda o valor. Nulo: a cliente volta a escolher. */
export async function setRequestAuto(id: string, max: number | null): Promise<Result> {
  const token = tokenFor(id);
  if (!token || isDemoMarket()) return { ok: false, error: ERRORS.nao_encontrado! };
  const { error } = await supabase!.rpc("request_auto_set", { p_id: id, p_token: token, p_max: max });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

export async function getRequest(id: string): Promise<RequestView | null> {
  const token = tokenFor(id);
  if (!token) return null;
  if (isDemoMarket()) {
    const request = readMarket().find((item) => item.id === id && item.token === token);
    if (!request) return null;
    const type = serviceType(request.serviceId)!;
    const status = demoStatus(request);
    const data = readDemo();
    const winnerIsMe = request.winner === DEMO_PRO;
    const job = winnerIsMe ? data.jobs.find((item) => item.requestId === id) : undefined;
    const profile = data.profile!;
    const winner = request.winner ? demoProCard(request.winner) : null;
    return {
      id,
      status,
      date: job?.date ?? request.date,
      start: job?.start ?? request.start,
      end: job?.end ?? request.end,
      value: job?.value ?? request.value,
      serviceId: request.serviceId,
      service: type.name,
      minPrice: type.minPrice,
      size: request.size,
      rooms: request.rooms,
      frequency: request.frequency,
      city: request.city,
      address: request.address,
      neighborhood: request.neighborhood,
      notes: request.notes,
      house: request.house ?? null,
      name: request.name,
      phone: request.phone,
      receiver: request.receiver?.name ?? "",
      receiverPhone: request.receiver?.phone ?? "",
      expiresAt: request.expiresAt,
      bids:
        status === "aberto"
          ? visibleBids(request)
              .filter((bid) => bid.status === "ativo")
              .sort((a, b) => a.price - b.price)
              .map((bid) => ({ id: bid.id, price: bid.price, message: bid.message, createdAt: bid.createdAt, pro: demoProCard(bid.proId) }))
          : [],
      pro: winner,
      proName: winner?.fullName ?? "",
      proPhone: winnerIsMe ? profile.phone : request.winner ? "(11) 90000-0009" : "",
      pixKey: winnerIsMe ? profile.pixKey : request.winner ? `${request.winner}.exemplo@lustrei.test` : "",
      pixKeyType: winnerIsMe ? profile.pixKeyType : "email",
      pixCity: winnerIsMe ? profile.pixCity : "São Paulo",
      jobStatus: winnerIsMe ? (job?.status ?? null) : request.winner ? "confirmada" : null,
      colleague: job?.colleague ?? null,
      passedBy: null,
      reviewed: winnerIsMe ? data.reviews.some((review) => review.id === `rv-${id}`) : request.reviewed,
    };
  }
  const { data, error } = await supabase!.rpc("request_status", { p_id: id, p_token: token });
  if (error || !data) return null;
  const row = data as Row;
  return {
    id,
    status: text(row.status) as RequestView["status"],
    date: text(row.date),
    start: time(row.start_time),
    end: time(row.end_time),
    value: row.value === null || row.value === undefined ? null : Number(row.value),
    serviceId: text(row.service_id),
    service: text(row.service),
    minPrice: Number(row.min_price ?? 0),
    size: text(row.size),
    rooms: Number(row.rooms ?? 0),
    frequency: text(row.frequency),
    city: text(row.city),
    address: text(row.address),
    neighborhood: text(row.neighborhood),
    notes: text(row.notes),
    house: houseFromRow(row.details),
    name: text(row.name),
    phone: text(row.phone),
    receiver: text(row.receiver),
    receiverPhone: text(row.receiver_phone),
    expiresAt: text(row.expires_at),
    bids: ((row.bids as Row[] | null) ?? []).map((bid) => ({
      id: text(bid.id),
      price: Number(bid.price),
      message: text(bid.message),
      createdAt: text(bid.created_at),
      pro: proFromRow(bid.pro as Row)!,
      app: appPriceFromRow(bid.app),
    })),
    pro: proFromRow(row.pro as Row | null),
    proName: text(row.pro_name),
    proPhone: text(row.pro_phone),
    pixKey: text(row.pix_key),
    pixKeyType: (text(row.pix_key_type, "celular") as PixKeyType),
    pixCity: text(row.pix_city),
    jobStatus: (row.job_status as JobStatus | null) ?? null,
    colleague: (row.colleague as string | null) ?? null,
    passedBy: (row.passed_by as string | null) ?? null,
    reviewed: Boolean(row.reviewed),
    clientConfirmed: Boolean(row.client_confirmed),
    proConfirmed: Boolean(row.pro_confirmed),
    clientReport: (row.client_report as "feita" | "nao_veio" | null) ?? null,
    directPro: proFromRow(row.direct_pro as Row | null),
    directDeclined: Boolean(row.direct_declined),
    leftPro: text(row.left_pro),
    contactState: (row.contact_state as RequestView["contactState"]) ?? null,
    contactDeadline: text(row.contact_deadline),
    pickDay: row.pick_day === true,
    arrivedAt: (row.arrived_at as string | null) ?? null,
    waitingAt: (row.waiting_at as string | null) ?? null,
    etaAt: (row.eta_at as string | null) ?? null,
    todayAt: text(row.today_at).slice(0, 5),
    sameDay: row.same_day === true,
    fee: (row.fee as RequestFee | null | undefined) ?? null,
    payment: paymentFromRow(row.payment as Row | null | undefined),
    auto: autoFromRow(row.auto as Row | null | undefined),
    business: row.business === true,
    waivedFee: Number(row.waived_fee ?? 0),
    place: text(row.place),
  };
}

export async function acceptBid(id: string, bidId: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  if (isDemoMarket()) {
    const market = readMarket();
    const request = market.find((item) => item.id === id && item.token === token);
    const bid = request?.bids.find((item) => item.id === bidId && item.status === "ativo");
    if (!request || !bid || !demoOpen(request)) return { ok: false, error: ERRORS.pedido_fechado! };
    demoAccept(request, bid);
    writeMarket(market);
    return { ok: true };
  }
  const { error } = await supabase!.rpc("accept_bid", { p_id: id, p_token: token, p_bid: bidId });
  if (error) return { ok: false, error: errorMessage(error.message) };
  pushNotify("escolhida", { id, token });
  // Pedido feito pela equipe: o aceite dos termos é da cliente, na hora de escolher (repetir não muda nada).
  void acceptTermsForRequest(id, token).catch(() => undefined);
  return { ok: true };
}

/** Abre o pagamento da taxa. Depois de pago, o servidor fecha com a diarista escolhida. */
export async function payRequestFee(id: string, bidId: string): Promise<{ ok: true; url: string | null } | { ok: false; error: string }> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  void acceptTermsForRequest(id, token).catch(() => undefined);
  const result = await callApi<{ url?: string }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "taxa", id, token, bid: bidId }) });
  return result.ok ? { ok: true, url: result.data.url ?? null } : result;
}

/** Faxina paga pelo app: abre o pagamento da faxina inteira (Pix ou cartão). off: a cobrança pelo app está desligada no banco. */
export async function payFaxina(id: string, bidId: string, method: "pix" | "card"): Promise<{ ok: true; url: string | null; off: boolean } | { ok: false; error: string }> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  void acceptTermsForRequest(id, token).catch(() => undefined);
  const result = await callApi<{ url?: string; off?: boolean }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "faxina_pagar", id, token, bid: bidId, method }) });
  return result.ok ? { ok: true, url: result.data.url ?? null, off: result.data.off === true } : result;
}

/** O preço no app que o banco calculou. */
export function appPriceFromRow(value: unknown): AppPrice | null {
  const row = value as Row | null | undefined;
  return row && Number(row.pix) > 0 ? { pix: Number(row.pix), card: Number(row.card), demand: Number(row.demand ?? 0) } : null;
}

function paymentFromRow(row: Row | null | undefined): AppPayment | null {
  if (!row) return null;
  return { status: text(row.status) as AppPayment["status"], price: Number(row.price), refund: Number(row.refund), penalty: Number(row.penalty), method: row.method === "card" ? "card" : "pix", paidAt: text(row.paid_at), held: row.held === true };
}

/** "Ela me cobrou por fora": segura o pagamento da diarista até a equipe conferir. */
export async function chargedOutside(id: string, note: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  const { error } = await anonRpc<boolean>("client_charged_outside", { p_id: id, p_token: token, p_note: note });
  return error ? { ok: false, error: errorMessage(error) } : { ok: true };
}

/** Desiste de uma faxina paga pelo app: o servidor calcula o que volta. */
export async function cancelPaid(id: string): Promise<{ ok: true; charge: number; refund: number } | { ok: false; error: string }> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  const result = await callApi<{ paid: boolean; charge?: number; refund?: number }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "faxina_desistir", id, token }) });
  if (!result.ok) return result;
  return result.data.paid ? { ok: true, charge: Number(result.data.charge ?? 0), refund: Number(result.data.refund ?? 0) } : { ok: false, error: ERRORS.pedido_fechado! };
}

/** Voltou do pagamento da faxina: confere sem esperar o aviso do Stripe. */
export async function checkFaxinaPayment(id: string): Promise<string | null> {
  const token = tokenFor(id);
  if (!token) return null;
  const result = await callApi<{ status: string | null }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "faxina_conferir", id, token }) });
  return result.ok ? result.data.status : "pendente";
}

/** Voltou do pagamento: confere sem esperar o aviso do Stripe. */
export async function checkRequestFee(id: string): Promise<string | null> {
  const token = tokenFor(id);
  if (!token) return null;
  const result = await callApi<{ status: string | null }>("/api/assinatura", { method: "POST", body: JSON.stringify({ action: "taxa_conferir", id, token }) });
  return result.ok ? result.data.status : "pendente";
}

export async function cancelRequest(id: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  if (isDemoMarket()) {
    const market = readMarket();
    const request = market.find((item) => item.id === id && item.token === token && item.status === "aberto");
    if (request) {
      request.status = "cancelado";
      request.bids = request.bids.map((bid) => (bid.status === "ativo" ? { ...bid, status: "perdeu" } : bid));
      writeMarket(market);
    }
    return { ok: true };
  }
  const { error } = await supabase!.rpc("cancel_request", { p_id: id, p_token: token });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** Pedido direto: a cliente abre para todas as diaristas da região. */
export async function openToAll(id: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  if (isDemoMarket()) return { ok: true };
  const { error } = await supabase!.rpc("open_request_to_all", { p_id: id, p_token: token });
  if (error) return { ok: false, error: errorMessage(error.message) };
  pushNotify("aberto_todas", { id, token });
  return { ok: true };
}

/** A diarista desistiu e a cliente escolheu outro dia: o mesmo pedido reabre. O banco chama as diaristas. */
export async function chooseNewDay(id: string, date: string, start: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  if (isDemoMarket()) return { ok: false, error: "Na demonstração, faça um pedido novo." };
  const { error } = await supabase!.rpc("choose_new_day", { p_id: id, p_token: token, p_date: date, p_start: start });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** A cliente conta se a diarista chegou. */
export async function clientArrival(id: string, here: boolean): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  const { error } = await supabase!.rpc("client_arrival", { p_id: id, p_token: token, p_here: here });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** A diarista não foi: chama outra para hoje mesmo. */
export async function callToday(id: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  const { error } = await supabase!.rpc("call_today", { p_id: id, p_token: token });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** Diarista: está a caminho e chega em tantos minutos. */
export async function proOnMyWay(jobId: string, minutes: number): Promise<Result> {
  const { error } = await supabase!.rpc("pro_on_my_way", { p_job: jobId, p_minutes: minutes });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** A cliente confirma que vai estar em casa no dia. */
export async function confirmAtHome(id: string): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  if (isDemoMarket()) return { ok: true };
  const { error } = await supabase!.rpc("client_confirm_job", { p_id: id, p_token: token });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

/** Depois do dia, a cliente diz se a faxina aconteceu. */
export async function reportJob(id: string, report: "feita" | "nao_veio"): Promise<Result> {
  const token = tokenFor(id);
  if (!token) return { ok: false, error: ERRORS.nao_encontrado! };
  if (isDemoMarket()) return { ok: true };
  const { error } = await supabase!.rpc("client_report_job", { p_id: id, p_token: token, p_report: report });
  return error ? { ok: false, error: errorMessage(error.message) } : { ok: true };
}

export async function submitReview(id: string, rating: number, tags: string[], quote: string): Promise<boolean> {
  const token = tokenFor(id);
  if (!token) return false;
  if (isDemoMarket()) {
    const market = readMarket();
    const request = market.find((item) => item.id === id && item.token === token);
    if (!request) return false;
    if (request.winner === DEMO_PRO) {
      const data = readDemo();
      const review: Review = { id: `rv-${id}`, name: request.name, rating, tags, quote, createdAt: new Date().toISOString() };
      writeDemo({ ...data, reviews: [review, ...data.reviews.filter((item) => item.id !== review.id)] });
    }
    request.reviewed = true;
    writeMarket(market);
    return true;
  }
  const { error } = await supabase!.rpc("submit_review", { p_id: id, p_token: token, p_rating: rating, p_tags: tags, p_quote: quote });
  return !error;
}

// ---------- Página pública da diarista (reputação) ----------

export async function getPublicProfile(slug: string): Promise<PublicProfile | null> {
  if (isDemoMarket()) {
    const data = readDemo();
    if (data.profile && data.profile.slug === slug) {
      return {
        ...demoProCard(DEMO_PRO),
        city: data.profile.city,
        services: normalizeServices(data.profile.services, data.profile.dailyRate).filter((service) => service.enabled),
        active: true,
        reviews: data.reviews.filter((review) => review.quote).slice(0, 5),
      };
    }
    const fake = Object.values(FAKE_PROS).find((pro) => pro.slug === slug);
    if (!fake) return null;
    return {
      ...fake,
      city: "São Paulo",
      services: normalizeServices(null).filter((service) => service.enabled),
      active: true,
      reviews: fake.lastReview ? [{ id: "f1", name: "Cliente", rating: 5, quote: fake.lastReview, tags: [], createdAt: fake.since }] : [],
    };
  }
  const { data, error } = await supabase!.rpc("public_profile", { p_slug: slug });
  if (error || !data) return null;
  const row = data as Row;
  return {
    ...proFromRow(row)!,
    city: text(row.city),
    services: normalizeServices(row.services).filter((service) => service.enabled && service.id !== TURN_ID),
    active: Boolean(row.active),
    reviews: Array.isArray(row.reviews) ? (row.reviews as Row[]).map(reviewFromRow) : [],
    referenceList: publicReferences(row.reference_list),
  };
}
