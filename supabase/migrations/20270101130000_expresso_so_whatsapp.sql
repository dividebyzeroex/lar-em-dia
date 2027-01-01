-- Expresso só com nome e WhatsApp: a cliente escolhe hoje ou amanhã, deixa nome e WhatsApp e pode sair.
-- As diaristas de São Paulo livres no dia dizem se podem ir e a que horas. Bairro, tamanho e preço a cliente
-- combina no WhatsApp com a diarista que escolher. O bairro da busca fica "São Paulo" (a tabela exige um nome). Tudo aqui é novo: as funções do expresso antigo não mudam.
alter table public.express_searches add column if not exists contato boolean not null default false;
alter table public.express_searches add column if not exists client_name text;

-- Cliente: abre a busca e chama as diaristas.
create or replace function public.express_contato_start(p_service text, p_date date, p_name text, p_phone text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  t public.service_types;
  today date := public.today_br();
  v_date date := coalesce(p_date, today);
  nome text := left(trim(coalesce(p_name, '')), 80);
  tel text := left(trim(coalesce(p_phone, '')), 20);
  origin text := md5('express:' || coalesce(public.terms_request_meta() ->> 'ip', ''));
  known boolean := public.terms_request_meta() ->> 'ip' is not null;
  s public.express_searches;
  p record;
  mail text;
  reached uuid[] := '{}';
begin
  if public.setting_int('express', 0) <> 1 then raise exception 'express_desligada'; end if;
  if v_date not in (today, today + 1) then raise exception 'express_dia'; end if;
  if (now() at time zone 'America/Sao_Paulo')::time not between time '07:00' and time '21:30' then raise exception 'express_noite'; end if;
  if cardinality(public.express_times(p_service, v_date)) = 0 then raise exception 'express_tarde'; end if;
  if char_length(nome) < 2 then raise exception 'nome_invalido'; end if;
  if not public.valid_mobile(tel) then raise exception 'telefone_invalido'; end if;
  select * into t from public.service_types where id = p_service;
  if not found then raise exception 'express_dia'; end if;
  -- Os mesmos freios do expresso de sempre.
  perform pg_advisory_xact_lock(hashtext('express_start'));
  if (select count(*) from public.express_searches where created_at > now() - interval '1 hour') >= 15
    or (select count(*) from public.express_searches where created_at > now() - interval '24 hours') >= 60
    or (known and (select count(*) from public.express_searches where origin_key = origin and created_at > now() - interval '1 hour') >= 3)
    or (known and (select count(*) from public.express_searches where origin_key = origin and created_at > now() - interval '24 hours') >= 6)
    or (select count(*) from public.express_searches where created_at > now() - interval '24 hours' and public.digits(phone) = public.digits(tel)) >= 6
  then raise exception 'express_muitas'; end if;

  insert into public.express_searches (service_id, neighborhood, origin_key, date, expires_at, contato, client_name, phone)
  values (t.id, 'São Paulo', case when known then origin end, v_date,
    -- Hoje: 3 horas para a equipe chamar a cliente. Amanhã: até as 22h de hoje, nunca menos de uma hora.
    case when v_date = today then now() + interval '3 hours'
      else greatest(least(now() + interval '24 hours', (v_date - 1 + time '22:00') at time zone 'America/Sao_Paulo'), now() + interval '60 minutes') end,
    true, nome, tel)
  returning * into s;

  for p in select x.id, public.first_name(x.name) as first from public.express_pros(t.id, '', v_date) x order by md5(x.id::text || s.id::text) limit 60 loop
    if (select count(*) from public.express_searches e where e.created_at > now() - interval '24 hours' and p.id = any (e.called)) >= 6 then continue; end if;
    if exists (select 1 from public.push_subscriptions b where b.profile_id = p.id) then
      perform public.push_queue('express', p.id, null, 'Faxina para ' || public.express_when(v_date) || ' em São Paulo: você pode ir?',
        'Se a cliente escolher você, vocês combinam bairro e preço no WhatsApp.', '/diarista/express/' || s.id, 'express-' || s.id);
    else
      mail := public.user_email(p.id);
      if mail is null then continue; end if;
      perform public.enqueue_email('express_novo', s.id::text, mail,
        jsonb_build_object('primeiro', p.first, 'servico', t.name, 'bairro', 'São Paulo', 'busca', s.id, 'quando', public.express_when(v_date)));
    end if;
    reached := reached || p.id;
  end loop;
  if cardinality(reached) = 0 then raise exception 'express_ninguem'; end if;
  update public.express_searches set called = reached where id = s.id;
  perform public.push_kick();
  return jsonb_build_object('id', s.id, 'token', s.token);
end $$;

-- Cliente: como está a busca. Quem pode ir vale enquanto a busca estiver aberta.
create or replace function public.express_contato_status(p_id uuid, p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.express_searches;
begin
  update public.express_searches set seen_at = now() where id = p_id and token = p_token and contato returning * into s;
  if not found then return null; end if;
  return jsonb_build_object(
    'status', case when s.status = 'buscando' and not public.express_open(s) then 'acabou' else s.status end,
    'date', s.date, 'name', coalesce(s.client_name, ''), 'phone', coalesce(s.phone, ''), 'called', cardinality(s.called),
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(p.name), 'slug', p.slug, 'photo', public.pro_photo(p.id)))
      from (select id, name, slug from public.profiles where id = any (s.called) order by md5(id::text || s.id::text) limit 9) p), '[]'::jsonb),
    'offers', case when public.express_open(s) then coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'arrive', o.arrive, 'pro', public.pro_card(p)) order by o.created_at)
      from public.express_offers o join public.profiles p on p.id = o.owner
      where o.search_id = s.id and o.status = 'ativa' and public.plan_active(p) and public.pro_free_on(p, s.date)), '[]'::jsonb) else '[]'::jsonb end,
    -- Depois da escolha: com quem falar.
    'chosen', case when s.status = 'fechada' then (
      select jsonb_build_object('name', public.first_name(p.name), 'phone', coalesce(p.phone, ''), 'arrive', o.arrive, 'slug', p.slug)
      from public.express_offers o join public.profiles p on p.id = o.owner where o.search_id = s.id and o.status = 'aceita' limit 1) end);
end $$;

-- Cliente: escolhe quem vai. A diarista recebe o nome e o WhatsApp dela; as outras ficam livres.
create or replace function public.express_contato_pick(p_id uuid, p_token uuid, p_offer uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  o public.express_offers;
  x record;
begin
  select * into s from public.express_searches where id = p_id and token = p_token and contato for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if s.status = 'fechada' then return public.express_contato_status(p_id, p_token); end if;
  if not public.express_open(s) then raise exception 'express_acabou'; end if;
  select * into o from public.express_offers where id = p_offer and search_id = s.id and status = 'ativa' for update;
  if not found then raise exception 'lance_indisponivel'; end if;
  update public.express_searches set status = 'fechada' where id = s.id;
  update public.express_offers set status = 'aceita', updated_at = now() where id = o.id;
  perform public.push_queue('express', o.owner, null, 'Você foi escolhida!',
    coalesce(s.client_name, 'A cliente') || ' quer faxina ' || public.express_when(s.date) || '. Toque para chamar no WhatsApp.', '/diarista/express/' || s.id, 'express-' || s.id);
  for x in update public.express_offers set status = 'perdeu', updated_at = now() where search_id = s.id and id <> o.id and status in ('ativa', 'rever') returning owner loop
    perform public.push_queue('express', x.owner, null, 'A cliente escolheu outra diarista', 'Seu dia continua livre.', '/diarista', 'express-' || s.id);
  end loop;
  perform public.push_kick();
  return public.express_contato_status(p_id, p_token);
end $$;

-- Diarista: a busca como ela vê. O WhatsApp da cliente só aparece para quem foi escolhida.
create or replace function public.express_contato_card(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.id, 'service', t.name, 'date', s.date,
    'slots', to_jsonb(public.express_times(t.id, s.date)), 'open', public.express_open(s), 'plan', public.plan_active(p),
    'mine', (select jsonb_build_object('arrive', o.arrive, 'status', o.status) from public.express_offers o where o.search_id = s.id and o.owner = p.id),
    'client', case when exists (select 1 from public.express_offers o where o.search_id = s.id and o.owner = p.id and o.status = 'aceita')
      then jsonb_build_object('name', coalesce(s.client_name, ''), 'phone', coalesce(s.phone, '')) end)
  from public.express_searches s join public.profiles p on p.id = auth.uid() join public.service_types t on t.id = s.service_id
  where s.id = p_id and s.contato and p.id = any (s.called);
$$;

-- Diarista: "posso ir, chego às tantas". Sem preço: ele fica para a conversa com a cliente.
create or replace function public.express_contato_accept(p_id uuid, p_arrive text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then raise exception 'sem_perfil'; end if;
  select * into s from public.express_searches where id = p_id and contato for update;
  if not found or not (p.id = any (s.called)) or not public.express_open(s) then raise exception 'pedido_fechado'; end if;
  if not public.plan_active(p) then raise exception 'plano_pausado'; end if;
  if not public.pro_free_on(p, s.date) then raise exception 'dia_ocupado'; end if;
  if not (p_arrive = any (public.express_times(s.service_id, s.date))) then raise exception 'express_hora'; end if;
  -- Preço 0 = a combinar. told_at preenchido: os avisos com preço do expresso antigo não disparam para esta busca.
  insert into public.express_offers as o (search_id, owner, price, arrive, bedrooms, bathrooms, told_at)
  values (s.id, p.id, 0, p_arrive, s.bedrooms, s.bathrooms, now())
  on conflict (search_id, owner) do update set arrive = excluded.arrive, status = 'ativa', updated_at = now(), told_at = now()
    where o.status in ('ativa', 'recusada');
  perform public.express_push(s, public.first_name(p.name) || ' pode ir ' || public.express_when(s.date), 'Chega às ' || p_arrive || '. Toque para escolher.');
  perform public.push_kick();
  return public.express_contato_card(p_id);
end $$;

revoke all on function public.express_contato_start(text, date, text, text), public.express_contato_status(uuid, uuid), public.express_contato_pick(uuid, uuid, uuid),
  public.express_contato_card(uuid), public.express_contato_accept(uuid, text) from public;
grant execute on function public.express_contato_start(text, date, text, text), public.express_contato_status(uuid, uuid), public.express_contato_pick(uuid, uuid, uuid) to anon, authenticated;
grant execute on function public.express_contato_card(uuid), public.express_contato_accept(uuid, text) to authenticated;
revoke execute on function public.express_contato_card(uuid), public.express_contato_accept(uuid, text) from anon;
