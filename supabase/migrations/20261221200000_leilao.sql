-- Lustrei: pedidos por leilão.
-- A cliente abre um pedido; as diaristas da cidade dão lance fechado (uma não vê o lance da outra),
-- nunca abaixo do piso do tipo de faxina; a cliente escolhe unindo preço e reputação.
-- Uma diarista faz no máximo 2 faxinas por semana para a mesma cliente; para clientes diferentes, quantas couber.

-- ---------- Tipos de faxina e piso de preço ----------
create table public.service_types (
  id text primary key,
  name text not null,
  description text not null default '',
  hours int not null check (hours between 1 and 12),
  min_price numeric(10, 2) not null check (min_price > 0),
  icon text not null default 'sparkles',
  sort int not null default 0
);
alter table public.service_types enable row level security;
create policy "todos leem os tipos" on public.service_types for select using (true);
grant select on public.service_types to anon, authenticated;

insert into public.service_types (id, name, description, hours, min_price, icon, sort) values
  ('padrao', 'Faxina padrão', 'Limpa a casa toda: chão, pó, cozinha e banheiros.', 6, 150, 'sparkles', 1),
  ('pesada', 'Faxina pesada', 'Janelas, azulejos, dentro do armário e da geladeira.', 8, 200, 'brush', 2),
  ('rapida', 'Faxina rápida', 'Só cozinha e banheiros, para manter a casa em dia.', 4, 100, 'chef', 3),
  ('pos-obra', 'Pós-obra', 'Tira pó de obra, tinta e cimento depois de reforma.', 8, 250, 'hammer', 4),
  ('roupa', 'Passar roupa', 'Passa e dobra as roupas da semana.', 4, 80, 'shirt', 5);

-- Datas no horário de Brasília (o banco roda em UTC).
create or replace function public.today_br() returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

-- Máximo de faxinas por semana da mesma diarista para a mesma cliente.
create or replace function public.max_per_client_week() returns int language sql immutable as $$ select 2 $$;

-- ---------- Perfil: cidade onde atende ----------
alter table public.profiles add column city text not null default '' check (char_length(city) <= 60);

create or replace function public.norm(t text) returns text language sql immutable as $$
  select lower(translate(trim(coalesce(t, '')), 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc'));
$$;

create or replace function public.digits(t text) returns text language sql immutable as $$
  select regexp_replace(coalesce(t, ''), '\D', '', 'g');
$$;

-- ---------- Pedido aberto (reaproveita booking_requests) ----------
-- owner passa a ser a diarista escolhida; fica vazio enquanto o leilão está aberto.
alter table public.booking_requests alter column owner drop not null;
alter table public.booking_requests alter column value drop not null;
alter table public.booking_requests drop constraint booking_requests_status_check;
alter table public.booking_requests alter column status set default 'aberto';
alter table public.booking_requests add constraint booking_requests_status_check check (status in ('aberto', 'aceito', 'cancelado'));
alter table public.booking_requests add column city text not null default '';
alter table public.booking_requests add column service_id text references public.service_types (id);
alter table public.booking_requests add column expires_at timestamptz not null default (now() + interval '24 hours');
alter table public.booking_requests add column accepted_bid uuid;
create index booking_requests_open on public.booking_requests (status, date) where status = 'aberto';

-- A diarista só lê os pedidos que ganhou e não muda nada direto.
drop policy "responder pedidos" on public.booking_requests;
revoke update on public.booking_requests from authenticated;

-- ---------- Lances ----------
create table public.bids (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.booking_requests (id) on delete cascade,
  owner uuid not null references public.profiles (id) on delete cascade,
  price numeric(10, 2) not null check (price > 0 and price < 10000),
  message text not null default '' check (char_length(message) <= 200),
  status text not null default 'ativo' check (status in ('ativo', 'aceito', 'perdeu', 'retirado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, owner)
);
create index bids_owner on public.bids (owner, created_at desc);
alter table public.bids enable row level security;
create policy "ler meus lances" on public.bids for select using (owner = auth.uid());
revoke insert, update, delete on public.bids from anon, authenticated;

-- ---------- Limite por cliente na semana (vale para qualquer faxina na agenda) ----------
create or replace function public.client_week_count(p_owner uuid, p_phone text, p_client uuid, p_date date, p_except uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.jobs j
  where j.owner = p_owner
    and j.status not in ('cancelada', 'falta')
    and date_trunc('week', j.date) = date_trunc('week', p_date)
    and (p_except is null or j.id <> p_except)
    and (
      (char_length(public.digits(p_phone)) >= 10 and right(public.digits(j.client_phone), 9) = right(public.digits(p_phone), 9))
      or (p_client is not null and j.client_id = p_client)
    );
$$;

create or replace function public.enforce_client_week() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('cancelada', 'falta') then return new; end if;
  if tg_op = 'UPDATE' and new.date = old.date and new.status = old.status
     and new.client_phone = old.client_phone and new.client_id is not distinct from old.client_id then
    return new;
  end if;
  if public.client_week_count(new.owner, new.client_phone, new.client_id, new.date, new.id) >= public.max_per_client_week() then
    raise exception 'limite_semana';
  end if;
  return new;
end $$;

create trigger jobs_client_week before insert or update on public.jobs
for each row execute function public.enforce_client_week();

-- ---------- Regras de quem pode dar lance ----------
create or replace function public.pro_free_on(p public.profiles, p_date date) returns boolean
language sql stable security definer set search_path = public as $$
  select extract(dow from p_date)::int = any (p.work_days)
     and not exists (select 1 from public.blocked_days b where b.owner = p.id and b.date = p_date)
     and (select count(*) from public.jobs j where j.owner = p.id and j.date = p_date and j.status not in ('cancelada', 'falta')) < p.max_per_day;
$$;

create or replace function public.pro_does(p public.profiles, p_service text) returns boolean
language sql stable as $$
  select exists (
    select 1 from jsonb_array_elements(p.services) s
    where s ->> 'id' = p_service and coalesce((s ->> 'enabled')::boolean, true)
  );
$$;

create or replace function public.request_is_open(r public.booking_requests) returns boolean
language sql stable as $$
  select r.status = 'aberto' and r.expires_at > now() and r.date > public.today_br();
$$;

-- Reputação pública de uma diarista.
create or replace function public.pro_card(p public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', split_part(p.name, ' ', 1),
    'full_name', p.name,
    'slug', p.slug,
    'neighborhoods', p.neighborhoods,
    'rating', (select round(avg(rating), 1) from public.reviews where owner = p.id),
    'review_count', (select count(*) from public.reviews where owner = p.id),
    'jobs_done', (select count(*) from public.jobs where owner = p.id and status = 'paga'),
    'since', p.created_at,
    'last_review', (select quote from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 1)
  );
$$;

-- ---------- Diarista: pedidos para dar lance ----------
create or replace function public.pro_feed() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'mine_status') is null, item ->> 'date', item ->> 'start_time')
    from (
      select jsonb_build_object(
        'id', r.id,
        'client_name', split_part(r.name, ' ', 1),
        'date', r.date,
        'start_time', r.start_time,
        'end_time', r.end_time,
        'city', r.city,
        'neighborhood', r.neighborhood,
        'size', r.size,
        'rooms', r.rooms,
        'frequency', r.frequency,
        'notes', r.notes,
        'service_id', r.service_id,
        'service', t.name,
        'min_price', t.min_price,
        'hours', t.hours,
        'expires_at', r.expires_at,
        'status', case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end,
        'bid_count', (select count(*) from public.bids x where x.request_id = r.id and x.status = 'ativo'),
        'in_my_area', public.norm(r.neighborhood) in (select public.norm(n) from unnest(p.neighborhoods) n),
        'mine_price', b.price,
        'mine_message', b.message,
        'mine_status', b.status,
        'created_at', r.created_at
      ) as item
      from public.booking_requests r
      join public.service_types t on t.id = r.service_id
      left join public.bids b on b.request_id = r.id and b.owner = p.id
      where (
        -- Pedidos abertos na cidade dela, de faxina que ela faz, em dia livre e dentro do limite da cliente.
        b.id is null
        and public.request_is_open(r)
        and public.norm(r.city) = public.norm(p.city)
        and public.pro_does(p, r.service_id)
        and public.pro_free_on(p, r.date)
        and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week()
      ) or (
        -- Pedidos em que ela já deu lance (para acompanhar o resultado).
        b.id is not null and r.created_at > now() - interval '14 days'
      )
      limit 100
    ) feed
  ), '[]'::jsonb);
end $$;

create or replace function public.place_bid(p_request uuid, p_price numeric, p_message text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  p public.profiles;
  r public.booking_requests;
  t public.service_types;
  b public.bids;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found or p.name = '' then raise exception 'sem_perfil'; end if;
  if not public.plan_active(p) then raise exception 'plano_pausado'; end if;
  select * into r from public.booking_requests where id = p_request for update;
  if not found or not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  if public.norm(r.city) <> public.norm(p.city) then raise exception 'fora_da_cidade'; end if;
  if not public.pro_does(p, r.service_id) then raise exception 'servico_nao_oferecido'; end if;
  select * into t from public.service_types where id = r.service_id;
  if p_price < t.min_price then raise exception 'abaixo_do_piso'; end if;
  if not public.pro_free_on(p, r.date) then raise exception 'dia_ocupado'; end if;
  if public.client_week_count(p.id, r.phone, null, r.date, null) >= public.max_per_client_week() then raise exception 'limite_semana'; end if;

  insert into public.bids (request_id, owner, price, message)
  values (r.id, p.id, round(p_price, 2), left(coalesce(trim(p_message), ''), 200))
  on conflict (request_id, owner) do update
    set price = excluded.price, message = excluded.message, status = 'ativo', updated_at = now()
    where public.bids.status in ('ativo', 'retirado')
  returning * into b;
  if b.id is null then raise exception 'pedido_fechado'; end if;
  return jsonb_build_object('id', b.id, 'price', b.price);
end $$;

create or replace function public.withdraw_bid(p_request uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  update public.bids set status = 'retirado', updated_at = now()
  where request_id = p_request and owner = auth.uid() and status = 'ativo';
  return found;
end $$;

-- ---------- Cliente: abrir, acompanhar, escolher, cancelar ----------
drop function public.create_booking_request(text, text, text, date, text, text, text, int, text, text, text, text, text);

create or replace function public.create_open_request(
  p_name text, p_phone text, p_city text, p_neighborhood text, p_address text,
  p_date date, p_start text, p_service text, p_size text, p_rooms int, p_frequency text, p_notes text
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  t public.service_types;
  phone_digits text := public.digits(p_phone);
  start_hour int;
  new_row public.booking_requests;
begin
  select * into t from public.service_types where id = p_service;
  if not found then raise exception 'servico_indisponivel'; end if;
  if p_date <= public.today_br() or p_date > public.today_br() + 30 then raise exception 'dia_indisponivel'; end if;
  if p_start !~ '^\d{2}:\d{2}$' then raise exception 'hora_invalida'; end if;
  start_hour := split_part(p_start, ':', 1)::int;
  if start_hour < 6 or start_hour > 16 then raise exception 'hora_invalida'; end if;
  if char_length(phone_digits) not between 10 and 13 then raise exception 'telefone_invalido'; end if;
  if char_length(trim(coalesce(p_city, ''))) < 2 then raise exception 'cidade_invalida'; end if;
  if (select count(*) from public.booking_requests where status = 'aberto' and expires_at > now() and public.digits(phone) = phone_digits) >= 3 then
    raise exception 'limite';
  end if;
  if (select count(*) from public.booking_requests where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'limite';
  end if;

  insert into public.booking_requests (owner, name, phone, city, neighborhood, address, date, start_time, end_time, service_id, size, rooms, frequency, notes, value, status, expires_at)
  values (
    null, left(trim(p_name), 80), left(trim(p_phone), 20), left(trim(p_city), 60), left(trim(coalesce(p_neighborhood, '')), 60),
    left(trim(coalesce(p_address, '')), 200), p_date, p_start,
    lpad(least(start_hour + t.hours, 23)::text, 2, '0') || ':' || split_part(p_start, ':', 2),
    t.id, left(coalesce(p_size, 'Média'), 20), greatest(1, least(coalesce(p_rooms, 3), 20)),
    left(coalesce(p_frequency, 'Só uma vez'), 30), left(coalesce(p_notes, ''), 500), null, 'aberto',
    least(now() + interval '24 hours', p_date::timestamp at time zone 'America/Sao_Paulo')
  )
  returning * into new_row;
  return jsonb_build_object('id', new_row.id, 'token', new_row.client_token);
end $$;

create or replace function public.request_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.booking_requests;
  t public.service_types;
  p public.profiles;
  j public.jobs;
  v_status text;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into t from public.service_types where id = r.service_id;
  v_status := case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end;
  if r.owner is not null then
    select * into p from public.profiles where id = r.owner;
    select * into j from public.jobs where request_id = r.id;
  end if;
  return jsonb_build_object(
    'status', v_status,
    'date', coalesce(j.date, r.date),
    'start_time', coalesce(j.start_time, r.start_time),
    'end_time', coalesce(j.end_time, r.end_time),
    'value', coalesce(j.value, r.value),
    'service_id', r.service_id,
    'service', t.name,
    'min_price', t.min_price,
    'size', r.size, 'rooms', r.rooms, 'frequency', r.frequency,
    'city', r.city, 'address', r.address, 'neighborhood', r.neighborhood, 'notes', r.notes,
    'name', r.name, 'phone', r.phone,
    'expires_at', r.expires_at,
    'bids', case when v_status = 'aberto' then coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'price', b.price, 'message', b.message, 'created_at', b.created_at, 'pro', public.pro_card(bp))
                       order by b.price, b.created_at)
      from public.bids b join public.profiles bp on bp.id = b.owner
      where b.request_id = r.id and b.status = 'ativo' and public.plan_active(bp)
    ), '[]'::jsonb) else '[]'::jsonb end,
    'pro', case when p.id is not null then public.pro_card(p) else null end,
    'pro_name', coalesce(p.name, ''),
    'pro_phone', coalesce(p.phone, ''),
    'pix_key', coalesce(p.pix_key, ''),
    'pix_key_type', coalesce(p.pix_key_type, 'celular'),
    'pix_city', coalesce(p.pix_city, ''),
    'job_status', j.status,
    'colleague', j.colleague,
    'reviewed', exists (select 1 from public.reviews where request_id = r.id)
  );
end $$;

create or replace function public.accept_bid(p_id uuid, p_token uuid, p_bid uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
  b public.bids;
  p public.profiles;
  t public.service_types;
  client_id uuid;
  job_id uuid;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  select * into b from public.bids where id = p_bid and request_id = r.id and status = 'ativo' for update;
  if not found then raise exception 'lance_indisponivel'; end if;
  select * into p from public.profiles where id = b.owner;
  if not public.plan_active(p) or not public.pro_free_on(p, r.date) then raise exception 'lance_indisponivel'; end if;
  if public.client_week_count(p.id, r.phone, null, r.date, null) >= public.max_per_client_week() then raise exception 'lance_indisponivel'; end if;
  select * into t from public.service_types where id = r.service_id;

  -- A cliente entra na lista da diarista (ou reaproveita a ficha que já existe).
  select c.id into client_id from public.clients c
  where c.owner = p.id and right(public.digits(c.phone), 9) = right(public.digits(r.phone), 9)
  limit 1;
  if client_id is null then
    insert into public.clients (owner, name, phone, address, neighborhood, notes)
    values (p.id, r.name, r.phone, r.address, r.neighborhood, left(r.notes, 500))
    returning id into client_id;
  end if;

  insert into public.jobs (owner, client_id, request_id, client_name, client_phone, date, start_time, end_time, address, neighborhood,
                           value, status, size, rooms, frequency, notes, service)
  values (p.id, client_id, r.id, r.name, r.phone, r.date, r.start_time, r.end_time, r.address, r.neighborhood,
          b.price, 'confirmada', r.size, r.rooms, r.frequency, r.notes, t.name)
  returning id into job_id;

  update public.booking_requests set status = 'aceito', owner = p.id, value = b.price, accepted_bid = b.id, service = t.name where id = r.id;
  update public.bids set status = case when id = b.id then 'aceito' else 'perdeu' end, updated_at = now()
  where request_id = r.id and status = 'ativo';
  return true;
end $$;

create or replace function public.cancel_request(p_id uuid, p_token uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  done boolean;
begin
  update public.booking_requests set status = 'cancelado' where id = p_id and client_token = p_token and status = 'aberto';
  done := found;
  if done then
    update public.bids set status = 'perdeu', updated_at = now() where request_id = p_id and status = 'ativo';
  end if;
  return done;
end $$;

-- Página pública da diarista: só reputação. Pedidos entram sempre pelo leilão.
drop function public.public_profile(text);
create function public.public_profile(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where lower(slug) = lower(p_slug);
  if not found or p.name = '' then return null; end if;
  return public.pro_card(p) || jsonb_build_object(
    'city', p.city,
    'services', public.enabled_services(p),
    'active', public.plan_active(p),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', split_part(r.name, ' ', 1), 'rating', r.rating, 'quote', r.quote, 'tags', r.tags, 'created_at', r.created_at))
      from (select * from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 5) r
    ), '[]'::jsonb)
  );
end $$;

drop function public.booking_status(uuid, uuid);

-- Avaliação: só depois que a faxina aconteceu.
create or replace function public.submit_review(p_id uuid, p_token uuid, p_rating int, p_tags text[], p_quote text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token and status = 'aceito';
  if not found then raise exception 'nao_encontrado'; end if;
  if not exists (select 1 from public.jobs where request_id = r.id and (status = 'paga' or date <= public.today_br())) then
    raise exception 'cedo_demais';
  end if;
  insert into public.reviews (owner, request_id, name, rating, quote, tags)
  values (r.owner, r.id, r.name, greatest(1, least(p_rating, 5)), left(coalesce(p_quote, ''), 300), coalesce(p_tags[1:6], '{}'))
  on conflict (request_id) do update set rating = excluded.rating, quote = excluded.quote, tags = excluded.tags;
  return true;
end $$;

-- ---------- Permissões ----------
revoke all on function public.pro_feed() from public;
revoke all on function public.place_bid(uuid, numeric, text) from public;
revoke all on function public.withdraw_bid(uuid) from public;
grant execute on function public.pro_feed() to authenticated;
grant execute on function public.place_bid(uuid, numeric, text) to authenticated;
grant execute on function public.withdraw_bid(uuid) to authenticated;

revoke all on function public.create_open_request(text, text, text, text, text, date, text, text, text, int, text, text) from public;
revoke all on function public.request_status(uuid, uuid) from public;
revoke all on function public.accept_bid(uuid, uuid, uuid) from public;
revoke all on function public.cancel_request(uuid, uuid) from public;
revoke all on function public.public_profile(text) from public;
grant execute on function public.create_open_request(text, text, text, text, text, date, text, text, text, int, text, text) to anon, authenticated;
grant execute on function public.request_status(uuid, uuid) to anon, authenticated;
grant execute on function public.accept_bid(uuid, uuid, uuid) to anon, authenticated;
grant execute on function public.cancel_request(uuid, uuid) to anon, authenticated;
grant execute on function public.public_profile(text) to anon, authenticated;

-- Funções internas: ninguém chama direto pela API.
revoke all on function public.client_week_count(uuid, text, uuid, date, uuid) from public, anon, authenticated;
revoke all on function public.enforce_client_week() from public, anon, authenticated;
revoke all on function public.pro_card(public.profiles) from public, anon, authenticated;
revoke all on function public.pro_free_on(public.profiles, date) from public, anon, authenticated;
