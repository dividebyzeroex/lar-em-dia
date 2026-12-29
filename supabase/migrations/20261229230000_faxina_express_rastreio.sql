-- Faxina express com rastreio: o contato entra antes de chamar as diaristas, e a cliente pode sair da tela.
-- Ela é avisada (e-mail e aviso no celular) a cada diarista que aceita, até 3 por busca, antes de a proposta vencer
-- e quando a busca acaba sem fechar. O relógio (express_tick) é ligado em outro arquivo, depois que o site novo estiver no ar.
alter table public.express_searches add column if not exists phone text;
alter table public.express_searches add column if not exists told integer not null default 0;
alter table public.express_searches add column if not exists reminded_at timestamptz;
alter table public.express_searches add column if not exists ended_at timestamptz;
alter table public.express_offers add column if not exists told_at timestamptz;
-- A diarista confirmou o valor da casa maior: a cliente está esperando por isso, então avisa sempre.
alter table public.express_offers add column if not exists confirmed boolean not null default false;
-- Buscas de antes desta mudança não geram aviso atrasado.
update public.express_searches set ended_at = now() where ended_at is null and expires_at < now();

-- Celulares que querem o aviso de uma busca. Só o servidor lê e grava.
create table if not exists public.express_watch (
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  search_id uuid not null references public.express_searches (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (subscription_id, search_id)
);
create index if not exists express_watch_search on public.express_watch (search_id);
alter table public.express_watch enable row level security;
revoke all on public.express_watch from public, anon, authenticated;
alter table public.push_outbox add column if not exists search_id uuid references public.express_searches (id) on delete cascade;

create or replace function public.express_push(s public.express_searches, p_title text, p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.express_watch w where w.search_id = s.id) then return; end if;
  insert into public.push_outbox (kind, search_id, title, body, url, tag)
  values ('express', s.id, p_title, p_body, '/faxina-express?busca=' || s.id || '&t=' || s.token, 'express-cliente-' || s.id);
end $$;

-- Conta à cliente quem aceitou enquanto ela não estava com a tela aberta. Devolve quantos avisos saíram.
create or replace function public.express_tell(p_search uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  o record;
  n integer := 0;
begin
  select * into s from public.express_searches where id = p_search for update;
  if not found or not public.express_open(s) or s.seen_at > now() - interval '15 seconds' then return 0; end if;
  for o in
    select x.*, public.first_name(p.name) as first from public.express_offers x join public.profiles p on p.id = x.owner
    where x.search_id = s.id and x.status = 'ativa' and x.told_at is null and public.express_fresh(x) and public.plan_active(p)
      and x.updated_at > s.seen_at
    order by x.updated_at
  loop
    if s.told + n >= 3 and not o.confirmed then continue; end if;
    update public.express_offers set told_at = now() where id = o.id;
    n := n + 1;
    perform public.enqueue_email('express_aceite', o.id || ':' || extract(epoch from o.updated_at)::bigint, s.email,
      jsonb_build_object('diarista', o.first, 'valor', o.price, 'quando', public.express_when(s.date), 'chegada', o.arrive, 'bairro', s.neighborhood,
        'busca', s.id, 'token', s.token, 'hoje', s.date = public.today_br(), 'confirmou', o.confirmed));
    perform public.express_push(s, o.first || case when o.confirmed then ' confirmou o valor' else ' aceitou a sua faxina' end,
      'R$ ' || replace(trim(to_char(o.price, 'FM999990.00')), '.', ',') || ', ' || public.express_when(s.date) || ' às ' || o.arrive || '. Toque para ver e fechar.');
  end loop;
  if n > 0 then update public.express_searches set told = told + n where id = s.id; end if;
  return n;
end $$;

-- Roda a cada minuto.
create or replace function public.express_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  loc timestamp := p_now at time zone 'America/Sao_Paulo';
  s public.express_searches;
  o record;
  n integer := 0;
begin
  -- 1. Quem saiu segundos antes de alguém aceitar.
  for s in select * from public.express_searches e where e.status = 'buscando' and e.expires_at > p_now
    and exists (select 1 from public.express_offers x where x.search_id = e.id and x.status = 'ativa' and x.told_at is null and x.updated_at > e.seen_at)
  loop
    n := n + public.express_tell(s.id);
  end loop;

  -- 2. A proposta está perto de vencer e ela não respondeu. Uma vez por busca, nunca de madrugada.
  if loc::time between time '07:00' and time '22:00' then
    for s in select * from public.express_searches e where e.status = 'buscando' and e.expires_at > p_now and e.reminded_at is null
      and e.seen_at < p_now - interval '2 minutes' and (e.email is not null or exists (select 1 from public.express_watch w where w.search_id = e.id))
      for update of e skip locked
    loop
      select x.*, public.first_name(p.name) as first into o from public.express_offers x join public.profiles p on p.id = x.owner
      where x.search_id = s.id and x.status = 'ativa' and public.express_fresh(x) and public.plan_active(p)
        and case when s.date = loc::date then x.updated_at < p_now - interval '12 minutes'
          else x.updated_at < p_now - interval '5 hours'
            -- Vence de madrugada: lembra antes de ela dormir.
            or (loc::time >= time '21:00' and x.updated_at < p_now - interval '90 minutes') end
      order by x.price limit 1;
      if not found then continue; end if;
      update public.express_searches set reminded_at = p_now where id = s.id;
      perform public.enqueue_email('express_lembrete', s.id::text, s.email,
        jsonb_build_object('diarista', o.first, 'valor', o.price, 'quando', public.express_when(s.date), 'chegada', o.arrive, 'bairro', s.neighborhood, 'busca', s.id, 'token', s.token));
      perform public.express_push(s, o.first || ' ainda espera você', 'A proposta para ' || public.express_when(s.date) || ' vence logo. Toque para fechar.');
      n := n + 1;
    end loop;

    -- 3. A busca acabou sem fechar, e ela não estava vendo.
    for s in update public.express_searches e set ended_at = p_now
      where e.status = 'buscando' and e.ended_at is null and e.expires_at <= p_now returning e.*
    loop
      if s.seen_at >= s.expires_at or s.expires_at < p_now - interval '14 hours' then continue; end if;
      perform public.enqueue_email('express_fim', s.id::text, s.email,
        jsonb_build_object('bairro', s.neighborhood, 'quando', public.express_when(s.date), 'tipo', s.service_id,
          'dia', case when s.date > loc::date then s.date else loc::date + 1 end,
          'houve', exists (select 1 from public.express_offers x where x.search_id = s.id and x.status <> 'recusada')));
      if exists (select 1 from public.express_offers x where x.search_id = s.id and x.status <> 'recusada') then
        perform public.express_push(s, 'Sua busca terminou', 'O tempo da proposta acabou. Toque para tentar de novo.');
      else
        perform public.express_push(s, 'Ninguém aceitou desta vez', 'Toque para escolher outro dia ou fazer um pedido normal.');
      end if;
      n := n + 1;
    end loop;
  end if;

  -- 4. Busca que não virou faxina: o contato sai depois de 30 dias.
  update public.express_searches set phone = null, email = null
  where created_at < p_now - interval '30 days' and request_id is null and (phone is not null or email is not null);

  if n > 0 then perform public.push_kick(); end if;
  return n;
end $$;

-- Começa a busca já com o contato. O express_begin sem contato continua por enquanto, para quem está com o site antigo aberto.
create or replace function public.express_begin(p_service text, p_neighborhood text, p_date date, p_phone text, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  mail text := lower(trim(coalesce(p_email, '')));
  tel text := left(trim(coalesce(p_phone, '')), 20);
  r jsonb;
begin
  if not public.valid_mobile(tel) then raise exception 'telefone_invalido'; end if;
  if char_length(mail) > 120 or mail !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' or mail like '%@lustrei.local' then raise exception 'email_invalido'; end if;
  -- O mesmo contato não recebe avisos de buscas sem fim.
  if (select count(*) from public.express_searches where created_at > now() - interval '24 hours' and (email = mail or public.digits(phone) = public.digits(tel))) >= 6 then raise exception 'express_muitas'; end if;
  r := public.express_begin(p_service, p_neighborhood, p_date);
  update public.express_searches set phone = tel, email = mail where id = (r ->> 'id')::uuid;
  return r;
end $$;

-- Marca que a cliente está com a tela aberta: só recebe e-mail quem saiu.
create or replace function public.express_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare s public.express_searches;
begin
  update public.express_searches set seen_at = now() where id = p_id and token = p_token returning * into s;
  if not found then return null; end if;
  return jsonb_build_object(
    'status', case when s.status = 'buscando' and not public.express_open(s) then 'acabou' else s.status end,
    'service_id', s.service_id, 'neighborhood', s.neighborhood, 'date', s.date, 'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms,
    'created_at', s.created_at, 'called', cardinality(s.called), 'email', coalesce(s.email, ''), 'phone', coalesce(s.phone, ''),
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(p.name), 'slug', p.slug, 'photo', public.pro_photo(p.id)))
      from (select id, name, slug from public.profiles where id = any (s.called) order by md5(id::text || s.id::text) limit 9) p), '[]'::jsonb),
    'offers', case when public.express_open(s) then coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'price', o.price, 'arrive', o.arrive, 'status', o.status,
          'bedrooms', o.bedrooms, 'bathrooms', o.bathrooms, 'pro', public.pro_card(p)) order by o.created_at)
      from public.express_offers o join public.profiles p on p.id = o.owner
      where o.search_id = s.id and public.express_fresh(o) and public.plan_active(p)), '[]'::jsonb) else '[]'::jsonb end);
end $$;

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
  if not public.pro_free_on(p, s.date) then raise exception 'dia_ocupado'; end if;
  select * into t from public.service_types where id = s.service_id;
  if p_price is null or p_price < t.min_price then raise exception 'abaixo_do_piso'; end if;
  if not (p_arrive = any (public.express_times(t.id, s.date)))
    -- Só confirmando o valor: a hora que ela já tinha dito continua valendo.
    and not exists (select 1 from public.express_offers o where o.search_id = s.id and o.owner = p.id and o.arrive = p_arrive and public.express_fresh(o))
  then raise exception 'express_hora'; end if;
  insert into public.express_offers as o (search_id, owner, price, arrive, bedrooms, bathrooms)
  values (s.id, p.id, round(p_price, 2), p_arrive, s.bedrooms, s.bathrooms)
  on conflict (search_id, owner) do update
    set price = excluded.price, arrive = excluded.arrive, bedrooms = excluded.bedrooms, bathrooms = excluded.bathrooms, status = 'ativa', updated_at = now(),
      told_at = null, confirmed = o.status = 'rever'
    where o.status in ('ativa', 'rever', 'recusada');
  -- A busca dura pelo menos o tempo deste aceite (sem entrar no dia da faxina marcada para outro dia).
  update public.express_searches set expires_at = case when date = public.today_br() then greatest(expires_at, now() + interval '20 minutes')
      else greatest(expires_at, least(now() + interval '6 hours', (date + time '00:00') at time zone 'America/Sao_Paulo')) end where id = s.id;
  -- Quem saiu da tela é avisada agora; quem acabou de sair, na próxima volta do relógio.
  if public.express_tell(s.id) > 0 then perform public.push_kick(); end if;
  return public.express_card((select e from public.express_searches e where e.id = s.id), p);
end $$;

create or replace function public.admin_express() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(x.item order by x.created_at desc) from (
    select s.created_at, jsonb_build_object(
      'id', s.id, 'created_at', s.created_at, 'service', t.name, 'neighborhood', s.neighborhood, 'date', coalesce(j.date, s.date),
      'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms, 'called', cardinality(s.called),
      'state', case when s.request_id is not null then 'fechada' when s.status = 'cancelada' then 'cancelada' when public.express_open(s) then 'aberta' else 'acabou' end,
      'client', coalesce(r.name, ''), 'client_phone', coalesce(r.phone, s.phone, ''), 'client_email', coalesce(s.email, ''), 'seen_at', s.seen_at, 'token', s.token,
      -- Uma diarista aceitou, está esperando, e a cliente ainda não respondeu.
      'waiting', s.request_id is null and public.express_open(s) and exists (select 1 from public.express_offers w where w.search_id = s.id and w.status = 'ativa' and public.express_fresh(w)),
      'pro', coalesce(p.name, ''), 'pro_phone', coalesce(p.phone, ''), 'pro_slug', p.slug,
      'price', coalesce(j.value, r.value), 'start', j.start_time, 'job_status', j.status, 'client_report', j.client_report,
      'minutes', case when s.request_id is not null then round(extract(epoch from r.created_at - s.created_at) / 60) end,
      'offers', coalesce((select jsonb_agg(jsonb_build_object('pro', public.first_name(op.name), 'price', o.price, 'arrive', o.arrive, 'chosen', o.status = 'aceita', 'fresh', o.status = 'ativa' and public.express_fresh(o)) order by o.created_at)
        from public.express_offers o join public.profiles op on op.id = o.owner where o.search_id = s.id and o.status <> 'recusada'), '[]'::jsonb),
      'refused', (select count(*) from public.express_offers o where o.search_id = s.id and o.status = 'recusada')) as item
    from public.express_searches s
    join public.service_types t on t.id = s.service_id
    left join public.booking_requests r on r.id = s.request_id
    left join lateral (select * from public.jobs k where k.request_id = s.request_id order by k.created_at desc limit 1) j on true
    left join public.profiles p on p.id = coalesce(j.owner, r.owner)
    order by s.created_at desc limit 200) x), '[]'::jsonb);
end $$;

do $do$
declare def text := pg_get_functiondef('public.count_step(text)'::regprocedure);
begin
  if def not like '%express_contato%' then
    execute replace(def, '''express_chamou'',', '''express_contato'', ''express_chamou'',');
  end if;
end $do$;

revoke all on function public.express_push(public.express_searches, text, text), public.express_tell(uuid), public.express_tick(timestamptz) from public, anon, authenticated;
revoke all on function public.express_begin(text, text, date, text, text) from public;
grant execute on function public.express_begin(text, text, date, text, text) to anon, authenticated, service_role;
