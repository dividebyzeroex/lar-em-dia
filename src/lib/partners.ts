// Empresas parceiras: indicam diaristas e ganham uma parte da primeira mensalidade de cada uma.
import { proFromRow } from "./market";
import type { ProCard } from "./model";
import { supabase } from "./supabase";

const KEY = "lustrei-parceiro";
const REFERRAL_KEY = "lustrei-indicacao";

export const PARTNER_KINDS: { value: string; label: string }[] = [
  { value: "condominio", label: "Condomínio" },
  { value: "administradora", label: "Administradora de condomínios" },
  { value: "imobiliaria", label: "Imobiliária" },
  { value: "construtora", label: "Construtora" },
  { value: "curso", label: "Curso ou escola" },
  { value: "associacao", label: "Associação, igreja ou ONG" },
  { value: "loja", label: "Loja" },
  { value: "outro", label: "Outro" },
];

export const kindLabel = (kind: string): string => PARTNER_KINDS.find((item) => item.value === kind)?.label ?? kind;

export type PartnerStage = "cadastrou" | "em_teste" | "pagou" | "aguardando" | "liberada" | "paga" | "cancelada";

export const STAGE_LABEL: Record<PartnerStage, string> = {
  cadastrou: "Começou o cadastro",
  em_teste: "Nos dias grátis",
  pagou: "Pagou a 1ª mensalidade",
  aguardando: "Pagou · liberação em 30 dias",
  liberada: "Valor liberado",
  paga: "Valor pago",
  cancelada: "Não gerou valor",
};

export interface PartnerPro {
  name: string;
  since: string | null;
  stage: PartnerStage;
  amount: number | null;
  release_at: string | null;
}

export interface PartnerMe {
  id: string;
  code: string;
  kind: string;
  company_name: string;
  contact_name: string;
  cnpj: string;
  phone: string;
  email: string;
  city: string;
  pix_key: string;
  status: "pendente" | "aprovado" | "recusado" | "pausado";
  residents_enabled: boolean;
  neighborhood: string;
  street: string;
  residents: { requests: number; booked: number; pros: number; slots: number; group: string[] };
  rate: number;
  rate_after10: number;
  plan_price: number;
  created_at: string;
  pros: PartnerPro[];
  totals: { aguardando: number; liberado: number; pago: number; pagantes: number };
  payouts: { amount: number; paid_at: string }[];
}

export function partnerLink(code: string): string {
  const origin = typeof window === "undefined" ? "https://lustrei.com.br" : window.location.origin;
  return `${origin}/p/${code}`;
}

/** Guarda o código do parceiro até a conta ser criada. Vale o último link: tira a indicação de colega. */
export function rememberPartner(code: string): void {
  const clean = code.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{2,38}[a-z0-9]$/.test(clean)) return;
  window.localStorage.setItem(KEY, clean);
  window.localStorage.removeItem(REFERRAL_KEY);
}

export function forgetPartner(): void {
  window.localStorage.removeItem(KEY);
}

/** Depois do cadastro da diarista: liga a conta ao parceiro. Devolve o nome da empresa. */
export async function claimPendingPartner(): Promise<string | null> {
  const code = window.localStorage.getItem(KEY);
  if (!code || !supabase) return null;
  window.localStorage.removeItem(KEY);
  const { data, error } = await supabase.rpc("claim_partner", { p_code: code });
  if (error) {
    console.warn("[parceiro]", error.message);
    return null;
  }
  const result = data as { ok?: boolean; partner?: string } | null;
  return result?.ok && result.partner ? result.partner : null;
}

export async function partnerPublic(code: string): Promise<{ name: string; kind: string; city: string } | null> {
  if (!supabase) return null;
  const { data } = await supabase.rpc("partner_public", { p_code: code });
  return (data as { name: string; kind: string; city: string } | null) ?? null;
}

export async function partnerMe(): Promise<PartnerMe | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("partner_me");
  if (error) throw new Error(error.message);
  return (data as PartnerMe | null) ?? null;
}

const ERRORS: Record<string, string> = {
  parceiro_sem_login: "Entre com seu e-mail e PIN antes.",
  parceiro_ja_existe: "Esta conta já tem uma empresa cadastrada.",
  cidade_fechada: "Por enquanto, o Lustrei atende só a cidade de São Paulo.",
  parceiro_nome_invalido: "Escreva o nome da empresa ou do condomínio.",
  parceiro_contato_invalido: "Escreva o nome do responsável.",
  parceiro_cnpj_invalido: "O CNPJ tem 14 números. Confira.",
  parceiro_telefone_invalido: "Confira o telefone com DDD.",
  parceiro_pix_invalido: "Confira a chave Pix.",
};

export async function registerPartner(input: {
  kind: string;
  company: string;
  cnpj: string;
  contact: string;
  phone: string;
  city: string;
  pixKey: string;
}): Promise<string | null> {
  if (!supabase) return "Sem conexão com o banco.";
  const { error } = await supabase.rpc("partner_register", {
    p_kind: input.kind,
    p_company: input.company,
    p_cnpj: input.cnpj,
    p_contact: input.contact,
    p_phone: input.phone,
    p_city: input.city,
    p_pix_key: input.pixKey,
  });
  if (!error) return null;
  const key = Object.keys(ERRORS).find((code) => error.message.includes(code));
  return key ? ERRORS[key]! : "Não conseguimos enviar agora. Tente de novo.";
}

export function pendingPartner(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(KEY);
}

// ---------- Página dos moradores (Fase 2) ----------

export interface ResidentsPage {
  code: string;
  name: string;
  kind: string;
  city: string;
  neighborhood: string;
  street: string;
  slots: number;
  /** Diaristas do grupo do prédio, com os próximos dias livres (AAAA-MM-DD). */
  group: (ProCard & { fromPartner: boolean; freeDays: string[] })[];
  pros: (ProCard & { fromPartner: boolean })[];
}

export function residentsLink(code: string): string {
  const origin = typeof window === "undefined" ? "https://lustrei.com.br" : window.location.origin;
  return `${origin}/c/${code}`;
}

export async function residentsPage(code: string): Promise<ResidentsPage | null> {
  if (!supabase) return null;
  const { data } = await supabase.rpc("partner_residents", { p_code: code });
  const row = data as (Omit<ResidentsPage, "pros" | "group"> & { pros: Record<string, unknown>[]; group?: Record<string, unknown>[] }) | null;
  if (!row) return null;
  return {
    ...row,
    group: (row.group ?? []).map((item) => ({
      ...proFromRow(item)!,
      fromPartner: item.from_partner === true,
      freeDays: Array.isArray(item.free_days) ? (item.free_days as string[]) : [],
    })),
    pros: (row.pros ?? []).map((item) => ({ ...proFromRow(item)!, fromPartner: item.from_partner === true })),
  };
}

const RESIDENT_KEY = "lustrei-morador";
const RESIDENT_DAYS = 60;

export interface ResidentMemory {
  code: string;
  name: string;
  city: string;
  neighborhood: string;
  street: string;
  at: number;
}

/** Morador que abriu a página do condomínio: o pedido sai com o endereço preenchido e marcado. */
export function rememberResident(page: ResidentsPage): void {
  const value: ResidentMemory = { code: page.code, name: page.name, city: page.city, neighborhood: page.neighborhood, street: page.street, at: Date.now() };
  window.localStorage.setItem(RESIDENT_KEY, JSON.stringify(value));
}

export function residentMemory(): ResidentMemory | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(RESIDENT_KEY) ?? "null") as ResidentMemory | null;
    if (!saved?.code) return null;
    if (Date.now() - saved.at > RESIDENT_DAYS * 24 * 3600 * 1000) {
      window.localStorage.removeItem(RESIDENT_KEY);
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

export function forgetResident(): void {
  window.localStorage.removeItem(RESIDENT_KEY);
}

/** Depois que o pedido saiu: marca que veio da página dos moradores. */
export async function tagResidentRequest(id: string, token: string, neighborhood: string): Promise<void> {
  const resident = residentMemory();
  if (!resident || !supabase) return;
  // Só conta se o pedido é mesmo para o bairro do condomínio.
  if (neighborhood.trim().toLowerCase() !== resident.neighborhood.trim().toLowerCase()) return;
  const { error } = await supabase.rpc("set_request_partner", { p_id: id, p_token: token, p_code: resident.code });
  if (error) console.warn("[moradores]", error.message);
}

export async function saveResidents(input: { enabled: boolean; city: string; neighborhood: string; street: string }): Promise<string | null> {
  if (!supabase) return "Sem conexão com o banco.";
  const { error } = await supabase.rpc("partner_set_residents", {
    p_enabled: input.enabled,
    p_city: input.city,
    p_neighborhood: input.neighborhood,
    p_street: input.street,
  });
  if (!error) return null;
  if (error.message.includes("parceiro_bairro_obrigatorio")) return "Escolha a cidade e toque no bairro na lista.";
  return "Não conseguimos salvar agora. Tente de novo.";
}

// ---------- Grupo de diaristas do prédio (Fase 3a) ----------

export interface Building {
  id: string;
  name: string;
  kind: string;
  city: string;
  neighborhood: string;
  street: string;
  code: string;
  slots: number;
  taken: number;
  member: boolean;
  requests: number;
}

export interface BuildingList {
  mine: number;
  max: number;
  active: boolean;
  items: Building[];
}

export async function proBuildings(): Promise<BuildingList | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("pro_buildings");
  if (error) return null;
  return data as BuildingList;
}

const BUILDING_ERRORS: Record<string, string> = {
  cidade_fechada: "Por enquanto, o Lustrei atende só a cidade de São Paulo.",
  predio_plano_inativo: "Seu plano precisa estar em dia para entrar em um prédio.",
  predio_nao_encontrado: "Este prédio não está mais recebendo diaristas.",
  predio_fora_da_area: "Este prédio fica fora dos bairros que você atende. Inclua o bairro em Eu → Meus dias e bairros.",
  predio_limite: "Você já está em 5 prédios, o máximo. Saia de um para entrar em outro.",
  predio_removida: "Você não pode voltar para este prédio. Fale com o suporte.",
  predio_sem_vaga: "As vagas deste prédio acabaram de ser preenchidas.",
};

export async function joinBuilding(id: string): Promise<string | null> {
  if (!supabase) return "Sem conexão.";
  const { error } = await supabase.rpc("pro_join_building", { p_partner: id });
  if (!error) return null;
  const key = Object.keys(BUILDING_ERRORS).find((code) => error.message.includes(code));
  return key ? BUILDING_ERRORS[key]! : "Não conseguimos agora. Tente de novo.";
}

export async function leaveBuilding(id: string): Promise<string | null> {
  if (!supabase) return "Sem conexão.";
  const { error } = await supabase.rpc("pro_leave_building", { p_partner: id });
  return error ? "Não conseguimos agora. Tente de novo." : null;
}
