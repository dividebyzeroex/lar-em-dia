-- Painel: quem fechou na faxina express e com qual diarista, e as buscas que não fecharam.
create or replace function public.admin_express() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(x.item order by x.created_at desc) from (
    select s.created_at, jsonb_build_object(
      'id', s.id, 'created_at', s.created_at, 'service', t.name, 'neighborhood', s.neighborhood, 'date', coalesce(j.date, s.date),
      'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms, 'called', cardinality(s.called),
      'state', case when s.request_id is not null then 'fechada' when s.status = 'cancelada' then 'cancelada' when public.express_open(s) then 'aberta' else 'acabou' end,
      'client', coalesce(r.name, ''), 'client_phone', coalesce(r.phone, ''),
      'pro', coalesce(p.name, ''), 'pro_phone', coalesce(p.phone, ''), 'pro_slug', p.slug,
      'price', coalesce(j.value, r.value), 'start', j.start_time, 'job_status', j.status, 'client_report', j.client_report,
      'minutes', case when s.request_id is not null then round(extract(epoch from r.created_at - s.created_at) / 60) end,
      'offers', coalesce((select jsonb_agg(jsonb_build_object('pro', public.first_name(op.name), 'price', o.price, 'arrive', o.arrive, 'chosen', o.status = 'aceita') order by o.created_at)
        from public.express_offers o join public.profiles op on op.id = o.owner where o.search_id = s.id and o.status <> 'recusada'), '[]'::jsonb),
      'refused', (select count(*) from public.express_offers o where o.search_id = s.id and o.status = 'recusada')) as item
    from public.express_searches s
    join public.service_types t on t.id = s.service_id
    left join public.booking_requests r on r.id = s.request_id
    left join lateral (select * from public.jobs k where k.request_id = s.request_id order by k.created_at desc limit 1) j on true
    left join public.profiles p on p.id = coalesce(j.owner, r.owner)
    order by s.created_at desc limit 200) x), '[]'::jsonb);
end $$;
revoke all on function public.admin_express() from public, anon;
grant execute on function public.admin_express() to authenticated, service_role;
