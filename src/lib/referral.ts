// Indicação de diaristas: o código é o endereço da página da diarista que indicou.
import { supabase } from "./supabase";

const KEY = "lustrei-indicacao";
/** Dias grátis de quem chega por indicação (em vez dos 14 de sempre). */
export const REFERRAL_TRIAL_DAYS = 30;

export interface ReferralItem {
  name: string;
  createdAt: string;
  rewarded: boolean;
}

export function referralLink(slug: string): string {
  const origin = typeof window === "undefined" ? "https://lustrei.com.br" : window.location.origin;
  return `${origin}/indicacao/${slug}`;
}

/** Guarda o código neste aparelho até a conta ser criada. */
export function rememberReferral(code: string): void {
  const clean = code.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(clean)) return;
  window.localStorage.setItem(KEY, clean);
  // Vale o último link: a indicação de colega tira a de empresa parceira.
  window.localStorage.removeItem("lustrei-parceiro");
}

export function pendingReferral(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(KEY);
}

/** Depois do cadastro: liga a conta nova a quem indicou. Devolve o primeiro nome dela. */
export async function claimPendingReferral(ownSlug: string): Promise<string | null> {
  const code = pendingReferral();
  if (!code || !supabase) return null;
  window.localStorage.removeItem(KEY);
  if (code === ownSlug.toLowerCase()) return null;
  const { data, error } = await supabase.rpc("claim_referral", { p_code: code });
  if (error) {
    console.warn("[indicação]", error.message);
    return null;
  }
  const result = data as { ok: boolean; referrer?: string };
  return result.ok && result.referrer ? result.referrer : null;
}

export async function myReferrals(): Promise<ReferralItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("my_referrals");
  if (error || !Array.isArray(data)) return [];
  return (data as { name: string; created_at: string; rewarded: boolean }[]).map((item) => ({ name: item.name, createdAt: item.created_at, rewarded: item.rewarded }));
}

export interface ReferralInfoItem extends ReferralItem {
  kind: "mes" | "pix" | null;
  amount: number | null;
  status: "aguardando" | "liberada" | "paga" | "cancelada" | null;
  releaseAt: string | null;
  /** 2: conta depois da 2ª mensalidade (promoção Indique 5). */
  rules: 1 | 2;
  payments: number;
}

export interface ReferralInfo {
  reward: "mes" | "pix";
  pixKey: string;
  cash: number;
  /** Promoção Indique 5 ligada. */
  promo: boolean;
  /** Bônus na 3ª e na 5ª. */
  bonus: number;
  /** Colegas que já contam na regra nova. */
  done: number;
  bonuses: { n: number; amount: number; status: "aguardando" | "liberada" | "paga"; releaseAt: string }[];
  items: ReferralInfoItem[];
}

/** Escolha do prêmio, chave Pix e a situação de cada colega indicada. */
export async function referralInfo(): Promise<ReferralInfo | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("my_referral_info");
  if (error || !data) return null;
  const row = data as { reward: "mes" | "pix"; pix_key: string | null; cash: number; promo?: boolean; bonus?: number; done?: number; bonuses?: Record<string, unknown>[]; items: Record<string, unknown>[] };
  return {
    reward: row.reward,
    pixKey: row.pix_key ?? "",
    cash: Number(row.cash),
    promo: row.promo === true,
    bonus: Number(row.bonus ?? 30),
    done: Number(row.done ?? 0),
    bonuses: (row.bonuses ?? []).map((item) => ({ n: Number(item.n), amount: Number(item.amount), status: item.status as "aguardando" | "liberada" | "paga", releaseAt: String(item.release_at) })),
    items: row.items.map((item) => ({
      name: String(item.name ?? ""),
      createdAt: String(item.created_at),
      rewarded: Boolean(item.rewarded),
      kind: (item.kind as ReferralInfoItem["kind"]) ?? null,
      amount: item.amount === null || item.amount === undefined ? null : Number(item.amount),
      status: (item.status as ReferralInfoItem["status"]) ?? null,
      releaseAt: (item.release_at as string | null) ?? null,
      rules: item.rules === 2 ? 2 : 1,
      payments: Number(item.payments ?? 0),
    })),
  };
}

export async function setReferralReward(kind: "mes" | "pix"): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.rpc("set_referral_reward", { p_kind: kind });
  return !error;
}
