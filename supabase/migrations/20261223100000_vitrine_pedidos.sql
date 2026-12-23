-- Vitrine pública de procura por faxina, por cidade: só pedidos e listas de espera reais,
-- sem nome, telefone ou endereço (bairro, tipo de faxina e dia).

create or replace function public.public_demand(p_city text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with open_req as (
    select r.id, r.city, r.neighborhood, r.date, r.start_time, r.created_at, t.id as service_id, t.name as service
    from public.booking_requests r join public.service_types t on t.id = r.service_id
    where public.request_is_open(r) and r.direct_to is null
  ),
  waiting as (
    select w.city, w.neighborhood, w.created_at, t.id as service_id, coalesce(t.name, 'Faxina') as service
    from public.client_waitlist w left join public.service_types t on t.id = w.service_id
    where w.notified_at is null and w.created_at > now() - interval '60 days'
  ),
  cities as (
    select public.norm(city) as key, min(city) as city, count(*) as total
    from (select city from open_req union all select city from waiting) c
    group by public.norm(city)
  )
  select jsonb_build_object(
    'cities', coalesce((select jsonb_agg(jsonb_build_object('city', city, 'total', total) order by total desc) from (select * from cities order by total desc limit 8) c), '[]'::jsonb),
    'city', p_city,
    'open', (select count(*) from open_req where p_city is not null and public.norm(city) = public.norm(p_city)),
    'waiting', (select count(*) from waiting where p_city is not null and public.norm(city) = public.norm(p_city)),
    'items', case when p_city is null then '[]'::jsonb else coalesce((
      select jsonb_agg(i order by i ->> 'kind', i ->> 'created_at' desc) from (
        (select jsonb_build_object('kind', 'pedido', 'id', id, 'neighborhood', coalesce(nullif(neighborhood, ''), city),
                                   'service_id', service_id, 'service', service, 'date', date, 'start_time', start_time, 'created_at', created_at) as i
         from open_req where public.norm(city) = public.norm(p_city) order by created_at desc limit 8)
        union all
        (select jsonb_build_object('kind', 'espera', 'neighborhood', coalesce(nullif(neighborhood, ''), city),
                                   'service_id', service_id, 'service', service, 'created_at', created_at) as i
         from waiting where public.norm(city) = public.norm(p_city) order by created_at desc limit 8)
      ) x
    ), '[]'::jsonb) end
  );
$$;
revoke all on function public.public_demand(text) from public;
grant execute on function public.public_demand(text) to anon, authenticated;
