-- Pedido direto para a minha diarista.
-- A cliente pede para uma diarista específica (pelo perfil ou pelo link dela). Só ela vê e responde.
-- Se ela não puder, a cliente abre o pedido para as outras diaristas da região.

alter table public.booking_requests
  add column if not exists direct_to uuid references public.profiles (id) on delete set null,
  add column if not exists direct_declined_at timestamptz,
  add column if not exists direct_opened_at timestamptz;
create index if not exists booking_requests_direct on public.booking_requests (direct_to) where direct_to is not null;

-- Cria o pedido já endereçado à diarista do link.
create or replace function public.create_direct_request(
  p_slug text,
  p_name text, p_phone text, p_city text, p_neighborhood text, p_address text,
  p_date date, p_start text, p_service text, p_size text, p_rooms int, p_frequency text, p_notes text,
  p_details jsonb default '{}'::jsonb
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  p public.profiles;
  v jsonb;
begin
  select * into p from public.profiles where slug = lower(p_slug) and name <> '';
  if not found or not public.plan_active(p) then raise exception 'diarista_indisponivel'; end if;
  if public.norm(p_city) <> public.norm(p.city) then raise exception 'diarista_outra_cidade'; end if;
  if not public.pro_does(p, p_service) then raise exception 'servico_nao_oferecido'; end if;
  if not public.pro_free_on(p, p_date) then raise exception 'diarista_ocupada'; end if;
  v := public.create_open_request(p_name, p_phone, p_city, p_neighborhood, p_address, p_date, p_start, p_service, p_size, p_rooms, p_frequency, p_notes, p_details);
  update public.booking_requests set direct_to = p.id where id = (v ->> 'id')::uuid;
  return v || jsonb_build_object('pro', split_part(p.name, ' ', 1));
end $$;

-- A diarista avisa que não pode (a cliente fica sabendo e abre para as outras).
create or replace function public.decline_direct(p_request uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  update public.booking_requests set direct_declined_at = now()
  where id = p_request and direct_to = auth.uid() and status = 'aberto' and direct_declined_at is null;
  if found then
    update public.bids set status = 'retirado', updated_at = now() where request_id = p_request and owner = auth.uid() and status = 'ativo';
  end if;
  return found;
end $$;

-- A cliente abre o pedido para todas as diaristas da região.
create or replace function public.open_request_to_all(p_id uuid, p_token uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  if r.direct_to is null then return true; end if;
  update public.booking_requests set direct_to = null, direct_opened_at = now(),
    expires_at = greatest(expires_at, least(now() + interval '24 hours', date::timestamp at time zone 'America/Sao_Paulo'))
  where id = r.id;
  return true;
end $$;


-- Só a diarista do pedido direto vê, recebe aviso, responde e conta na garantia.
create or replace function public.pro_feed() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'direct')::boolean desc, (item ->> 'mine_status') is null, item ->> 'date', item ->> 'start_time')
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
        'in_my_area', public.norm(r.neighborhood) in (select public.norm(n) from unnest(p.neighborhoods) n),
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
        and public.norm(r.city) = public.norm(p.city)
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
end $$;

create or replace function public.share_request(p_request uuid, p_friend uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
  friend public.profiles;
begin
  if not public.are_friends(auth.uid(), p_friend) then raise exception 'nao_e_amiga'; end if;
  select * into r from public.booking_requests where id = p_request;
  if not found or not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  if r.direct_to is not null then raise exception 'pedido_direto'; end if;
  select * into friend from public.profiles where id = p_friend;
  if not public.plan_active(friend) then raise exception 'amiga_indisponivel'; end if;
  if public.norm(r.city) <> public.norm(friend.city) then raise exception 'amiga_outra_cidade'; end if;
  if not public.pro_does(friend, r.service_id) then raise exception 'amiga_nao_faz'; end if;
  if not public.pro_free_on(friend, r.date)
     or public.client_week_count(friend.id, r.phone, null, r.date, null) >= public.max_per_client_week() then
    raise exception 'amiga_ocupada';
  end if;
  if exists (select 1 from public.bids where request_id = r.id and owner = friend.id and status in ('ativo', 'aceito')) then
    raise exception 'amiga_ja_respondeu';
  end if;
  insert into public.request_shares (request_id, from_pro, to_pro) values (r.id, auth.uid(), friend.id)
  on conflict (request_id, to_pro) do nothing;
  return true;
end $$;

create or replace function public.place_bid(p_request uuid, p_price numeric, p_message text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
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
  if public.norm(r.city) <> public.norm(p.city) then raise exception 'fora_da_cidade'; end if;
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
end $$;

create or replace function public.push_targets_for_request(p_request uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(p.id), '{}')
  from public.booking_requests r
  join public.profiles p on public.norm(p.city) = public.norm(r.city)
  where r.id = p_request
    and public.request_is_open(r)
    and (r.direct_to is null or p.id = r.direct_to)
    and p.name <> ''
    and public.plan_active(p)
    and public.pro_does(p, r.service_id)
    and public.pro_free_on(p, r.date)
    and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week();
$$;

create or replace function public.requests_for_pro(p public.profiles, p_from timestamptz, p_to timestamptz) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.booking_requests r
  where r.service_id is not null
    and r.created_at >= p_from and r.created_at < p_to
    and public.norm(r.city) = public.norm(p.city)
    and public.pro_does(p, r.service_id)
    and (r.direct_to is null or r.direct_to = p.id);
$$;

-- O status do pedido diz para quem ele foi.
create or replace function public.request_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.booking_requests;
  t public.service_types;
  p public.profiles;
  j public.jobs;
  v_status text;
  d public.profiles;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into t from public.service_types where id = r.service_id;
  v_status := case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end;
  if r.direct_to is not null then
    select * into d from public.profiles where id = r.direct_to;
  end if;
  if r.owner is not null then
    select * into p from public.profiles where id = r.owner;
    select * into j from public.jobs where request_id = r.id;
  end if;
  return jsonb_build_object(
    'status', v_status,
    'date', coalesce(j.date, r.date),
    'start_time', coalesce(j.start_time, r.start_time),
    'end_time', coalesce(j.end_time, r.end_time),
    'value', coalesce(j.value, r.value),
    'service_id', r.service_id,
    'service', t.name,
    'min_price', t.min_price,
    'size', r.size, 'rooms', r.rooms, 'frequency', r.frequency,
    'city', r.city, 'address', r.address, 'neighborhood', r.neighborhood, 'notes', r.notes, 'details', r.details,
    'name', r.name, 'phone', r.phone,
    'expires_at', r.expires_at,
    'bids', case when v_status = 'aberto' then coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'price', b.price, 'message', b.message, 'created_at', b.created_at, 'pro', public.pro_card(bp))
                       order by b.price, b.created_at)
      from public.bids b join public.profiles bp on bp.id = b.owner
      where b.request_id = r.id and b.status = 'ativo' and public.plan_active(bp)
    ), '[]'::jsonb) else '[]'::jsonb end,
    'pro', case when p.id is not null then public.pro_card(p) else null end,
    'pro_name', coalesce(p.name, ''),
    'pro_phone', coalesce(p.phone, ''),
    'pix_key', coalesce(p.pix_key, ''),
    'pix_key_type', coalesce(p.pix_key_type, 'celular'),
    'pix_city', coalesce(p.pix_city, ''),
    'job_status', j.status,
    'colleague', j.colleague,
    'passed_by', (select split_part(fp.name, ' ', 1) from public.job_transfers x join public.profiles fp on fp.id = x.from_pro
                  where x.job_id = j.id and x.status = 'aceita' order by x.answered_at desc limit 1),
    'reviewed', exists (select 1 from public.reviews where request_id = r.id),
    'client_confirmed', j.client_confirmed_at is not null,
    'pro_confirmed', j.status = 'confirmada' or j.status = 'paga' or j.arrived_at is not null,
    'client_report', j.client_report,
    'direct_pro', case when d.id is not null then public.pro_card(d) else null end,
    'direct_declined', r.direct_declined_at is not null
  );
end $$;

revoke all on function public.create_direct_request(text, text, text, text, text, text, date, text, text, text, int, text, text, jsonb) from public;
grant execute on function public.create_direct_request(text, text, text, text, text, text, date, text, text, text, int, text, text, jsonb) to anon, authenticated;
revoke all on function public.decline_direct(uuid) from public, anon;
grant execute on function public.decline_direct(uuid) to authenticated;
revoke all on function public.open_request_to_all(uuid, uuid) from public;
grant execute on function public.open_request_to_all(uuid, uuid) to anon, authenticated;
