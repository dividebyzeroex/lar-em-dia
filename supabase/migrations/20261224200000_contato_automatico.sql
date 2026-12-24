-- WhatsApp errado: a diarista avisa que não conseguiu falar e o Lustrei cuida do resto, sem a equipe.
-- 1. A cliente recebe e-mail e aviso no celular para conferir o número (e um segundo aviso no meio do prazo).
-- 2. Conferiu ou corrigiu: a diarista é avisada na hora e a faxina continua marcada.
-- 3. Passou do prazo: a faxina sai da agenda da diarista, sem contar falta, e o pedido fica guardado.
--    Quando a cliente confirma o número, o mesmo pedido volta para as diaristas.

alter table public.booking_requests
  add column if not exists contact_state text check (contact_state in ('conferir', 'parado')),
  add column if not exists contact_asked_at timestamptz,
  add column if not exists contact_deadline timestamptz,
  add column if not exists contact_reports integer not null default 0;
-- O que a diarista vê na faxina dela.
alter table public.jobs
  add column if not exists contact_until timestamptz,
  add column if not exists contact_ok_at timestamptz;
create index if not exists booking_requests_contact on public.booking_requests (contact_state) where contact_state is not null;

CREATE OR REPLACE FUNCTION public.email_request_data(p_request uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'request_id', r.id, 'token', r.client_token,
    'cliente', trim(r.name), 'cliente_primeiro', public.first_name(r.name),
    'servico', coalesce(t.name, r.service, 'Faxina'),
    'data', r.date, 'hora', r.start_time, 'fim', r.end_time,
    'bairro', coalesce(r.neighborhood, ''), 'cidade', coalesce(r.city, ''),
    'direto', r.direct_to is not null, 'whatsapp', coalesce(r.phone, ''))
  from public.booking_requests r
  left join public.service_types t on t.id = r.service_id
  where r.id = p_request;
$function$;

-- Pede para a cliente conferir o número. Prazo: 12 h antes da faxina, com no mínimo 3 h e no máximo 2 dias.
create or replace function public.ask_contact(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  starts timestamptz;
begin
  select * into r from public.booking_requests where id = p_request for update;
  select * into j from public.jobs where request_id = r.id;
  starts := (j.date + j.start_time::time) at time zone 'America/Sao_Paulo';
  update public.booking_requests set contact_state = 'conferir', contact_asked_at = now(), contact_reports = contact_reports + 1,
    contact_deadline = least(starts, greatest(now() + interval '3 hours', least(starts - interval '12 hours', now() + interval '48 hours')))
  where id = r.id returning * into r;
  update public.jobs set contact_until = r.contact_deadline, contact_ok_at = null where id = j.id;
  perform public.enqueue_email('contato_confira', r.id || ':' || r.contact_reports || ':1', public.request_client_email(r.id),
    public.email_job_data(j.id) || jsonb_build_object('prazo', r.contact_deadline, 'vez', 1));
  perform public.push_queue('contato', null, r.id, 'Seu WhatsApp está certo?',
    coalesce(nullif(public.first_name((select name from public.profiles where id = j.owner)), ''), 'A diarista') || ' não conseguiu falar com você. Toque para conferir o número.',
    '/pedido/' || r.id, 'contato-' || r.id);
  perform public.push_kick();
end $$;
revoke all on function public.ask_contact(uuid) from public, anon, authenticated;

-- Desmarca sem contar falta e guarda o pedido até a cliente confirmar o número.
create or replace function public.release_contact(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  d jsonb;
begin
  select * into r from public.booking_requests where id = p_request for update;
  select * into j from public.jobs where request_id = r.id for update;
  if r.id is null or r.status <> 'aceito' or j.id is null or j.arrived_at is not null or j.status not in ('esperando', 'confirmada', 'falta') then return; end if;
  d := public.email_job_data(j.id);
  update public.job_transfers set status = 'cancelada', answered_at = now() where job_id = j.id and status = 'pendente';
  update public.jobs set request_id = null, status = 'cancelada', contact_until = null where id = j.id;
  update public.booking_requests set status = 'aberto', owner = null, value = null, accepted_bid = null,
    direct_to = null, direct_declined_at = null, expires_at = now(), left_by = null, left_at = now(),
    contact_state = 'parado', contact_deadline = null
  where id = r.id;
  perform public.enqueue_email('contato_parado', j.id::text, public.request_client_email(r.id), d);
  perform public.push_queue('contato', null, r.id, 'Sua faxina foi desmarcada', 'A diarista não conseguiu falar com você. Toque para confirmar o seu WhatsApp e retomar o pedido.', '/pedido/' || r.id, 'contato-' || r.id);
  perform public.enqueue_email('contato_liberada', j.id::text, public.user_email(j.owner), d - 'token' - 'whatsapp');
  perform public.push_queue('contato', j.owner, r.id, 'Faxina desmarcada, dia livre',
    coalesce(nullif(public.first_name(r.name), ''), 'A cliente') || ' não confirmou o contato. Não conta como falta.', '/diarista/pedidos', 'contato-' || j.id);
  perform public.push_kick();
end $$;
revoke all on function public.release_contact(uuid) from public, anon, authenticated;

-- Número conferido ou corrigido.
create or replace function public.resolve_contact(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
begin
  select * into r from public.booking_requests where id = p_request for update;
  if r.contact_state is null then return; end if;
  update public.booking_requests set contact_state = null, contact_deadline = null where id = r.id;
  if r.contact_state = 'conferir' then
    update public.jobs set contact_until = null, contact_ok_at = now()
    where request_id = r.id and status in ('esperando', 'confirmada') returning * into j;
    if j.id is not null then
      perform public.enqueue_email('contato_conferido', j.id || ':' || r.contact_reports, public.user_email(j.owner), public.email_job_data(j.id) - 'token' - 'whatsapp');
      perform public.push_queue('contato', j.owner, r.id, coalesce(nullif(public.first_name(r.name), ''), 'A cliente') || ' conferiu o WhatsApp',
        'O contato certo já está na sua agenda. Toque para falar com ela.', '/diarista/faxina/' || j.id, 'contato-' || j.id);
    end if;
  elsif r.date > public.today_br() and r.reopened < 8 then
    perform public.reopen_request(r.id, r.date, r.start_time, r.end_time, null);
    -- Foi ela mesma quem retomou: não precisa ninguém avisar.
    perform public.automation_first('cliente_avisada', r.id || ':' || extract(epoch from now())::bigint);
  end if;
  perform public.push_kick();
end $$;
revoke all on function public.resolve_contact(uuid) from public, anon, authenticated;

-- Número trocado por qualquer caminho (tela do pedido ou painel) resolve.
create or replace function public.on_request_phone_fixed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.resolve_contact(new.id);
  return null;
end $$;
revoke all on function public.on_request_phone_fixed() from public, anon, authenticated;
drop trigger if exists booking_requests_phone_fixed on public.booking_requests;
create trigger booking_requests_phone_fixed after update of phone on public.booking_requests
for each row when (new.contact_state is not null and public.digits(new.phone) <> public.digits(old.phone))
execute function public.on_request_phone_fixed();

-- Diarista: "Não consigo falar com a cliente".
create or replace function public.report_no_contact(p_job uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
  r public.booking_requests;
begin
  select * into j from public.jobs where id = p_job and owner = auth.uid();
  if not found or j.request_id is null then raise exception 'nao_encontrado'; end if;
  select * into r from public.booking_requests where id = j.request_id for update;
  if r.contact_state = 'conferir' then return r.contact_deadline; end if;
  if r.status <> 'aceito' or j.status not in ('esperando', 'confirmada') or j.arrived_at is not null
    or (j.date + j.start_time::time) at time zone 'America/Sao_Paulo' <= now() then raise exception 'faxina_fechada'; end if;
  if r.contact_reports >= 3 then raise exception 'muitos_avisos'; end if;
  perform public.ask_contact(r.id);
  return (select contact_deadline from public.booking_requests where id = r.id);
end $$;
revoke all on function public.report_no_contact(uuid) from public, anon;
grant execute on function public.report_no_contact(uuid) to authenticated;

-- Cliente: "Sim, é este" ou corrige o número, na tela do pedido.
create or replace function public.confirm_request_contact(p_id uuid, p_token uuid, p_phone text, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.set_request_contact(p_id, p_token, p_phone, p_email);
  perform public.resolve_contact(p_id);
  return true;
end $$;
revoke all on function public.confirm_request_contact(uuid, uuid, text, text) from public;
grant execute on function public.confirm_request_contact(uuid, uuid, text, text) to anon, authenticated;

-- Painel: a diarista contou por fora do app. Um toque e o sistema cuida.
create or replace function public.admin_contact_problem(p_request uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into r from public.booking_requests where id = p_request;
  select * into j from public.jobs where request_id = r.id;
  if r.contact_state is not null then return r.contact_state; end if;
  if r.id is null or r.status <> 'aceito' or j.id is null then raise exception 'pedido_fechado'; end if;
  if j.status = 'falta' then perform public.release_contact(r.id);
  elsif j.status in ('esperando', 'confirmada') and j.arrived_at is null
    and (j.date + j.start_time::time) at time zone 'America/Sao_Paulo' > now() then perform public.ask_contact(r.id);
  else raise exception 'faxina_fechada'; end if;
  return (select contact_state from public.booking_requests where id = r.id);
end $$;
revoke all on function public.admin_contact_problem(uuid) from public, anon;
grant execute on function public.admin_contact_problem(uuid) to authenticated;

-- A cada 5 minutos: segundo aviso no meio do prazo, e desmarca quando ele acaba.
create or replace function public.contact_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  t time := (p_now at time zone 'America/Sao_Paulo')::time;
  n integer := 0;
begin
  for r in select * from public.booking_requests where contact_state is not null loop
    begin
      if r.contact_state = 'conferir' then
        j := null;
        select * into j from public.jobs where request_id = r.id;
        if r.status <> 'aceito' or j.id is null or j.status not in ('esperando', 'confirmada') or j.arrived_at is not null then
          update public.booking_requests set contact_state = null, contact_deadline = null where id = r.id;
          update public.jobs set contact_until = null where id = j.id and contact_until is not null;
        elsif p_now >= r.contact_deadline then
          perform public.release_contact(r.id);
          n := n + 1;
        elsif p_now >= r.contact_asked_at + (r.contact_deadline - r.contact_asked_at) / 2
          and public.automation_first('contato', r.id || ':' || r.contact_reports || ':2') then
          perform public.enqueue_email('contato_confira', r.id || ':' || r.contact_reports || ':2', public.request_client_email(r.id),
            public.email_job_data(j.id) || jsonb_build_object('prazo', r.contact_deadline, 'vez', 2));
          perform public.push_queue('contato', null, r.id, 'Sua faxina depende desta confirmação', 'Toque para conferir o seu WhatsApp e manter a faxina marcada.', '/pedido/' || r.id, 'contato-' || r.id);
          perform public.push_kick();
          n := n + 1;
        end if;
      elsif r.status <> 'aberto' then
        update public.booking_requests set contact_state = null where id = r.id;
      elsif r.left_at <= p_now - interval '20 hours' and r.left_at > p_now - interval '3 days' and t between time '08:00' and time '21:00'
        and public.automation_first('contato', r.id || ':' || r.contact_reports || ':parado') then
        perform public.enqueue_email('contato_parado', r.id || ':' || r.contact_reports || ':2', public.request_client_email(r.id), public.email_request_data(r.id));
        n := n + 1;
      end if;
    exception when others then
      raise warning '[contato] %: %', r.id, sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.contact_tick(timestamptz) from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'lustrei-contato';
select cron.schedule('lustrei-contato', '*/5 * * * *', 'select public.contact_tick()');

-- Pedido guardado (faxina desmarcada por falta de contato) também aceita correção, mesmo com o dia vencido.
CREATE OR REPLACE FUNCTION public.apply_request_contact(p_request uuid, p_phone text, p_email text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  j public.jobs;
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_email text := lower(trim(coalesce(p_email, '')));
  old_email text;
  d jsonb;
begin
  select * into r from public.booking_requests where id = p_request for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if r.status = 'cancelado' or (r.date < public.today_br() and r.contact_state is distinct from 'parado') then raise exception 'pedido_fechado'; end if;

  if v_phone is not null and public.digits(v_phone) <> public.digits(r.phone) then
    if not public.valid_mobile(v_phone) then raise exception 'telefone_invalido'; end if;
    if exists (select 1 from public.blocked_phones b where b.phone_key in (public.phone_key_of(v_phone), public.phone_key_of(r.phone))) then
      raise exception 'telefone_bloqueado';
    end if;
    if r.status = 'aberto' and (select count(*) from public.booking_requests x where x.status = 'aberto' and x.expires_at > now()
        and x.id <> r.id and public.digits(x.phone) = public.digits(v_phone)) >= 3 then
      raise exception 'limite';
    end if;
    update public.booking_requests set phone = left(v_phone, 20) where id = r.id;
    -- A diarista escolhida passa a ver o número certo na faxina e na lista de clientes dela.
    for j in select * from public.jobs where request_id = r.id loop
      update public.jobs set client_phone = left(v_phone, 20) where id = j.id;
      update public.clients set phone = left(v_phone, 20)
        where id = j.client_id and owner = j.owner and public.phone_key(phone) = public.phone_key(r.phone);
    end loop;
    update public.client_accounts set phone = left(v_phone, 20)
      where id = r.client_user and public.digits(phone) = public.digits(r.phone);
  end if;

  if v_email <> '' then
    if char_length(v_email) > 120 or v_email !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' or v_email like '%@lustrei.local' then
      raise exception 'email_invalido';
    end if;
    old_email := public.request_client_email(r.id);
    insert into public.request_contacts as c (request_id, email) values (r.id, v_email)
      on conflict (request_id) do update set email = excluded.email, updated_at = now();
    -- E-mail novo recebe a situação de agora: pedido, primeira resposta ou faxina marcada.
    if v_email is distinct from old_email and r.contact_state is not null then
      -- Falta conferir o número: o e-mail novo recebe esse aviso, que é o que importa agora.
      if exists (select 1 from public.booking_requests b where b.id = r.id and b.contact_state is not null) then
        if r.contact_state = 'conferir' then
          perform public.enqueue_email('contato_confira', r.id || ':' || r.contact_reports || ':1', v_email, public.email_job_data(x.id) || jsonb_build_object('prazo', r.contact_deadline, 'vez', 1))
            from public.jobs x where x.request_id = r.id;
        else
          perform public.enqueue_email('contato_parado', r.id || ':' || r.contact_reports || ':1', v_email, public.email_request_data(r.id));
        end if;
      end if;
    elsif v_email is distinct from old_email then
      if r.status = 'aberto' then
        d := public.email_request_data(r.id);
        if r.direct_to is not null then
          select d || jsonb_build_object('diarista', trim(p.name), 'diarista_primeiro', public.first_name(p.name)) into d
            from public.profiles p where p.id = r.direct_to;
        end if;
        perform public.enqueue_email('pedido_recebido', r.id::text, v_email, d);
        if exists (select 1 from public.bids b where b.request_id = r.id and b.status = 'ativo') then
          perform public.enqueue_email('primeira_resposta', r.id::text, v_email, d);
        end if;
      else
        perform public.enqueue_email('agendado_cliente', x.id::text, v_email, public.email_job_data(x.id))
          from public.jobs x where x.request_id = r.id and x.status in ('esperando', 'confirmada');
      end if;
    end if;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.choose_new_day(p_id uuid, p_token uuid, p_date date, p_start text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  j public.jobs;
  hours integer;
  pro uuid;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if r.contact_state = 'parado' then raise exception 'confirme_contato'; end if;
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
    'contact_state', r.contact_state,
    'contact_deadline', r.contact_deadline,
    -- Pedido guardado que ficou sem dia: ela escolhe outro na mesma tela.
    'pick_day', v_status = 'expirado' and r.left_at is not null,
    'left_pro', case when r.status = 'aberto' and r.left_at is not null
                     then (select public.first_name(lp.name) from public.profiles lp where lp.id = r.left_by) end
  );
end $function$;

-- Enquanto o sistema espera a cliente conferir o número, a equipe não precisa cobrar ninguém.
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
    where j.request_id is not null and j.status in ('esperando', 'confirmada') and j.arrived_at is null and j.contact_until is null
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
  where r.status = 'aberto' and r.left_by is not null and not public.request_is_open(r) and r.date >= t.loc::date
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
