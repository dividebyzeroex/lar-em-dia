-- Painel: pedidos de faxina por cliente (agrupados pelo celular).
-- p_days nulo = desde o início. Só administradores.

create or replace function public.admin_clients(p_days int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  since timestamptz := case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => greatest(1, least(p_days, 3650))) end;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    with r as (
      select
        r.id, r.created_at, r.date, r.name, r.phone, r.city, r.neighborhood, r.client_user,
        public.phone_key(r.phone) as pk,
        coalesce(s.name, r.service, 'Faxina') as service,
        case
          when r.status = 'aceito' then 'fechado'
          when r.status = 'cancelado' then 'cancelado'
          when r.expires_at < now() then 'sem_escolha'
          else 'aberto'
        end as st,
        b.price as price,
        p.name as pro_name
      from public.booking_requests r
      left join public.service_types s on s.id = r.service_id
      left join public.bids b on b.id = r.accepted_bid
      left join public.profiles p on p.id = b.owner
      where r.service_id is not null and r.created_at >= since and public.phone_key(r.phone) <> ''
    ),
    c as (
      select
        pk,
        (array_agg(name order by created_at desc))[1] as name,
        (array_agg(phone order by created_at desc))[1] as phone,
        (array_agg(city order by created_at desc))[1] as city,
        (array_agg(neighborhood order by created_at desc))[1] as neighborhood,
        (array_agg(client_user order by created_at desc) filter (where client_user is not null))[1] as account,
        count(*) as total,
        count(*) filter (where st = 'fechado') as fechados,
        count(*) filter (where st = 'aberto') as abertos,
        count(*) filter (where st in ('cancelado', 'sem_escolha')) as perdidos,
        coalesce(sum(price) filter (where st = 'fechado'), 0) as spent,
        count(distinct pro_name) filter (where st = 'fechado') as pros,
        min(created_at) as first_at,
        max(created_at) as last_at
      from r group by pk
    )
    select jsonb_agg(jsonb_build_object(
      'key', c.pk,
      'name', c.name,
      'phone', c.phone,
      'city', c.city,
      'neighborhood', c.neighborhood,
      'has_account', c.account is not null or exists (select 1 from public.client_accounts a where public.phone_key(a.phone) = c.pk),
      'email', (select u.email from auth.users u where u.id = coalesce(c.account, (select a.id from public.client_accounts a where public.phone_key(a.phone) = c.pk limit 1))),
      'total', c.total,
      'fechados', c.fechados,
      'abertos', c.abertos,
      'perdidos', c.perdidos,
      'spent', c.spent,
      'pros', c.pros,
      'first_at', c.first_at,
      'last_at', c.last_at,
      'requests', (
        select jsonb_agg(jsonb_build_object('date', x.date, 'created_at', x.created_at, 'service', x.service, 'status', x.st, 'price', x.price, 'pro', x.pro_name, 'neighborhood', x.neighborhood)
                         order by x.created_at desc)
        from (select * from r where r.pk = c.pk order by created_at desc limit 10) x)
    ) order by c.total desc, c.last_at desc)
    from c
  ), '[]'::jsonb);
end $$;

revoke all on function public.admin_clients(int) from public, anon;
grant execute on function public.admin_clients(int) to authenticated;
