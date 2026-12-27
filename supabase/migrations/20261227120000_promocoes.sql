-- Promoções de crescimento. As três nascem desligadas e são ligadas no painel (Crescer → Promoções).
-- 1) Repasse: a diarista passa clientes dela para uma amiga; a cada 3 clientes novas com faxina feita, 1 mês grátis.
-- 2) Cliente indica cliente: R$ 20 para a amiga na primeira faxina e R$ 20 para quem indicou, na próxima.
--    A cliente paga menos e o Lustrei completa por Pix: a diarista sempre recebe o valor inteiro.
-- 3) Diarista indica diarista (regra nova): conta depois da 2ª mensalidade; bônus na 3ª e na 5ª.
-- O teto do mês (promo_teto) vale para as duas primeiras.

-- ---------- Ajustes ----------
alter table public.app_settings drop constraint app_settings_key_check;
alter table public.app_settings add constraint app_settings_key_check check (key in (
  'trial_days', 'referral_trial_days', 'referral_cash', 'plan_price', 'job_mail_auto', 'fee_urgente', 'fee_imobiliaria',
  'biz_temporada', 'biz_negocio', 'biz_trial_days', 'fee_empresa', 'biz_gratis', 'biz_plano',
  'promo_repasse', 'promo_clientes', 'promo_diaristas', 'promo_teto', 'promo_cliente_valor', 'promo_repasse_clientes', 'promo_bonus'));
insert into public.app_settings (key, value) values
  ('promo_repasse', 0), ('promo_clientes', 0), ('promo_diaristas', 0),
  ('promo_teto', 500), ('promo_cliente_valor', 20), ('promo_repasse_clientes', 3), ('promo_bonus', 30)
on conflict (key) do nothing;

create or replace function public.admin_set_setting(p_key text, p_value int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_key = 'trial_days' and (p_value < 1 or p_value > 90) then raise exception 'dias_teste_invalidos'; end if;
  if p_key = 'referral_trial_days' and (p_value < 1 or p_value > 120) then raise exception 'dias_convite_invalidos'; end if;
  -- Sempre abaixo da mensalidade: conta falsa paga para ganhar o prêmio dá prejuízo.
  if p_key = 'referral_cash' and (p_value < 0 or p_value >= public.setting_int('plan_price', 59)) then raise exception 'premio_invalido'; end if;
  if p_key in ('fee_urgente', 'fee_imobiliaria', 'fee_empresa') and (p_value < 0 or p_value > 200) then raise exception 'taxa_invalida'; end if;
  if p_key in ('biz_temporada', 'biz_negocio') and (p_value < 10 or p_value > 1000) then raise exception 'plano_invalido'; end if;
  if p_key = 'biz_trial_days' and (p_value < 0 or p_value > 90) then raise exception 'dias_empresa_invalidos'; end if;
  if p_key = 'biz_gratis' and (p_value < 0 or p_value > 10) then raise exception 'gratis_invalido'; end if;
  if p_key in ('biz_plano', 'promo_repasse', 'promo_clientes', 'promo_diaristas') and p_value not in (0, 1) then raise exception 'invalido'; end if;
  if p_key = 'promo_teto' and (p_value < 0 or p_value > 20000) then raise exception 'promo_teto_invalido'; end if;
  if p_key not in ('trial_days', 'referral_trial_days', 'referral_cash', 'fee_urgente', 'fee_imobiliaria', 'biz_temporada', 'biz_negocio', 'biz_trial_days', 'fee_empresa', 'biz_gratis', 'biz_plano',
                   'promo_repasse', 'promo_clientes', 'promo_diaristas', 'promo_teto') then raise exception 'sem_acesso'; end if;
  -- Taxa desligada: quem ainda não pagou fica livre para escolher.
  if p_key in ('fee_urgente', 'fee_imobiliaria', 'fee_empresa') and p_value = 0 then
    update public.request_fees set status = 'dispensada' where status = 'pendente' and kind = replace(p_key, 'fee_', '');
  end if;
  -- A regra nova das diaristas troca o teste de quem chega por convite: 14 dias. Desligou, volta a 30.
  if p_key = 'promo_diaristas' and p_value <> public.setting_int('promo_diaristas', 0) then
    update public.app_settings set value = case when p_value = 1 then 14 else 30 end, updated_at = now() where key = 'referral_trial_days';
  end if;
  update public.app_settings set value = p_value, updated_at = now() where key = p_key;
  return found;
end $$;

-- ---------- Tabelas ----------
-- Código que a cliente manda para as amigas (um por celular).
create table public.promo_codes (
  code text primary key check (code ~ '^[a-z0-9]{8}$'),
  phone_key text not null unique,
  name text not null default '',
  address text not null default '',
  request_id uuid references public.booking_requests (id) on delete set null,
  created_at timestamptz not null default now()
);
-- Cada amiga conta uma vez só, para sempre.
create table public.client_promos (
  id uuid primary key default gen_random_uuid(),
  code text not null references public.promo_codes (code) on delete cascade,
  request_id uuid references public.booking_requests (id) on delete set null,
  friend_key text not null unique,
  created_at timestamptz not null default now()
);
create index client_promos_code on public.client_promos (code);
-- Crédito em dinheiro da cliente, usado uma vez, em uma faxina.
create table public.client_credits (
  id uuid primary key default gen_random_uuid(),
  promo_id uuid not null references public.client_promos (id) on delete cascade,
  kind text not null check (kind in ('amiga', 'indicou')),
  phone_key text not null,
  amount numeric(8, 2) not null check (amount > 0),
  status text not null check (status in ('espera', 'livre', 'reservado', 'usado', 'vencido')),
  job_id uuid references public.jobs (id) on delete set null,
  pro uuid references public.profiles (id) on delete set null,
  pay_status text check (pay_status in ('a_pagar', 'pago')),
  expires_at timestamptz,
  used_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (promo_id, kind)
);
create unique index client_credits_job on public.client_credits (job_id) where job_id is not null;
create index client_credits_phone on public.client_credits (phone_key, status);
create index client_credits_pay on public.client_credits (pro) where pay_status = 'a_pagar';

-- Clientes novas que chegaram ao Lustrei por repasse.
create table public.repasse_prizes (
  id uuid primary key default gen_random_uuid(),
  pro uuid not null references public.profiles (id) on delete cascade,
  amount numeric(8, 2) not null,
  -- fila: espera caber no teto do mês · conferir: equipe olha · credito/enviando: desconto no cartão a caminho
  status text not null default 'fila' check (status in ('fila', 'conferir', 'credito', 'enviando', 'dado', 'recusado')),
  counted_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index repasse_prizes_pro on public.repasse_prizes (pro);
create table public.repasse_clients (
  id uuid primary key default gen_random_uuid(),
  phone_key text not null unique,
  job_id uuid references public.jobs (id) on delete set null,
  client_name text not null default '',
  from_pro uuid not null references public.profiles (id) on delete cascade,
  to_pro uuid not null references public.profiles (id) on delete cascade,
  prize_id uuid references public.repasse_prizes (id) on delete set null,
  created_at timestamptz not null default now()
);
create index repasse_clients_from on public.repasse_clients (from_pro);

alter table public.promo_codes enable row level security;
alter table public.client_promos enable row level security;
alter table public.client_credits enable row level security;
alter table public.repasse_prizes enable row level security;
alter table public.repasse_clients enable row level security;
revoke all on public.promo_codes, public.client_promos, public.client_credits, public.repasse_prizes, public.repasse_clients from anon, authenticated;

-- Quanto da faxina o Lustrei completa (a cliente paga value - client_discount).
alter table public.jobs add column client_discount numeric(8, 2) not null default 0 check (client_discount >= 0);
create or replace function public.protect_job_discount() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then return new; end if;
  new.client_discount := case when tg_op = 'INSERT' then 0 else old.client_discount end;
  return new;
end $$;
create trigger jobs_protect_discount before insert or update on public.jobs for each row execute function public.protect_job_discount();

-- ---------- Teto do mês ----------
create or replace function public.promo_used() returns numeric
language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' as start)
  select coalesce((select sum(c.amount) from public.client_credits c, m where c.created_at >= m.start and c.status <> 'vencido'), 0)
       + coalesce((select sum(p.amount) from public.repasse_prizes p, m where p.counted_at >= m.start and p.status <> 'recusado'), 0);
$$;
revoke all on function public.promo_used() from public, anon, authenticated;

-- ---------- Cliente indica cliente ----------
-- A tela do pedido lê por aqui: crédito, desconto desta faxina e quantas amigas vieram.
create or replace function public.request_promo(p_id uuid, p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'on', public.setting_int('promo_clientes', 0) = 1 and r.business_id is null,
    'amount', public.setting_int('promo_cliente_valor', 20),
    'credit', case when r.business_id is null and r.status = 'aberto' then
      (select c.amount from public.client_credits c where c.phone_key = public.phone_key_of(r.phone) and c.status = 'livre'
         and (c.expires_at is null or c.expires_at > now()) order by c.expires_at nulls last, c.created_at limit 1) end,
    'discount', coalesce((select j.client_discount from public.jobs j where j.request_id = r.id and j.status not in ('falta', 'cancelada') order by j.created_at desc limit 1), 0),
    'code', (select k.code from public.promo_codes k where k.phone_key = public.phone_key_of(r.phone)),
    'invited', (select count(*) from public.client_promos x join public.promo_codes k on k.code = x.code where k.phone_key = public.phone_key_of(r.phone)),
    'ready', (select count(*) from public.client_credits c where c.phone_key = public.phone_key_of(r.phone) and c.kind = 'indicou' and c.status = 'livre' and (c.expires_at is null or c.expires_at > now()))
  )
  from public.booking_requests r where r.id = p_id and r.client_token = p_token;
$$;

-- Cria o código de quem já teve uma faxina feita pelo Lustrei.
create or replace function public.client_promo_code(p_id uuid, p_token uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
  v_key text;
  v_code text;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then raise exception 'nao_encontrado'; end if;
  if public.setting_int('promo_clientes', 0) <> 1 or r.business_id is not null then raise exception 'promo_desligada'; end if;
  if not public.valid_mobile(r.phone) then raise exception 'telefone_invalido'; end if;
  if not exists (select 1 from public.jobs j where j.request_id = r.id and j.client_report is distinct from 'nao_veio' and (j.status = 'paga' or j.client_report = 'feita')) then
    raise exception 'promo_sem_faxina';
  end if;
  v_key := public.phone_key_of(r.phone);
  select code into v_code from public.promo_codes where phone_key = v_key;
  if v_code is not null then return v_code; end if;
  loop
    v_code := substr(md5(random()::text || clock_timestamp()::text), 1, 8);
    exit when not exists (select 1 from public.promo_codes where code = v_code);
  end loop;
  insert into public.promo_codes (code, phone_key, name, address, request_id)
  values (v_code, v_key, public.first_name(r.name), public.norm(r.address), r.id)
  on conflict (phone_key) do nothing;
  select code into v_code from public.promo_codes where phone_key = v_key;
  return v_code;
end $$;

-- Quem convidou e se ainda cabe no mês (página de pedir).
create or replace function public.client_promo_info(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', k.name, 'amount', public.setting_int('promo_cliente_valor', 20),
    'open', public.setting_int('promo_clientes', 0) = 1
            and public.promo_used() + 2 * public.setting_int('promo_cliente_valor', 20) <= public.setting_int('promo_teto', 500))
  from public.promo_codes k where k.code = lower(trim(coalesce(p_code, '')));
$$;

-- Logo depois do primeiro pedido da amiga. Reserva os dois créditos no teto do mês.
create or replace function public.client_promo_use(p_id uuid, p_token uuid, p_code text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
  k public.promo_codes;
  v_key text;
  v_amount int := public.setting_int('promo_cliente_valor', 20);
  v_promo uuid;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token and created_at > now() - interval '1 hour';
  if not found then raise exception 'nao_encontrado'; end if;
  select * into k from public.promo_codes where code = lower(trim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('ok', false, 'reason', 'codigo'); end if;
  if public.setting_int('promo_clientes', 0) <> 1 or r.business_id is not null then return jsonb_build_object('ok', false, 'reason', 'desligada'); end if;
  v_key := public.phone_key_of(r.phone);
  if not public.valid_mobile(r.phone) then return jsonb_build_object('ok', false, 'reason', 'telefone'); end if;
  -- A mesma pessoa ou a mesma casa não conta.
  if v_key = k.phone_key or (char_length(public.norm(r.address)) > 5 and public.norm(r.address) = k.address)
     or (r.client_user is not null and exists (select 1 from public.booking_requests o where o.client_user = r.client_user and public.phone_key_of(o.phone) = k.phone_key)) then
    return jsonb_build_object('ok', false, 'reason', 'mesma_pessoa');
  end if;
  if exists (select 1 from public.client_promos where friend_key = v_key)
     or exists (select 1 from public.booking_requests o where o.id <> r.id and public.phone_key_of(o.phone) = v_key and o.status = 'aceito') then
    return jsonb_build_object('ok', false, 'reason', 'ja_cliente');
  end if;
  perform pg_advisory_xact_lock(hashtext('lustrei-promo-teto'));
  if public.promo_used() + 2 * v_amount > public.setting_int('promo_teto', 500) then return jsonb_build_object('ok', false, 'reason', 'limite'); end if;
  insert into public.client_promos (code, request_id, friend_key) values (k.code, r.id, v_key)
  on conflict (friend_key) do nothing returning id into v_promo;
  if v_promo is null then return jsonb_build_object('ok', false, 'reason', 'ja_cliente'); end if;
  insert into public.client_credits (promo_id, kind, phone_key, amount, status, expires_at) values
    (v_promo, 'amiga', v_key, v_amount, 'livre', now() + interval '60 days'),
    (v_promo, 'indicou', k.phone_key, v_amount, 'espera', null);
  return jsonb_build_object('ok', true, 'amount', v_amount);
end $$;

-- Faxina marcada: usa um crédito da cliente, se houver. Nunca atrapalha a marcação.
create or replace function public.promo_job_new() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c public.client_credits;
begin
  if exists (select 1 from public.booking_requests r where r.id = new.request_id and r.business_id is not null) then return new; end if;
  select * into c from public.client_credits
  where phone_key = public.phone_key_of(new.client_phone) and status = 'livre' and (expires_at is null or expires_at > now()) and amount < new.value
  order by expires_at nulls last, created_at limit 1 for update skip locked;
  if not found then return new; end if;
  update public.client_credits set status = 'reservado', job_id = new.id, pro = new.owner where id = c.id;
  update public.jobs set client_discount = c.amount where id = new.id;
  return new;
exception when others then
  raise warning 'promo_job_new: %', sqlerrm;
  return new;
end $$;
create trigger jobs_promo_new after insert on public.jobs for each row
  when (new.request_id is not null and new.status in ('esperando', 'confirmada')) execute function public.promo_job_new();

-- ---------- Repasse ----------
-- Fecha prêmios de 3 em 3 e libera para conferência o que couber no teto do mês.
create or replace function public.repasse_check() returns void
language plpgsql security definer set search_path = public as $$
declare
  need int := greatest(1, public.setting_int('promo_repasse_clientes', 3));
  v_pro uuid;
  v_prize uuid;
  z public.repasse_prizes;
begin
  perform pg_advisory_xact_lock(hashtext('lustrei-promo-teto'));
  loop
    select from_pro into v_pro from public.repasse_clients where prize_id is null group by from_pro having count(*) >= need limit 1;
    exit when v_pro is null;
    insert into public.repasse_prizes (pro, amount) values (v_pro, public.setting_int('plan_price', 59)) returning id into v_prize;
    update public.repasse_clients set prize_id = v_prize
    where id in (select id from public.repasse_clients where from_pro = v_pro and prize_id is null order by created_at limit need);
    v_pro := null;
  end loop;
  for z in select * from public.repasse_prizes where status = 'fila' order by created_at loop
    exit when public.promo_used() + z.amount > public.setting_int('promo_teto', 500);
    update public.repasse_prizes set status = 'conferir', counted_at = now() where id = z.id;
  end loop;
end $$;
revoke all on function public.repasse_check() from public, anon, authenticated;

create or replace function public.promo_job_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c public.client_credits;
  g public.client_credits;
  t public.job_transfers;
  v_key text := public.phone_key_of(new.client_phone);
  v_req uuid;
  gone boolean := new.status in ('falta', 'cancelada') or new.client_report is not distinct from 'nao_veio';
begin
  select * into c from public.client_credits where job_id = new.id for update;
  if found and c.pay_status is distinct from 'pago' then
    if gone then
      -- Não aconteceu: o crédito volta para a cliente.
      update public.client_credits set status = 'livre', job_id = null, pro = null, pay_status = null, used_at = null,
        expires_at = greatest(expires_at, now() + interval '30 days') where id = c.id;
      update public.jobs set client_discount = 0 where id = new.id;
    elsif new.status = 'paga' then
      update public.client_credits set status = 'usado', pro = new.owner, pay_status = 'a_pagar', used_at = coalesce(used_at, now()) where id = c.id;
    else
      update public.client_credits set status = 'reservado', pro = new.owner, pay_status = null, used_at = null where id = c.id;
    end if;
  end if;

  if new.status = 'paga' and old.status <> 'paga' and not gone then
    -- Primeira faxina da amiga feita: libera o crédito de quem indicou.
    if new.request_id is not null then
      update public.client_credits x set status = 'livre', expires_at = now() + interval '90 days'
      from public.client_promos p
      where x.promo_id = p.id and p.friend_key = v_key and x.kind = 'indicou' and x.status = 'espera'
      returning x.* into g;
      if found then
        select k.request_id into v_req from public.client_promos p join public.promo_codes k on k.code = p.code where p.id = g.promo_id;
        perform public.enqueue_email('promo_credito', g.id::text, public.request_client_email(v_req),
          jsonb_build_object('primeiro', (select public.first_name(name) from public.booking_requests where id = v_req),
                             'amiga', public.first_name(new.client_name), 'valor', g.amount, 'ate', g.expires_at));
      end if;
    -- Cliente própria da diarista, passada para a amiga e nova no Lustrei.
    elsif public.setting_int('promo_repasse', 0) = 1 and public.valid_mobile(new.client_phone) then
      select * into t from public.job_transfers where job_id = new.id and status = 'aceita' order by answered_at desc limit 1;
      if found and t.to_pro = new.owner
         and not exists (select 1 from public.booking_requests r where public.phone_key_of(r.phone) = v_key and r.created_at < t.created_at)
         and not exists (select 1 from public.profiles p where public.phone_key_of(p.phone) = v_key) then
        insert into public.repasse_clients (phone_key, job_id, client_name, from_pro, to_pro)
        values (v_key, new.id, new.client_name, t.from_pro, t.to_pro) on conflict (phone_key) do nothing;
        perform public.repasse_check();
      end if;
    end if;
  end if;
  return new;
exception when others then
  raise warning 'promo_job_change: %', sqlerrm;
  return new;
end $$;
create trigger jobs_promo_change after update of status, owner, client_report on public.jobs for each row
  when (old.status is distinct from new.status or old.owner is distinct from new.owner or old.client_report is distinct from new.client_report)
  execute function public.promo_job_change();

-- O que a diarista vê em Amigas da faxina.
create or replace function public.my_repasse() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'on', public.setting_int('promo_repasse', 0) = 1,
    'need', public.setting_int('promo_repasse_clientes', 3),
    'count', (select count(*) from public.repasse_clients where from_pro = auth.uid() and prize_id is null),
    'waiting', (select count(*) from public.repasse_prizes where pro = auth.uid() and status in ('fila', 'conferir', 'credito', 'enviando')),
    'given', (select count(*) from public.repasse_prizes where pro = auth.uid() and status = 'dado'));
$$;

-- ---------- Diarista indica diarista: regra nova ----------
alter table public.referrals add column rules int not null default 1 check (rules in (1, 2));
create table public.referral_payments (
  referred uuid not null references public.profiles (id) on delete cascade,
  ref text not null,
  created_at timestamptz not null default now(),
  primary key (referred, ref)
);
create table public.referral_bonuses (
  id uuid primary key default gen_random_uuid(),
  referrer uuid not null references public.profiles (id) on delete cascade,
  n int not null,
  amount numeric(8, 2) not null,
  status text not null default 'aguardando' check (status in ('aguardando', 'liberada', 'paga')),
  release_at timestamptz not null default now(),
  released_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (referrer, n)
);
alter table public.referral_payments enable row level security;
alter table public.referral_bonuses enable row level security;
revoke all on public.referral_payments, public.referral_bonuses from anon, authenticated;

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
  if me.partner_id is not null then
    return jsonb_build_object('ok', false, 'reason', 'ja_indicada');
  end if;
  if me.created_at < now() - interval '7 days' or me.paid_until is not null or me.stripe_customer_id is not null then
    return jsonb_build_object('ok', false, 'reason', 'conta_antiga');
  end if;
  select * into referrer from public.profiles
  where lower(slug) = lower(trim(coalesce(p_code, ''))) and name <> '';
  if not found or referrer.id = me.id then
    return jsonb_build_object('ok', false, 'reason', 'codigo_invalido');
  end if;

  insert into public.referrals (referrer, referred, rules) values (referrer.id, me.id, case when public.setting_int('promo_diaristas', 0) = 1 then 2 else 1 end)
  on conflict (referred) do nothing;
  update public.profiles
  set referred_by = referrer.id,
      trial_ends_at = greatest(trial_ends_at, created_at + make_interval(days => public.setting_int('referral_trial_days', 30)))
  where id = me.id;
  return jsonb_build_object('ok', true, 'referrer', split_part(referrer.name, ' ', 1));
end $$;

-- Servidor: cada mensalidade paga por uma indicada. true = já pode premiar quem indicou.
-- Regra antiga: na 1ª. Regra nova: na 2ª. O mesmo aviso repetido não conta duas vezes.
create or replace function public.referral_payment(p_referred uuid, p_ref text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.referrals;
begin
  select * into r from public.referrals where referred = p_referred for update;
  if not found then return false; end if;
  insert into public.referral_payments (referred, ref) values (p_referred, p_ref) on conflict do nothing;
  if r.rules = 1 then return true; end if;
  return (select count(*) >= 2 from public.referral_payments where referred = p_referred);
end $$;
revoke all on function public.referral_payment(uuid, text) from public, anon, authenticated;

-- Bônus na 3ª e na 5ª de cada cinco. O da 5ª sai no máximo uma vez por mês; o seguinte espera o mês virar.
create or replace function public.referral_bonus_check(p_referrer uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  total int;
  i int;
  bonus int := public.setting_int('promo_bonus', 30);
  v_at timestamptz;
  v_month timestamptz;
begin
  if bonus <= 0 then return; end if;
  perform 1 from public.profiles where id = p_referrer for update;
  select count(*) into total from public.referrals where referrer = p_referrer and rules = 2 and reward_kind = 'pix' and cash_status in ('liberada', 'paga');
  for i in 1..total loop
    continue when i % 5 not in (0, 3) or exists (select 1 from public.referral_bonuses where referrer = p_referrer and n = i);
    v_at := now();
    if i % 5 = 0 then
      select max(date_trunc('month', release_at at time zone 'America/Sao_Paulo')) at time zone 'America/Sao_Paulo' into v_month
      from public.referral_bonuses where referrer = p_referrer and n % 5 = 0;
      if v_month is not null then
        v_at := greatest(now(), (((v_month at time zone 'America/Sao_Paulo') + interval '1 month') at time zone 'America/Sao_Paulo'));
      end if;
    end if;
    insert into public.referral_bonuses (referrer, n, amount, release_at) values (p_referrer, i, bonus, v_at);
  end loop;
end $$;
revoke all on function public.referral_bonus_check(uuid) from public, anon, authenticated;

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
      if c.rules = 2 then perform public.referral_bonus_check(c.referrer); end if;
    end if;
  end loop;
  for c in
    update public.referral_bonuses b set status = 'liberada', released_at = now()
    where b.status = 'aguardando' and b.release_at <= now() returning b.*
  loop
    released := released + 1;
    perform public.enqueue_email('indicacao_bonus', c.id::text, public.user_email(c.referrer),
      jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = c.referrer), 'n', case when c.n % 5 = 0 then 5 else 3 end, 'valor', c.amount));
  end loop;
  return released;
end $$;
revoke all on function public.referral_release_cash() from public, anon, authenticated;

create or replace function public.my_referral_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'reward', p.referral_reward,
    'pix_key', p.pix_key,
    'cash', public.setting_int('referral_cash', 30),
    'promo', public.setting_int('promo_diaristas', 0) = 1,
    'bonus', public.setting_int('promo_bonus', 30),
    'done', (select count(*) from public.referrals r where r.referrer = p.id and r.rules = 2 and r.reward_kind = 'pix' and r.cash_status in ('liberada', 'paga')),
    'bonuses', coalesce((select jsonb_agg(jsonb_build_object('n', b.n, 'amount', b.amount, 'status', b.status, 'release_at', b.release_at) order by b.n)
                         from public.referral_bonuses b where b.referrer = p.id), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', split_part(f.name, ' ', 1),
        'created_at', r.created_at,
        'rewarded', r.rewarded_at is not null,
        'rules', r.rules,
        'payments', (select count(*) from public.referral_payments y where y.referred = r.referred),
        'kind', r.reward_kind,
        'amount', r.cash_amount,
        'status', r.cash_status,
        'release_at', r.release_at
      ) order by r.created_at desc)
      from public.referrals r join public.profiles f on f.id = r.referred
      where r.referrer = p.id), '[]'::jsonb))
  from public.profiles p where p.id = auth.uid();
$$;

create or replace function public.admin_referral_cash() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(row order by (row ->> 'to_pay')::numeric desc, row ->> 'name')
    from (
      select jsonb_build_object(
        'id', ref.id, 'name', ref.name, 'phone', ref.phone, 'pix_key', ref.pix_key,
        'to_pay', coalesce(sum(r.cash_amount) filter (where r.cash_status = 'liberada'), 0)
                  + coalesce((select sum(b.amount) from public.referral_bonuses b where b.referrer = ref.id and b.status = 'liberada'), 0),
        'waiting', coalesce(sum(r.cash_amount) filter (where r.cash_status = 'aguardando'), 0)
                  + coalesce((select sum(b.amount) from public.referral_bonuses b where b.referrer = ref.id and b.status = 'aguardando'), 0),
        'paid', coalesce(sum(r.cash_amount) filter (where r.cash_status = 'paga'), 0)
                  + coalesce((select sum(b.amount) from public.referral_bonuses b where b.referrer = ref.id and b.status = 'paga'), 0),
        'month_count', count(*) filter (where r.rewarded_at > date_trunc('month', now())),
        'items', jsonb_agg(jsonb_build_object('name', split_part(f.name, ' ', 1), 'amount', r.cash_amount, 'status', r.cash_status,
                   'release_at', r.release_at, 'reason', r.cancel_reason) order by r.rewarded_at desc)
                 || coalesce((select jsonb_agg(jsonb_build_object('name', 'Bônus da ' || b.n || 'ª', 'amount', b.amount, 'status', b.status,
                   'release_at', b.release_at, 'reason', null) order by b.n) from public.referral_bonuses b where b.referrer = ref.id), '[]'::jsonb)
      ) as row
      from public.referrals r
      join public.profiles ref on ref.id = r.referrer
      join public.profiles f on f.id = r.referred
      where r.reward_kind = 'pix'
      group by ref.id
    ) s), '[]'::jsonb);
end $$;

create or replace function public.admin_referral_pay(p_profile uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  ref public.profiles;
  total numeric;
  extra numeric;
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
  with paid as (
    update public.referral_bonuses set status = 'paga', paid_at = now()
    where referrer = p_profile and status = 'liberada'
    returning amount)
  select coalesce(sum(amount), 0) into extra from paid;
  total := total + extra;
  if total = 0 then raise exception 'indicacao_nada_a_pagar'; end if;
  mail := public.user_email(ref.id);
  if mail is not null then
    perform public.enqueue_email('indicacao_premio_pago', ref.id::text || ':' || extract(epoch from now())::bigint, mail,
      jsonb_build_object('primeiro', public.first_name(ref.name), 'valor', total, 'pix', ref.pix_key));
  end if;
  return total;
end $$;

-- ---------- Painel ----------
create or replace function public.admin_promos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object(
    'used', public.promo_used(),
    'friends', (select count(*) from public.client_promos),
    'friends_done', (select count(*) from public.client_credits where kind = 'indicou' and status in ('livre', 'reservado', 'usado')),
    'credits_open', (select coalesce(sum(amount), 0) from public.client_credits where status in ('espera', 'livre', 'reservado')),
    'handed', (select count(*) from public.repasse_clients),
    'to_pay', coalesce((
      select jsonb_agg(row order by row ->> 'name') from (
        select jsonb_build_object('id', p.id, 'name', p.name, 'phone', p.phone, 'pix_key', p.pix_key, 'total', sum(c.amount),
          'items', jsonb_agg(jsonb_build_object('client', public.first_name(j.client_name), 'date', j.date, 'amount', c.amount) order by j.date)) as row
        from public.client_credits c join public.profiles p on p.id = c.pro left join public.jobs j on j.id = c.job_id
        where c.pay_status = 'a_pagar' group by p.id) s), '[]'::jsonb),
    'prizes', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.id, 'name', p.name, 'phone', p.phone, 'status', z.status, 'created_at', z.created_at,
        'clients', (select jsonb_agg(jsonb_build_object('client', x.client_name, 'to', public.first_name(tp.name), 'at', x.created_at) order by x.created_at)
                    from public.repasse_clients x join public.profiles tp on tp.id = x.to_pro where x.prize_id = z.id)) order by z.created_at)
      from public.repasse_prizes z join public.profiles p on p.id = z.pro
      where z.status in ('fila', 'conferir', 'credito', 'enviando')), '[]'::jsonb));
end $$;

create or replace function public.admin_promo_pay(p_pro uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles;
  total numeric;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into p from public.profiles where id = p_pro;
  if not found then raise exception 'nao_encontrado'; end if;
  if coalesce(trim(p.pix_key), '') = '' then raise exception 'indicacao_sem_pix'; end if;
  with paid as (update public.client_credits set pay_status = 'pago', paid_at = now() where pro = p_pro and pay_status = 'a_pagar' returning amount)
  select coalesce(sum(amount), 0) into total from paid;
  if total = 0 then raise exception 'indicacao_nada_a_pagar'; end if;
  perform public.enqueue_email('promo_pix_pago', p.id::text || ':' || extract(epoch from now())::bigint, public.user_email(p.id),
    jsonb_build_object('primeiro', public.first_name(p.name), 'valor', total, 'pix', p.pix_key));
  return total;
end $$;

-- Mês grátis do repasse: quem paga no cartão ganha crédito no Stripe (cron /api/garantia); as outras, 30 dias na hora.
create or replace function public.admin_repasse_set(p_id uuid, p_ok boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  z public.repasse_prizes;
  p public.profiles;
  v_status text;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into z from public.repasse_prizes where id = p_id and status = 'conferir' for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not p_ok then
    update public.repasse_prizes set status = 'recusado', decided_at = now() where id = z.id;
    perform public.repasse_check();
    return 'recusado';
  end if;
  select * into p from public.profiles where id = z.pro;
  if p.stripe_subscription_id is not null then v_status := 'credito';
  else
    perform public.admin_give_days(p.id, 30);
    v_status := 'dado';
  end if;
  update public.repasse_prizes set status = v_status, decided_at = now() where id = z.id;
  perform public.enqueue_email('repasse_mes', z.id::text, public.user_email(p.id),
    jsonb_build_object('primeiro', public.first_name(p.name), 'cartao', v_status = 'credito'));
  return v_status;
end $$;

-- Só o servidor: pega um crédito por vez e diz se deu certo.
create or replace function public.repasse_credit_next() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  z public.repasse_prizes;
begin
  select * into z from public.repasse_prizes where status = 'credito' order by decided_at limit 1 for update skip locked;
  if not found then return null; end if;
  update public.repasse_prizes set status = 'enviando' where id = z.id;
  return jsonb_build_object('id', z.id, 'pro', z.pro, 'amount', z.amount);
end $$;
create or replace function public.repasse_credit_done(p_id uuid, p_ok boolean) returns void
language sql security definer set search_path = public as $$
  update public.repasse_prizes set status = case when p_ok then 'dado' else 'credito' end where id = p_id and status = 'enviando';
$$;
revoke all on function public.repasse_credit_next() from public, anon, authenticated;
revoke all on function public.repasse_credit_done(uuid, boolean) from public, anon, authenticated;
grant execute on function public.referral_payment(uuid, text), public.repasse_credit_next(), public.repasse_credit_done(uuid, boolean) to service_role;

-- Todo dia: vence crédito parado, devolve crédito de faxina apagada e tenta de novo os prêmios na fila.
create or replace function public.promo_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.client_credits set status = 'livre', pro = null, expires_at = greatest(expires_at, now() + interval '30 days') where status = 'reservado' and job_id is null;
  update public.client_credits set status = 'vencido' where status = 'livre' and expires_at < now();
  -- A amiga não usou: o crédito de quem indicou não chega a existir.
  update public.client_credits g set status = 'vencido' from public.client_credits a
  where g.kind = 'indicou' and g.status = 'espera' and a.promo_id = g.promo_id and a.kind = 'amiga' and a.status = 'vencido';
  perform public.repasse_check();
end $$;
revoke all on function public.promo_tick() from public, anon, authenticated;
select cron.schedule('lustrei-promocoes', '37 11 * * *', 'select public.promo_tick()');

-- Os e-mails de "agora é só pagar" mostram o valor já com o desconto.
create or replace function public.email_job_data(p_job uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(public.email_request_data(j.request_id), '{}'::jsonb) || jsonb_build_object(
    'job_id', j.id,
    'cliente', trim(j.client_name), 'cliente_primeiro', public.first_name(j.client_name),
    'diarista', trim(p.name), 'diarista_primeiro', public.first_name(p.name), 'slug', p.slug,
    'servico', coalesce(j.service, 'Faxina'),
    'data', j.date, 'hora', j.start_time, 'fim', j.end_time,
    'bairro', coalesce(j.neighborhood, ''), 'endereco', coalesce(j.address, ''),
    'valor', j.value, 'desconto', j.client_discount,
    'recebe', coalesce(j.receiver_name, ''), 'recebe_fone', coalesce(j.receiver_phone, ''),
    'combinado', exists (select 1 from public.booking_requests q join public.homes h on h.id = q.home_id where q.id = j.request_id and jsonb_array_length(h.items) > 0))
  from public.jobs j
  join public.profiles p on p.id = j.owner
  where j.id = p_job;
$$;

-- ---------- Permissões ----------
revoke all on function public.request_promo(uuid, uuid), public.client_promo_code(uuid, uuid), public.client_promo_info(text), public.client_promo_use(uuid, uuid, text) from public;
grant execute on function public.request_promo(uuid, uuid), public.client_promo_code(uuid, uuid), public.client_promo_info(text), public.client_promo_use(uuid, uuid, text) to anon, authenticated;
revoke all on function public.my_repasse(), public.admin_promos(), public.admin_promo_pay(uuid), public.admin_repasse_set(uuid, boolean) from public, anon;
grant execute on function public.my_repasse(), public.admin_promos(), public.admin_promo_pay(uuid), public.admin_repasse_set(uuid, boolean) to authenticated;
revoke all on function public.promo_job_new(), public.promo_job_change(), public.protect_job_discount() from public, anon, authenticated;
