-- Faxina express: a cliente toca em Básica ou Pesada e a busca já sai para as diaristas livres hoje
-- no bairro. A diarista aceita com o preço e a hora de chegada. O contato e o endereço só entram no
-- fechamento, que cria um pedido de verdade e usa o accept_bid de sempre (agenda, limites, bloqueios, e-mails).

create table if not exists public.express_searches (
  id uuid primary key default gen_random_uuid(),
  token uuid not null default gen_random_uuid(),
  service_id text not null references public.service_types(id),
  neighborhood text not null check (char_length(neighborhood) between 2 and 60),
  bedrooms integer not null default 2 check (bedrooms between 0 and 10),
  bathrooms integer not null default 1 check (bathrooms between 1 and 8),
  status text not null default 'buscando' check (status in ('buscando', 'fechada', 'cancelada')),
  called uuid[] not null default '{}',
  -- Só para limitar o uso; apagado depois de dois dias.
  origin_key text,
  request_id uuid references public.booking_requests(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists express_searches_open on public.express_searches (created_at desc);

create table if not exists public.express_offers (
  id uuid primary key default gen_random_uuid(),
  search_id uuid not null references public.express_searches(id) on delete cascade,
  owner uuid not null references public.profiles(id) on delete cascade,
  price numeric not null check (price > 0 and price < 10000),
  arrive text not null check (arrive ~ '^\d{2}:\d{2}$'),
  -- Tamanho da casa para o qual este preço vale.
  bedrooms integer not null,
  bathrooms integer not null,
  status text not null default 'ativa' check (status in ('ativa', 'rever', 'recusada', 'perdeu', 'aceita')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (search_id, owner)
);
create index if not exists express_offers_owner on public.express_offers (owner, updated_at desc);

-- Ninguém lê nem grava direto: tudo passa pelas funções abaixo.
alter table public.express_searches enable row level security;
alter table public.express_offers enable row level security;
revoke all on public.express_searches, public.express_offers from public, anon, authenticated;

insert into public.app_settings (key, value) values ('express', 1) on conflict (key) do nothing;

-- Horários de chegada de hoje: daqui a 75 minutos ou mais, e a faxina termina até as 20h.
create or replace function public.express_slots(p_service text, p_now timestamptz default now()) returns text[]
language sql stable security definer set search_path = public as $$
  with x as (
    select t.hours, (p_now at time zone 'America/Sao_Paulo')::time as loc from public.service_types t
    where t.id = p_service and t.active and t.id in ('padrao', 'pesada')),
  y as (select loc, (20 - hours) * 60 as last, (ceil((extract(hour from loc) * 60 + extract(minute from loc) + 75) / 30.0) * 30)::int as first from x)
  select coalesce(array_agg(lpad((m / 60)::text, 2, '0') || ':' || lpad((m % 60)::text, 2, '0') order by m), '{}')
  from y, generate_series(y.first, y.first + 120, 60) m
  where y.loc >= time '07:00' and m <= y.last;
$$;

-- Quem pode ser chamada: faz o serviço, atende o bairro e está livre hoje.
create or replace function public.express_pros(p_service text, p_neighborhood text) returns setof public.profiles
language sql stable security definer set search_path = public as $$
  select p.* from public.profiles p
  where trim(p.name) <> '' and p.slug is not null and coalesce(p.source, '') <> 'teste'
    and public.plan_active(p) and public.pro_does(p, p_service) and public.pro_free_on(p, public.today_br())
    and (coalesce(p_neighborhood, '') = '' and public.pro_covers(p, 'São Paulo') or public.pro_serves(p, 'São Paulo', p_neighborhood));
$$;

create or replace function public.express_open(s public.express_searches) returns boolean
language sql stable set search_path = public as $$
  select s.status = 'buscando' and s.expires_at > now();
$$;

-- O aceite vale 20 minutos: a diarista não fica presa esperando.
create or replace function public.express_fresh(o public.express_offers) returns boolean
language sql stable set search_path = public as $$
  select o.status in ('ativa', 'rever') and o.updated_at > now() - interval '20 minutes';
$$;

create or replace function public.express_info(p_neighborhood text default '') returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'on', public.setting_int('express', 0) = 1,
    'padrao', cardinality(public.express_slots('padrao')) > 0,
    'pesada', cardinality(public.express_slots('pesada')) > 0,
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(x.name), 'slug', x.slug))
      from (select name, slug from public.express_pros('padrao', left(p_neighborhood, 60)) order by md5(id::text || now()::text) limit 9) x), '[]'::jsonb));
$$;

create or replace function public.express_start(p_service text, p_neighborhood text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t public.service_types;
  hood text := public.canon_neighborhood('São Paulo', p_neighborhood);
  slots text[] := public.express_slots(p_service);
  origin text := md5('express:' || coalesce(public.terms_request_meta() ->> 'ip', ''));
  known boolean := public.terms_request_meta() ->> 'ip' is not null;
  s public.express_searches;
  p record;
  mail text;
  reached uuid[] := '{}';
begin
  if public.setting_int('express', 0) <> 1 then raise exception 'express_desligada'; end if;
  if cardinality(slots) = 0 then raise exception 'express_tarde'; end if;
  if not exists (select 1 from public.neighborhoods n where n.city_key = 'sao paulo' and n.status = 'ok' and n.name = hood) then raise exception 'express_bairro'; end if;
  select * into t from public.service_types where id = p_service;
  -- Uma de cada vez aqui dentro: os limites valem mesmo com toques ao mesmo tempo.
  perform pg_advisory_xact_lock(hashtext('express_start'));
  if (select count(*) from public.express_searches where created_at > now() - interval '1 hour') >= 15
    or (select count(*) from public.express_searches where created_at > now() - interval '24 hours') >= 60
    or (known and (select count(*) from public.express_searches where origin_key = origin and created_at > now() - interval '1 hour') >= 3)
    or (known and (select count(*) from public.express_searches where origin_key = origin and created_at > now() - interval '24 hours') >= 6)
  then raise exception 'express_muitas'; end if;
  update public.express_searches set origin_key = null where origin_key is not null and created_at < now() - interval '2 days';

  insert into public.express_searches (service_id, neighborhood, origin_key, expires_at)
  values (t.id, hood, case when known then origin end, now() + interval '40 minutes') returning * into s;

  for p in select x.id, public.first_name(x.name) as first from public.express_pros(t.id, hood) x order by md5(x.id::text || s.id::text) limit 60 loop
    -- No máximo 6 chamadas por dia para cada uma.
    if (select count(*) from public.express_searches e where e.created_at > now() - interval '24 hours' and p.id = any (e.called)) >= 6 then continue; end if;
    if exists (select 1 from public.push_subscriptions b where b.profile_id = p.id) then
      perform public.push_queue('express', p.id, null, 'Faxina para hoje: você pode ir?',
        t.name || ' em ' || hood || '. Toque para ver e aceitar com o seu preço.', '/diarista/express/' || s.id, 'express-' || s.id);
    else
      mail := public.user_email(p.id);
      if mail is null then continue; end if;
      perform public.enqueue_email('express_novo', s.id::text, mail,
        jsonb_build_object('primeiro', p.first, 'servico', t.name, 'bairro', hood, 'busca', s.id, 'chegada', slots[1]));
    end if;
    reached := reached || p.id;
  end loop;
  if cardinality(reached) = 0 then raise exception 'express_ninguem'; end if;
  update public.express_searches set called = reached where id = s.id;
  perform public.push_kick();
  return jsonb_build_object('id', s.id, 'token', s.token);
end $$;

create or replace function public.express_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.express_searches;
begin
  select * into s from public.express_searches where id = p_id and token = p_token;
  if not found then return null; end if;
  return jsonb_build_object(
    'status', case when s.status = 'buscando' and not public.express_open(s) then 'acabou' else s.status end,
    'service_id', s.service_id, 'neighborhood', s.neighborhood, 'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms,
    'created_at', s.created_at, 'called', cardinality(s.called),
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(p.name), 'slug', p.slug))
      from (select name, slug from public.profiles where id = any (s.called) order by md5(id::text || s.id::text) limit 9) p), '[]'::jsonb),
    'offers', case when public.express_open(s) then coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'price', o.price, 'arrive', o.arrive, 'status', o.status,
          'bedrooms', o.bedrooms, 'bathrooms', o.bathrooms, 'pro', public.pro_card(p)) order by o.created_at)
      from public.express_offers o join public.profiles p on p.id = o.owner
      where o.search_id = s.id and public.express_fresh(o) and public.plan_active(p)), '[]'::jsonb) else '[]'::jsonb end);
end $$;

create or replace function public.express_cancel(p_id uuid, p_token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare o record;
begin
  update public.express_searches set status = 'cancelada' where id = p_id and token = p_token and status = 'buscando';
  if not found then return false; end if;
  for o in update public.express_offers set status = 'perdeu', updated_at = now() where search_id = p_id and status in ('ativa', 'rever') returning owner loop
    perform public.push_queue('express', o.owner, null, 'A cliente cancelou a busca', 'Seu dia continua livre.', '/diarista', 'express-' || p_id);
  end loop;
  perform public.push_kick();
  return true;
end $$;

-- Casa maior do que o preço cobre: a diarista confirma o valor antes de valer.
create or replace function public.express_size(p_id uuid, p_token uuid, p_offer uuid, p_bedrooms integer, p_bathrooms integer) returns text
language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  o public.express_offers;
begin
  select * into s from public.express_searches where id = p_id and token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not public.express_open(s) then raise exception 'express_acabou'; end if;
  if p_bedrooms not between 0 and 10 or p_bathrooms not between 1 and 8 then raise exception 'express_tamanho'; end if;
  select * into o from public.express_offers where id = p_offer and search_id = s.id for update;
  if not found or not public.express_fresh(o) then raise exception 'lance_indisponivel'; end if;
  update public.express_searches set bedrooms = p_bedrooms, bathrooms = p_bathrooms where id = s.id;
  if o.status = 'ativa' and p_bedrooms <= o.bedrooms and p_bathrooms <= o.bathrooms then return 'ativa'; end if;
  if o.status = 'ativa' or s.bedrooms <> p_bedrooms or s.bathrooms <> p_bathrooms then
    update public.express_offers set status = 'rever', updated_at = now() where id = o.id;
    perform public.push_queue('express', o.owner, null, 'Confirme o valor da faxina de hoje',
      'A casa tem ' || p_bedrooms || case when p_bedrooms = 1 then ' quarto e ' else ' quartos e ' end || p_bathrooms || case when p_bathrooms = 1 then ' banheiro' else ' banheiros' end || '. Toque para confirmar ou mudar o preço.',
      '/diarista/express/' || s.id, 'express-' || s.id);
    if not exists (select 1 from public.push_subscriptions b where b.profile_id = o.owner) then
      perform public.enqueue_email('express_rever', o.id || ':' || p_bedrooms || ':' || p_bathrooms, public.user_email(o.owner),
        jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = o.owner), 'bairro', s.neighborhood, 'busca', s.id, 'quartos', p_bedrooms, 'banheiros', p_bathrooms));
    end if;
    perform public.push_kick();
  end if;
  return 'rever';
end $$;

create or replace function public.express_close(p_id uuid, p_token uuid, p_offer uuid, p_name text, p_phone text, p_email text, p_address text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  o public.express_offers;
  t public.service_types;
  r public.booking_requests;
  x record;
  v_bid uuid;
  mail text := lower(trim(coalesce(p_email, '')));
  loc timestamp := now() at time zone 'America/Sao_Paulo';
begin
  select * into s from public.express_searches where id = p_id and token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if s.status = 'fechada' and s.request_id is not null then
    -- Toque repetido ou internet que caiu na volta: devolve a mesma faxina.
    select * into r from public.booking_requests where id = s.request_id;
    if found then return jsonb_build_object('id', r.id, 'token', r.client_token); end if;
  end if;
  if not public.express_open(s) then raise exception 'express_acabou'; end if;
  select * into o from public.express_offers where id = p_offer and search_id = s.id for update;
  if not found or not public.express_fresh(o) then raise exception 'lance_indisponivel'; end if;
  if o.status <> 'ativa' or o.bedrooms < s.bedrooms or o.bathrooms < s.bathrooms then raise exception 'express_rever'; end if;
  if (public.today_br() + o.arrive::time) < loc + interval '15 minutes' then raise exception 'lance_indisponivel'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'nome_invalido'; end if;
  if not public.valid_mobile(p_phone) then raise exception 'telefone_invalido'; end if;
  if char_length(mail) > 120 or mail !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' or mail like '%@lustrei.local' then raise exception 'email_invalido'; end if;
  if not public.address_ok(p_address) then raise exception 'endereco_incompleto'; end if;
  select * into t from public.service_types where id = s.service_id;

  insert into public.booking_requests (owner, name, phone, city, neighborhood, address, date, start_time, end_time, service_id, size, rooms, frequency, notes, value, status, expires_at, details, same_day)
  values (null, left(trim(p_name), 80), left(trim(p_phone), 20), 'São Paulo', s.neighborhood, left(trim(p_address), 200), public.today_br(), o.arrive,
    to_char(o.arrive::time + make_interval(hours => t.hours), 'HH24:MI'), t.id,
    case when s.bedrooms <= 1 then 'Pequena' when s.bedrooms <= 3 then 'Média' else 'Grande' end,
    least(20, s.bedrooms + s.bathrooms + 1), 'Só uma vez', '', null, 'aberto', now() + interval '10 minutes',
    public.clean_details(jsonb_build_object('bedrooms', s.bedrooms, 'living_rooms', 1, 'bathrooms', s.bathrooms)), true)
  returning * into r;
  insert into public.bids (request_id, owner, price, message) values (r.id, o.owner, o.price, '') returning id into v_bid;
  -- Ela já escolheu: o aviso de "chegou um preço" não faz sentido.
  delete from public.email_outbox where kind = 'primeira_resposta' and ref = r.id::text and status = 'pendente';
  insert into public.request_contacts as c (request_id, email) values (r.id, mail)
    on conflict (request_id) do update set email = excluded.email, updated_at = now();
  perform public.accept_bid(r.id, r.client_token, v_bid);

  update public.express_searches set status = 'fechada', request_id = r.id where id = s.id;
  update public.express_offers set status = 'aceita', updated_at = now() where id = o.id;
  perform public.push_queue('express', o.owner, null, 'Você foi escolhida!', 'Faxina hoje às ' || o.arrive || ', ' || s.neighborhood || '. Já está na sua agenda.', '/diarista', 'express-' || s.id);
  for x in update public.express_offers set status = 'perdeu', updated_at = now() where search_id = s.id and id <> o.id and status in ('ativa', 'rever') returning owner loop
    perform public.push_queue('express', x.owner, null, 'A cliente fechou com outra diarista', 'Seu dia continua livre.', '/diarista', 'express-' || s.id);
  end loop;
  perform public.push_kick();
  return jsonb_build_object('id', r.id, 'token', r.client_token);
end $$;

-- ---------- Diarista ----------

create or replace function public.express_card(s public.express_searches, p public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.id, 'service', t.name, 'neighborhood', s.neighborhood, 'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms,
    'min_price', t.min_price, 'usual', public.listed_price(p, t.id), 'slots', to_jsonb(public.express_slots(t.id)),
    'open', public.express_open(s), 'plan', public.plan_active(p),
    'mine', (select jsonb_build_object('price', o.price, 'arrive', o.arrive,
        'status', case when o.status in ('ativa', 'rever') and not (public.express_fresh(o) and public.express_open(s)) then 'venceu' else o.status end)
      from public.express_offers o where o.search_id = s.id and o.owner = p.id))
  from public.service_types t where t.id = s.service_id;
$$;

create or replace function public.express_calls() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public.express_card(s, p) order by s.created_at desc), '[]'::jsonb)
  from public.express_searches s join public.profiles p on p.id = auth.uid()
  where p.id = any (s.called) and public.express_open(s)
    and not exists (select 1 from public.express_offers o where o.search_id = s.id and o.owner = p.id and o.status in ('recusada', 'perdeu'));
$$;

create or replace function public.express_call(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.express_card(s, p) from public.express_searches s join public.profiles p on p.id = auth.uid()
  where s.id = p_id and p.id = any (s.called);
$$;

create or replace function public.express_accept(p_id uuid, p_price numeric, p_arrive text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  p public.profiles;
  t public.service_types;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then raise exception 'sem_perfil'; end if;
  select * into s from public.express_searches where id = p_id for update;
  if not found or not (p.id = any (s.called)) then raise exception 'pedido_fechado'; end if;
  if not public.express_open(s) then raise exception 'pedido_fechado'; end if;
  if not public.plan_active(p) then raise exception 'plano_pausado'; end if;
  if not public.pro_free_on(p, public.today_br()) then raise exception 'dia_ocupado'; end if;
  select * into t from public.service_types where id = s.service_id;
  if p_price is null or p_price < t.min_price then raise exception 'abaixo_do_piso'; end if;
  if not (p_arrive = any (public.express_slots(t.id)))
    -- Só confirmando o valor: a hora que ela já tinha dito continua valendo.
    and not exists (select 1 from public.express_offers o where o.search_id = s.id and o.owner = p.id and o.arrive = p_arrive and public.express_fresh(o))
  then raise exception 'express_hora'; end if;
  insert into public.express_offers as o (search_id, owner, price, arrive, bedrooms, bathrooms)
  values (s.id, p.id, round(p_price, 2), p_arrive, s.bedrooms, s.bathrooms)
  on conflict (search_id, owner) do update
    set price = excluded.price, arrive = excluded.arrive, bedrooms = excluded.bedrooms, bathrooms = excluded.bathrooms, status = 'ativa', updated_at = now()
    where o.status in ('ativa', 'rever', 'recusada');
  -- A busca dura pelo menos o tempo deste aceite.
  update public.express_searches set expires_at = greatest(expires_at, now() + interval '20 minutes') where id = s.id;
  return public.express_card((select e from public.express_searches e where e.id = s.id), p);
end $$;

create or replace function public.express_refuse(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare s public.express_searches;
begin
  select * into s from public.express_searches where id = p_id and auth.uid() = any (called) for update;
  if not found or s.status <> 'buscando' then return false; end if;
  insert into public.express_offers as o (search_id, owner, price, arrive, bedrooms, bathrooms, status)
  values (s.id, auth.uid(), 1, '00:00', s.bedrooms, s.bathrooms, 'recusada')
  on conflict (search_id, owner) do update set status = 'recusada', updated_at = now() where o.status in ('ativa', 'rever');
  return true;
end $$;

revoke all on function public.express_slots(text, timestamptz), public.express_pros(text, text), public.express_open(public.express_searches),
  public.express_fresh(public.express_offers), public.express_card(public.express_searches, public.profiles) from public, anon, authenticated;
revoke all on function public.express_info(text), public.express_start(text, text), public.express_status(uuid, uuid), public.express_cancel(uuid, uuid),
  public.express_size(uuid, uuid, uuid, integer, integer), public.express_close(uuid, uuid, uuid, text, text, text, text),
  public.express_calls(), public.express_call(uuid), public.express_accept(uuid, numeric, text), public.express_refuse(uuid) from public, anon, authenticated;
grant execute on function public.express_info(text), public.express_start(text, text), public.express_status(uuid, uuid), public.express_cancel(uuid, uuid),
  public.express_size(uuid, uuid, uuid, integer, integer), public.express_close(uuid, uuid, uuid, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.express_calls(), public.express_call(uuid), public.express_accept(uuid, numeric, text), public.express_refuse(uuid) to authenticated, service_role;

-- ---------- Painel: chave de ligar e desligar, e contagem dos passos ----------
do $do$
declare
  def text := pg_get_functiondef('public.admin_set_setting(text, integer)'::regprocedure);
  steps text := pg_get_functiondef('public.count_step(text)'::regprocedure);
begin
  if position('''express''' in def) = 0 then
    def := replace(replace(def, 'if p_key in (''biz_plano'',', 'if p_key in (''express'', ''biz_plano'','), 'if p_key not in (''trial_days'',', 'if p_key not in (''express'', ''trial_days'',');
    if (length(def) - length(replace(def, '''express''', ''))) / length('''express''') <> 2 then raise exception 'admin_set_setting mudou: confira a migração'; end if;
    execute def;
  end if;
  if position('express_abriu' in steps) = 0 then
    steps := replace(steps, '''inicial'', ''tipo'',', '''express_abriu'', ''express_chamou'', ''express_aceitou'', ''express_fechou'', ''express_ninguem'', ''inicial'', ''tipo'',');
    if position('express_abriu' in steps) = 0 then raise exception 'count_step mudou: confira a migração'; end if;
    execute steps;
  end if;
end $do$;
