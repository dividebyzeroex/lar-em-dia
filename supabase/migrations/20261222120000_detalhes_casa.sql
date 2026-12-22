-- Detalhes do pedido de faxina: quantos quartos, salas e banheiros, e o que mais limpar.
-- A diarista vê tudo antes de aceitar e dar o preço.

alter table public.booking_requests add column details jsonb not null default '{}'::jsonb;
alter table public.jobs add column details jsonb not null default '{}'::jsonb;

-- Aceita só números dentro do esperado e itens da lista.
create or replace function public.clean_details(d jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select case when d is null or jsonb_typeof(d) <> 'object' or not (d ? 'bedrooms' or d ? 'bathrooms') then '{}'::jsonb
  else jsonb_build_object(
    'bedrooms', greatest(0, least(10, coalesce((d ->> 'bedrooms')::numeric, 0)::int)),
    'living_rooms', greatest(0, least(6, coalesce((d ->> 'living_rooms')::numeric, 0)::int)),
    'bathrooms', greatest(0, least(8, coalesce((d ->> 'bathrooms')::numeric, 1)::int)),
    'extras', coalesce((
      select jsonb_agg(distinct e)
      from jsonb_array_elements_text(case when jsonb_typeof(d -> 'extras') = 'array' then d -> 'extras' else '[]'::jsonb end) e
      where e in ('louca', 'geladeira', 'forno', 'fogao', 'janelas', 'varanda', 'area_externa')
    ), '[]'::jsonb)
  ) end;
$$;

drop function public.create_open_request(text, text, text, text, text, date, text, text, text, int, text, text);

create function public.create_open_request(
  p_name text, p_phone text, p_city text, p_neighborhood text, p_address text,
  p_date date, p_start text, p_service text, p_size text, p_rooms int, p_frequency text, p_notes text,
  p_details jsonb default '{}'::jsonb
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  t public.service_types;
  phone_digits text := public.digits(p_phone);
  start_hour int;
  new_row public.booking_requests;
begin
  select * into t from public.service_types where id = p_service;
  if not found then raise exception 'servico_indisponivel'; end if;
  if p_date <= public.today_br() or p_date > public.today_br() + 30 then raise exception 'dia_indisponivel'; end if;
  if p_start !~ '^\d{2}:\d{2}$' then raise exception 'hora_invalida'; end if;
  start_hour := split_part(p_start, ':', 1)::int;
  if start_hour < 6 or start_hour > 16 then raise exception 'hora_invalida'; end if;
  if char_length(phone_digits) not between 10 and 13 then raise exception 'telefone_invalido'; end if;
  if char_length(trim(coalesce(p_city, ''))) < 2 then raise exception 'cidade_invalida'; end if;
  if (select count(*) from public.booking_requests where status = 'aberto' and expires_at > now() and public.digits(phone) = phone_digits) >= 3 then
    raise exception 'limite';
  end if;
  if (select count(*) from public.booking_requests where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'limite';
  end if;

  insert into public.booking_requests (owner, name, phone, city, neighborhood, address, date, start_time, end_time, service_id, size, rooms, frequency, notes, value, status, expires_at, details)
  values (
    null, left(trim(p_name), 80), left(trim(p_phone), 20), left(trim(p_city), 60), left(trim(coalesce(p_neighborhood, '')), 60),
    left(trim(coalesce(p_address, '')), 200), p_date, p_start,
    lpad(least(start_hour + t.hours, 23)::text, 2, '0') || ':' || split_part(p_start, ':', 2),
    t.id, left(coalesce(p_size, 'Média'), 20), greatest(1, least(coalesce(p_rooms, 3), 20)),
    left(coalesce(p_frequency, 'Só uma vez'), 30), left(coalesce(p_notes, ''), 500), null, 'aberto',
    least(now() + interval '24 hours', p_date::timestamp at time zone 'America/Sao_Paulo'),
    public.clean_details(p_details)
  )
  returning * into new_row;
  return jsonb_build_object('id', new_row.id, 'token', new_row.client_token);
end $$;

revoke all on function public.create_open_request(text, text, text, text, text, date, text, text, text, int, text, text, jsonb) from public;
grant execute on function public.create_open_request(text, text, text, text, text, date, text, text, text, int, text, text, jsonb) to anon, authenticated;

-- A faxina aceita leva os detalhes junto.
create or replace function public.copy_request_details() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.request_id is not null and (new.details is null or new.details = '{}'::jsonb) then
    select r.details into new.details from public.booking_requests r where r.id = new.request_id;
    new.details := coalesce(new.details, '{}'::jsonb);
  end if;
  return new;
end $$;
revoke all on function public.copy_request_details() from public, anon, authenticated;

create trigger jobs_copy_details before insert on public.jobs
for each row execute function public.copy_request_details();

-- Diarista e cliente passam a receber os detalhes.
create or replace function public.pro_feed() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'mine_status') is null, item ->> 'date', item ->> 'start_time')
    from (
      select jsonb_build_object(
        'id', r.id,
        'client_name', split_part(r.name, ' ', 1),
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
        and public.norm(r.city) = public.norm(p.city)
        and public.pro_does(p, r.service_id)
        and public.pro_free_on(p, r.date)
        and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week()
      ) or (
        -- Pedidos em que ela já deu lance (para acompanhar o resultado).
        b.id is not null and r.created_at > now() - interval '14 days'
      )
      limit 100
    ) feed
  ), '[]'::jsonb);
end $$;

create or replace function public.request_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.booking_requests;
  t public.service_types;
  p public.profiles;
  j public.jobs;
  v_status text;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into t from public.service_types where id = r.service_id;
  v_status := case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end;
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
    'reviewed', exists (select 1 from public.reviews where request_id = r.id)
  );
end $$;
