-- Painel, "Visão geral": tudo o que os gráficos mostram, numa chamada só. Cadastros e pedidos de teste ficam de fora.
create or replace function public.admin_overview(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  v_days int := greatest(7, least(coalesce(p_days, 7), 90));
  v_today date := public.today_br();
  v_first date;
  v_from date;
  v_since timestamptz;
  v_prev timestamptz;
  v_first_at timestamptz;
  result jsonb;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;

  select min(created_at) into v_first_at from public.profiles where name <> '' and coalesce(source, '') <> 'teste' and public.norm(city) <> 'cidade de teste';
  v_first := coalesce((v_first_at at time zone 'America/Sao_Paulo')::date, v_today);
  -- O gráfico começa quando o Lustrei começou, para não mostrar semanas vazias. Pelo menos 7 dias.
  v_from := least(greatest(v_today - v_days + 1, v_first), v_today - 6);
  v_since := (v_today - v_days + 1)::timestamp at time zone 'America/Sao_Paulo';
  v_prev := v_since - make_interval(days => v_days);

  with
  pros as materialized (
    select p.id, p.city, p.created_at, (p.created_at at time zone 'America/Sao_Paulo')::date as day,
      exists (select 1 from public.bids b where b.owner = p.id) as answered,
      exists (select 1 from public.push_subscriptions s where s.profile_id = p.id) as alerts,
      case
        when p.blocked_at is not null then 'outras'
        when p.plan_status = 'overdue' then 'atrasada'
        when p.paid_until is not null and p.paid_until >= current_date then 'pagante'
        when p.plan_status = 'canceled' then 'outras'
        when p.free_started_at is null and public.plan_active(p) and exists (select 1 from public.launches l where l.city_key = public.norm(p.city) and l.status = 'pre') then 'esperando'
        when p.plan_status = 'trial' and p.trial_ends_at >= now() then 'gratis'
        else 'acabou'
      end as situation,
      public.plan_active(p) and (public.served_city(p.city) or exists (select 1 from unnest(p.extra_cities) c where public.served_city(c))) as can_take
    from public.profiles p
    where p.name <> '' and coalesce(p.source, '') <> 'teste' and public.norm(p.city) <> 'cidade de teste'
  ),
  reqs as materialized (
    select r.id, r.status, r.created_at, (r.created_at at time zone 'America/Sao_Paulo')::date as day, public.phone_key(r.phone) as person,
      (select min(b.created_at) from public.bids b where b.request_id = r.id) as first_bid,
      exists (select 1 from public.jobs j where j.request_id = r.id and (j.status = 'paga' or j.client_report = 'feita')) as done
    from public.booking_requests r
    where r.service_id is not null and public.norm(r.city) <> 'cidade de teste' and coalesce(r.source, '') <> 'teste'
  ),
  offers as materialized (
    select b.created_at, (b.created_at at time zone 'America/Sao_Paulo')::date as day from public.bids b join reqs r on r.id = b.request_id
  ),
  win as (select * from reqs where created_at >= v_since),
  days as (select d::date as d from generate_series(v_from, v_today, interval '1 day') d)
  select jsonb_build_object(
    'days', v_days, 'from', v_from, 'today', v_today,
    -- Só compara com o período anterior se ele existiu inteiro.
    'compare', v_first_at is not null and v_first_at <= v_prev,
    'totals', jsonb_build_object(
      'pros', (select count(*) from pros), 'pros_new', (select count(*) from pros where created_at >= v_since), 'pros_prev', (select count(*) from pros where created_at >= v_prev and created_at < v_since),
      'requests', (select count(*) from win), 'requests_prev', (select count(*) from reqs where created_at >= v_prev and created_at < v_since),
      'offers', (select count(*) from offers where created_at >= v_since), 'offers_prev', (select count(*) from offers where created_at >= v_prev and created_at < v_since),
      'clients', (select count(distinct person) from win), 'clients_prev', (select count(distinct person) from reqs where created_at >= v_prev and created_at < v_since),
      'upcoming', (select count(*) from public.jobs j where j.request_id in (select id from reqs) and j.status in ('esperando', 'confirmada') and j.date >= v_today),
      'paying', (select count(*) from pros where situation = 'pagante')),
    'daily', (select jsonb_agg(jsonb_build_object('d', d,
        'pros', (select count(*) from pros where day <= d), 'pros_new', (select count(*) from pros where day = d),
        'requests', (select count(*) from reqs where day = d), 'offers', (select count(*) from offers where day = d),
        'clients', (select count(distinct person) from reqs where day = d)) order by d) from days),
    'gauges', jsonb_build_object(
      'fast', (select count(*) from win where first_bid <= created_at + interval '4 hours'), 'requests', (select count(*) from win),
      'chosen', (select count(*) from win where status = 'aceito'),
      'answered', (select count(*) from pros where answered), 'alerts', (select count(*) from pros where alerts), 'pros', (select count(*) from pros)),
    'situation', (select coalesce(jsonb_object_agg(situation, n), '{}'::jsonb) from (select situation, count(*) n from pros group by 1) x),
    'funnel', jsonb_build_array(
      (select count(*) from win), (select count(*) from win where first_bid is not null),
      (select count(*) from win where status = 'aceito'), (select count(*) from win where done)),
    'ahead', (select jsonb_agg(jsonb_build_object('d', d,
        'free', (select count(*) from pros x join public.profiles p on p.id = x.id where x.can_take and public.pro_free_on(p, d)),
        'jobs', (select count(*) from public.jobs j where j.date = d and j.request_id in (select id from reqs) and j.status in ('esperando', 'confirmada', 'paga'))) order by d)
      from (select v_today + i as d from generate_series(0, 6) i) a),
    'cities', (select coalesce(jsonb_agg(jsonb_build_object('city', l.city, 'goal', l.goal, 'open', public.served_city(l.city),
        'pros', (select count(*) from pros where public.norm(pros.city) = l.city_key)) order by l.created_at), '[]'::jsonb) from public.launches l),
    'prices', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'n', x.n, 'low', x.low, 'avg', x.avg, 'high', x.high, 'floor', x.min_price) order by x.n desc, x.name), '[]'::jsonb)
      from (select s.name, s.min_price, count(*) n, min(b.price) low, round(avg(b.price)) avg, max(b.price) high
            from public.bids b join public.booking_requests r on r.id = b.request_id join public.service_types s on s.id = r.service_id
            where b.created_at >= now() - interval '90 days' and b.request_id in (select id from reqs)
            group by s.id, s.name, s.min_price order by count(*) desc limit 6) x)
  ) into result;
  return result;
end $$;
revoke all on function public.admin_overview(integer) from public, anon;
grant execute on function public.admin_overview(integer) to authenticated;
