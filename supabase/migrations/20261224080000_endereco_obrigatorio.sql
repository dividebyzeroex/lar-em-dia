-- Endereço obrigatório para fechar a faxina. No pedido ele continua opcional: só é preciso na hora de
-- escolher a diarista, e só a escolhida vê. O painel segue a mesma regra e pode informar o endereço depois.

-- Rua e número. Dia do mês no nome da rua ("7 de Abril"), CEP, apartamento e bloco não contam como número da casa.
create or replace function public.address_ok(p_address text) returns boolean
language sql immutable set search_path = public as $$
  select char_length(trim(coalesce(p_address, ''))) between 5 and 200
    and p_address ~* '[a-z].*[a-z].*[a-z]'
    and regexp_replace(lower(p_address),
      '\m[0-9]{1,2}[ºo°]? de [a-z]+|\m[0-9]{5}-?[0-9]{3}\M|\m(apto|ap|apt|apartamento|bloco|bl)\M[. ]*[0-9]+', ' ', 'g')
      ~ '[0-9]|\ms/n|\msn\M|\msem n'
$$;

create or replace function public.apply_request_address(p_request uuid, p_address text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  v text := left(trim(regexp_replace(coalesce(p_address, ''), '\s+', ' ', 'g')), 200);
begin
  select * into r from public.booking_requests where id = p_request for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if r.status not in ('aberto', 'aceito') or r.date < public.today_br() then raise exception 'pedido_fechado'; end if;
  if not public.address_ok(v) then raise exception 'endereco_incompleto'; end if;
  update public.booking_requests set address = v where id = r.id;
  update public.client_accounts set address = v where id = r.client_user and coalesce(address, '') = '';
  -- Faxina já marcada: entra na agenda da diarista, e ela é avisada.
  for j in select * from public.jobs where request_id = r.id and status in ('esperando', 'confirmada') and coalesce(address, '') <> v loop
    update public.jobs set address = v where id = j.id;
    update public.clients set address = v
      where id = j.client_id and owner = j.owner and coalesce(address, '') in ('', coalesce(j.address, ''));
    if (select count(*) from public.email_outbox where kind = 'endereco_diarista' and ref like j.id || ':%') < 5 then
      perform public.enqueue_email('endereco_diarista', j.id || ':' || md5(v), public.user_email(j.owner), public.email_job_data(j.id));
    end if;
  end loop;
end $$;
revoke all on function public.apply_request_address(uuid, text) from public, anon, authenticated;

create or replace function public.set_request_address(p_id uuid, p_token uuid, p_address text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.booking_requests where id = p_id and client_token = p_token) then raise exception 'nao_encontrado'; end if;
  perform public.apply_request_address(p_id, p_address);
  return true;
end $$;
revoke all on function public.set_request_address(uuid, uuid, text) from public;
grant execute on function public.set_request_address(uuid, uuid, text) to anon, authenticated, service_role;

create or replace function public.admin_set_request_address(p_id uuid, p_address text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  perform public.apply_request_address(p_id, p_address);
  return true;
end $$;
revoke all on function public.admin_set_request_address(uuid, text) from public, anon;
grant execute on function public.admin_set_request_address(uuid, text) to authenticated;

-- Escolher a diarista: igual a antes, mas sem endereço não fecha.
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
  if not public.plan_active(p) or not public.pro_free_on(p, r.date) then raise exception 'lance_indisponivel'; end if;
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

-- O painel mostra o endereço e avisa quando falta.
CREATE OR REPLACE FUNCTION public.admin_requests(p_filter text, p_query text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare qn text := public.norm(coalesce(p_query, ''));
        qd text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select r.id, r.created_at, r.name, r.phone, r.city, r.neighborhood, coalesce(r.address, '') as address, r.date, r.start_time, r.service, r.status,
             public.request_is_open(r) as is_open, coalesce(r.source, '') as source,
             (select count(*) from public.bids b where b.request_id = r.id and b.status in ('ativo', 'aceito')) as answers,
             (select p.name from public.profiles p where p.id = r.direct_to) as direct_pro,
             (select p.name from public.bids b join public.profiles p on p.id = b.owner where b.id = r.accepted_bid) as chosen_pro,
             r.value,
             (select j.status from public.jobs j where j.request_id = r.id order by j.created_at desc limit 1) as job_status,
             (select j.client_report from public.jobs j where j.request_id = r.id order by j.created_at desc limit 1) as client_report
      from public.booking_requests r
      where (coalesce(p_filter, 'todos') <> 'abertos' or public.request_is_open(r))
        and (qn = '' or public.norm(r.name) like '%' || qn || '%' or public.norm(r.city) like '%' || qn || '%'
             or public.norm(r.neighborhood) like '%' || qn || '%' or (length(qd) >= 4 and regexp_replace(r.phone, '\D', '', 'g') like '%' || qd || '%'))
      order by r.created_at desc
      limit 60
    ) x
  ), '[]'::jsonb);
end $function$;
