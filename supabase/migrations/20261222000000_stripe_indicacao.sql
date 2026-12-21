-- Cobrança pelo Stripe e indicação de diaristas.

-- ---------- Stripe ----------
alter table public.profiles rename column asaas_customer_id to stripe_customer_id;
alter table public.profiles rename column asaas_subscription_id to stripe_subscription_id;

-- Problema na última cobrança (cartão recusado, boleto vencido). Some quando ela paga.
alter table public.profiles add column payment_issue text check (char_length(payment_issue) <= 200);
alter table public.profiles add column payment_issue_at timestamptz;
-- Assinatura cancelada que ainda vale até esta data.
alter table public.profiles add column cancel_at date;

-- ---------- Indicação ----------
alter table public.profiles add column referred_by uuid references public.profiles (id) on delete set null;

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer uuid not null references public.profiles (id) on delete cascade,
  referred uuid not null unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  check (referrer <> referred)
);
create index referrals_referrer on public.referrals (referrer);
alter table public.referrals enable row level security;
-- Sem políticas: só as funções abaixo e o servidor leem e escrevem.

-- A diarista edita o perfil, mas não mexe no plano nem na indicação pelo navegador.
create or replace function public.protect_plan_columns() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.plan_status := 'trial';
    new.trial_ends_at := now() + interval '14 days';
    new.paid_until := null;
    new.stripe_customer_id := null;
    new.stripe_subscription_id := null;
    new.payment_issue := null;
    new.payment_issue_at := null;
    new.cancel_at := null;
    new.referred_by := null;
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
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Quem entra por um link de indicação ganha 30 dias grátis (em vez de 14).
-- Só vale para conta nova (até 7 dias) que ainda não pagou nada.
create or replace function public.claim_referral(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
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
      trial_ends_at = greatest(trial_ends_at, created_at + interval '30 days')
  where id = me.id;
  return jsonb_build_object('ok', true, 'referrer', split_part(referrer.name, ' ', 1));
end $$;

-- Lista das colegas que a diarista indicou (só o primeiro nome).
create or replace function public.my_referrals() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', split_part(p.name, ' ', 1),
    'created_at', r.created_at,
    'rewarded', r.rewarded_at is not null
  ) order by r.created_at desc), '[]'::jsonb)
  from public.referrals r
  join public.profiles p on p.id = r.referred
  where r.referrer = auth.uid();
$$;

revoke execute on function public.claim_referral(text) from public, anon;
revoke execute on function public.my_referrals() from public, anon;
grant execute on function public.claim_referral(text) to authenticated;
grant execute on function public.my_referrals() to authenticated;
