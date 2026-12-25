-- Painel: cadastrar a cliente e pedir por ela. O pedido entra na conta dela, e a lista mostra quem tem cadastro e ainda não pediu.

-- A assinatura mudou (conta da cliente). O painel antigo aberto continua pedindo: o campo novo é opcional.
drop function if exists public.admin_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb);
CREATE OR REPLACE FUNCTION public.admin_open_request(p_name text, p_phone text, p_city text, p_neighborhood text, p_address text, p_date date, p_start text, p_service text, p_size text, p_rooms integer, p_frequency text, p_notes text, p_details jsonb default '{}'::jsonb, p_client uuid default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v jsonb;
  who text := current_setting('request.jwt.claims', true);
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_client is not null and not exists (select 1 from public.client_accounts where id = p_client) then raise exception 'cliente_sem_conta'; end if;
  -- Sem a conta de quem é da equipe: os avisos e o histórico são da cliente. Com cadastro, o pedido já entra na conta dela.
  perform set_config('request.jwt.claims', case when p_client is null then '{"role":"anon"}' else jsonb_build_object('role', 'authenticated', 'sub', p_client)::text end, true);
  perform set_config('lustrei.negocio', '1', true);
  v := public.create_open_request(p_name, p_phone, p_city, p_neighborhood, p_address, p_date, p_start, p_service, p_size, p_rooms, p_frequency, p_notes, p_details);
  perform set_config('lustrei.negocio', '', true);
  perform set_config('request.jwt.claims', coalesce(who, ''), true);
  return v;
end $function$;
revoke all on function public.admin_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, uuid) from public, anon;
grant execute on function public.admin_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.admin_clients(p_days integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    ),
    d as (
      select c.*, coalesce(c.account, (select a.id from public.client_accounts a where public.phone_key(a.phone) = c.pk order by a.created_at limit 1)) as uid from c
      union all
      -- Quem tem cadastro e ainda não pediu.
      select public.phone_key(a.phone), a.name, a.phone, a.city, a.neighborhood, a.id, 0, 0, 0, 0, 0, 0, a.created_at, a.created_at, a.id
      from public.client_accounts a
      where a.created_at >= since
        and not exists (select 1 from public.booking_requests r where r.service_id is not null and (r.client_user = a.id or public.phone_key(r.phone) = public.phone_key(a.phone)))
        and not exists (select 1 from public.business_accounts b where b.id = a.id)
        and not exists (select 1 from public.client_accounts o where public.phone_key(o.phone) = public.phone_key(a.phone) and (o.created_at, o.id) < (a.created_at, a.id))
    )
    select jsonb_agg(jsonb_build_object(
      'key', c.pk,
      'name', c.name,
      'phone', c.phone,
      'city', c.city,
      'neighborhood', c.neighborhood,
      'has_account', c.uid is not null,
      'user', c.uid,
      'email', (select u.email from auth.users u where u.id = c.uid),
      'address', coalesce(
        (select nullif(r.address, '') from public.booking_requests r where r.service_id is not null and public.phone_key(r.phone) = c.pk and r.receiver_name = '' order by r.created_at desc limit 1),
        (select a.address from public.client_accounts a where a.id = c.uid), ''),
      'total', c.total,
      'fechados', c.fechados,
      'abertos', c.abertos,
      'perdidos', c.perdidos,
      'spent', c.spent,
      'pros', c.pros,
      'first_at', c.first_at,
      'last_at', c.last_at,
      'requests', (
        select coalesce(jsonb_agg(jsonb_build_object('date', x.date, 'created_at', x.created_at, 'service', x.service, 'status', x.st, 'price', x.price, 'pro', x.pro_name, 'neighborhood', x.neighborhood)
                         order by x.created_at desc), '[]'::jsonb)
        from (select * from r where r.pk = c.pk order by created_at desc limit 10) x)
    ) order by c.total desc, c.last_at desc)
    from d c
  ), '[]'::jsonb);
end $function$;
