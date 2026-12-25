-- O link do WhatsApp mandado pelo painel funciona para qualquer diarista chamada:
-- ela vê o pedido, manda o preço dela e a cliente pode escolher, mesmo sem o dia, o bairro ou o tipo de faxina marcados.
-- Continua valendo: plano ativo, preço mínimo, pedido direto para outra e no máximo 2 faxinas por semana com a mesma cliente.

-- Guarda se ela já estava de folga quando foi chamada.
alter table public.request_nudges add column if not exists day_off boolean not null default false;

create or replace function public.admin_mark_nudged(p_request uuid, p_profile uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare v_off boolean;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  v_off := exists (select 1 from public.blocked_days d join public.booking_requests r on r.date = d.date where r.id = p_request and d.owner = p_profile);
  insert into public.request_nudges (request_id, profile_id, day_off) values (p_request, p_profile, v_off)
  on conflict (request_id, profile_id) do update set created_at = now(), day_off = excluded.day_off;
  return true;
end $function$;

-- O Lustrei chamou esta diarista para este pedido.
create or replace function public.request_invited(p_request uuid, p_profile uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from public.request_nudges n where n.request_id = p_request and n.profile_id = p_profile);
$function$;
revoke all on function public.request_invited(uuid, uuid) from public, anon, authenticated;

-- A resposta de quem foi chamada vale fora dos dias dela,
-- menos se depois de responder ela marcou folga ou pegou outra faxina e o dia encheu.
create or replace function public.invited_bid_stands(b public.bids, p_date date)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (
      select 1 from public.request_nudges n
      where n.request_id = b.request_id and n.profile_id = b.owner
        and (n.day_off or not exists (select 1 from public.blocked_days d where d.owner = b.owner and d.date = p_date)))
    and not exists (
      select 1 from public.jobs j
      where j.owner = b.owner and j.date = p_date and j.status not in ('cancelada', 'falta') and j.created_at > b.updated_at);
$function$;
revoke all on function public.invited_bid_stands(public.bids, date) from public, anon, authenticated;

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
        'off_day', r.status = 'aberto' and not public.pro_free_on(p, r.date),
        'created_at', r.created_at
      ) as item
      from public.booking_requests r
      join public.service_types t on t.id = r.service_id
      left join public.bids b on b.request_id = r.id and b.owner = p.id
      where (
        -- Pedidos abertos na cidade dela, de faxina que ela faz, em dia livre e dentro do limite da cliente.
        -- Quem o Lustrei chamou pelo painel vê o pedido mesmo sem ter marcado o dia.
        b.id is null
        and public.request_is_open(r)
        and (r.direct_to is null or (r.direct_to = p.id and r.direct_declined_at is null))
        and (public.request_invited(r.id, p.id) or (
          public.pro_covers(p, r.city)
          and public.request_visible_to(r, p)
          and public.pro_does(p, r.service_id)
          and public.pro_free_on(p, r.date)))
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
  if not public.request_invited(r.id, p.id) then
    if not public.request_visible_to(r, p) then raise exception 'pedido_fechado'; end if;
    if not public.pro_covers(p, r.city) then raise exception 'fora_da_cidade'; end if;
    if not public.pro_does(p, r.service_id) then raise exception 'servico_nao_oferecido'; end if;
    if not public.pro_free_on(p, r.date) then raise exception 'dia_ocupado'; end if;
  end if;
  select * into t from public.service_types where id = r.service_id;
  if p_price < t.min_price then raise exception 'abaixo_do_piso'; end if;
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


CREATE OR REPLACE FUNCTION public.accept_bid(p_id uuid, p_token uuid, p_bid uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  b public.bids;
  p public.profiles;
  t public.service_types;
  client_id uuid;
  job_id uuid;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  if not public.address_ok(r.address) then raise exception 'endereco_incompleto'; end if;
  select * into b from public.bids where id = p_bid and request_id = r.id and status = 'ativo' for update;
  if not found then raise exception 'lance_indisponivel'; end if;
  select * into p from public.profiles where id = b.owner;
  if not public.plan_active(p) or not (public.pro_free_on(p, r.date) or public.invited_bid_stands(b, r.date)) then raise exception 'lance_indisponivel'; end if;
  if public.client_week_count(p.id, r.phone, null, r.date, null) >= public.max_per_client_week() then raise exception 'lance_indisponivel'; end if;
  select * into t from public.service_types where id = r.service_id;

  select c.id into client_id from public.clients c
  where c.owner = p.id and right(public.digits(c.phone), 9) = right(public.digits(r.phone), 9)
  limit 1;
  if client_id is null then
    insert into public.clients (owner, name, phone, address, neighborhood, notes)
    values (p.id, r.name, r.phone, r.address, r.neighborhood, left(r.notes, 500))
    returning id into client_id;
  end if;

  insert into public.jobs (owner, client_id, request_id, client_name, client_phone, date, start_time, end_time, address, neighborhood,
                           value, status, size, rooms, frequency, notes, service)
  values (p.id, client_id, r.id, r.name, r.phone, r.date, r.start_time, r.end_time, r.address, r.neighborhood,
          b.price, 'confirmada', r.size, r.rooms, r.frequency, r.notes, t.name)
  returning id into job_id;

  update public.booking_requests set status = 'aceito', owner = p.id, value = b.price, accepted_bid = b.id, service = t.name where id = r.id;
  update public.bids set status = case when id = b.id then 'aceito' else 'perdeu' end, updated_at = now()
  where request_id = r.id and status = 'ativo';
  return true;
end $function$;

