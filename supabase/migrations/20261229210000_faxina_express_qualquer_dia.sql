-- Faxina express para qualquer dia: hoje, amanhã ou até 14 dias. A primeira que aceita aparece com o preço.
-- Quem não quer esperar deixa o e-mail e é avisada quando alguém aceitar.
-- express_start (só hoje) continua para quem está com o site antigo aberto; o site novo usa express_begin.
alter table public.express_searches add column if not exists date date not null default public.today_br();
alter table public.express_searches add column if not exists email text;
alter table public.express_searches add column if not exists seen_at timestamptz not null default now();

-- "hoje", "amanhã" ou "quinta, 02/01".
create or replace function public.express_when(p_date date) returns text
language sql stable set search_path = public as $$
  select case p_date - public.today_br() when 0 then 'hoje' when 1 then 'amanhã' else public.day_text(p_date) end;
$$;

-- Horários de chegada. Hoje: daqui a 75 minutos ou mais. Outro dia: manhã e começo da tarde. A faxina termina até as 20h.
create or replace function public.express_times(p_service text, p_date date) returns text[]
language sql stable security definer set search_path = public as $$
  select case when p_date = public.today_br() then public.express_slots(p_service)
    else (select coalesce(array_agg(x order by x), '{}') from public.service_types t, unnest(array['08:00', '09:00', '10:00', '13:00']) x
          where t.id = p_service and t.active and t.id in ('padrao', 'pesada') and left(x, 2)::int + t.hours <= 20) end;
$$;

-- Quem pode ser chamada: faz o serviço, atende o bairro e está livre no dia. Sem dia: todas que atendem.
create or replace function public.express_pros(p_service text, p_neighborhood text, p_date date) returns setof public.profiles
language sql stable security definer set search_path = public as $$
  select p.* from public.profiles p
  where trim(p.name) <> '' and p.slug is not null and coalesce(p.source, '') <> 'teste'
    and public.plan_active(p) and public.pro_does(p, p_service) and (p_date is null or public.pro_free_on(p, p_date))
    and (coalesce(p_neighborhood, '') = '' and public.pro_covers(p, 'São Paulo') or public.pro_serves(p, 'São Paulo', p_neighborhood));
$$;

-- O aceite vale 20 minutos para hoje e 6 horas para outro dia: a diarista não fica presa esperando.
create or replace function public.express_fresh(o public.express_offers) returns boolean
language sql stable set search_path = public as $$
  select o.status in ('ativa', 'rever') and o.updated_at > now() - case
    when (select s.date from public.express_searches s where s.id = o.search_id) > public.today_br() then interval '6 hours' else interval '20 minutes' end;
$$;

-- As buscas começam entre 7h e 21h30: ninguém é chamada de madrugada.
create or replace function public.express_info(p_neighborhood text default '') returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'on', public.setting_int('express', 0) = 1,
    'open', (now() at time zone 'America/Sao_Paulo')::time between time '07:00' and time '21:30',
    'padrao', cardinality(public.express_slots('padrao')) > 0,
    'pesada', cardinality(public.express_slots('pesada')) > 0,
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(x.name), 'slug', x.slug, 'photo', public.pro_photo(x.id)))
      from (select id, name, slug from public.express_pros('padrao', left(p_neighborhood, 60), null::date) order by md5(id::text || now()::text) limit 9) x), '[]'::jsonb));
$$;

create or replace function public.express_begin(p_service text, p_neighborhood text, p_date date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t public.service_types;
  today date := public.today_br();
  v_date date := coalesce(p_date, today);
  hood text := public.canon_neighborhood('São Paulo', p_neighborhood);
  slots text[];
  origin text := md5('express:' || coalesce(public.terms_request_meta() ->> 'ip', ''));
  known boolean := public.terms_request_meta() ->> 'ip' is not null;
  s public.express_searches;
  p record;
  mail text;
  reached uuid[] := '{}';
begin
  if public.setting_int('express', 0) <> 1 then raise exception 'express_desligada'; end if;
  if v_date < today or v_date > today + 14 then raise exception 'express_dia'; end if;
  if (now() at time zone 'America/Sao_Paulo')::time not between time '07:00' and time '21:30' then raise exception 'express_noite'; end if;
  slots := public.express_times(p_service, v_date);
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

  insert into public.express_searches (service_id, neighborhood, origin_key, date, expires_at)
  values (t.id, hood, case when known then origin end, v_date,
    case when v_date = today then now() + interval '40 minutes'
      -- Outro dia: até 24 horas, sem passar das 22h da véspera, e nunca menos de uma hora.
      else greatest(least(now() + interval '24 hours', (v_date - 1 + time '22:00') at time zone 'America/Sao_Paulo'), now() + interval '60 minutes') end)
  returning * into s;

  for p in select x.id, public.first_name(x.name) as first from public.express_pros(t.id, hood, v_date) x order by md5(x.id::text || s.id::text) limit 60 loop
    -- No máximo 6 chamadas por dia para cada uma.
    if (select count(*) from public.express_searches e where e.created_at > now() - interval '24 hours' and p.id = any (e.called)) >= 6 then continue; end if;
    if exists (select 1 from public.push_subscriptions b where b.profile_id = p.id) then
      perform public.push_queue('express', p.id, null, 'Faxina para ' || public.express_when(v_date) || ': você pode ir?',
        t.name || ' em ' || hood || '. A primeira que aceitar aparece para a cliente.', '/diarista/express/' || s.id, 'express-' || s.id);
    else
      mail := public.user_email(p.id);
      if mail is null then continue; end if;
      perform public.enqueue_email('express_novo', s.id::text, mail,
        jsonb_build_object('primeiro', p.first, 'servico', t.name, 'bairro', hood, 'busca', s.id, 'quando', public.express_when(v_date), 'chegada', case when v_date = today then slots[1] end));
    end if;
    reached := reached || p.id;
  end loop;
  if cardinality(reached) = 0 then raise exception 'express_ninguem'; end if;
  update public.express_searches set called = reached where id = s.id;
  perform public.push_kick();
  return jsonb_build_object('id', s.id, 'token', s.token);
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
    'created_at', s.created_at, 'called', cardinality(s.called), 'email', coalesce(s.email, ''),
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(p.name), 'slug', p.slug, 'photo', public.pro_photo(p.id)))
      from (select id, name, slug from public.profiles where id = any (s.called) order by md5(id::text || s.id::text) limit 9) p), '[]'::jsonb),
    'offers', case when public.express_open(s) then coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'price', o.price, 'arrive', o.arrive, 'status', o.status,
          'bedrooms', o.bedrooms, 'bathrooms', o.bathrooms, 'pro', public.pro_card(p)) order by o.created_at)
      from public.express_offers o join public.profiles p on p.id = o.owner
      where o.search_id = s.id and public.express_fresh(o) and public.plan_active(p)), '[]'::jsonb) else '[]'::jsonb end);
end $$;

-- "Me avise no e-mail".
create or replace function public.express_notify(p_id uuid, p_token uuid, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare mail text := lower(trim(coalesce(p_email, '')));
begin
  if char_length(mail) > 120 or mail !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' or mail like '%@lustrei.local' then raise exception 'email_invalido'; end if;
  update public.express_searches s set email = mail where s.id = p_id and s.token = p_token and public.express_open(s);
  if not found then raise exception 'express_acabou'; end if;
  return true;
end $$;

create or replace function public.express_card(s public.express_searches, p public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.id, 'service', t.name, 'neighborhood', s.neighborhood, 'date', s.date, 'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms,
    'min_price', t.min_price, 'usual', public.listed_price(p, t.id), 'slots', to_jsonb(public.express_times(t.id, s.date)),
    'open', public.express_open(s), 'plan', public.plan_active(p),
    'mine', (select jsonb_build_object('price', o.price, 'arrive', o.arrive,
        'status', case when o.status in ('ativa', 'rever') and not (public.express_fresh(o) and public.express_open(s)) then 'venceu' else o.status end)
      from public.express_offers o where o.search_id = s.id and o.owner = p.id))
  from public.service_types t where t.id = s.service_id;
$$;

create or replace function public.express_accept(p_id uuid, p_price numeric, p_arrive text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  p public.profiles;
  t public.service_types;
  v_offer uuid;
  was_review boolean;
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
  was_review := exists (select 1 from public.express_offers o where o.search_id = s.id and o.owner = p.id and o.status = 'rever');
  insert into public.express_offers as o (search_id, owner, price, arrive, bedrooms, bathrooms)
  values (s.id, p.id, round(p_price, 2), p_arrive, s.bedrooms, s.bathrooms)
  on conflict (search_id, owner) do update
    set price = excluded.price, arrive = excluded.arrive, bedrooms = excluded.bedrooms, bathrooms = excluded.bathrooms, status = 'ativa', updated_at = now()
    where o.status in ('ativa', 'rever', 'recusada')
  returning o.id into v_offer;
  -- A busca dura pelo menos o tempo deste aceite (sem entrar no dia da faxina marcada para outro dia).
  update public.express_searches set expires_at = case when date = public.today_br() then greatest(expires_at, now() + interval '20 minutes')
      else greatest(expires_at, least(now() + interval '6 hours', (date + time '00:00') at time zone 'America/Sao_Paulo')) end where id = s.id;
  -- Saiu da tela e pediu aviso: um e-mail na primeira que aceita, e outro quando a diarista confirma o valor da casa maior.
  if v_offer is not null and s.email is not null and s.seen_at < now() - interval '15 seconds' then
    perform public.enqueue_email('express_aceite', case when was_review then v_offer || ':' || round(p_price) else s.id::text end, s.email,
      jsonb_build_object('diarista', public.first_name(p.name), 'valor', round(p_price, 2), 'quando', public.express_when(s.date), 'chegada', p_arrive, 'bairro', s.neighborhood,
        'busca', s.id, 'token', s.token, 'hoje', s.date = public.today_br()));
  end if;
  return public.express_card((select e from public.express_searches e where e.id = s.id), p);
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
  if not public.express_open(s) or s.date < public.today_br() then raise exception 'express_acabou'; end if;
  select * into o from public.express_offers where id = p_offer and search_id = s.id for update;
  if not found or not public.express_fresh(o) then raise exception 'lance_indisponivel'; end if;
  if o.status <> 'ativa' or o.bedrooms < s.bedrooms or o.bathrooms < s.bathrooms then raise exception 'express_rever'; end if;
  if (s.date + o.arrive::time) < loc + interval '15 minutes' then raise exception 'lance_indisponivel'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'nome_invalido'; end if;
  if not public.valid_mobile(p_phone) then raise exception 'telefone_invalido'; end if;
  if char_length(mail) > 120 or mail !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' or mail like '%@lustrei.local' then raise exception 'email_invalido'; end if;
  if not public.address_ok(p_address) then raise exception 'endereco_incompleto'; end if;
  select * into t from public.service_types where id = s.service_id;

  insert into public.booking_requests (owner, name, phone, city, neighborhood, address, date, start_time, end_time, service_id, size, rooms, frequency, notes, value, status, expires_at, details, same_day)
  values (null, left(trim(p_name), 80), left(trim(p_phone), 20), 'São Paulo', s.neighborhood, left(trim(p_address), 200), s.date, o.arrive,
    to_char(o.arrive::time + make_interval(hours => t.hours), 'HH24:MI'), t.id,
    case when s.bedrooms <= 1 then 'Pequena' when s.bedrooms <= 3 then 'Média' else 'Grande' end,
    least(20, s.bedrooms + s.bathrooms + 1), 'Só uma vez', '', null, 'aberto', now() + interval '10 minutes',
    public.clean_details(jsonb_build_object('bedrooms', s.bedrooms, 'living_rooms', 1, 'bathrooms', s.bathrooms)), s.date = public.today_br())
  returning * into r;
  insert into public.bids (request_id, owner, price, message) values (r.id, o.owner, o.price, '') returning id into v_bid;
  -- Ela já escolheu: o aviso de "chegou um preço" não faz sentido.
  delete from public.email_outbox where kind = 'primeira_resposta' and ref = r.id::text and status = 'pendente';
  insert into public.request_contacts as c (request_id, email) values (r.id, mail)
    on conflict (request_id) do update set email = excluded.email, updated_at = now();
  perform public.accept_bid(r.id, r.client_token, v_bid);

  update public.express_searches set status = 'fechada', request_id = r.id where id = s.id;
  update public.express_offers set status = 'aceita', updated_at = now() where id = o.id;
  perform public.push_queue('express', o.owner, null, 'Você foi escolhida!', 'Faxina ' || public.express_when(s.date) || ' às ' || o.arrive || ', ' || s.neighborhood || '. Já está na sua agenda.', '/diarista', 'express-' || s.id);
  for x in update public.express_offers set status = 'perdeu', updated_at = now() where search_id = s.id and id <> o.id and status in ('ativa', 'rever') returning owner loop
    perform public.push_queue('express', x.owner, null, 'A cliente fechou com outra diarista', 'Seu dia continua livre.', '/diarista', 'express-' || s.id);
  end loop;
  perform public.push_kick();
  return jsonb_build_object('id', r.id, 'token', r.client_token);
end $$;

do $do$
declare def text := pg_get_functiondef('public.express_size(uuid, uuid, uuid, integer, integer)'::regprocedure);
begin
  def := replace(def, 'Confirme o valor da faxina de hoje', 'Confirme o valor da faxina');
  execute def;
end $do$;

revoke all on function public.express_when(date), public.express_times(text, date), public.express_pros(text, text, date), public.express_fresh(public.express_offers),
  public.express_card(public.express_searches, public.profiles) from public, anon, authenticated;
revoke all on function public.express_begin(text, text, date), public.express_notify(uuid, uuid, text) from public;
grant execute on function public.express_begin(text, text, date), public.express_notify(uuid, uuid, text) to anon, authenticated, service_role;
