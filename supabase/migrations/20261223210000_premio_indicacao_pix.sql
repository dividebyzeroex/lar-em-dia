-- Prêmio de indicação em Pix (escolha da diarista) e painel de permanência por origem.

alter table public.app_settings drop constraint app_settings_key_check;
alter table public.app_settings add constraint app_settings_key_check
  check (key in ('trial_days', 'referral_trial_days', 'plan_price', 'referral_cash'));
insert into public.app_settings (key, value) values ('referral_cash', 30) on conflict (key) do nothing;

create or replace function public.admin_set_setting(p_key text, p_value int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_key = 'trial_days' and (p_value < 1 or p_value > 90) then raise exception 'dias_teste_invalidos'; end if;
  if p_key = 'referral_trial_days' and (p_value < 1 or p_value > 120) then raise exception 'dias_convite_invalidos'; end if;
  -- Sempre abaixo da mensalidade: conta falsa paga para ganhar o prêmio dá prejuízo.
  if p_key = 'referral_cash' and (p_value < 0 or p_value >= public.setting_int('plan_price', 59)) then raise exception 'premio_invalido'; end if;
  if p_key not in ('trial_days', 'referral_trial_days', 'referral_cash') then raise exception 'sem_acesso'; end if;
  update public.app_settings set value = p_value, updated_at = now() where key = p_key;
  return found;
end $$;

-- O que a diarista prefere ganhar por amiga pagante.
alter table public.profiles add column referral_reward text not null default 'mes' check (referral_reward in ('mes', 'pix'));

alter table public.referrals
  add column reward_kind text check (reward_kind in ('mes', 'pix')),
  add column cash_amount numeric(8, 2),
  add column cash_status text check (cash_status in ('aguardando', 'liberada', 'paga', 'cancelada')),
  add column release_at timestamptz,
  add column released_at timestamptz,
  add column cash_paid_at timestamptz,
  add column cancel_reason text;
create index referrals_cash on public.referrals (cash_status) where cash_status is not null;

-- Chamada pelo servidor quando a indicada paga a primeira mensalidade.
-- true: o prêmio é em Pix (fica em espera até o fim da garantia); false: segue o mês grátis.
create or replace function public.referral_take_cash(p_referred uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.referrals;
  ref public.profiles;
  me public.profiles;
  cash int := public.setting_int('referral_cash', 30);
begin
  select * into r from public.referrals where referred = p_referred for update;
  if not found then return false; end if;
  if r.reward_kind is not null then return r.reward_kind = 'pix'; end if;
  select * into ref from public.profiles where id = r.referrer;
  select * into me from public.profiles where id = p_referred;
  if ref.referral_reward <> 'pix' or cash <= 0 then
    update public.referrals set reward_kind = 'mes' where id = r.id;
    return false;
  end if;
  update public.referrals
  set reward_kind = 'pix', cash_amount = cash, cash_status = 'aguardando',
      release_at = coalesce(me.guarantee_end, now() + interval '30 days') + interval '1 day'
  where id = r.id;
  return true;
end $$;
revoke all on function public.referral_take_cash(uuid) from public, anon, authenticated;

-- Diária: libera o prêmio depois da garantia, se não houve devolução e a amiga trabalhou.
create or replace function public.referral_release_cash() returns int
language plpgsql security definer set search_path = public as $$
declare
  c record;
  released int := 0;
begin
  for c in
    select r.*, p.guarantee_status, p.name as friend_name, ref.name as ref_name, public.user_email(ref.id) as ref_email,
           exists (select 1 from public.bids b where b.owner = p.id) or exists (select 1 from public.jobs j where j.owner = p.id) as active
    from public.referrals r
    join public.profiles p on p.id = r.referred
    join public.profiles ref on ref.id = r.referrer
    where r.cash_status = 'aguardando' and r.release_at <= now()
  loop
    if c.guarantee_status = 'devolvido' then
      update public.referrals set cash_status = 'cancelada', cancel_reason = 'garantia_devolvida' where id = c.id;
    elsif c.guarantee_status = 'aguardando' then
      continue;
    elsif not c.active then
      if c.release_at < now() - interval '60 days' then
        update public.referrals set cash_status = 'cancelada', cancel_reason = 'sem_atividade' where id = c.id;
      end if;
    else
      update public.referrals set cash_status = 'liberada', released_at = now() where id = c.id;
      released := released + 1;
      if c.ref_email is not null then
        perform public.enqueue_email('indicacao_premio_liberado', c.id::text, c.ref_email,
          jsonb_build_object('primeiro', public.first_name(c.ref_name), 'amiga', public.first_name(c.friend_name), 'valor', c.cash_amount));
      end if;
    end if;
  end loop;
  return released;
end $$;
revoke all on function public.referral_release_cash() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'lustrei-indicacao-premios';
select cron.schedule('lustrei-indicacao-premios', '29 11 * * *', 'select public.referral_release_cash()');

-- Tela "Indique uma colega": escolha, chave Pix e lista com o status de cada prêmio.
create or replace function public.my_referral_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'reward', p.referral_reward,
    'pix_key', p.pix_key,
    'cash', public.setting_int('referral_cash', 30),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', split_part(f.name, ' ', 1),
        'created_at', r.created_at,
        'rewarded', r.rewarded_at is not null,
        'kind', r.reward_kind,
        'amount', r.cash_amount,
        'status', r.cash_status,
        'release_at', r.release_at
      ) order by r.created_at desc)
      from public.referrals r join public.profiles f on f.id = r.referred
      where r.referrer = p.id), '[]'::jsonb))
  from public.profiles p where p.id = auth.uid();
$$;
revoke all on function public.my_referral_info() from public, anon;
grant execute on function public.my_referral_info() to authenticated;

create or replace function public.set_referral_reward(p_kind text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('mes', 'pix') then raise exception 'premio_invalido'; end if;
  update public.profiles set referral_reward = p_kind where id = auth.uid();
  return found;
end $$;
revoke all on function public.set_referral_reward(text) from public, anon;
grant execute on function public.set_referral_reward(text) to authenticated;

-- Admin: prêmios em Pix por diarista.
create or replace function public.admin_referral_cash() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(row order by (row ->> 'to_pay')::numeric desc, row ->> 'name')
    from (
      select jsonb_build_object(
        'id', ref.id, 'name', ref.name, 'phone', ref.phone, 'pix_key', ref.pix_key,
        'to_pay', coalesce(sum(r.cash_amount) filter (where r.cash_status = 'liberada'), 0),
        'waiting', coalesce(sum(r.cash_amount) filter (where r.cash_status = 'aguardando'), 0),
        'paid', coalesce(sum(r.cash_amount) filter (where r.cash_status = 'paga'), 0),
        'month_count', count(*) filter (where r.rewarded_at > date_trunc('month', now())),
        'items', jsonb_agg(jsonb_build_object('name', split_part(f.name, ' ', 1), 'amount', r.cash_amount, 'status', r.cash_status,
                   'release_at', r.release_at, 'reason', r.cancel_reason) order by r.rewarded_at desc)
      ) as row
      from public.referrals r
      join public.profiles ref on ref.id = r.referrer
      join public.profiles f on f.id = r.referred
      where r.reward_kind = 'pix'
      group by ref.id
    ) s), '[]'::jsonb);
end $$;
revoke all on function public.admin_referral_cash() from public, anon;
grant execute on function public.admin_referral_cash() to authenticated;

create or replace function public.admin_referral_pay(p_profile uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  ref public.profiles;
  total numeric;
  mail text;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into ref from public.profiles where id = p_profile;
  if not found then raise exception 'sem_perfil'; end if;
  if coalesce(trim(ref.pix_key), '') = '' then raise exception 'indicacao_sem_pix'; end if;
  with paid as (
    update public.referrals set cash_status = 'paga', cash_paid_at = now()
    where referrer = p_profile and cash_status = 'liberada'
    returning cash_amount)
  select coalesce(sum(cash_amount), 0) into total from paid;
  if total = 0 then raise exception 'indicacao_nada_a_pagar'; end if;
  mail := public.user_email(ref.id);
  if mail is not null then
    perform public.enqueue_email('indicacao_premio_pago', ref.id::text || ':' || extract(epoch from now())::bigint, mail,
      jsonb_build_object('primeiro', public.first_name(ref.name), 'valor', total, 'pix', ref.pix_key));
  end if;
  return total;
end $$;
revoke all on function public.admin_referral_pay(uuid) from public, anon;
grant execute on function public.admin_referral_pay(uuid) to authenticated;

-- Painel: quanto tempo as diaristas ficam pagando, por origem.
-- Meses pagos = do primeiro pagamento até hoje (ou até onde o plano foi pago, se parou).
create or replace function public.admin_retention() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (
    with base as (
      select p.*,
        case when p.referred_by is not null then 'indicacao' when p.partner_id is not null then 'parceiro' else 'sozinha' end as origin,
        p.guarantee_start is not null as paid_once,
        p.plan_status = 'active' and p.paid_until >= current_date as paying_now,
        case when p.guarantee_start is not null then
          greatest(0, (least(current_date, coalesce(p.paid_until, p.guarantee_start::date)) - p.guarantee_start::date)) / 30.0 end as months
      from public.profiles p
      where p.name <> '' and p.blocked_at is null
    ),
    costs as (
      select 'indicacao' as origin,
        coalesce(sum(r.cash_amount) filter (where r.cash_status in ('liberada', 'paga', 'aguardando')), 0)
          + count(*) filter (where r.rewarded_at is not null and coalesce(r.reward_kind, 'mes') = 'mes') * public.setting_int('plan_price', 59) as cost
      from public.referrals r
      union all
      select 'parceiro', coalesce(sum(amount) filter (where status in ('liberada', 'paga')), 0) from public.partner_commissions
    )
    select jsonb_agg(jsonb_build_object(
      'origin', o.origin,
      'signups', (select count(*) from base b where b.origin = o.origin),
      'paid', (select count(*) from base b where b.origin = o.origin and b.paid_once),
      'paying_now', (select count(*) from base b where b.origin = o.origin and b.paying_now),
      'refunded', (select count(*) from base b where b.origin = o.origin and b.guarantee_status = 'devolvido'),
      'avg_months', (select round(avg(b.months), 1) from base b where b.origin = o.origin and b.paid_once),
      'old_enough', (select count(*) from base b where b.origin = o.origin and b.paid_once and b.guarantee_start <= now() - interval '90 days'),
      'stayed_3m', (select count(*) from base b where b.origin = o.origin and b.paid_once and b.guarantee_start <= now() - interval '90 days'
                      and b.paid_until >= b.guarantee_start::date + 90),
      'cost', coalesce((select c.cost from costs c where c.origin = o.origin), 0)
    ) order by o.n)
    from (values ('indicacao', 1), ('parceiro', 2), ('sozinha', 3)) as o(origin, n)
  );
end $$;
revoke all on function public.admin_retention() from public, anon;
grant execute on function public.admin_retention() to authenticated;
