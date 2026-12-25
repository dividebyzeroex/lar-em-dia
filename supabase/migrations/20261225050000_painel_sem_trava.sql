-- O administrador pode fechar com qualquer diarista ativa que disse que vai,
-- mesmo se ela não marcou o dia, está com o dia cheio ou com o plano parado.
-- Continua valendo: diarista bloqueada não entra, endereço completo e no máximo 2 faxinas por semana com a mesma cliente.
-- Só o servidor chama esta função (api/atribuir.ts, que confere se é administrador).
CREATE OR REPLACE FUNCTION public.admin_accept_bid(p_id uuid, p_token uuid, p_bid uuid)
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
  if p.blocked_at is not null then raise exception 'lance_indisponivel'; end if;
  if public.client_week_count(p.id, r.phone, null, r.date, null) >= public.max_per_client_week() then raise exception 'limite_semana'; end if;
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

revoke all on function public.admin_accept_bid(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_accept_bid(uuid, uuid, uuid) to service_role;

-- O tipo de faxina aparece no painel também antes de fechar.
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
      select r.id, r.created_at, r.name, r.phone, r.city, r.neighborhood, coalesce(r.address, '') as address, r.date, r.start_time,
             coalesce(nullif(r.service, ''), (select t.name from public.service_types t where t.id = r.service_id), '') as service, r.status, r.receiver_name, r.receiver_phone,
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

