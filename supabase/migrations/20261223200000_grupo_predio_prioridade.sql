-- Fase 3b/3c das parcerias.
-- 3b: pedido feito pela página dos moradores vai primeiro só para as diaristas do grupo do prédio,
--     por 30 minutos, quando alguma delas está livre no dia. Depois abre para a região.
-- 3c: lista pública de prédios com vagas, para atrair diaristas novas.

create or replace function public.in_building_group(p_profile uuid, p_partner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.building_pros where partner_id = p_partner and profile_id = p_profile and left_at is null);
$$;

-- Pedido ainda exclusivo do grupo do prédio?
create or replace function public.request_group_only(r public.booking_requests) returns boolean
language sql stable security definer set search_path = public as $$
  select r.partner_id is not null and r.direct_to is null
    and r.created_at > now() - interval '30 minutes'
    and exists (
      select 1 from public.building_pros b join public.profiles p on p.id = b.profile_id
      where b.partner_id = r.partner_id and b.left_at is null
        and public.plan_active(p) and public.pro_does(p, r.service_id) and public.pro_free_on(p, r.date)
        and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week()
    );
$$;

create or replace function public.request_visible_to(r public.booking_requests, p public.profiles) returns boolean
language sql stable security definer set search_path = public as $$
  select not public.request_group_only(r) or public.in_building_group(p.id, r.partner_id);
$$;

CREATE OR REPLACE FUNCTION public.push_targets_for_request(p_request uuid, p_wave integer DEFAULT 0)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(array_agg(p.id), '{}')
  from public.booking_requests r
  join public.profiles p on public.pro_covers(p, r.city)
  where r.id = p_request
    and public.request_is_open(r)
    and (r.direct_to is null or p.id = r.direct_to)
    and (case
           -- 3: só o grupo do prédio; 4: todas da região menos o grupo (quando o prédio abre).
           when p_wave = 3 then r.partner_id is not null and public.in_building_group(p.id, r.partner_id)
           when p_wave = 4 then r.partner_id is null or not public.in_building_group(p.id, r.partner_id)
           else p_wave = 0 or r.direct_to is not null or (p_wave = 1) = public.pro_serves(p, r.city, r.neighborhood)
         end)
    and (p_wave = 3 or public.request_visible_to(r, p))
    and p.name <> ''
    and public.plan_active(p)
    and public.pro_does(p, r.service_id)
    and public.pro_free_on(p, r.date)
    and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week();
$function$;

CREATE OR REPLACE FUNCTION public.pro_feed()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'direct')::boolean desc, (item ->> 'mine_status') is null, (item ->> 'in_my_area')::boolean desc, item ->> 'date', item ->> 'start_time')
    from (
      select jsonb_build_object(
        'id', r.id,
        'client_name', split_part(r.name, ' ', 1),
        'client', public.client_reputation(r.phone),
        'direct', coalesce(r.direct_to = p.id, false),
        'shared_by', (select string_agg(split_part(sp.name, ' ', 1), ', ') from public.request_shares s join public.profiles sp on sp.id = s.from_pro
                      where s.request_id = r.id and s.to_pro = p.id),
        'date', r.date,
        'start_time', r.start_time,
        'end_time', r.end_time,
        'city', r.city,
        'neighborhood', r.neighborhood,
        'size', r.size,
        'rooms', r.rooms,
        'frequency', r.frequency,
        'notes', r.notes,
        'details', r.details,
        'service_id', r.service_id,
        'service', t.name,
        'min_price', t.min_price,
        'hours', t.hours,
        'expires_at', r.expires_at,
        'status', case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end,
        'bid_count', (select count(*) from public.bids x where x.request_id = r.id and x.status = 'ativo'),
        'in_my_area', public.pro_serves(p, r.city, r.neighborhood) or (r.partner_id is not null and public.in_building_group(p.id, r.partner_id)),
        'building', case when r.partner_id is not null and public.in_building_group(p.id, r.partner_id)
                         then (select company_name from public.partners where id = r.partner_id) end,
        'mine_price', b.price,
        'mine_message', b.message,
        'mine_status', b.status,
        'created_at', r.created_at
      ) as item
      from public.booking_requests r
      join public.service_types t on t.id = r.service_id
      left join public.bids b on b.request_id = r.id and b.owner = p.id
      where (
        -- Pedidos abertos na cidade dela, de faxina que ela faz, em dia livre e dentro do limite da cliente.
        b.id is null
        and public.request_is_open(r)
        and (r.direct_to is null or (r.direct_to = p.id and r.direct_declined_at is null))
        and public.pro_covers(p, r.city)
        and public.request_visible_to(r, p)
        and public.pro_does(p, r.service_id)
        and public.pro_free_on(p, r.date)
        and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week()
      ) or (
        -- Pedidos em que ela já respondeu (para acompanhar o resultado).
        b.id is not null and r.created_at > now() - interval '14 days'
      )
      limit 100
    ) feed
  ), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.place_bid(p_request uuid, p_price numeric, p_message text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.profiles;
  r public.booking_requests;
  t public.service_types;
  b public.bids;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found or p.name = '' then raise exception 'sem_perfil'; end if;
  if not public.plan_active(p) then raise exception 'plano_pausado'; end if;
  select * into r from public.booking_requests where id = p_request for update;
  if not found or not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  if r.direct_to is not null and r.direct_to <> p.id then raise exception 'pedido_fechado'; end if;
  if not public.request_visible_to(r, p) then raise exception 'pedido_fechado'; end if;
  if not public.pro_covers(p, r.city) then raise exception 'fora_da_cidade'; end if;
  if not public.pro_does(p, r.service_id) then raise exception 'servico_nao_oferecido'; end if;
  select * into t from public.service_types where id = r.service_id;
  if p_price < t.min_price then raise exception 'abaixo_do_piso'; end if;
  if not public.pro_free_on(p, r.date) then raise exception 'dia_ocupado'; end if;
  if public.client_week_count(p.id, r.phone, null, r.date, null) >= public.max_per_client_week() then raise exception 'limite_semana'; end if;

  insert into public.bids (request_id, owner, price, message)
  values (r.id, p.id, round(p_price, 2), left(coalesce(trim(p_message), ''), 200))
  on conflict (request_id, owner) do update
    set price = excluded.price, message = excluded.message, status = 'ativo', updated_at = now()
    where public.bids.status in ('ativo', 'retirado')
  returning * into b;
  if b.id is null then raise exception 'pedido_fechado'; end if;
  return jsonb_build_object('id', b.id, 'price', b.price);
end $function$;

-- Segunda leva: também abre os pedidos do prédio depois dos 30 minutos.
create or replace function public.push_second_wave_kick()
 returns void language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
begin
  if exists (
    select 1 from public.booking_requests r
    where r.status = 'aberto' and r.direct_to is null
      and r.created_at between now() - interval '90 minutes' and now() - interval '10 minutes'
      and not exists (select 1 from public.push_log l where l.kind = 'segunda_onda' and l.ref = r.id::text)
      and not public.request_group_only(r)
  ) then
    perform net.http_post(
      url := 'https://lustrei.com.br/api/push',
      body := jsonb_build_object('action', 'notify', 'kind', 'segunda_onda'),
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-lustrei-hook', (select value ->> 'token' from public.app_secrets where name = 'email_hook')),
      timeout_milliseconds := 30000);
  end if;
exception when others then
  raise warning '[segunda_onda] %', sqlerrm;
end $function$;

create or replace function public.request_group_only_by_id(p_request uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.request_group_only(r) from public.booking_requests r where r.id = p_request), false);
$$;
revoke all on function public.request_group_only_by_id(uuid) from public, anon, authenticated;

-- 3c: prédios com vagas (público), para a página de quem quer ser diarista.
create or replace function public.public_buildings(p_city text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(item order by (item ->> 'free')::int desc, item ->> 'name'), '[]'::jsonb)
  from (
    select jsonb_build_object('name', pa.company_name, 'kind', pa.kind, 'city', pa.city, 'neighborhood', pa.neighborhood,
             'free', pa.group_slots - (select count(*) from public.building_pros b where b.partner_id = pa.id and b.left_at is null)) as item
    from public.partners pa
    where pa.status = 'aprovado' and pa.residents_enabled and pa.neighborhood <> ''
      and (p_city is null or public.norm(pa.city) = public.norm(p_city))
      and pa.group_slots > (select count(*) from public.building_pros b where b.partner_id = pa.id and b.left_at is null)
    limit 30
  ) s;
$$;
grant execute on function public.public_buildings(text) to anon, authenticated;
revoke all on function public.in_building_group(uuid, uuid) from public, anon;
revoke all on function public.request_group_only(public.booking_requests) from public, anon;
revoke all on function public.request_visible_to(public.booking_requests, public.profiles) from public, anon;
