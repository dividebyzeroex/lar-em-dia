-- Chave do painel que liga e desliga a faxina express.
alter table public.app_settings drop constraint if exists app_settings_key_check;
alter table public.app_settings add constraint app_settings_key_check check (key in (
  'trial_days', 'referral_trial_days', 'referral_cash', 'plan_price', 'job_mail_auto', 'fee_urgente', 'fee_imobiliaria',
  'biz_temporada', 'biz_negocio', 'biz_trial_days', 'fee_empresa', 'biz_gratis', 'biz_plano', 'promo_repasse', 'promo_clientes',
  'promo_diaristas', 'promo_teto', 'promo_cliente_valor', 'promo_repasse_clientes', 'promo_bonus', 'express'));
