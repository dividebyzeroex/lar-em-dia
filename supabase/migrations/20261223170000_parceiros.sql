-- Empresas parceiras (condomínios, administradoras, imobiliárias...): indicam diaristas
-- e ganham uma parte da primeira mensalidade de cada uma.
-- * Parceiro se cadastra (e-mail + PIN), a equipe aprova e define a %.
-- * Link lustrei.com.br/p/<código>: a diarista que se cadastra por ele fica ligada ao parceiro
--   e ganha os dias grátis do convite.
-- * Primeira mensalidade paga (início da garantia): comissão "aguardando".
-- * Fim da garantia sem devolução e com a diarista em atividade: comissão "liberada"
--   (rate% do plano; rate_after10% a partir da 10ª diarista do parceiro).
-- * A equipe paga por Pix e marca como paga no painel.

-- Valor do plano usado para calcular a comissão (o mesmo da cobrança: R$ 59).
alter table public.app_settings drop constraint if exists app_settings_key_check;
alter table public.app_settings add constraint app_settings_key_check check (key in ('trial_days', 'referral_trial_days', 'plan_price'));
insert into public.app_settings (key, value) values ('plan_price', 59) on conflict (key) do nothing;

create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{2,38}[a-z0-9]$'),
  kind text not null check (kind in ('condominio', 'administradora', 'imobiliaria', 'construtora', 'curso', 'associacao', 'loja', 'outro')),
  company_name text not null check (char_length(company_name) between 2 and 120),
  cnpj text not null default '' check (cnpj ~ '^([0-9]{14})?$'),
  contact_name text not null check (char_length(contact_name) between 2 and 80),
  phone text not null default '' check (char_length(phone) <= 20),
  email text not null default '',
  city text not null default '' check (char_length(city) <= 60),
  pix_key text not null default '' check (char_length(pix_key) <= 120),
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'recusado', 'pausado')),
  rate numeric(5, 2) not null default 50 check (rate between 0 and 200),
  rate_after10 numeric(5, 2) not null default 100 check (rate_after10 between 0 and 200),
  notes text not null default '',
  terms_accepted_at timestamptz not null default now(),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.partners enable row level security;

alter table public.profiles add column if not exists partner_id uuid references public.partners(id) on delete set null;
alter table public.profiles add column if not exists partner_at timestamptz;

create table if not exists public.partner_payouts (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete cascade,
  amount numeric(10, 2) not null,
  note text not null default '',
  paid_by text not null default '',
  paid_at timestamptz not null default now()
);
alter table public.partner_payouts enable row level security;

create table if not exists public.partner_commissions (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete cascade,
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  status text not null default 'aguardando' check (status in ('aguardando', 'liberada', 'paga', 'cancelada')),
  amount numeric(10, 2),
  rate numeric(5, 2),
  first_paid_at timestamptz not null default now(),
  release_at timestamptz not null,
  released_at timestamptz,
  cancel_reason text,
  payout_id uuid references public.partner_payouts(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists partner_commissions_partner_idx on public.partner_commissions (partner_id, status);
alter table public.partner_commissions enable row level security;

-- Só o próprio banco (funções do Lustrei) muda o parceiro de uma diarista.
create or replace function public.protect_partner_column() returns trigger
language plpgsql as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.partner_id := null;
    new.partner_at := null;
  else
    new.partner_id := old.partner_id;
    new.partner_at := old.partner_at;
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_partner on public.profiles;
create trigger profiles_protect_partner before insert or update on public.profiles
for each row execute function public.protect_partner_column();

-- Código do link a partir do nome da empresa (edificio-aurora, edificio-aurora-2...).
create or replace function public.partner_new_code(p_name text) returns text
language plpgsql stable set search_path = public as $$
declare
  base text := trim(both '-' from regexp_replace(public.norm(p_name), '[^a-z0-9]+', '-', 'g'));
  candidate text;
  n int := 1;
begin
  base := left(coalesce(nullif(base, ''), 'parceiro'), 32);
  if char_length(base) < 4 then base := base || '-lustrei'; end if;
  candidate := base;
  while exists (select 1 from public.partners where code = candidate) or exists (select 1 from public.profiles where lower(slug) = candidate) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  return candidate;
end $$;

-- Cadastro da empresa (precisa estar logada com e-mail e PIN).
create or replace function public.partner_register(
  p_kind text, p_company text, p_cnpj text, p_contact text, p_phone text, p_city text, p_pix_key text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  row public.partners;
  digits text := regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g');
begin
  if me is null then raise exception 'parceiro_sem_login'; end if;
  if exists (select 1 from public.partners where user_id = me) then raise exception 'parceiro_ja_existe'; end if;
  if char_length(trim(coalesce(p_company, ''))) < 2 then raise exception 'parceiro_nome_invalido'; end if;
  if char_length(trim(coalesce(p_contact, ''))) < 2 then raise exception 'parceiro_contato_invalido'; end if;
  if digits <> '' and char_length(digits) <> 14 then raise exception 'parceiro_cnpj_invalido'; end if;
  if char_length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 10 then raise exception 'parceiro_telefone_invalido'; end if;
  if char_length(trim(coalesce(p_pix_key, ''))) < 5 then raise exception 'parceiro_pix_invalido'; end if;
  insert into public.partners (user_id, code, kind, company_name, cnpj, contact_name, phone, email, city, pix_key)
  values (me, public.partner_new_code(p_company), p_kind, trim(p_company), digits, trim(p_contact), trim(p_phone),
          coalesce(public.user_email(me), ''), public.canon_city(coalesce(p_city, '')), trim(p_pix_key))
  returning * into row;
  return jsonb_build_object('id', row.id, 'code', row.code);
end $$;
grant execute on function public.partner_register(text, text, text, text, text, text, text) to authenticated;

-- Página do convite: nome do parceiro (só aprovado).
create or replace function public.partner_public(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', company_name, 'kind', kind, 'city', city)
  from public.partners where code = lower(trim(coalesce(p_code, ''))) and status = 'aprovado';
$$;
grant execute on function public.partner_public(text) to anon, authenticated;

-- Diarista nova que veio pelo link do parceiro.
create or replace function public.claim_partner(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  partner public.partners;
begin
  if auth.uid() is null then raise exception 'sem_perfil'; end if;
  select * into me from public.profiles where id = auth.uid() for update;
  if not found then raise exception 'sem_perfil'; end if;
  if me.partner_id is not null then return jsonb_build_object('ok', true, 'already', true); end if;
  if me.referred_by is not null then return jsonb_build_object('ok', false, 'reason', 'ja_indicada'); end if;
  if me.created_at < now() - interval '7 days' or me.paid_until is not null or me.stripe_customer_id is not null then
    return jsonb_build_object('ok', false, 'reason', 'conta_antiga');
  end if;
  select * into partner from public.partners where code = lower(trim(coalesce(p_code, ''))) and status = 'aprovado';
  if not found or partner.user_id = me.id then return jsonb_build_object('ok', false, 'reason', 'codigo_invalido'); end if;
  update public.profiles
  set partner_id = partner.id, partner_at = now(),
      trial_ends_at = greatest(trial_ends_at, created_at + make_interval(days => public.setting_int('referral_trial_days', 30)))
  where id = me.id;
  if partner.email <> '' then
    perform public.enqueue_email('parceiro_nova_indicada', me.id::text, partner.email,
      jsonb_build_object('empresa', partner.company_name, 'contato', public.first_name(partner.contact_name), 'diarista', public.first_name(me.name)));
  end if;
  return jsonb_build_object('ok', true, 'partner', partner.company_name);
end $$;
grant execute on function public.claim_partner(text) to authenticated;

-- Quem já veio por parceiro não entra também como indicação de colega.
create or replace function public.claim_referral(p_code text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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

  insert into public.referrals (referrer, referred) values (referrer.id, me.id)
  on conflict (referred) do nothing;
  update public.profiles
  set referred_by = referrer.id,
      trial_ends_at = greatest(trial_ends_at, created_at + make_interval(days => public.setting_int('referral_trial_days', 30)))
  where id = me.id;
  return jsonb_build_object('ok', true, 'referrer', split_part(referrer.name, ' ', 1));
end $function$;

-- Primeira mensalidade paga (começa a garantia): comissão aguardando o fim da garantia.
create or replace function public.partner_on_first_payment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.partner_id is not null and old.guarantee_status is null and new.guarantee_status = 'aguardando' then
    insert into public.partner_commissions (partner_id, profile_id, release_at)
    values (new.partner_id, new.id, coalesce(new.guarantee_end, now() + interval '31 days') + interval '1 day')
    on conflict (profile_id) do nothing;
  end if;
  return new;
exception when others then
  raise warning '[parceiro] %', sqlerrm;
  return new;
end $$;
drop trigger if exists profiles_partner_payment on public.profiles;
create trigger profiles_partner_payment after update of guarantee_status on public.profiles
for each row execute function public.partner_on_first_payment();

-- Todo dia: libera (ou cancela) as comissões cuja garantia terminou.
create or replace function public.partner_release_commissions() returns int
language plpgsql security definer set search_path = public as $$
declare
  c record;
  done_count int;
  use_rate numeric;
  released int := 0;
  price numeric := public.setting_int('plan_price', 59);
begin
  for c in
    select pc.*, p.guarantee_status, p.name as pro_name, pa.rate as p_rate, pa.rate_after10 as p_rate10,
           pa.email as p_email, pa.company_name, pa.contact_name,
           exists (select 1 from public.bids b where b.owner = p.id) or exists (select 1 from public.jobs j where j.owner = p.id) as active
    from public.partner_commissions pc
    join public.profiles p on p.id = pc.profile_id
    join public.partners pa on pa.id = pc.partner_id
    where pc.status = 'aguardando' and pc.release_at <= now()
    order by pc.first_paid_at
  loop
    if c.guarantee_status = 'devolvido' then
      update public.partner_commissions set status = 'cancelada', cancel_reason = 'garantia_devolvida' where id = c.id;
    elsif c.guarantee_status = 'aguardando' then
      continue; -- a garantia ainda não foi conferida
    elsif not c.active then
      if c.release_at < now() - interval '60 days' then
        update public.partner_commissions set status = 'cancelada', cancel_reason = 'sem_atividade' where id = c.id;
      end if;
    else
      select count(*) into done_count from public.partner_commissions
      where partner_id = c.partner_id and status in ('liberada', 'paga');
      use_rate := case when done_count >= 9 then c.p_rate10 else c.p_rate end;
      update public.partner_commissions
      set status = 'liberada', rate = use_rate, amount = round(price * use_rate / 100, 2), released_at = now()
      where id = c.id;
      released := released + 1;
      if c.p_email <> '' then
        perform public.enqueue_email('parceiro_comissao_liberada', c.id::text, c.p_email,
          jsonb_build_object('empresa', c.company_name, 'contato', public.first_name(c.contact_name),
            'diarista', public.first_name(c.pro_name), 'valor', round(price * use_rate / 100, 2)));
      end if;
    end if;
  end loop;
  return released;
end $$;
revoke all on function public.partner_release_commissions() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'lustrei-parceiros-comissoes';
select cron.schedule('lustrei-parceiros-comissoes', '17 11 * * *', 'select public.partner_release_commissions()');

-- Situação de cada diarista indicada, como o parceiro vê.
create or replace function public.partner_pro_stage(p public.profiles, c public.partner_commissions) returns text
language sql stable set search_path = public as $$
  select case
    when c.id is not null then c.status
    when p.paid_until is not null then 'pagou'
    when p.name <> '' and coalesce(p.trial_ends_at, now()) >= now() then 'em_teste'
    else 'cadastrou'
  end;
$$;

-- Painel do parceiro.
create or replace function public.partner_me() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pa public.partners;
begin
  select * into pa from public.partners where user_id = auth.uid();
  if not found then return null; end if;
  return jsonb_build_object(
    'id', pa.id, 'code', pa.code, 'kind', pa.kind, 'company_name', pa.company_name, 'contact_name', pa.contact_name,
    'cnpj', pa.cnpj, 'phone', pa.phone, 'email', pa.email, 'city', pa.city, 'pix_key', pa.pix_key,
    'status', pa.status, 'rate', pa.rate, 'rate_after10', pa.rate_after10, 'created_at', pa.created_at,
    'plan_price', public.setting_int('plan_price', 59),
    'pros', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(split_part(p.name, ' ', 1), ''), 'Cadastro em andamento'),
        'since', p.partner_at,
        'stage', public.partner_pro_stage(p, c),
        'amount', c.amount,
        'release_at', c.release_at
      ) order by p.partner_at desc)
      from public.profiles p left join public.partner_commissions c on c.profile_id = p.id
      where p.partner_id = pa.id), '[]'::jsonb),
    'totals', jsonb_build_object(
      'aguardando', (select count(*) from public.partner_commissions where partner_id = pa.id and status = 'aguardando'),
      'liberado', coalesce((select sum(amount) from public.partner_commissions where partner_id = pa.id and status = 'liberada'), 0),
      'pago', coalesce((select sum(amount) from public.partner_payouts where partner_id = pa.id), 0),
      'pagantes', (select count(*) from public.partner_commissions where partner_id = pa.id and status in ('liberada', 'paga'))
    ),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'paid_at', paid_at) order by paid_at desc)
                         from public.partner_payouts where partner_id = pa.id), '[]'::jsonb)
  );
end $$;
grant execute on function public.partner_me() to authenticated;

-- Painel do Lustrei: parceiros, com as indicadas e o que há para pagar.
create or replace function public.admin_partners() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', pa.id, 'code', pa.code, 'kind', pa.kind, 'company_name', pa.company_name, 'cnpj', pa.cnpj,
      'contact_name', pa.contact_name, 'phone', pa.phone, 'email', pa.email, 'city', pa.city, 'pix_key', pa.pix_key,
      'status', pa.status, 'rate', pa.rate, 'rate_after10', pa.rate_after10, 'notes', pa.notes,
      'created_at', pa.created_at, 'approved_at', pa.approved_at,
      'pros', (select count(*) from public.profiles p where p.partner_id = pa.id),
      'paying', (select count(*) from public.partner_commissions c where c.partner_id = pa.id and c.status in ('aguardando', 'liberada', 'paga')),
      'waiting', (select count(*) from public.partner_commissions c where c.partner_id = pa.id and c.status = 'aguardando'),
      'to_pay', coalesce((select sum(amount) from public.partner_commissions c where c.partner_id = pa.id and c.status = 'liberada'), 0),
      'paid', coalesce((select sum(amount) from public.partner_payouts o where o.partner_id = pa.id), 0),
      'list', coalesce((
        select jsonb_agg(jsonb_build_object('name', p.name, 'slug', p.slug, 'since', p.partner_at, 'stage', public.partner_pro_stage(p, c), 'amount', c.amount, 'reason', c.cancel_reason) order by p.partner_at desc)
        from public.profiles p left join public.partner_commissions c on c.profile_id = p.id where p.partner_id = pa.id), '[]'::jsonb)
    ) order by (pa.status = 'pendente') desc, pa.created_at desc)
    from public.partners pa), '[]'::jsonb);
end $$;

create or replace function public.admin_partner_set(p_id uuid, p_status text, p_rate numeric, p_rate_after10 numeric, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
declare
  pa public.partners;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_status not in ('pendente', 'aprovado', 'recusado', 'pausado') then raise exception 'parceiro_status_invalido'; end if;
  if p_rate < 0 or p_rate > 200 or p_rate_after10 < 0 or p_rate_after10 > 200 then raise exception 'parceiro_taxa_invalida'; end if;
  select * into pa from public.partners where id = p_id for update;
  if not found then raise exception 'parceiro_nao_encontrado'; end if;
  update public.partners
  set status = p_status, rate = p_rate, rate_after10 = p_rate_after10, notes = coalesce(p_notes, ''),
      approved_at = case when p_status = 'aprovado' then coalesce(approved_at, now()) else approved_at end
  where id = p_id;
  if p_status = 'aprovado' and pa.status <> 'aprovado' and pa.approved_at is null and pa.email <> '' then
    perform public.enqueue_email('parceiro_aprovado', pa.id::text, pa.email,
      jsonb_build_object('empresa', pa.company_name, 'contato', public.first_name(pa.contact_name), 'codigo', pa.code,
                         'taxa', p_rate, 'taxa10', p_rate_after10, 'preco', public.setting_int('plan_price', 59)));
  end if;
end $$;

-- Pagou o parceiro por Pix: tudo o que estava liberado vira pago.
create or replace function public.admin_partner_pay(p_id uuid, p_note text) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  pa public.partners;
  total numeric;
  payout uuid;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into pa from public.partners where id = p_id for update;
  if not found then raise exception 'parceiro_nao_encontrado'; end if;
  select coalesce(sum(amount), 0) into total from public.partner_commissions where partner_id = p_id and status = 'liberada';
  if total <= 0 then raise exception 'parceiro_nada_a_pagar'; end if;
  insert into public.partner_payouts (partner_id, amount, note, paid_by)
  values (p_id, total, coalesce(p_note, ''), coalesce(auth.jwt() ->> 'email', ''))
  returning id into payout;
  update public.partner_commissions set status = 'paga', payout_id = payout where partner_id = p_id and status = 'liberada';
  if pa.email <> '' then
    perform public.enqueue_email('parceiro_pagamento', payout::text, pa.email,
      jsonb_build_object('empresa', pa.company_name, 'contato', public.first_name(pa.contact_name), 'valor', total, 'pix', pa.pix_key));
  end if;
  return total;
end $$;

revoke all on function public.admin_partners() from public, anon;
revoke all on function public.admin_partner_set(uuid, text, numeric, numeric, text) from public, anon;
revoke all on function public.admin_partner_pay(uuid, text) from public, anon;
grant execute on function public.admin_partners() to authenticated;
grant execute on function public.admin_partner_set(uuid, text, numeric, numeric, text) to authenticated;
grant execute on function public.admin_partner_pay(uuid, text) to authenticated;

-- E-mail para a equipe e para a empresa quando chega um cadastro.
create or replace function public.partner_on_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  d jsonb := jsonb_build_object('empresa', new.company_name, 'contato', public.first_name(new.contact_name), 'nome_contato', new.contact_name,
    'tipo', new.kind, 'telefone', new.phone, 'email', new.email, 'cidade', new.city, 'cnpj', new.cnpj);
begin
  perform public.enqueue_email('admin_novo_parceiro', new.id::text, public.admin_inbox(), d);
  if new.email <> '' then perform public.enqueue_email('parceiro_recebido', new.id::text, new.email, d); end if;
  return new;
exception when others then
  raise warning '[parceiro] %', sqlerrm;
  return new;
end $$;
drop trigger if exists partners_email on public.partners;
create trigger partners_email after insert on public.partners for each row execute function public.partner_on_insert();

revoke all on function public.partner_on_insert() from public, anon, authenticated;
revoke all on function public.partner_on_first_payment() from public, anon, authenticated;
