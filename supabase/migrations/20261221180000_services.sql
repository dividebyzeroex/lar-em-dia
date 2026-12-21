-- Lustrei: tipos de faxina com preço e duração ("Meus serviços").
-- O preço do pedido sai do serviço escolhido, calculado aqui no banco.

alter table public.profiles
  add column services jsonb not null default '[
    {"id":"padrao","name":"Faxina padrão","description":"Limpa a casa toda: chão, pó, cozinha e banheiros.","hours":6,"price":180,"enabled":true,"icon":"sparkles"},
    {"id":"pesada","name":"Faxina pesada","description":"Janelas, azulejos, dentro do armário e da geladeira.","hours":8,"price":240,"enabled":true,"icon":"brush"},
    {"id":"rapida","name":"Faxina rápida","description":"Só cozinha e banheiros, para manter a casa em dia.","hours":4,"price":120,"enabled":false,"icon":"chef"},
    {"id":"pos-obra","name":"Pós-obra","description":"Tira pó de obra, tinta e cimento depois de reforma.","hours":8,"price":320,"enabled":false,"icon":"hammer"},
    {"id":"roupa","name":"Passar roupa","description":"Passa e dobra as roupas da semana.","hours":4,"price":100,"enabled":false,"icon":"shirt"}
  ]'::jsonb
  check (jsonb_typeof(services) = 'array' and jsonb_array_length(services) <= 20);

-- Quem já tinha conta: a faxina padrão fica com o preço da diária que já estava cadastrada.
update public.profiles p set services = (
  select jsonb_agg(case when s ->> 'id' = 'padrao' then jsonb_set(s, '{price}', to_jsonb(p.daily_rate)) else s end)
  from jsonb_array_elements(p.services) s
);

alter table public.booking_requests add column service text check (char_length(service) <= 60);
alter table public.jobs add column service text check (char_length(service) <= 60);

-- Serviços ligados, para a página pública.
create or replace function public.enabled_services(p public.profiles) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(s), '[]'::jsonb)
  from jsonb_array_elements(p.services) s
  where coalesce((s ->> 'enabled')::boolean, true);
$$;

create or replace function public.public_profile(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
  result jsonb;
begin
  select * into p from public.profiles where lower(slug) = lower(p_slug);
  if not found or p.name = '' then
    return null;
  end if;
  select jsonb_build_object(
    'name', p.name,
    'neighborhoods', p.neighborhoods,
    'daily_rate', p.daily_rate,
    'work_days', p.work_days,
    'slots', p.slots,
    'services', public.enabled_services(p),
    'accepting', public.plan_active(p),
    'busy', coalesce((
      select jsonb_agg(d) from (
        select date as d from public.blocked_days where owner = p.id and date >= current_date
        union
        select date from public.jobs
          where owner = p.id and date >= current_date and status not in ('cancelada', 'falta')
          group by date having count(*) >= p.max_per_day
      ) busy
    ), '[]'::jsonb),
    'rating', (select avg(rating) from public.reviews where owner = p.id),
    'review_count', (select count(*) from public.reviews where owner = p.id),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', split_part(r.name, ' ', 1), 'rating', r.rating, 'quote', r.quote, 'tags', r.tags, 'created_at', r.created_at))
      from (select * from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 3) r
    ), '[]'::jsonb)
  ) into result;
  return result;
end $$;

-- O pedido ganha o serviço escolhido. Sem serviço (versão antiga do site), vale a diária.
drop function public.create_booking_request(text, text, text, date, text, text, text, int, text, text, text, text);

create function public.create_booking_request(
  p_slug text, p_name text, p_phone text, p_date date, p_start text, p_end text,
  p_size text, p_rooms int, p_frequency text, p_address text, p_neighborhood text, p_notes text,
  p_service text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  p public.profiles;
  phone_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  pending int;
  taken int;
  chosen jsonb;
  price numeric(10, 2);
  new_row public.booking_requests;
begin
  select * into p from public.profiles where lower(slug) = lower(p_slug);
  if not found then raise exception 'nao_encontrado'; end if;
  if not public.plan_active(p) then raise exception 'pausado'; end if;
  if p_date <= current_date or p_date > current_date + 60 then raise exception 'dia_indisponivel'; end if;
  if not (extract(dow from p_date)::int = any (p.work_days)) then raise exception 'dia_indisponivel'; end if;
  if exists (select 1 from public.blocked_days where owner = p.id and date = p_date) then raise exception 'dia_indisponivel'; end if;
  select count(*) into taken from public.jobs where owner = p.id and date = p_date and status not in ('cancelada', 'falta');
  if taken >= p.max_per_day then raise exception 'dia_indisponivel'; end if;
  if char_length(phone_digits) not between 10 and 13 then raise exception 'telefone_invalido'; end if;
  select count(*) into pending from public.booking_requests
    where owner = p.id and status = 'novo' and regexp_replace(phone, '\D', '', 'g') = phone_digits;
  if pending >= 3 then raise exception 'limite'; end if;
  select count(*) into pending from public.booking_requests where owner = p.id and created_at > now() - interval '1 day';
  if pending >= 30 then raise exception 'limite'; end if;

  if p_service is not null then
    select s into chosen from jsonb_array_elements(public.enabled_services(p)) s where s ->> 'id' = p_service limit 1;
    if chosen is null then raise exception 'servico_indisponivel'; end if;
  end if;
  price := coalesce((chosen ->> 'price')::numeric, p.daily_rate);
  if price <= 0 then price := p.daily_rate; end if;

  insert into public.booking_requests (owner, name, phone, date, start_time, end_time, address, neighborhood, size, rooms, frequency, value, notes, service)
  values (p.id, left(trim(p_name), 80), left(trim(p_phone), 20), p_date, p_start, p_end, left(coalesce(p_address, ''), 200),
          left(coalesce(p_neighborhood, ''), 60), left(coalesce(p_size, 'Média'), 20), greatest(1, least(coalesce(p_rooms, 3), 20)),
          left(coalesce(p_frequency, 'Só uma vez'), 30), price, left(coalesce(p_notes, ''), 500), left(chosen ->> 'name', 60))
  returning * into new_row;
  return jsonb_build_object('id', new_row.id, 'token', new_row.client_token);
end $$;

revoke all on function public.create_booking_request(text, text, text, date, text, text, text, int, text, text, text, text, text) from public;
grant execute on function public.create_booking_request(text, text, text, date, text, text, text, int, text, text, text, text, text) to anon, authenticated;

create or replace function public.booking_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.booking_requests;
  p public.profiles;
  j public.jobs;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into p from public.profiles where id = r.owner;
  select * into j from public.jobs where request_id = r.id;
  return jsonb_build_object(
    'status', r.status,
    'date', coalesce(j.date, r.date),
    'start_time', coalesce(j.start_time, r.start_time),
    'end_time', coalesce(j.end_time, r.end_time),
    'value', coalesce(j.value, r.value),
    'size', r.size, 'rooms', r.rooms, 'frequency', r.frequency,
    'address', r.address, 'neighborhood', r.neighborhood,
    'name', r.name, 'phone', r.phone,
    'service', coalesce(j.service, r.service),
    'pro_name', p.name,
    'pro_phone', case when r.status = 'aceito' then p.phone else '' end,
    'pix_key', case when r.status = 'aceito' then p.pix_key else '' end,
    'pix_key_type', p.pix_key_type,
    'pix_city', p.pix_city,
    'job_status', j.status,
    'colleague', j.colleague,
    'reviewed', exists (select 1 from public.reviews where request_id = r.id)
  );
end $$;
