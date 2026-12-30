// Ajustes do painel lidos pelo site (dias de teste grátis, taxas e preços para empresas).
import { useEffect, useState } from "react";
import { TRIAL_DAYS } from "@/lib/model";
import { REFERRAL_TRIAL_DAYS } from "@/lib/referral";
import { liveEnabled, supabase } from "@/lib/supabase";

export interface AppSettings {
  trialDays: number;
  referralTrialDays: number;
  /** Prêmio em Pix por colega indicada que pagar (R$). */
  referralCash: number;
  /** Por limpeza de entrada ou saída de imóvel, pago pela imobiliária (R$). */
  feeAgency: number;
  /** Por faxina de temporada, escritório ou loja (R$). Zero desliga. */
  feeBusiness: number;
  /** Faxinas sem taxa para cada empresa nova. */
  bizFree: number;
  /** O plano por mês está à venda? */
  bizPlan: boolean;
  /** Por imóvel de temporada, por mês (R$). */
  bizRental: number;
  /** Escritório, consultório ou loja, por mês (R$). */
  bizOffice: number;
  /** Dias grátis no plano por mês. Zero: paga desde o começo. */
  bizTrialDays: number;
  /** A cliente paga pela aplicação? Desligado: paga direto à diarista, no Pix. */
  payInApp: boolean;
  /** Faxina express ligada no painel. */
  express: boolean;
  /** Promoções ligadas no painel. */
  promoRepasse: boolean;
  promoClients: boolean;
  promoPros: boolean;
  /** Teto do mês para repasse e indicação entre clientes (R$). */
  promoCap: number;
  /** Bônus na 3ª e na 5ª colega (R$). */
  promoBonus: number;
}

const PAY_KEY = "lustrei-paga-no-app";
/** A última posição vista neste aparelho, para o texto não trocar enquanto carrega. */
function lastPay(): boolean {
  try {
    return window.localStorage.getItem(PAY_KEY) !== "0";
  } catch {
    return true;
  }
}

const DEFAULTS: AppSettings = { payInApp: lastPay(), trialDays: TRIAL_DAYS, referralTrialDays: REFERRAL_TRIAL_DAYS, referralCash: 30, feeAgency: 40, feeBusiness: 20, bizFree: 1, bizPlan: false, bizRental: 49, bizOffice: 99, bizTrialDays: 0, express: false, promoRepasse: false, promoClients: false, promoPros: false, promoCap: 500, promoBonus: 30 };
let current: AppSettings = DEFAULTS;
let loading: Promise<AppSettings> | null = null;

export function loadAppSettings(force = false): Promise<AppSettings> {
  if (!liveEnabled || !supabase) return Promise.resolve(DEFAULTS);
  if (loading && !force) return loading;
  loading = Promise.resolve(
    supabase
      .from("app_settings")
      .select("key,value")
      .then(({ data, error }) => {
        if (error || !data) return current;
        const map = new Map((data as { key: string; value: number }[]).map((row) => [row.key, Number(row.value)]));
        const number = (key: string, fallback: number) => (map.has(key) ? Number(map.get(key)) : fallback);
        current = {
          trialDays: map.get("trial_days") || DEFAULTS.trialDays,
          referralTrialDays: map.get("referral_trial_days") || DEFAULTS.referralTrialDays,
          referralCash: number("referral_cash", DEFAULTS.referralCash),
          feeAgency: number("fee_imobiliaria", DEFAULTS.feeAgency),
          feeBusiness: number("fee_empresa", DEFAULTS.feeBusiness),
          bizFree: number("biz_gratis", DEFAULTS.bizFree),
          bizPlan: number("biz_plano", 0) === 1,
          bizRental: number("biz_temporada", DEFAULTS.bizRental),
          bizOffice: number("biz_negocio", DEFAULTS.bizOffice),
          bizTrialDays: number("biz_trial_days", DEFAULTS.bizTrialDays),
          payInApp: number("pay_in_app", 0) === 1,
          express: number("express", 0) === 1,
          promoRepasse: number("promo_repasse", 0) === 1,
          promoClients: number("promo_clientes", 0) === 1,
          promoPros: number("promo_diaristas", 0) === 1,
          promoCap: number("promo_teto", DEFAULTS.promoCap),
          promoBonus: number("promo_bonus", DEFAULTS.promoBonus),
        };
        try {
          window.localStorage.setItem(PAY_KEY, current.payInApp ? "1" : "0");
        } catch {
          // Sem armazenamento: lê de novo na próxima página.
        }
        return current;
      }),
  );
  return loading;
}

export function useAppSettings(): AppSettings {
  const [settings, setSettings] = useState(current);
  useEffect(() => {
    let alive = true;
    void loadAppSettings().then((value) => alive && setSettings(value));
    return () => {
      alive = false;
    };
  }, []);
  return settings;
}
