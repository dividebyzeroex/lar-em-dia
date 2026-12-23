-- Painel completo: operar (pedidos, suspensão, dias grátis, telefones bloqueados, avaliações)
-- e personalizar (tipos de faxina, aviso no site, administradores).

-- ---------- Suspender diarista ----------
alter table public.profiles
  add column if not exists blocked_at timestamptz,
  add column if not exists blocked_reason text check (char_length(blocked_reason) <= 200);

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
end $$;

-- Suspensa não recebe pedidos, não responde e não aparece para clientes.
create or replace function public.plan_active(p public.profiles) returns boolean
language sql stable as $$
  select p.blocked_at is null and (
    (p.paid_until is not null and p.paid_until >= current_date)
    or (p.plan_status = 'trial' and p.trial_ends_at >= now()));
$$;

create or replace function public.admin_block_pro(p_id uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.profiles set blocked_at = now(), blocked_reason = left(trim(coalesce(p_reason, '')), 200) where id = p_id and blocked_at is null;
  if not found then return false; end if;
  update public.bids set status = 'retirado', updated_at = now() where owner = p_id and status = 'ativo';
  return true;
end $$;

create or replace function public.admin_unblock_pro(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.profiles set blocked_at = null, blocked_reason = null where id = p_id and blocked_at is not null;
  return found;
end $$;

-- Dias grátis: no teste, estende o teste; fora dele, estende o período pago.
create or replace function public.admin_give_days(p_id uuid, p_days int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles;
  in_trial boolean;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_days is null or p_days < 1 or p_days > 365 then raise exception 'dias_invalidos'; end if;
  select * into p from public.profiles where id = p_id;
  if not found then raise exception 'nao_encontrado'; end if;
  in_trial := p.plan_status = 'trial' and (p.paid_until is null or p.paid_until < current_date);
  if in_trial then
    update public.profiles set trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => p_days)
      where id = p_id returning * into p;
    return jsonb_build_object('kind', 'teste', 'until', (p.trial_ends_at at time zone 'America/Sao_Paulo')::date);
  end if;
  update public.profiles set paid_until = greatest(coalesce(paid_until, current_date - 1), current_date - 1) + p_days
    where id = p_id returning * into p;
  return jsonb_build_object('kind', 'pago', 'until', p.paid_until);
end $$;

-- ---------- Tipos de faxina ----------
alter table public.service_types add column if not exists active boolean not null default true;

create or replace function public.admin_save_service_type(
  p_id text, p_name text, p_description text, p_hours int, p_min_price numeric, p_sort int, p_active boolean
) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 or char_length(p_name) > 40 then raise exception 'nome_invalido'; end if;
  if p_hours < 1 or p_hours > 12 then raise exception 'horas_invalidas'; end if;
  if p_min_price < 20 or p_min_price > 5000 then raise exception 'preco_invalido'; end if;
  if not p_active and (select count(*) from public.service_types where active and id <> p_id) = 0 then raise exception 'ultimo_tipo'; end if;
  update public.service_types set
    name = trim(p_name), description = left(trim(coalesce(p_description, '')), 160), hours = p_hours,
    min_price = round(p_min_price), sort = coalesce(p_sort, sort), active = p_active
  where id = p_id;
  return found;
end $$;

-- ---------- Telefones bloqueados e tipos desligados ----------
create table if not exists public.blocked_phones (
  phone_key text primary key check (phone_key ~ '^\d{10,11}$'),
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now()
);
alter table public.blocked_phones enable row level security;

create or replace function public.phone_key_of(p text) returns text language sql immutable as $$
  select right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 11);
$$;

create or replace function public.check_new_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.blocked_phones b where b.phone_key = public.phone_key_of(new.phone)) then
    raise exception 'telefone_bloqueado';
  end if;
  if new.service_id is not null and exists (select 1 from public.service_types t where t.id = new.service_id and not t.active) then
    raise exception 'servico_indisponivel';
  end if;
  return new;
end $$;
drop trigger if exists booking_requests_check_new on public.booking_requests;
create trigger booking_requests_check_new before insert on public.booking_requests
  for each row execute function public.check_new_request();

create or replace function public.admin_blocked_phones() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(to_jsonb(b) order by b.created_at desc) from public.blocked_phones b), '[]'::jsonb);
end $$;

create or replace function public.admin_block_phone(p_phone text, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare k text := public.phone_key_of(p_phone);
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if k !~ '^\d{10,11}$' then raise exception 'telefone_invalido'; end if;
  insert into public.blocked_phones (phone_key, reason) values (k, left(trim(coalesce(p_reason, '')), 200))
    on conflict (phone_key) do update set reason = excluded.reason;
  -- Pedidos abertos desse telefone são cancelados.
  update public.bids set status = 'perdeu', updated_at = now()
    where status = 'ativo' and request_id in (select id from public.booking_requests where status = 'aberto' and public.phone_key_of(phone) = k);
  update public.booking_requests set status = 'cancelado' where status = 'aberto' and public.phone_key_of(phone) = k;
  return true;
end $$;

create or replace function public.admin_unblock_phone(p_phone text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  delete from public.blocked_phones where phone_key = public.phone_key_of(p_phone);
  return found;
end $$;

-- ---------- Pedidos: buscar e cancelar ----------
create or replace function public.admin_requests(p_filter text, p_query text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare qn text := public.norm(coalesce(p_query, ''));
        qd text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select r.id, r.created_at, r.name, r.phone, r.city, r.neighborhood, r.date, r.start_time, r.service, r.status,
             public.request_is_open(r) as is_open, coalesce(r.source, '') as source,
             (select count(*) from public.bids b where b.request_id = r.id and b.status in ('ativo', 'aceito')) as answers,
             (select p.name from public.profiles p where p.id = r.direct_to) as direct_pro,
             (select p.name from public.bids b join public.profiles p on p.id = b.owner where b.id = r.accepted_bid) as chosen_pro,
             r.value,
             (select j.status from public.jobs j where j.request_id = r.id order by j.created_at desc limit 1) as job_status,
             (select j.client_report from public.jobs j where j.request_id = r.id order by j.created_at desc limit 1) as client_report
      from public.booking_requests r
      where (coalesce(p_filter, 'todos') <> 'abertos' or public.request_is_open(r))
        and (qn = '' or public.norm(r.name) like '%' || qn || '%' or public.norm(r.city) like '%' || qn || '%'
             or public.norm(r.neighborhood) like '%' || qn || '%' or (length(qd) >= 4 and regexp_replace(r.phone, '\D', '', 'g') like '%' || qd || '%'))
      order by r.created_at desc
      limit 60
    ) x
  ), '[]'::jsonb);
end $$;

create or replace function public.admin_cancel_request(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.booking_requests set status = 'cancelado' where id = p_id and status = 'aberto';
  if not found then return false; end if;
  update public.bids set status = 'perdeu', updated_at = now() where request_id = p_id and status = 'ativo';
  return true;
end $$;

-- ---------- Avaliações: remover e devolver ----------
create table if not exists public.reviews_removed (
  id uuid primary key,
  data jsonb not null,
  removed_at timestamptz not null default now()
);
alter table public.reviews_removed enable row level security;

create or replace function public.admin_reviews(p_removed boolean) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_removed then
    return coalesce((select jsonb_agg(x.data || jsonb_build_object('removed_at', x.removed_at,
              'pro_name', (select p.name from public.profiles p where p.id = (x.data ->> 'owner')::uuid)) order by x.removed_at desc)
            from public.reviews_removed x), '[]'::jsonb);
  end if;
  return coalesce((select jsonb_agg(y order by y.created_at desc) from (
    select r.id, r.name, r.rating, r.quote, r.tags, r.created_at, p.name as pro_name, p.slug
    from public.reviews r join public.profiles p on p.id = r.owner
    order by r.created_at desc limit 80) y), '[]'::jsonb);
end $$;

create or replace function public.admin_remove_review(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  insert into public.reviews_removed (id, data) select r.id, to_jsonb(r) from public.reviews r where r.id = p_id
    on conflict (id) do update set data = excluded.data, removed_at = now();
  delete from public.reviews where id = p_id;
  return found;
end $$;

create or replace function public.admin_restore_review(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  insert into public.reviews select (jsonb_populate_record(null::public.reviews, x.data)).* from public.reviews_removed x where x.id = p_id
    on conflict (id) do nothing;
  delete from public.reviews_removed where id = p_id;
  return found;
end $$;

-- ---------- Aviso no site ----------
create table if not exists public.site_notices (
  audience text primary key check (audience in ('clientes', 'diaristas')),
  text text not null default '' check (char_length(text) <= 240),
  updated_at timestamptz not null default now()
);
alter table public.site_notices enable row level security;
drop policy if exists "todos leem avisos" on public.site_notices;
create policy "todos leem avisos" on public.site_notices for select using (true);
grant select on public.site_notices to anon, authenticated;

create or replace function public.admin_set_notice(p_audience text, p_text text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  insert into public.site_notices (audience, text, updated_at) values (p_audience, left(trim(coalesce(p_text, '')), 240), now())
    on conflict (audience) do update set text = excluded.text, updated_at = now();
  return true;
end $$;

-- ---------- Administradores ----------
create or replace function public.admin_admins() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('email', a.email, 'created_at', a.created_at,
            'me', a.email = lower(coalesce(auth.jwt() ->> 'email', '')),
            'has_account', exists (select 1 from auth.users u where lower(u.email) = a.email)) order by a.created_at)
          from public.admins a), '[]'::jsonb);
end $$;

create or replace function public.admin_add_admin(p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalido'; end if;
  insert into public.admins (email) values (e) on conflict do nothing;
  return found;
end $$;

create or replace function public.admin_remove_admin(p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if e = lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'nao_pode_se_remover'; end if;
  delete from public.admins where email = e;
  return found;
end $$;

-- ---------- Lista de diaristas com suspensão ----------
CREATE OR REPLACE FUNCTION public.admin_pros()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select
        p.id,
        p.name,
        p.phone,
        u.email,
        p.city,
        p.slug,
        p.created_at,
        p.plan_status,
        p.trial_ends_at,
        p.paid_until,
        p.guarantee_status,
        p.guarantee_end,
        p.blocked_at,
        p.blocked_reason,
        coalesce(p.source, case when p.referred_by is not null then 'indicacao' end, 'direto') as channel,
        case
          when p.blocked_at is not null then 'suspensa'
          when p.name = '' then 'incompleto'
          when p.plan_status = 'overdue' then 'atrasada'
          when p.plan_status = 'canceled' and not (p.paid_until is not null and p.paid_until >= current_date) then 'cancelou'
          when p.paid_until is not null and p.paid_until >= current_date then 'pagante'
          when p.plan_status = 'trial' and p.trial_ends_at >= now() then 'teste'
          else 'teste_acabou'
        end as situation,
        (select count(*) from public.jobs j where j.owner = p.id and (j.status = 'paga' or (j.status = 'confirmada' and j.date < current_date))) as jobs_done,
        (select count(*) from public.jobs j where j.owner = p.id and j.request_id is not null and (j.status = 'paga' or (j.status = 'confirmada' and j.date < current_date))) as jobs_done_lustrei,
        (select count(*) from public.jobs j where j.owner = p.id and j.status in ('esperando', 'confirmada') and j.date >= current_date) as jobs_upcoming,
        (select coalesce(sum(j.value), 0) from public.jobs j where j.owner = p.id and j.status = 'paga') as received,
        (select count(*) from public.bids b where b.owner = p.id and b.created_at >= now() - interval '30 days') as answers_30d,
        (select max(b.created_at) from public.bids b where b.owner = p.id) as last_answer
      from public.profiles p
      left join auth.users u on u.id = p.id
    ) x
  ), '[]'::jsonb);
end $function$
;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_block_pro(uuid,text)', 'admin_unblock_pro(uuid)', 'admin_give_days(uuid,int)',
    'admin_save_service_type(text,text,text,int,numeric,int,boolean)',
    'admin_blocked_phones()', 'admin_block_phone(text,text)', 'admin_unblock_phone(text)',
    'admin_requests(text,text)', 'admin_cancel_request(uuid)',
    'admin_reviews(boolean)', 'admin_remove_review(uuid)', 'admin_restore_review(uuid)',
    'admin_set_notice(text,text)', 'admin_admins()', 'admin_add_admin(text)', 'admin_remove_admin(text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
