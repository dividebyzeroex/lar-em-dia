-- "Minha diarista fixa": a cliente chama a diarista de que gostou para toda semana ou a cada 15 dias, e o sistema marca as datas.
-- "Combinado da casa": o que fazer em cada cômodo, guardado para sempre, com marcação do que ficou pronto e fotos se a cliente deixar.

create table if not exists public.homes (
  id uuid primary key default gen_random_uuid(),
  client_user uuid references public.client_accounts (id) on delete cascade,
  neighborhood text not null default '',
  items jsonb not null default '[]',
  care jsonb not null default '[]',
  access text not null default '' check (char_length(access) <= 300),
  photos_ok boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists homes_client on public.homes (client_user) where client_user is not null;

create table if not exists public.fixed_plans (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  origin_request uuid references public.booking_requests (id) on delete set null,
  client_token uuid not null,
  client_user uuid references public.client_accounts (id) on delete set null,
  home_id uuid references public.homes (id) on delete set null,
  name text not null,
  phone text not null,
  city text not null default '',
  neighborhood text not null default '',
  address text not null default '',
  service_id text references public.service_types (id),
  size text not null default '',
  rooms integer not null default 1,
  notes text not null default '',
  details jsonb not null default '{}',
  every_days integer not null check (every_days in (7, 14)),
  first_date date not null,
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null check (end_time ~ '^\d{2}:\d{2}$'),
  value numeric not null check (value > 0),
  status text not null default 'convite' check (status in ('convite', 'ativa', 'recusada', 'vencida', 'encerrada')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  ended_by text check (ended_by in ('cliente', 'diarista', 'equipe'))
);
create unique index if not exists fixed_plans_live on public.fixed_plans (owner, public.phone_key(phone)) where status in ('convite', 'ativa');
create index if not exists fixed_plans_origin on public.fixed_plans (origin_request);

create table if not exists public.fixed_dates (
  plan_id uuid not null references public.fixed_plans (id) on delete cascade,
  date date not null,
  status text not null check (status in ('marcada', 'pulada', 'sem_vaga')),
  request_id uuid references public.booking_requests (id) on delete set null,
  primary key (plan_id, date)
);

alter table public.booking_requests add column if not exists plan_id uuid references public.fixed_plans (id) on delete set null;
alter table public.booking_requests add column if not exists home_id uuid references public.homes (id) on delete set null;
alter table public.jobs add column if not exists plan_id uuid references public.fixed_plans (id) on delete set null;
create index if not exists booking_requests_plan on public.booking_requests (plan_id) where plan_id is not null;

create table if not exists public.job_home (
  job_id uuid primary key references public.jobs (id) on delete cascade,
  items jsonb not null default '[]',
  done jsonb not null default '[]',
  note text not null default '' check (char_length(note) <= 300),
  updated_at timestamptz not null default now()
);
create table if not exists public.job_photos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  moment text not null check (moment in ('antes', 'depois')),
  path text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists job_photos_job on public.job_photos (job_id);
-- Arquivos que perderam o registro: a rotina diária apaga do armazenamento.
create table if not exists public.photo_trash (path text primary key, created_at timestamptz not null default now());

alter table public.homes enable row level security;
alter table public.fixed_plans enable row level security;
alter table public.fixed_dates enable row level security;
alter table public.job_home enable row level security;
alter table public.job_photos enable row level security;
alter table public.photo_trash enable row level security;
revoke all on public.homes, public.fixed_plans, public.fixed_dates, public.job_home, public.job_photos, public.photo_trash from anon, authenticated;

-- Fotos: guardadas em pasta fechada, só o servidor lê e grava.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-faxina', 'fotos-faxina', false, 1500000, array['image/jpeg'])
on conflict (id) do nothing;

create or replace function public.quiet() returns boolean
language sql stable set search_path = public as $$ select coalesce(current_setting('lustrei.quiet', true), '') = '1' $$;

-- Datas criadas pela diarista fixa não mandam um e-mail cada: vai um resumo só.

CREATE OR REPLACE FUNCTION public.email_on_job()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d jsonb;
  client_mail text;
  pro_mail text := public.user_email(new.owner);
begin
  if new.request_id is null or public.quiet() then return new; end if;
  client_mail := public.request_client_email(new.request_id);
  d := public.email_job_data(new.id);

  if tg_op = 'INSERT' then
    if new.status in ('esperando', 'confirmada') then
      perform public.enqueue_email('agendado_cliente', new.id::text, client_mail, d);
      perform public.enqueue_email('agendado_diarista', new.id::text, pro_mail, d);
    end if;
    return new;
  end if;

  -- Faxina passada para uma amiga: a nova diarista recebe a confirmação.
  if new.owner <> old.owner and new.status in ('esperando', 'confirmada') then
    perform public.enqueue_email('agendado_diarista', new.id::text, pro_mail, d);
    perform public.enqueue_email('troca_diarista', new.id || ':' || new.owner, client_mail, d);
  end if;
  if new.status = 'cancelada' and old.status in ('esperando', 'confirmada') then
    perform public.enqueue_email('cancelado_cliente', new.id::text, client_mail, d);
    perform public.enqueue_email('cancelado_diarista', new.id::text, pro_mail, d);
  end if;
  if (new.status = 'paga' and old.status is distinct from 'paga')
     or (new.client_report = 'feita' and old.client_report is distinct from 'feita') then
    if not exists (select 1 from public.reviews v where v.request_id = new.request_id) then
      perform public.enqueue_email('finalizado_cliente', new.id::text, client_mail, d);
    end if;
  end if;
  return new;
exception when others then
  raise warning 'email_on_job: %', sqlerrm;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.email_on_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if public.quiet() then return new; end if;
  if new.status = 'cancelado' and old.status = 'aberto' then
    perform public.enqueue_email('pedido_cancelado', new.id::text, public.request_client_email(new.id), public.email_request_data(new.id));
  end if;
  return new;
exception when others then
  raise warning 'email_on_request: %', sqlerrm;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.email_on_new_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  pro public.profiles;
  d jsonb;
  first_time boolean;
begin
  select * into r from public.booking_requests where id = new.id;
  if not found or (r.plan_id is not null and r.status = 'aceito') then return null; end if;
  d := public.email_request_data(r.id);
  if r.direct_to is not null then
    select * into pro from public.profiles where id = r.direct_to;
    d := d || jsonb_build_object('diarista', trim(pro.name), 'diarista_primeiro', public.first_name(pro.name));
    perform public.enqueue_email('pedido_direto', r.id::text, public.user_email(r.direct_to), d - 'token');
  end if;
  perform public.enqueue_email('pedido_recebido', r.id::text, public.user_email(r.client_user), d);
  -- A equipe recebe todo pedido, com quantas diaristas dá para avisar.
  first_time := not exists (select 1 from public.booking_requests x
                            where x.id <> r.id and public.phone_key(x.phone) = public.phone_key(r.phone));
  perform public.enqueue_email(case when first_time then 'admin_novo_cliente' else 'admin_novo_pedido' end, r.id::text, public.admin_inbox(),
    (d - 'token') || jsonb_build_object('telefone', r.phone, 'diaristas', cardinality(public.push_targets_for_request(r.id, 0))));
  return null;
exception when others then
  raise warning 'email_on_new_request: %', sqlerrm;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.email_job_data(p_job uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(public.email_request_data(j.request_id), '{}'::jsonb) || jsonb_build_object(
    'job_id', j.id,
    'cliente', trim(j.client_name), 'cliente_primeiro', public.first_name(j.client_name),
    'diarista', trim(p.name), 'diarista_primeiro', public.first_name(p.name), 'slug', p.slug,
    'servico', coalesce(j.service, 'Faxina'),
    'data', j.date, 'hora', j.start_time, 'fim', j.end_time,
    'bairro', coalesce(j.neighborhood, ''), 'endereco', coalesce(j.address, ''),
    'valor', j.value,
    'combinado', exists (select 1 from public.booking_requests q join public.homes h on h.id = q.home_id where q.id = j.request_id and jsonb_array_length(h.items) > 0))
  from public.jobs j
  join public.profiles p on p.id = j.owner
  where j.id = p_job;
$function$;

CREATE OR REPLACE FUNCTION public.my_requests()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'token', r.client_token,
    'date', r.date,
    'start_time', r.start_time,
    'service', t.name,
    'service_id', r.service_id,
    'neighborhood', r.neighborhood,
    'plan_id', r.plan_id,
    'status', case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end,
    'value', r.value,
    'pro_name', split_part(coalesce(p.name, ''), ' ', 1),
    'job_status', j.status,
    'reviewed', exists (select 1 from public.reviews v where v.request_id = r.id),
    'created_at', r.created_at
  ) order by r.date desc, r.created_at desc), '[]'::jsonb)
  from public.booking_requests r
  join public.service_types t on t.id = r.service_id
  left join public.profiles p on p.id = r.owner
  left join public.jobs j on j.request_id = r.id
  where r.client_user = auth.uid();
$function$;

-- Pedido novo de quem tem conta já nasce com o combinado da mesma casa.

CREATE OR REPLACE FUNCTION public.link_request_to_client()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  new.client_user := case
    when auth.uid() is not null and exists (select 1 from public.client_accounts where id = auth.uid()) then auth.uid()
    else null
  end;
  if new.client_user is not null and new.home_id is null then
    new.home_id := (select h.id from public.homes h where h.client_user = new.client_user and public.norm(h.neighborhood) = public.norm(new.neighborhood)
                    order by h.updated_at desc limit 1);
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.protect_job_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then return new; end if;
  if tg_op = 'UPDATE' then
    new.request_id := old.request_id;
    new.plan_id := old.plan_id;
  elsif new.request_id is not null
    and not exists (select 1 from public.booking_requests r where r.id = new.request_id and r.owner = auth.uid()) then
    raise exception 'pedido_de_outra';
  end if;
  if tg_op = 'INSERT' then new.plan_id := null; end if;
  return new;
end $function$;


-- ---------- Diarista fixa ----------

create or replace function public.every_text(p_days integer) returns text
language sql immutable as $$ select case when p_days = 7 then 'toda semana' else 'a cada 15 dias' end $$;

/* O plano deste pedido: o que vale agora ou, se não houver, o último. */
create or replace function public.fixed_of(p_request uuid) returns public.fixed_plans
language sql stable security definer set search_path = public as $$
  select f.* from public.fixed_plans f
  where f.origin_request = p_request or f.id = (select r.plan_id from public.booking_requests r where r.id = p_request)
  order by f.status in ('convite', 'ativa') desc, f.created_at desc limit 1;
$$;

create or replace function public.fixed_data(p_plan uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'request_id', coalesce(f.origin_request, (select x.request_id from public.fixed_dates x where x.plan_id = f.id and x.request_id is not null order by x.date desc limit 1)),
    'token', f.client_token, 'plano', f.id,
    'cliente', trim(f.name), 'cliente_primeiro', public.first_name(f.name),
    'diarista', trim(p.name), 'diarista_primeiro', public.first_name(p.name), 'slug', p.slug,
    'cada', public.every_text(f.every_days), 'servico', coalesce(t.name, 'Faxina'),
    'dia', f.first_date, 'hora', f.start_time, 'fim', f.end_time, 'valor', f.value, 'bairro', f.neighborhood,
    'datas', coalesce((select jsonb_agg(x.date order by x.date) from public.fixed_dates x
                       where x.plan_id = f.id and x.status = 'marcada' and x.date > public.today_br()), '[]'::jsonb))
  from public.fixed_plans f
  join public.profiles p on p.id = f.owner
  left join public.service_types t on t.id = f.service_id
  where f.id = p_plan;
$$;

create or replace function public.fixed_client_email(f public.fixed_plans) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select c.email from public.request_contacts c join public.booking_requests r on r.id = c.request_id
     where (r.id = f.origin_request or r.plan_id = f.id) and c.email <> '' order by c.updated_at desc limit 1),
    public.user_email(f.client_user));
$$;

/* Marca uma data: cria o pedido já aceito, a faxina na agenda dela e leva junto e-mail e avisos da cliente. */
create or replace function public.fixed_book(p_plan uuid, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  f public.fixed_plans;
  p public.profiles;
  t public.service_types;
  v_request uuid;
  v_client uuid;
  v_mail text;
begin
  select * into f from public.fixed_plans where id = p_plan;
  select * into p from public.profiles where id = f.owner;
  -- Já existe faxina com ela nesse dia: vira a data do plano.
  select j.request_id into v_request from public.jobs j
  where j.owner = f.owner and j.date = p_date and j.request_id is not null and j.status not in ('cancelada', 'falta')
    and public.phone_key(j.client_phone) = public.phone_key(f.phone) limit 1;
  if v_request is not null then
    update public.booking_requests set plan_id = f.id where id = v_request;
    update public.jobs set plan_id = f.id where request_id = v_request;
    return v_request;
  end if;
  if not public.plan_active(p) or not public.pro_free_on(p, p_date)
     or public.client_week_count(p.id, f.phone, null, p_date, null) >= public.max_per_client_week() then return null; end if;
  select * into t from public.service_types where id = f.service_id;
  v_mail := public.fixed_client_email(f);

  perform set_config('lustrei.quiet', '1', true);
  insert into public.booking_requests (owner, client_token, name, phone, city, neighborhood, address, date, start_time, end_time, service_id, service, size, rooms,
                                       frequency, notes, value, status, expires_at, details, plan_id, partner_id)
  values (f.owner, f.client_token, f.name, f.phone, f.city, f.neighborhood, f.address, p_date, f.start_time, f.end_time, f.service_id, t.name, f.size, f.rooms,
          case when f.every_days = 7 then 'Toda semana' else 'A cada 15 dias' end, f.notes, f.value, 'aceito',
          (p_date - 2)::timestamp at time zone 'America/Sao_Paulo', f.details, f.id,
          (select r.partner_id from public.booking_requests r where r.id = f.origin_request))
  returning id into v_request;
  update public.booking_requests set client_user = f.client_user, home_id = f.home_id where id = v_request;
  insert into public.bids (request_id, owner, price, message, status) values (v_request, f.owner, f.value, '', 'aceito');
  update public.booking_requests set accepted_bid = (select b.id from public.bids b where b.request_id = v_request) where id = v_request;

  select c.id into v_client from public.clients c where c.owner = f.owner and public.phone_key(c.phone) = public.phone_key(f.phone) limit 1;
  if v_client is null then
    insert into public.clients (owner, name, phone, address, neighborhood, notes)
    values (f.owner, f.name, f.phone, f.address, f.neighborhood, left(f.notes, 500)) returning id into v_client;
  end if;
  insert into public.jobs (owner, client_id, request_id, client_name, client_phone, date, start_time, end_time, address, neighborhood,
                           value, status, size, rooms, frequency, notes, service, plan_id)
  values (f.owner, v_client, v_request, f.name, f.phone, p_date, f.start_time, f.end_time, f.address, f.neighborhood,
          f.value, 'confirmada', f.size, f.rooms, case when f.every_days = 7 then 'Toda semana' else 'A cada 15 dias' end, f.notes, t.name, f.id);
  if coalesce(v_mail, '') <> '' then
    insert into public.request_contacts (request_id, email) values (v_request, v_mail) on conflict (request_id) do nothing;
  end if;
  insert into public.push_watch (subscription_id, request_id)
    select distinct w.subscription_id, v_request from public.push_watch w join public.booking_requests r on r.id = w.request_id
    where r.id = f.origin_request or (r.plan_id = f.id and r.id <> v_request)
  on conflict do nothing;
  perform set_config('lustrei.quiet', '', true);
  return v_request;
exception when others then
  raise warning 'fixed_book % %: %', p_plan, p_date, sqlerrm;
  return null;
end $$;

/* Mantém as próximas 4 semanas marcadas. */
create or replace function public.fixed_fill(p_plan uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  f public.fixed_plans;
  d date;
  v uuid;
  n integer := 0;
begin
  select * into f from public.fixed_plans where id = p_plan for update;
  if not found or f.status <> 'ativa' then return 0; end if;
  for d in select x::date from generate_series(f.first_date::timestamp, (public.today_br() + 28)::timestamp, make_interval(days => f.every_days)) x where x::date > public.today_br() loop
    if exists (select 1 from public.fixed_dates where plan_id = f.id and date = d and status <> 'sem_vaga') then continue; end if;
    v := public.fixed_book(f.id, d);
    insert into public.fixed_dates as x (plan_id, date, status, request_id) values (f.id, d, case when v is null then 'sem_vaga' else 'marcada' end, v)
      on conflict (plan_id, date) do update set status = excluded.status, request_id = excluded.request_id;
    if v is not null then n := n + 1; end if;
  end loop;
  return n;
end $$;

/* A faxina deste pedido já aconteceu? Só depois dela a cliente chama para ser fixa. */
create or replace function public.fixed_done_job(p_request uuid) returns public.jobs
language sql stable security definer set search_path = public as $$
  select j.* from public.jobs j
  where j.request_id = p_request and j.status not in ('falta', 'cancelada') and coalesce(j.client_report, '') <> 'nao_veio'
    and (j.status = 'paga' or j.client_report = 'feita' or j.arrived_at is not null);
$$;

create or replace function public.fixed_invite(p_id uuid, p_token uuid, p_every integer, p_date date, p_start text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  p public.profiles;
  hours integer;
  v uuid;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  select * into j from public.fixed_done_job(r.id);
  if j.id is null then raise exception 'cedo_para_fixa'; end if;
  if p_every not in (7, 14) then raise exception 'invalido'; end if;
  if coalesce(p_start, '') !~ '^(0[6-9]|1[0-5]):[0-5]\d$' and coalesce(p_start, '') <> '16:00' then raise exception 'hora_invalida'; end if;
  if p_date is null or p_date <= public.today_br() or p_date > public.today_br() + 28 then raise exception 'dia_indisponivel'; end if;
  if not public.address_ok(r.address) then raise exception 'endereco_incompleto'; end if;
  select * into p from public.profiles where id = j.owner;
  if not public.plan_active(p) or not public.pro_does(p, r.service_id) then raise exception 'diarista_indisponivel'; end if;
  if not public.pro_free_on(p, p_date) then raise exception 'diarista_ocupada'; end if;
  if exists (select 1 from public.fixed_plans f where f.owner = p.id and public.phone_key(f.phone) = public.phone_key(r.phone) and f.status in ('convite', 'ativa')) then
    raise exception 'ja_fixa';
  end if;
  if exists (select 1 from public.fixed_plans f where f.owner = p.id and public.phone_key(f.phone) = public.phone_key(r.phone)
             and f.status in ('recusada', 'vencida') and coalesce(f.answered_at, f.created_at) > now() - interval '7 days') then
    raise exception 'fixa_recusada';
  end if;
  if (select count(*) from public.fixed_plans f where public.phone_key(f.phone) = public.phone_key(r.phone) and f.created_at > now() - interval '1 day') >= 5 then
    raise exception 'limite';
  end if;
  hours := greatest(1, split_part(j.end_time, ':', 1)::int - split_part(j.start_time, ':', 1)::int);
  insert into public.fixed_plans (owner, origin_request, client_token, client_user, home_id, name, phone, city, neighborhood, address, service_id, size, rooms, notes, details,
                                  every_days, first_date, start_time, end_time, value)
  values (p.id, r.id, r.client_token, r.client_user, r.home_id, r.name, r.phone, r.city, r.neighborhood, r.address, r.service_id, coalesce(r.size, ''), coalesce(r.rooms, 1), coalesce(r.notes, ''), coalesce(r.details, '{}'),
          p_every, p_date, p_start, lpad(least(split_part(p_start, ':', 1)::int + hours, 23)::text, 2, '0') || ':' || split_part(p_start, ':', 2), j.value)
  returning id into v;
  perform public.enqueue_email('fixa_convite', v || ':1', public.user_email(p.id), public.fixed_data(v) - 'token');
  perform public.push_queue('fixa', p.id, r.id, public.first_name(r.name) || ' quer você ' || public.every_text(p_every),
    'Faxina garantida na sua agenda, por R$ ' || replace(trim(to_char(j.value, 'FM999990.00')), '.00', '') || '. Toque para responder.', '/diarista', 'fixa-' || v);
  perform public.push_kick();
  return v;
end $$;

/* Tira da agenda as datas de p_from em diante. Datas próximas ficam, para ninguém ser pego de surpresa. */
create or replace function public.fixed_drop_dates(p_plan uuid, p_from date, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  x record;
  f public.fixed_plans;
begin
  select * into f from public.fixed_plans where id = p_plan;
  perform set_config('lustrei.quiet', '1', true);
  for x in select d.date, d.request_id, r.status as r_status from public.fixed_dates d left join public.booking_requests r on r.id = d.request_id
           where d.plan_id = p_plan and d.date >= p_from and d.status <> 'pulada' loop
    if x.r_status = 'aberto' then
      if not p_open then continue; end if;
      update public.booking_requests set status = 'cancelado' where id = x.request_id;
      update public.bids set status = 'perdeu', updated_at = now() where request_id = x.request_id and status = 'ativo';
    elsif x.r_status = 'aceito' then
      -- Outra diarista já combinou de ir nesse dia: continua valendo.
      if exists (select 1 from public.jobs j where j.request_id = x.request_id and j.owner <> f.owner and j.status in ('esperando', 'confirmada')) then continue; end if;
      update public.job_transfers set status = 'cancelada', answered_at = now()
        where status = 'pendente' and job_id in (select j.id from public.jobs j where j.request_id = x.request_id);
      update public.jobs set status = 'cancelada' where request_id = x.request_id and status in ('esperando', 'confirmada');
    end if;
    update public.fixed_dates set status = 'pulada' where plan_id = p_plan and date = x.date;
  end loop;
  perform set_config('lustrei.quiet', '', true);
end $$;

create or replace function public.fixed_end(p_plan uuid, p_by text) returns void
language plpgsql security definer set search_path = public as $$
declare
  f public.fixed_plans;
  d jsonb;
begin
  select * into f from public.fixed_plans where id = p_plan for update;
  if not found or f.status not in ('convite', 'ativa') then raise exception 'plano_encerrado'; end if;
  update public.fixed_plans set status = 'encerrada', ended_at = now(), ended_by = p_by where id = f.id;
  if f.status = 'convite' then return; end if;
  perform public.fixed_drop_dates(f.id, public.today_br() + case when p_by = 'diarista' then 8 else 2 end, p_by <> 'diarista');
  d := public.fixed_data(f.id) || jsonb_build_object('quem', p_by);
  if p_by <> 'cliente' then
    perform public.enqueue_email('fixa_encerrada_cliente', f.id::text, public.fixed_client_email(f), d);
    perform public.push_queue('fixa', null, (d ->> 'request_id')::uuid, (d ->> 'diarista_primeiro') || ' não é mais sua diarista fixa', 'Toque para ver as datas que continuam marcadas.', '/pedido/' || (d ->> 'request_id'), 'fixa-' || f.id);
  end if;
  if p_by <> 'diarista' then
    perform public.enqueue_email('fixa_encerrada_diarista', f.id::text, public.user_email(f.owner), d - 'token');
    perform public.push_queue('fixa', f.owner, null, (d ->> 'cliente_primeiro') || ' encerrou as faxinas fixas', 'Os dias voltaram a ficar livres na sua agenda.', '/diarista/agenda', 'fixa-' || f.id);
  end if;
  perform public.push_kick();
end $$;

create or replace function public.fixed_answer(p_plan uuid, p_accept boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare
  f public.fixed_plans;
  p public.profiles;
  d jsonb;
  n integer;
begin
  select * into f from public.fixed_plans where id = p_plan and owner = auth.uid() for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if f.status <> 'convite' then raise exception 'plano_encerrado'; end if;
  if not p_accept then
    update public.fixed_plans set status = 'recusada', answered_at = now() where id = f.id;
    d := public.fixed_data(f.id);
    perform public.enqueue_email('fixa_recusada', f.id::text, public.fixed_client_email(f), d);
    perform public.push_queue('fixa', null, f.origin_request, (d ->> 'diarista_primeiro') || ' não pode ser fixa agora', 'Você continua podendo pedir faxina quando quiser.', '/pedido/' || f.origin_request, 'fixa-' || f.id);
    perform public.push_kick();
    return 0;
  end if;
  select * into p from public.profiles where id = f.owner;
  if not public.plan_active(p) then raise exception 'plano_pausado'; end if;
  -- Demorou e o primeiro dia passou: começa no próximo.
  update public.fixed_plans set status = 'ativa', answered_at = now(),
    first_date = first_date + every_days * greatest(0, ceil((public.today_br() + 1 - first_date)::numeric / every_days))::int where id = f.id;
  n := public.fixed_fill(f.id);
  if n = 0 then raise exception 'dia_ocupado'; end if;
  d := public.fixed_data(f.id);
  perform public.enqueue_email('fixa_aceita_cliente', f.id::text, public.fixed_client_email(f), d);
  perform public.enqueue_email('fixa_aceita_diarista', f.id::text, public.user_email(f.owner), d - 'token');
  perform public.push_queue('fixa', null, f.origin_request, (d ->> 'diarista_primeiro') || ' agora é sua diarista fixa', 'Os dias já estão reservados. Toque para ver.', '/pedido/' || f.origin_request, 'fixa-' || f.id);
  perform public.push_kick();
  return n;
end $$;

create or replace function public.fixed_pro_end(p_plan uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.fixed_plans where id = p_plan and owner = auth.uid() and status = 'ativa') then raise exception 'nao_encontrado'; end if;
  perform public.fixed_end(p_plan, 'diarista');
  return true;
end $$;

create or replace function public.fixed_client_end(p_id uuid, p_token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare f public.fixed_plans;
begin
  if not exists (select 1 from public.booking_requests where id = p_id and client_token = p_token) then raise exception 'nao_encontrado'; end if;
  select * into f from public.fixed_of(p_id);
  if f.id is null then raise exception 'nao_encontrado'; end if;
  perform public.fixed_end(f.id, 'cliente');
  return true;
end $$;

/* Pular um dia (até dois dias antes) ou voltar atrás. */
create or replace function public.fixed_skip(p_id uuid, p_token uuid, p_date date, p_skip boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  f public.fixed_plans;
  x public.fixed_dates;
  j public.jobs;
  d jsonb;
  v uuid;
begin
  if not exists (select 1 from public.booking_requests where id = p_id and client_token = p_token) then raise exception 'nao_encontrado'; end if;
  select * into f from public.fixed_of(p_id);
  if f.id is null or f.status <> 'ativa' then raise exception 'plano_encerrado'; end if;
  perform 1 from public.fixed_plans where id = f.id for update;
  select * into x from public.fixed_dates where plan_id = f.id and date = p_date for update;
  if not found then raise exception 'dia_indisponivel'; end if;
  if p_date < public.today_br() + 2 then raise exception 'tarde_para_pular'; end if;
  if (x.status = 'pulada') = p_skip then return true; end if;
  if not p_skip then
    v := public.fixed_book(f.id, p_date);
    if v is null then raise exception 'diarista_ocupada'; end if;
    update public.fixed_dates set status = 'marcada', request_id = v where plan_id = f.id and date = p_date;
    d := public.fixed_data(f.id) || jsonb_build_object('dia', p_date, 'voltou', true);
  else
    select * into j from public.jobs where request_id = x.request_id and status in ('esperando', 'confirmada');
    if j.owner <> f.owner then raise exception 'outra_diarista'; end if;
    perform set_config('lustrei.quiet', '1', true);
    update public.job_transfers set status = 'cancelada', answered_at = now() where job_id = j.id and status = 'pendente';
    update public.jobs set status = 'cancelada' where id = j.id;
    update public.booking_requests set status = 'cancelado' where id = x.request_id and status = 'aberto';
    if found then update public.bids set status = 'perdeu', updated_at = now() where request_id = x.request_id and status = 'ativo'; end if;
    perform set_config('lustrei.quiet', '', true);
    update public.fixed_dates set status = 'pulada' where plan_id = f.id and date = p_date;
    if j.id is null then return true; end if;
    d := public.fixed_data(f.id) || jsonb_build_object('dia', p_date, 'voltou', false);
  end if;
  perform public.enqueue_email('fixa_pulada', f.id || ':' || p_date || ':' || extract(epoch from now())::bigint, public.user_email(f.owner), d - 'token');
  perform public.push_queue('fixa', f.owner, null, (d ->> 'cliente_primeiro') || case when p_skip then ' não vai precisar em ' else ' vai precisar, sim, em ' end || public.day_text(p_date),
    case when p_skip then 'Esse dia ficou livre na sua agenda. Os outros continuam.' else 'O dia voltou para a sua agenda.' end, '/diarista/agenda', 'fixa-' || f.id || '-' || p_date);
  perform public.push_kick();
  return true;
end $$;

/* Dia em que a fixa não pode: a cliente pede outra só para esse dia. O app avisa as diaristas, como num pedido novo. */
create or replace function public.fixed_other(p_id uuid, p_token uuid, p_date date) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  f public.fixed_plans;
  x public.fixed_dates;
  v uuid;
  v_mail text;
begin
  if not exists (select 1 from public.booking_requests where id = p_id and client_token = p_token) then raise exception 'nao_encontrado'; end if;
  select * into f from public.fixed_of(p_id);
  if f.id is null or f.status <> 'ativa' then raise exception 'plano_encerrado'; end if;
  perform 1 from public.fixed_plans where id = f.id for update;
  select * into x from public.fixed_dates where plan_id = f.id and date = p_date for update;
  if not found or x.status <> 'sem_vaga' or p_date <= public.today_br() then raise exception 'dia_indisponivel'; end if;
  v_mail := public.fixed_client_email(f);
  insert into public.booking_requests (client_token, name, phone, city, neighborhood, address, date, start_time, end_time, service_id, size, rooms, frequency, notes, status, expires_at, details, plan_id)
  values (f.client_token, f.name, f.phone, f.city, f.neighborhood, f.address, p_date, f.start_time, f.end_time, f.service_id, f.size, f.rooms, 'Só uma vez', f.notes, 'aberto',
          least(greatest(now() + interval '24 hours', (p_date - 2)::timestamp at time zone 'America/Sao_Paulo'), p_date::timestamp at time zone 'America/Sao_Paulo'), f.details, f.id)
  returning id into v;
  update public.booking_requests set client_user = f.client_user, home_id = f.home_id where id = v;
  if coalesce(v_mail, '') <> '' then insert into public.request_contacts (request_id, email) values (v, v_mail) on conflict do nothing; end if;
  insert into public.push_watch (subscription_id, request_id) select w.subscription_id, v from public.push_watch w where w.request_id = p_id on conflict do nothing;
  update public.fixed_dates set status = 'marcada', request_id = v where plan_id = f.id and date = p_date;
  return v;
end $$;

/* O que a cliente vê: pode chamar para ser fixa, convite esperando ou as datas marcadas. */
create or replace function public.fixed_client(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  p public.profiles;
  f public.fixed_plans;
  live boolean;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into f from public.fixed_of(r.id);
  live := f.status in ('convite', 'ativa');
  if live is not true then
    select * into j from public.fixed_done_job(r.id);
    -- Já é fixa por outro pedido dela.
    if j.id is not null then
      select * into p from public.profiles where id = j.owner;
    end if;
  end if;
  return jsonb_build_object(
    'invite', case when p.id is not null and public.plan_active(p) and public.address_ok(r.address)
        and not exists (select 1 from public.fixed_plans x where x.owner = p.id and public.phone_key(x.phone) = public.phone_key(r.phone)
                        and (x.status in ('convite', 'ativa') or (x.status in ('recusada', 'vencida') and coalesce(x.answered_at, x.created_at) > now() - interval '7 days')))
      then jsonb_build_object('pro', public.first_name(p.name), 'value', j.value, 'start', j.start_time, 'date', j.date,
        'days', coalesce((select jsonb_agg(d::date order by d) from generate_series((public.today_br() + 1)::timestamp, (public.today_br() + 21)::timestamp, interval '1 day') d
                          where public.pro_free_on(p, d::date) and public.client_week_count(p.id, r.phone, null, d::date, null) < public.max_per_client_week()), '[]'::jsonb)) end,
    'plan', case when f.id is not null and (live or coalesce(f.ended_at, f.answered_at, f.created_at) > now() - interval '30 days') then (
      select jsonb_build_object('id', f.id, 'status', f.status, 'pro', public.first_name(x.name), 'slug', x.slug, 'every', f.every_days, 'date', f.first_date,
        'start', f.start_time, 'end', f.end_time, 'value', f.value, 'ended_by', f.ended_by, 'until', f.created_at + interval '72 hours',
        'dates', coalesce((
          select jsonb_agg(jsonb_build_object('date', coalesce(jj.date, q.date, d.date), 'key', d.date, 'request_id', d.request_id,
            'state', case when d.status <> 'marcada' then d.status when q.status = 'aberto' then 'procurando' when jj.id is null or jj.status in ('cancelada', 'falta') then 'cancelada'
                          when jj.owner <> f.owner then 'outra' else 'marcada' end,
            'pro', case when jj.owner <> f.owner then public.first_name((select o.name from public.profiles o where o.id = jj.owner)) end,
            'can_skip', f.status = 'ativa' and d.date >= public.today_br() + 2 and (jj.id is null or jj.owner = f.owner)) order by d.date)
          from public.fixed_dates d left join public.booking_requests q on q.id = d.request_id left join public.jobs jj on jj.request_id = d.request_id
          where d.plan_id = f.id and d.date >= public.today_br() and (f.status = 'ativa' or d.status = 'marcada')), '[]'::jsonb))
      from public.profiles x where x.id = f.owner) end);
end $$;

/* O que a diarista vê: convites para responder e clientes fixas. Telefone e endereço só depois do aceite, na faxina. */
create or replace function public.fixed_pro() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'status', f.status, 'client', public.first_name(f.name), 'every', f.every_days, 'date', f.first_date, 'start', f.start_time, 'end', f.end_time,
    'value', f.value, 'service', coalesce(t.name, 'Faxina'), 'neighborhood', f.neighborhood, 'until', f.created_at + interval '72 hours',
    'busy', case when f.status = 'convite' then coalesce((
      select jsonb_agg(d::date order by d) from generate_series(f.first_date::timestamp, (public.today_br() + 28)::timestamp, make_interval(days => f.every_days)) d
      where d::date > public.today_br() and not public.pro_free_on(p, d::date)), '[]'::jsonb) else '[]'::jsonb end,
    'next', (select min(x.date) from public.fixed_dates x join public.jobs j on j.request_id = x.request_id and j.owner = f.owner and j.status in ('esperando', 'confirmada')
             where x.plan_id = f.id and x.status = 'marcada' and x.date >= public.today_br())
  ) order by f.status = 'convite' desc, f.created_at), '[]'::jsonb)
  from public.fixed_plans f join public.profiles p on p.id = f.owner left join public.service_types t on t.id = f.service_id
  where f.owner = auth.uid() and f.status in ('convite', 'ativa');
$$;

/* De hora em hora, de dia: marca as próximas datas, lembra o convite e avisa a cliente do dia em que ela não pode. */
create or replace function public.fixed_tick() returns integer
language plpgsql security definer set search_path = public as $$
declare
  f public.fixed_plans;
  x record;
  d jsonb;
  n integer := 0;
begin
  for f in select * from public.fixed_plans where status in ('convite', 'ativa') order by created_at loop
    begin
      if f.status = 'ativa' then
        n := n + public.fixed_fill(f.id);
        for x in select date from public.fixed_dates where plan_id = f.id and status = 'sem_vaga' and date between public.today_br() + 1 and public.today_br() + 14 loop
          if public.automation_first('fixa_sem_vaga', f.id || ':' || x.date) then
            d := public.fixed_data(f.id) || jsonb_build_object('dia', x.date);
            perform public.enqueue_email('fixa_sem_vaga', f.id || ':' || x.date, public.fixed_client_email(f), d);
            perform public.push_queue('fixa', null, (d ->> 'request_id')::uuid, (d ->> 'diarista_primeiro') || ' não pode em ' || public.day_text(x.date),
              'Quer outra diarista só nesse dia? Toque para pedir.', '/pedido/' || (d ->> 'request_id'), 'fixa-' || f.id || '-' || x.date);
          end if;
        end loop;
      elsif f.created_at <= now() - interval '72 hours' or f.first_date <= public.today_br() then
        update public.fixed_plans set status = 'vencida', answered_at = now() where id = f.id;
        d := public.fixed_data(f.id) || jsonb_build_object('sem_resposta', true);
        perform public.enqueue_email('fixa_recusada', f.id::text, public.fixed_client_email(f), d);
        perform public.push_queue('fixa', null, f.origin_request, (d ->> 'diarista_primeiro') || ' não respondeu ao seu convite', 'Você continua podendo pedir faxina quando quiser.', '/pedido/' || f.origin_request, 'fixa-' || f.id);
      elsif f.created_at <= now() - interval '20 hours' and public.automation_first('fixa_convite', f.id::text) then
        d := public.fixed_data(f.id);
        perform public.enqueue_email('fixa_convite', f.id || ':2', public.user_email(f.owner), (d - 'token') || jsonb_build_object('vez', 2));
        perform public.push_queue('fixa', f.owner, null, (d ->> 'cliente_primeiro') || ' ainda espera a sua resposta', 'Quer ser a diarista fixa? Toque para responder.', '/diarista', 'fixa-' || f.id);
      end if;
    exception when others then
      raise warning '[fixa] %: %', f.id, sqlerrm;
    end;
  end loop;
  perform public.push_kick();
  return n;
end $$;

/* Mudou telefone, endereço ou conta num pedido: vale para o plano e as próximas datas. */
create or replace function public.fixed_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare f public.fixed_plans;
begin
  if new.client_user is distinct from old.client_user and new.client_user is not null and new.home_id is not null then
    update public.homes set client_user = new.client_user where id = new.home_id and client_user is null;
  end if;
  if pg_trigger_depth() > 1 then return null; end if;
  select * into f from public.fixed_of(new.id);
  if f.id is null or f.status not in ('convite', 'ativa') then return null; end if;
  update public.fixed_plans set phone = case when new.phone <> old.phone then new.phone else phone end,
    address = case when new.address <> old.address then new.address else address end, client_user = coalesce(new.client_user, client_user) where id = f.id;
  update public.booking_requests set phone = case when new.phone <> old.phone then new.phone else phone end,
    address = case when new.address <> old.address then new.address else address end, client_user = coalesce(new.client_user, client_user)
    where plan_id = f.id and id <> new.id and date >= public.today_br() and status in ('aberto', 'aceito');
  update public.jobs j set client_phone = case when new.phone <> old.phone then new.phone else j.client_phone end, address = case when new.address <> old.address then new.address else j.address end
    from public.booking_requests r where r.id = j.request_id and r.plan_id = f.id and r.id <> new.id and j.date >= public.today_br() and j.status in ('esperando', 'confirmada')
      and (new.phone <> old.phone or new.address <> old.address);
  return null;
exception when others then
  raise warning 'fixed_sync %: %', new.id, sqlerrm;
  return null;
end $$;
drop trigger if exists booking_requests_fixed_sync on public.booking_requests;
create trigger booking_requests_fixed_sync after update of phone, address, client_user on public.booking_requests for each row
  when (new.phone is distinct from old.phone or new.address is distinct from old.address or new.client_user is distinct from old.client_user)
  execute function public.fixed_sync();

create or replace function public.fixed_sync_email() returns trigger
language plpgsql security definer set search_path = public as $$
declare f public.fixed_plans;
begin
  if pg_trigger_depth() > 1 or public.quiet() or new.email = '' then return null; end if;
  select * into f from public.fixed_of(new.request_id);
  if f.id is null or f.status <> 'ativa' then return null; end if;
  insert into public.request_contacts as c (request_id, email)
    select r.id, new.email from public.booking_requests r where r.plan_id = f.id and r.id <> new.request_id and r.date >= public.today_br()
  on conflict (request_id) do update set email = excluded.email, updated_at = now();
  return null;
exception when others then
  raise warning 'fixed_sync_email %: %', new.request_id, sqlerrm;
  return null;
end $$;
drop trigger if exists request_contacts_fixed_sync on public.request_contacts;
create trigger request_contacts_fixed_sync after insert or update of email on public.request_contacts for each row execute function public.fixed_sync_email();

/* Excluiu a conta: encerra as fixas (a diarista fica sabendo). O combinado some junto, por cascata. */
create or replace function public.fixed_on_account_gone() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  for v in select id from public.fixed_plans where client_user = old.id and status in ('convite', 'ativa') loop
    begin perform public.fixed_end(v, 'cliente'); exception when others then raise warning 'fixed_on_account_gone: %', sqlerrm; end;
  end loop;
  return old;
end $$;
drop trigger if exists client_accounts_fixed_gone on public.client_accounts;
create trigger client_accounts_fixed_gone before delete on public.client_accounts for each row execute function public.fixed_on_account_gone();

create or replace function public.admin_fixed_plans() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'status', f.status, 'client', trim(f.name), 'client_phone', f.phone, 'pro', trim(p.name), 'pro_phone', p.phone,
      'every', f.every_days, 'date', f.first_date, 'start', f.start_time, 'value', f.value, 'neighborhood', f.neighborhood, 'ended_by', f.ended_by, 'created_at', f.created_at,
      'client_path', '/pedido/' || f.origin_request || '?t=' || f.client_token,
      'next', (select min(x.date) from public.fixed_dates x where x.plan_id = f.id and x.status = 'marcada' and x.date >= public.today_br()),
      'missing', (select count(*) from public.fixed_dates x where x.plan_id = f.id and x.status = 'sem_vaga' and x.date > public.today_br()))
    order by f.status in ('convite', 'ativa') desc, f.created_at desc)
    from (select * from public.fixed_plans order by status in ('convite', 'ativa') desc, created_at desc limit 100) f join public.profiles p on p.id = f.owner), '[]'::jsonb);
end $$;

create or replace function public.admin_fixed_end(p_plan uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  perform public.fixed_end(p_plan, 'equipe');
  return true;
end $$;

-- ---------- Combinado da casa ----------

create or replace function public.clean_home_items(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'room', room, 'text', body) order by n), '[]'::jsonb) from (
    select distinct on (left(regexp_replace(coalesce(i ->> 'id', ''), '[^a-zA-Z0-9-]', '', 'g'), 36)) n,
      left(regexp_replace(coalesce(i ->> 'id', ''), '[^a-zA-Z0-9-]', '', 'g'), 36) as id,
      left(trim(coalesce(i ->> 'room', '')), 40) as room, left(trim(coalesce(i ->> 'text', '')), 120) as body
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality a(i, n)
    where n <= 40 and jsonb_typeof(i) = 'object' order by 2, n) s
  where id <> '' and body <> '';
$$;

create or replace function public.clean_home_care(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(left(trim(i), 120) order by n), '[]'::jsonb)
  from jsonb_array_elements_text(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality a(i, n)
  where n <= 10 and trim(coalesce(i, '')) <> '';
$$;

create or replace function public.home_client(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.booking_requests;
  h public.homes;
  j public.jobs;
  w public.job_home;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into h from public.homes where id = r.home_id;
  select * into j from public.jobs where request_id = r.id;
  select * into w from public.job_home where job_id = j.id;
  return jsonb_build_object('items', coalesce(h.items, '[]'::jsonb), 'care', coalesce(h.care, '[]'::jsonb), 'access', coalesce(h.access, ''), 'photos_ok', coalesce(h.photos_ok, false),
    'saved', h.id is not null,
    'day_items', w.items, 'done', coalesce(w.done, '[]'::jsonb), 'note', coalesce(w.note, ''),
    'photos', (select count(*) from public.job_photos x where x.job_id = j.id));
end $$;

create or replace function public.home_save(p_id uuid, p_token uuid, p_items jsonb, p_care jsonb, p_access text, p_photos boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  f public.fixed_plans;
  v uuid;
  v_items jsonb := public.clean_home_items(p_items);
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if r.home_id is null then
    insert into public.homes (client_user, neighborhood) values (r.client_user, r.neighborhood) returning id into v;
    update public.booking_requests set home_id = v where id = r.id;
  else
    v := r.home_id;
  end if;
  update public.homes set items = v_items, care = public.clean_home_care(p_care), access = left(trim(coalesce(p_access, '')), 300), photos_ok = coalesce(p_photos, false), updated_at = now() where id = v;
  -- Diarista fixa: vale para as próximas datas.
  select * into f from public.fixed_of(r.id);
  if f.id is not null then
    update public.fixed_plans set home_id = v where id = f.id;
    update public.booking_requests set home_id = v where plan_id = f.id and date >= public.today_br();
  end if;
  select * into j from public.jobs where request_id = r.id and status in ('esperando', 'confirmada') and arrived_at is null and date >= public.today_br();
  if j.id is not null and jsonb_array_length(v_items) > 0 and public.automation_first('combinado', j.id || ':' || j.owner) then
    perform public.push_queue('combinado', j.owner, r.id, coalesce(nullif(public.first_name(r.name), ''), 'A cliente') || ' escreveu o combinado da casa',
      'Veja o que fazer em cada cômodo na faxina de ' || public.day_text(j.date) || '.', '/diarista/faxina/' || j.id, 'combinado-' || j.id);
    perform public.push_kick();
  end if;
  return true;
end $$;

/* Pedido novo no mesmo celular, sem conta: leva o combinado de um pedido anterior da mesma casa. */
create or replace function public.home_carry(p_id uuid, p_token uuid, p_from jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select h.id into v
  from jsonb_to_recordset(case when jsonb_typeof(p_from) = 'array' then p_from else '[]'::jsonb end) as i(id uuid, token uuid)
  join public.booking_requests o on o.id = i.id and o.client_token = i.token
  join public.homes h on h.id = o.home_id
  join public.booking_requests r on r.id = p_id and r.client_token = p_token and public.norm(r.neighborhood) = public.norm(o.neighborhood)
  order by h.updated_at desc limit 1;
  if v is null then return false; end if;
  update public.booking_requests set home_id = v where id = p_id and home_id is null;
  return found;
end $$;

/* A diarista daquele dia vê o combinado. Como entrar na casa, só da véspera até o fim do dia. */
create or replace function public.home_pro(p_job uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  j public.jobs;
  h public.homes;
  w public.job_home;
begin
  select * into j from public.jobs where id = p_job and owner = auth.uid() and request_id is not null and status in ('esperando', 'confirmada', 'paga');
  if not found then return null; end if;
  select x.* into h from public.homes x join public.booking_requests r on r.home_id = x.id where r.id = j.request_id;
  select * into w from public.job_home where job_id = j.id;
  if h.id is null and w.job_id is null then return null; end if;
  return jsonb_build_object('items', coalesce(w.items, h.items, '[]'::jsonb), 'care', coalesce(h.care, '[]'::jsonb),
    'access', case when j.status <> 'paga' and j.date between public.today_br() and public.today_br() + 1 then coalesce(h.access, '') else '' end,
    'access_later', coalesce(h.access, '') <> '' and j.date > public.today_br() + 1,
    'photos_ok', coalesce(h.photos_ok, false), 'done', coalesce(w.done, '[]'::jsonb), 'note', coalesce(w.note, ''),
    'photos', (select count(*) from public.job_photos x where x.job_id = j.id),
    'can_mark', j.date between public.today_br() - 1 and public.today_br());
end $$;

create or replace function public.home_mark(p_job uuid, p_done jsonb, p_note text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
  v_items jsonb;
  v_done jsonb;
begin
  select * into j from public.jobs where id = p_job and owner = auth.uid() and request_id is not null and status in ('esperando', 'confirmada', 'paga');
  if not found then raise exception 'nao_encontrado'; end if;
  if j.date not between public.today_br() - 1 and public.today_br() then raise exception 'faxina_fechada'; end if;
  -- A lista do dia fica como estava quando ela começou.
  insert into public.job_home (job_id, items)
    select j.id, h.items from public.booking_requests r join public.homes h on h.id = r.home_id where r.id = j.request_id
  on conflict (job_id) do nothing;
  select items into v_items from public.job_home where job_id = j.id for update;
  if v_items is null then raise exception 'nao_encontrado'; end if;
  select coalesce(jsonb_agg(i ->> 'id'), '[]'::jsonb) into v_done from jsonb_array_elements(v_items) i
    where jsonb_typeof(p_done) = 'array' and p_done ? (i ->> 'id');
  update public.job_home set done = v_done, note = left(trim(coalesce(p_note, '')), 300), updated_at = now() where job_id = j.id;
  if jsonb_array_length(v_done) = jsonb_array_length(v_items) and jsonb_array_length(v_items) > 0 and public.automation_first('combinado_pronto', j.id::text) then
    perform public.push_queue('combinado', null, j.request_id, 'Tudo do combinado ficou pronto', 'Toque para ver o que foi feito em cada cômodo.', '/pedido/' || j.request_id, 'pronto-' || j.id);
    perform public.push_kick();
  end if;
  return true;
end $$;

-- Fotos: estas funções são só do servidor (/api/fotos), que confere quem está pedindo.
create or replace function public.photo_add(p_job uuid, p_user uuid, p_moment text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
  v uuid := gen_random_uuid();
begin
  select * into j from public.jobs where id = p_job and owner = p_user and request_id is not null and status in ('esperando', 'confirmada', 'paga') for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if j.date not between public.today_br() - 1 and public.today_br() then raise exception 'faxina_fechada'; end if;
  if not exists (select 1 from public.booking_requests r join public.homes h on h.id = r.home_id where r.id = j.request_id and h.photos_ok) then raise exception 'sem_fotos'; end if;
  if (select count(*) from public.job_photos where job_id = j.id and moment = p_moment) >= 4 then raise exception 'muitas_fotos'; end if;
  insert into public.job_photos (id, job_id, moment, path) values (v, j.id, p_moment, j.id || '/' || v || '.jpg');
  return jsonb_build_object('id', v, 'path', j.id || '/' || v || '.jpg');
end $$;

create or replace function public.photo_list(p_job uuid, p_user uuid, p_request uuid, p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'moment', x.moment, 'path', x.path) order by x.created_at), '[]'::jsonb)
  from public.job_photos x join public.jobs j on j.id = x.job_id left join public.booking_requests r on r.id = j.request_id
  where (p_job is not null and j.id = p_job and j.owner = p_user) or (p_request is not null and r.id = p_request and r.client_token = p_token);
$$;

create or replace function public.photo_remove(p_photo uuid, p_user uuid, p_request uuid, p_token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from public.job_photos x using public.jobs j left join public.booking_requests r on r.id = j.request_id
  where x.id = p_photo and j.id = x.job_id and ((p_user is not null and j.owner = p_user) or (p_request is not null and r.id = p_request and r.client_token = p_token));
  return found;
end $$;

create or replace function public.photo_to_trash() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.photo_trash (path) values (old.path) on conflict do nothing;
  return null;
end $$;
drop trigger if exists job_photos_trash on public.job_photos;
create trigger job_photos_trash after delete on public.job_photos for each row execute function public.photo_to_trash();

create or replace function public.photo_sweep() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  delete from public.job_photos where created_at < now() - interval '30 days';
  return coalesce((select jsonb_agg(path) from (select path from public.photo_trash order by created_at limit 500) x), '[]'::jsonb);
end $$;
create or replace function public.photo_swept(p_paths jsonb) returns void
language sql security definer set search_path = public as $$ delete from public.photo_trash where p_paths ? path $$;

-- ---------- Quem pode chamar o quê ----------
revoke all on function public.quiet(), public.fixed_of(uuid), public.fixed_data(uuid), public.fixed_client_email(public.fixed_plans), public.fixed_book(uuid, date), public.fixed_fill(uuid),
  public.fixed_done_job(uuid), public.fixed_drop_dates(uuid, date, boolean), public.fixed_end(uuid, text), public.fixed_tick(), public.fixed_sync(), public.fixed_sync_email(), public.fixed_on_account_gone(),
  public.photo_add(uuid, uuid, text), public.photo_list(uuid, uuid, uuid, uuid), public.photo_remove(uuid, uuid, uuid, uuid), public.photo_to_trash(), public.photo_sweep(), public.photo_swept(jsonb),
  public.fixed_answer(uuid, boolean), public.fixed_pro_end(uuid), public.fixed_pro(), public.home_pro(uuid), public.home_mark(uuid, jsonb, text), public.admin_fixed_plans(), public.admin_fixed_end(uuid)
  from public, anon, authenticated;
grant execute on function public.quiet() to anon, authenticated, service_role;
grant execute on function public.fixed_answer(uuid, boolean), public.fixed_pro_end(uuid), public.fixed_pro(), public.home_pro(uuid), public.home_mark(uuid, jsonb, text), public.admin_fixed_plans(), public.admin_fixed_end(uuid) to authenticated;
grant execute on function public.fixed_invite(uuid, uuid, integer, date, text), public.fixed_client(uuid, uuid), public.fixed_client_end(uuid, uuid), public.fixed_skip(uuid, uuid, date, boolean), public.fixed_other(uuid, uuid, date),
  public.home_client(uuid, uuid), public.home_save(uuid, uuid, jsonb, jsonb, text, boolean), public.home_carry(uuid, uuid, jsonb) to anon, authenticated;
grant execute on function public.photo_add(uuid, uuid, text), public.photo_list(uuid, uuid, uuid, uuid), public.photo_remove(uuid, uuid, uuid, uuid), public.photo_sweep(), public.photo_swept(jsonb) to service_role;

select cron.schedule('lustrei-fixas', '27 11-23 * * *', $$select public.fixed_tick()$$);
