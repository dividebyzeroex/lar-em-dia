-- Piloto na cidade toda: 'Cidade toda' na lista vale para qualquer bairro, mesmo um que não está no cadastro.
-- A cidade continua em pré-lançamento: o mês grátis não começa e ninguém é cobrado.

create or replace function public.is_pilot_area(p_city text, p_neighborhood text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.launches l, unnest(l.pilot_neighborhoods) n
    where l.city_key = public.norm(p_city) and l.status = 'pre'
      and (public.norm(n) = 'cidade toda' or public.norm(n) = public.norm(public.canon_neighborhood(p_city, p_neighborhood))));
$$;

create or replace function public.admin_set_pilot(p_city_key text, p_neighborhoods text[])
returns text[] language plpgsql security definer set search_path to 'public' as $$
declare
  clean text[];
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if 'cidade toda' in (select public.norm(x) from unnest(coalesce(p_neighborhoods, '{}')) x) then
    update public.launches set pilot_neighborhoods = array['Cidade toda'] where city_key = p_city_key and status = 'pre';
    if not found then raise exception 'nao_encontrado'; end if;
    return array['Cidade toda'];
  end if;
  select coalesce(array_agg(n.name order by n.name), '{}') into clean
  from public.neighborhoods n
  where n.city_key = p_city_key and n.status = 'ok'
    and public.norm(n.name) in (select public.norm(x) from unnest(coalesce(p_neighborhoods, '{}')) x);
  if cardinality(clean) <> (select count(distinct public.norm(x)) from unnest(coalesce(p_neighborhoods, '{}')) x) then
    raise exception 'bairro_invalido';
  end if;
  if cardinality(clean) > 60 then raise exception 'bairros_demais'; end if;
  update public.launches set pilot_neighborhoods = clean where city_key = p_city_key and status = 'pre';
  if not found then raise exception 'nao_encontrado'; end if;
  return clean;
end $$;

create or replace function public.admin_launches()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'city_key', l.city_key, 'city', l.city, 'status', l.status, 'goal', l.goal,
      'founder_days', l.founder_days, 'opened_at', l.opened_at,
      'pros_complete', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x)),
      'founders', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and x.founder),
      'waitlist', (select count(*) from public.client_waitlist w where w.city_key = l.city_key),
      'waitlist_notified', (select count(*) from public.client_waitlist w where w.city_key = l.city_key and w.notified_at is not null),
      'pilot', coalesce((
        select jsonb_agg(jsonb_build_object('name', n, 'pros', (
          select count(*) from public.profiles x where x.name <> '' and public.plan_active(x)
            and (case when public.norm(n) = 'cidade toda' then public.pro_covers(x, l.city) else public.pro_serves(x, l.city, n) end))) order by n)
        from unnest(l.pilot_neighborhoods) n
      ), '[]'::jsonb),
      'people', coalesce((
        select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'phone', w.phone, 'neighborhood', w.neighborhood,
          'service_id', w.service_id, 'source', w.source, 'created_at', w.created_at, 'notified_at', w.notified_at,
          'ready', public.is_pilot_area(l.city, w.neighborhood))
          order by w.created_at)
        from public.client_waitlist w where w.city_key = l.city_key
      ), '[]'::jsonb)
    ) order by l.created_at)
    from public.launches l
  ), '[]'::jsonb);
end $$;

create or replace function public.email_new_requests()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  targets uuid[];
  pro uuid;
  mail text;
  n int := 0;
begin
  for r in
    select * from public.booking_requests b
    where b.status = 'aberto' and b.direct_to is null
      and coalesce(b.direct_opened_at, b.created_at) between now() - interval '6 hours' and now() - interval '45 seconds'
      and public.request_is_open(b)
    order by b.created_at
    limit 50
  loop
    targets := public.push_targets_for_request(r.id, 1);
    if r.partner_id is not null then targets := targets || public.push_targets_for_request(r.id, 3); end if;
    -- Ninguém atende o bairro, ou já passaram 10 minutos: avisa também as outras da cidade (igual aos avisos no celular).
    if cardinality(targets) = 0 or coalesce(r.direct_opened_at, r.created_at) < now() - interval '10 minutes' then targets := public.push_targets_for_request(r.id, 0); end if;
    for pro in select distinct t from unnest(targets) t loop
      mail := public.user_email(pro);
      if mail is null
         or exists (select 1 from public.push_subscriptions s where s.profile_id = pro)
         or exists (select 1 from public.bids b where b.request_id = r.id and b.owner = pro)
         or exists (select 1 from public.email_outbox o where o.kind = 'pedido_novo' and o.ref = r.id::text and o.to_email = mail)
         or (select count(*) from public.email_outbox o where o.kind = 'pedido_novo' and o.to_email = mail and o.created_at > now() - interval '24 hours') >= 6
      then continue; end if;
      perform public.enqueue_email('pedido_novo', r.id::text, mail,
        (public.email_request_data(r.id) - 'token' - 'cliente' - 'cliente_primeiro')
        || jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = pro)));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

update public.launches set pilot_neighborhoods = array['Cidade toda'] where city_key = 'sao paulo' and status = 'pre';
