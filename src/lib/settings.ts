// Ajustes do painel lidos pelo site (dias de teste grátis).
import { useEffect, useState } from "react";
import { TRIAL_DAYS } from "@/lib/model";
import { REFERRAL_TRIAL_DAYS } from "@/lib/referral";
import { liveEnabled, supabase } from "@/lib/supabase";

export interface AppSettings {
  trialDays: number;
  referralTrialDays: number;
}

const DEFAULTS: AppSettings = { trialDays: TRIAL_DAYS, referralTrialDays: REFERRAL_TRIAL_DAYS };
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
        current = {
          trialDays: map.get("trial_days") || DEFAULTS.trialDays,
          referralTrialDays: map.get("referral_trial_days") || DEFAULTS.referralTrialDays,
        };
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
