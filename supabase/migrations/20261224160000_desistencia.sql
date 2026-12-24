-- A diarista desistiu: o pedido reabre sozinho, a cliente é avisada na hora e as outras diaristas são chamadas.
-- Faxina de hoje não dá para reabrir no mesmo dia: a cliente escolhe outro dia na tela do pedido e ele reabre.

alter table public.booking_requests
  add column if not exists left_by uuid references public.profiles (id) on delete set null,
  add column if not exists left_at timestamptz,
  add column if not exists reopened integer not null default 0;

-- Cada reabertura é uma rodada nova: os avisos podem sair de novo.
create or replace function public.request_round(r public.booking_requests) returns text
language sql stable set search_path = public as $$
  select r.id || coalesce(':' || extract(epoch from r.direct_opened_at)::bigint, '');
$$;
revoke all on function public.request_round(public.booking_requests) from public, anon, authenticated;

-- Quem ainda pode ser chamada: nem quem desistiu, nem quem já respondeu ou retirou a resposta por conta própria.
-- Resposta que caiu porque o dia mudou não conta.
create or replace function public.pro_to_call(r public.booking_requests, p_pro uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_pro is distinct from r.left_by
    and not exists (select 1 from public.bids b where b.request_id = r.id and b.owner = p_pro
                    and (b.status <> 'retirado' or b.updated_at is distinct from r.direct_opened_at));
$$;
revoke all on function public.pro_to_call(public.booking_requests, uuid) from public, anon, authenticated;

create or replace function public.client_reachable(p_request uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.request_client_email(p_request), '') <> ''
      or exists (select 1 from public.push_watch w where w.request_id = p_request);
$$;
revoke all on function public.client_reachable(uuid) from public, anon, authenticated;

-- Pede ao site para enviar agora os avisos do celular que estão na fila.
create or replace function public.push_kick() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from public.push_outbox o where o.sent_at is null and o.created_at > now() - interval '2 hours') then return; end if;
  perform net.http_post(
    url := 'https://lustrei.com.br/api/push',
    body := jsonb_build_object('action', 'notify', 'kind', 'fila'),
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-lustrei-hook', (select value ->> 'token' from public.app_secrets where name = 'email_hook')),
    timeout_milliseconds := 30000);
exception when others then
  raise warning 'push_kick: %', sqlerrm;
end $$;
revoke all on function public.push_kick() from public, anon, authenticated;

-- Reabre o pedido para todas as diaristas da região e chama quem tem aviso no celular.
-- (Quem não tem recebe por e-mail, em email_new_requests.) Mudou o dia ou a hora: as respostas antigas caem.
create or replace function public.reopen_request(p_id uuid, p_date date, p_start text, p_end text, p_left_by uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  moved boolean;
  pro uuid;
begin
  select * into r from public.booking_requests where id = p_id for update;
  moved := r.date <> p_date or r.start_time <> p_start;
  update public.bids set status = case when status = 'aceito' or moved then 'retirado' else 'ativo' end, updated_at = now()
  where request_id = r.id and (status in ('aceito', 'perdeu') or (moved and status = 'ativo'));
  update public.booking_requests set
    status = 'aberto', owner = null, value = null, accepted_bid = null,
    direct_to = null, direct_declined_at = null, direct_opened_at = now(),
    date = p_date, start_time = p_start, end_time = p_end,
    expires_at = least(greatest(now() + interval '24 hours', expires_at), p_date::timestamp at time zone 'America/Sao_Paulo'),
    left_by = p_left_by, left_at = now(), reopened = reopened + 1
  where id = r.id
  returning * into r;
  for pro in select x from unnest(public.push_targets_for_request(r.id, 0)) x where public.pro_to_call(r, x) loop
    perform public.push_queue('reaberto', pro, r.id, 'Faxina precisando de diarista',
      case when coalesce(r.neighborhood, '') <> '' then r.neighborhood || ', ' else '' end || public.day_text(r.date) || '. Toque para mandar o seu preço.',
      '/diarista/pedido/' || r.id, 'pedido-' || r.id);
  end loop;
end $$;
revoke all on function public.reopen_request(uuid, date, text, text, uuid) from public, anon, authenticated;

-- Ela tocou em "Não vou conseguir ir".
create or replace function public.on_pro_gave_up() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  d jsonb;
  pro text;
  mail text;
  reached boolean;
  open_again boolean := new.date > public.today_br();
  answers integer := 0;
begin
  select * into r from public.booking_requests where id = new.request_id for update;
  if not found or r.status <> 'aceito' or new.arrived_at is not null or new.date < public.today_br() then return null; end if;

  d := public.email_job_data(new.id);
  pro := public.first_name((select name from public.profiles where id = new.owner));
  mail := public.request_client_email(r.id);
  reached := public.client_reachable(r.id);
  update public.job_transfers set status = 'cancelada', answered_at = now() where job_id = new.id and status = 'pendente';

  if open_again then
    update public.jobs set request_id = null where id = new.id;
    perform public.reopen_request(r.id, new.date, new.start_time, new.end_time, new.owner);
    select count(*) into answers from public.bids where request_id = r.id and status = 'ativo';
  end if;
  d := d || jsonb_build_object('reaberto', open_again, 'respostas', answers, 'colega', coalesce(new.colleague, ''));

  perform public.enqueue_email('desistencia_cliente', new.id::text, mail, d);
  perform public.push_queue('desistencia', null, r.id, coalesce(nullif(pro, ''), 'A diarista') || ' não vai conseguir ir',
    case when not open_again then 'Toque para escolher outro dia. O pedido vai para as outras diaristas.'
         when answers > 0 then 'Seu pedido abriu de novo e já tem diarista disponível. Toque para escolher.'
         else 'Já estamos chamando outras diaristas. Toque para acompanhar.' end,
    '/pedido/' || r.id, 'desistencia-' || r.id);
  -- A equipe sabe na hora; sem repetir no e-mail de pendências.
  perform public.enqueue_email('admin_desistencia', new.id::text, public.admin_inbox(), (d - 'token') || jsonb_build_object('avisada', reached));
  if open_again then
    select * into r from public.booking_requests where id = r.id;
    perform public.automation_first('alerta', 'avisar_cliente:' || r.id || ':' || extract(epoch from r.direct_opened_at)::bigint);
  else
    perform public.automation_first('alerta', 'desistiu:' || r.id || ':' || new.id || ':' || new.owner);
  end if;
  perform public.push_kick();
  return null;
exception when others then
  -- A falta dela fica gravada mesmo assim, e o caso aparece em "Precisa de você".
  raise warning 'on_pro_gave_up %: %', new.id, sqlerrm;
  return null;
end $$;
revoke all on function public.on_pro_gave_up() from public, anon, authenticated;
drop trigger if exists jobs_gave_up on public.jobs;
create trigger jobs_gave_up after update of status on public.jobs
for each row when (old.status in ('esperando', 'confirmada') and new.status = 'falta' and new.request_id is not null)
execute function public.on_pro_gave_up();

-- A cliente ficou sem diarista e escolhe outro dia: o mesmo pedido reabre, sem preencher tudo de novo.
create or replace function public.choose_new_day(p_id uuid, p_token uuid, p_date date, p_start text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  hours integer;
  pro uuid;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if p_date is null or p_date <= public.today_br() or p_date > public.today_br() + 30 then raise exception 'dia_indisponivel'; end if;
  if coalesce(p_start, '') !~ '^(0[6-9]|1[0-5]):[0-5]\d$' and coalesce(p_start, '') <> '16:00' then raise exception 'hora_invalida'; end if;
  pro := r.left_by;
  if r.status = 'aceito' then
    select * into j from public.jobs where request_id = r.id for update;
    if not found or j.status <> 'falta' then raise exception 'pedido_fechado'; end if;
    pro := j.owner;
  elsif r.status <> 'aberto' or r.left_at is null then
    raise exception 'pedido_fechado';
  end if;
  if public.request_is_open(r) and r.date = p_date and r.start_time = p_start then return true; end if;
  if r.reopened >= 8 then raise exception 'muitas_datas'; end if;
  if j.id is not null then update public.jobs set request_id = null where id = j.id; end if;
  hours := greatest(1, split_part(r.end_time, ':', 1)::int - split_part(r.start_time, ':', 1)::int);
  perform public.reopen_request(r.id, p_date, p_start,
    lpad(least(split_part(p_start, ':', 1)::int + hours, 23)::text, 2, '0') || ':' || split_part(p_start, ':', 2), pro);
  perform public.automation_first('cliente_avisada', r.id || ':' || extract(epoch from now())::bigint);
  perform public.push_kick();
  return true;
end $$;
revoke all on function public.choose_new_day(uuid, uuid, date, text) from public;
grant execute on function public.choose_new_day(uuid, uuid, date, text) to anon, authenticated;

-- A equipe contou para a cliente por WhatsApp ou telefone: sai da lista.
create or replace function public.admin_client_told(p_request uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  insert into public.automation_log (kind, ref)
  select 'cliente_avisada', r.id || ':' || extract(epoch from r.direct_opened_at)::bigint
  from public.booking_requests r where r.id = p_request and r.left_at is not null
  on conflict do nothing;
  return true;
end $$;
revoke all on function public.admin_client_told(uuid) from public, anon;
grant execute on function public.admin_client_told(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.ops_items(p_now timestamp with time zone DEFAULT now())
 RETURNS TABLE(kind text, request_id uuid, job_id uuid, round text, since timestamp with time zone, answers integer, urgent boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with t as (select p_now at time zone 'America/Sao_Paulo' as loc),
  open_requests as (
    select r.id, r.date, r.direct_opened_at, coalesce(r.direct_opened_at, r.created_at) as opened,
           coalesce(extract(epoch from r.direct_opened_at)::bigint, 0)::text as round,
           (select count(*)::int from public.bids b where b.request_id = r.id and b.status = 'ativo') as answers,
           (select min(b.created_at) from public.bids b where b.request_id = r.id and b.status = 'ativo') as first_answer
    from public.booking_requests r
    where public.request_is_open(r)
  ),
  next_jobs as (
    select j.*, t.loc, (j.date + j.start_time::time) as starts
    from public.jobs j cross join t
    where j.request_id is not null and j.status in ('esperando', 'confirmada') and j.arrived_at is null
      and j.date >= t.loc::date and (j.date + j.start_time::time) > t.loc
  )
  select 'sem_resposta', o.id, null::uuid, o.round, o.opened, 0, o.opened <= p_now - interval '90 minutes'
  from open_requests o where o.answers = 0 and o.opened <= p_now - interval '20 minutes'
  union all
  select 'sem_escolha', o.id, null, o.round, greatest(o.first_answer, o.opened), o.answers,
         greatest(o.first_answer, o.opened) <= p_now - interval '4 hours'
         or (o.date = t.loc::date + 1 and greatest(o.first_answer, o.opened) <= p_now - interval '90 minutes')
  from open_requests o cross join t where o.answers > 0 and greatest(o.first_answer, o.opened) <= p_now - interval '30 minutes'
  union all
  select 'sem_endereco', j.request_id, j.id, j.id::text, j.created_at, 0,
         (j.date <= j.loc::date + 1 and j.created_at <= p_now - interval '30 minutes') or j.created_at <= p_now - interval '1 day'
  from next_jobs j where not public.address_ok(j.address)
  union all
  -- A diarista avisou no app que não vai e a cliente ficou sem ninguém.
  select 'desistiu', j.request_id, j.id, j.id || ':' || j.owner, j.created_at, 0, true
  from public.jobs j cross join t join public.booking_requests r on r.id = j.request_id
  where j.status = 'falta' and r.status = 'aceito' and j.client_report is null and j.date >= t.loc::date
  union all
  -- O pedido foi reaberto, o prazo acabou e ninguém assumiu.
  select 'desistiu', r.id, null, extract(epoch from r.direct_opened_at)::bigint::text, r.left_at, 0, true
  from public.booking_requests r cross join t
  where r.status = 'aberto' and r.left_at is not null and not public.request_is_open(r) and r.date >= t.loc::date
  union all
  -- Reaberto, mas a cliente não tem e-mail nem aviso no celular: alguém precisa contar para ela.
  select 'avisar_cliente', r.id, null, extract(epoch from r.direct_opened_at)::bigint::text, r.left_at, 0, true
  from public.booking_requests r
  where r.left_at is not null and public.request_is_open(r) and not public.client_reachable(r.id)
    and not exists (select 1 from public.automation_log l where l.kind = 'cliente_avisada' and l.ref = r.id || ':' || extract(epoch from r.direct_opened_at)::bigint)
  union all
  select 'sem_confirmacao', j.request_id, j.id, j.id || ':' || j.owner || ':' || case when j.date = j.loc::date then 'dia' else 'vespera' end, j.created_at, 0,
         j.status = 'esperando' and j.loc::time >= case when j.date = j.loc::date then time '07:00' else time '21:00' end
           and j.created_at <= p_now - interval '40 minutes'
  from next_jobs j
  where (j.status = 'esperando' or j.client_confirmed_at is null)
    and (j.date = j.loc::date or (j.date = j.loc::date + 1 and j.loc::time >= time '18:00'));
$function$;

CREATE OR REPLACE FUNCTION public.admin_pending()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(x order by x.urgent desc, x.date, x.start_time, x.since) from (
      select i.kind, i.request_id, i.job_id, i.since, i.answers, i.urgent,
             trim(r.name) as client_name, r.phone as client_phone,
             '/pedido/' || r.id || '?t=' || r.client_token as client_path,
             trim(p.name) as pro_name, p.phone as pro_phone,
             r.direct_to is not null as direct, r.direct_to is not null and r.direct_declined_at is not null as declined,
             coalesce(s.name, r.service, 'Faxina') as service,
             coalesce(r.neighborhood, '') as neighborhood, coalesce(r.city, '') as city, coalesce(j.address, r.address, '') as address,
             coalesce(j.date, r.date) as date, coalesce(j.start_time, r.start_time) as start_time,
             j.status = 'confirmada' as pro_ok, j.client_confirmed_at is not null as client_ok
      from public.ops_items() i
      join public.booking_requests r on r.id = i.request_id
      left join public.jobs j on j.id = i.job_id
      left join public.profiles p on p.id = coalesce(j.owner, r.direct_to, case when i.kind in ('desistiu', 'avisar_cliente') then r.left_by end)
      left join public.service_types s on s.id = r.service_id
    ) x), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.request_status(p_id uuid, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'direct_declined', r.direct_declined_at is not null,
    'left_pro', case when r.status = 'aberto' and r.left_at is not null
                     then (select public.first_name(lp.name) from public.profiles lp where lp.id = r.left_by) end
  );
end $function$;

-- Primeira resposta de cada rodada: também quando a diarista responde de novo depois da mudança de dia.
CREATE OR REPLACE FUNCTION public.email_on_bid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
begin
  select * into r from public.booking_requests where id = new.request_id;
  if r.status = 'aberto' and new.status = 'ativo'
     and not exists (select 1 from public.bids b where b.request_id = new.request_id and b.id <> new.id and b.status = 'ativo') then
    perform public.enqueue_email('primeira_resposta', public.request_round(r), public.request_client_email(r.id), public.email_request_data(r.id));
  end if;
  return new;
exception when others then
  raise warning 'email_on_bid: %', sqlerrm;
  return new;
end $function$;
drop trigger if exists bids_email_again on public.bids;
create trigger bids_email_again after update of status on public.bids
for each row when (old.status = 'retirado' and new.status = 'ativo')
execute function public.email_on_bid();

CREATE OR REPLACE FUNCTION public.email_new_requests()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  targets uuid[];
  pro uuid;
  mail text;
  n int := 0;
begin
  for r in
    select * from public.booking_requests b
    where b.status = 'aberto' and b.direct_to is null
      and coalesce(b.direct_opened_at, b.created_at) between now() - interval '6 hours' and now() - interval '45 seconds'
      and public.request_is_open(b)
    order by b.created_at
    limit 50
  loop
    targets := public.push_targets_for_request(r.id, 1);
    if r.partner_id is not null then targets := targets || public.push_targets_for_request(r.id, 3); end if;
    -- Ninguém atende o bairro, ou já passaram 10 minutos: avisa também as outras da cidade (igual aos avisos no celular).
    if cardinality(targets) = 0 or coalesce(r.direct_opened_at, r.created_at) < now() - interval '10 minutes' then targets := public.push_targets_for_request(r.id, 0); end if;
    for pro in select distinct t from unnest(targets) t loop
      mail := public.user_email(pro);
      if mail is null
         or exists (select 1 from public.push_subscriptions s where s.profile_id = pro)
         or not public.pro_to_call(r, pro)
         or exists (select 1 from public.email_outbox o where o.kind = 'pedido_novo' and o.ref = public.request_round(r) and o.to_email = mail)
         or (select count(*) from public.email_outbox o where o.kind = 'pedido_novo' and o.to_email = mail and o.created_at > now() - interval '24 hours') >= 6
      then continue; end if;
      perform public.enqueue_email('pedido_novo', public.request_round(r), mail,
        (public.email_request_data(r.id) - 'token' - 'cliente' - 'cliente_primeiro')
        || jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = pro), 'reaberto', r.left_at is not null));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_request_pros(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into r from public.booking_requests where id = p_id;
  if not found then raise exception 'nao_encontrado'; end if;
  return coalesce((
    select jsonb_agg(x order by x.answered, x.near desc, x.name) from (
      select p.id, trim(p.name) as name, p.phone,
             public.pro_serves(p, r.city, r.neighborhood) as near,
             exists (select 1 from public.push_subscriptions s where s.profile_id = p.id) as push,
             exists (select 1 from public.email_outbox o where o.kind in ('pedido_novo', 'pedido_direto') and o.ref = public.request_round(r)
                       and o.to_email = public.user_email(p.id) and o.status = 'enviado') as emailed,
             exists (select 1 from public.bids b where b.request_id = r.id and b.owner = p.id and b.status = 'ativo') as answered,
             (select n.created_at from public.request_nudges n where n.request_id = r.id and n.profile_id = p.id) as nudged_at
      from public.profiles p
      where p.id = any (public.push_targets_for_request(r.id, 0))
    ) x), '[]'::jsonb);
end $function$;
