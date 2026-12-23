// Empresas parceiras: indicam diaristas e ganham uma parte da primeira mensalidade de cada uma.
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
  em_teste: "Em teste grátis",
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
