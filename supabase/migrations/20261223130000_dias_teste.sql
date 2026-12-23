-- Duração do teste grátis (e do teste com convite) ajustável no painel.

create table if not exists public.app_settings (
  key text primary key check (key in ('trial_days', 'referral_trial_days')),
  value int not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists "todos leem ajustes" on public.app_settings;
create policy "todos leem ajustes" on public.app_settings for select using (true);
grant select on public.app_settings to anon, authenticated;

insert into public.app_settings (key, value) values ('trial_days', 14), ('referral_trial_days', 30)
on conflict (key) do nothing;

create or replace function public.setting_int(p_key text, p_default int) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select value from public.app_settings where key = p_key), p_default);
$$;

create or replace function public.admin_set_setting(p_key text, p_value int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_key = 'trial_days' and (p_value < 1 or p_value > 90) then raise exception 'dias_teste_invalidos'; end if;
  if p_key = 'referral_trial_days' and (p_value < 1 or p_value > 120) then raise exception 'dias_convite_invalidos'; end if;
  update public.app_settings set value = p_value, updated_at = now() where key = p_key;
  return found;
end $$;
revoke all on function public.admin_set_setting(text, int) from public, anon;
grant execute on function public.admin_set_setting(text, int) to authenticated;

CREATE OR REPLACE FUNCTION public.protect_plan_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.plan_status := 'trial';
    new.trial_ends_at := now() + make_interval(days => public.setting_int('trial_days', 14));
    new.paid_until := null;
    new.stripe_customer_id := null;
    new.stripe_subscription_id := null;
    new.payment_issue := null;
    new.payment_issue_at := null;
    new.cancel_at := null;
    new.referred_by := null;
    new.blocked_at := null;
    new.blocked_reason := null;
  else
    new.plan_status := old.plan_status;
    new.trial_ends_at := old.trial_ends_at;
    new.paid_until := old.paid_until;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
    new.payment_issue := old.payment_issue;
    new.payment_issue_at := old.payment_issue_at;
    new.cancel_at := old.cancel_at;
    new.referred_by := old.referred_by;
    new.blocked_at := old.blocked_at;
    new.blocked_reason := old.blocked_reason;
  end if;
  new.updated_at := now();
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.claim_referral(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me public.profiles;
  referrer public.profiles;
begin
  if auth.uid() is null then
    raise exception 'sem_perfil';
  end if;
  select * into me from public.profiles where id = auth.uid() for update;
  if not found then
    raise exception 'sem_perfil';
  end if;
  if me.referred_by is not null then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if me.created_at < now() - interval '7 days' or me.paid_until is not null or me.stripe_customer_id is not null then
    return jsonb_build_object('ok', false, 'reason', 'conta_antiga');
  end if;
  select * into referrer from public.profiles
  where lower(slug) = lower(trim(coalesce(p_code, ''))) and name <> '';
  if not found or referrer.id = me.id then
    return jsonb_build_object('ok', false, 'reason', 'codigo_invalido');
  end if;

  insert into public.referrals (referrer, referred) values (referrer.id, me.id)
  on conflict (referred) do nothing;
  update public.profiles
  set referred_by = referrer.id,
      trial_ends_at = greatest(trial_ends_at, created_at + make_interval(days => public.setting_int('referral_trial_days', 30)))
  where id = me.id;
  return jsonb_build_object('ok', true, 'referrer', split_part(referrer.name, ' ', 1));
end $function$
;
