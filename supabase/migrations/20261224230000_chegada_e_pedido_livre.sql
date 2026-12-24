-- "Chegou ou a gente resolve": a faxina começou e ninguém marcou a chegada.
--  5 min: lembra a diarista de tocar em "Cheguei" ou avisar que está a caminho.
-- 15 min: pergunta à cliente se ela chegou.
-- 30 min sem chegar: a cliente pode chamar outra para hoje (ou escolher outro dia). A falta fica registrada.

alter table public.jobs
  add column if not exists client_waiting_at timestamptz,
  add column if not exists eta_at timestamptz;
alter table public.booking_requests
  add column if not exists same_day boolean not null default false;

-- Pedido do mesmo dia só existe quando a cliente ficou sem diarista hoje.
CREATE OR REPLACE FUNCTION public.request_is_open(r booking_requests)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select r.status = 'aberto' and r.expires_at > now() and (r.date > public.today_br() or (r.same_day and r.date = public.today_br()));
$function$;

-- A que horas outra diarista conseguiria chegar hoje: daqui a 1h15, em hora cheia ou meia hora, até as 15h. Nulo: ficou tarde.
create or replace function public.same_day_start(p_start text, p_now timestamptz default now()) returns text
language sql stable set search_path = public as $$
  with t as (select p_now at time zone 'America/Sao_Paulo' as loc),
  s as (select loc, date_trunc('hour', loc + interval '75 minutes')
                  + ceil(extract(minute from loc + interval '75 minutes') / 30.0) * interval '30 minutes' as slot from t)
  select case when loc::time >= time '05:30' and slot <= loc::date + time '15:00' then greatest(to_char(slot, 'HH24:MI'), p_start) end from s;
$$;
revoke all on function public.same_day_start(text, timestamptz) from public, anon, authenticated;

-- Dá para chamar outra hoje? Devolve o horário, ou nulo. A cliente espera 30 minutos; a equipe pode antes.
create or replace function public.replace_today_at(r public.booking_requests, j public.jobs, p_team boolean default false, p_now timestamptz default now()) returns text
language sql stable security definer set search_path = public as $$
  select case when r.status = 'aceito' and j.request_id = r.id and j.date = (p_now at time zone 'America/Sao_Paulo')::date
      and r.contact_state is null and r.reopened < 8
      and (j.status = 'falta'
        or (j.status in ('esperando', 'confirmada') and j.arrived_at is null
            and p_now >= (j.date + j.start_time::time) at time zone 'America/Sao_Paulo' + case when p_team then interval '0' else interval '30 minutes' end
            and (p_team or j.client_waiting_at is not null)))
    then public.same_day_start(j.start_time, p_now) end;
$$;
revoke all on function public.replace_today_at(public.booking_requests, public.jobs, boolean, timestamptz) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reopen_request(p_id uuid, p_date date, p_start text, p_end text, p_left_by uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  moved boolean;
  pro uuid;
  today boolean := p_date = public.today_br();
begin
  select * into r from public.booking_requests where id = p_id for update;
  moved := r.date <> p_date or r.start_time <> p_start;
  update public.bids set status = case when status = 'aceito' or moved then 'retirado' else 'ativo' end, updated_at = now()
  where request_id = r.id and (status in ('aceito', 'perdeu') or (moved and status = 'ativo'));
  update public.booking_requests set
    status = 'aberto', owner = null, value = null, accepted_bid = null,
    direct_to = null, direct_declined_at = null, direct_opened_at = now(),
    date = p_date, start_time = p_start, end_time = p_end,
    same_day = today,
    expires_at = case when today then least(now() + interval '2 hours', (p_date + p_start::time) at time zone 'America/Sao_Paulo' - interval '10 minutes')
      else least(greatest(now() + interval '24 hours', expires_at), p_date::timestamp at time zone 'America/Sao_Paulo') end,
    left_by = p_left_by, left_at = now(), reopened = reopened + 1
  where id = r.id
  returning * into r;
  for pro in select x from unnest(public.push_targets_for_request(r.id, 0)) x where public.pro_to_call(r, x) loop
    perform public.push_queue('reaberto', pro, r.id, case when today then 'Faxina para hoje, às ' || r.start_time else 'Faxina precisando de diarista' end,
      case when coalesce(r.neighborhood, '') <> '' then r.neighborhood || ', ' else '' end || case when today then 'hoje' else public.day_text(r.date) end || '. Toque para mandar o seu preço.',
      '/diarista/pedido/' || r.id, 'pedido-' || r.id);
  end loop;
end $function$;

-- A faxina sai da agenda dela como falta. Quem não avisou recebe um e-mail e pode falar com o suporte.
create or replace function public.mark_no_show(p_job uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
  d jsonb;
begin
  select * into j from public.jobs where id = p_job for update;
  d := public.email_job_data(j.id);
  update public.job_transfers set status = 'cancelada', answered_at = now() where job_id = j.id and status = 'pendente';
  perform set_config('lustrei.client_answer', '1', true);
  update public.jobs set request_id = null, status = 'falta', client_waiting_at = null, eta_at = null,
    client_report = case when j.status = 'falta' then client_report else 'nao_veio' end,
    client_report_at = case when j.status = 'falta' then client_report_at else coalesce(client_report_at, now()) end
  where id = j.id;
  perform set_config('lustrei.client_answer', '', true);
  if j.status <> 'falta' then
    perform public.enqueue_email('atraso_trocada', j.id::text, public.user_email(j.owner), d - 'token' - 'whatsapp');
    perform public.push_queue('atraso', j.owner, j.request_id, coalesce(nullif(public.first_name(j.client_name), ''), 'A cliente') || ' avisou que você não chegou',
      'A faxina saiu da sua agenda e contou como falta. Se foi engano, fale com o suporte.', '/diarista/faxina/' || j.id, 'atraso-' || j.id);
  end if;
end $$;
revoke all on function public.mark_no_show(uuid) from public, anon, authenticated;

create or replace function public.replace_today(p_request uuid, p_team boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  v_start text;
  hours integer;
begin
  select * into r from public.booking_requests where id = p_request for update;
  if r.status = 'aberto' and r.same_day and public.request_is_open(r) then return r.start_time; end if;
  select * into j from public.jobs where request_id = r.id for update;
  if r.id is null or r.status <> 'aceito' or j.id is null then raise exception 'pedido_fechado'; end if;
  if j.arrived_at is not null then raise exception 'ja_chegou'; end if;
  v_start := public.replace_today_at(r, j, p_team);
  if v_start is null then
    if public.same_day_start(j.start_time) is null then raise exception 'tarde_para_hoje'; end if;
    raise exception 'espere_um_pouco';
  end if;
  if j.status <> 'falta' then
    perform public.enqueue_email('admin_desistencia', j.id || ':hoje', public.admin_inbox(),
      (public.email_job_data(j.id) - 'token') || jsonb_build_object('faltou', true, 'reaberto', true, 'avisada', true));
  end if;
  perform public.mark_no_show(j.id);
  hours := greatest(1, split_part(j.end_time, ':', 1)::int - split_part(j.start_time, ':', 1)::int);
  perform public.reopen_request(r.id, j.date, v_start,
    lpad(least(split_part(v_start, ':', 1)::int + hours, 23)::text, 2, '0') || ':' || split_part(v_start, ':', 2), j.owner);
  perform public.automation_first('cliente_avisada', r.id || ':' || extract(epoch from now())::bigint);
  perform public.push_kick();
  return v_start;
end $$;
revoke all on function public.replace_today(uuid, boolean) from public, anon, authenticated;

create or replace function public.call_today(p_id uuid, p_token uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.booking_requests where id = p_id and client_token = p_token) then raise exception 'nao_encontrado'; end if;
  return public.replace_today(p_id, false);
end $$;
revoke all on function public.call_today(uuid, uuid) from public;
grant execute on function public.call_today(uuid, uuid) to anon, authenticated;

-- "A diarista chegou?"
create or replace function public.set_arrival(p_request uuid, p_here boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
begin
  select * into j from public.jobs where request_id = p_request for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if j.arrived_at is not null then return; end if;
  if j.status not in ('esperando', 'confirmada') or j.date <> public.today_br() then raise exception 'faxina_fechada'; end if;
  if (j.date + j.start_time::time) at time zone 'America/Sao_Paulo' - interval '45 minutes' > now() then raise exception 'ainda_cedo'; end if;
  if p_here then
    update public.jobs set arrived_at = now(), client_waiting_at = null, eta_at = null, status = 'confirmada' where id = j.id;
    return;
  end if;
  if (j.date + j.start_time::time) at time zone 'America/Sao_Paulo' > now() then raise exception 'ainda_cedo'; end if;
  update public.jobs set client_waiting_at = coalesce(client_waiting_at, now()) where id = j.id;
  if j.client_waiting_at is null then
    perform public.enqueue_email('atraso_diarista', j.id || ':2', public.user_email(j.owner), (public.email_job_data(j.id) - 'token' - 'whatsapp') || jsonb_build_object('vez', 2));
    perform public.push_queue('atraso', j.owner, p_request, coalesce(nullif(public.first_name(j.client_name), ''), 'A cliente') || ' está esperando você',
      'Toque para avisar a que horas chega. Com 30 minutos de atraso, a cliente pode chamar outra diarista.', '/diarista/faxina/' || j.id, 'atraso-' || j.id);
    perform public.push_kick();
  end if;
end $$;
revoke all on function public.set_arrival(uuid, boolean) from public, anon, authenticated;

create or replace function public.client_arrival(p_id uuid, p_token uuid, p_here boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_here is null then raise exception 'invalido'; end if;
  if not exists (select 1 from public.booking_requests where id = p_id and client_token = p_token) then raise exception 'nao_encontrado'; end if;
  perform public.set_arrival(p_id, p_here);
  return true;
end $$;
revoke all on function public.client_arrival(uuid, uuid, boolean) from public;
grant execute on function public.client_arrival(uuid, uuid, boolean) to anon, authenticated;

-- A equipe falou com alguém por telefone e registra por ela.
create or replace function public.admin_job_arrival(p_request uuid, p_action text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_action = 'chegou' then perform public.set_arrival(p_request, true); return 'chegou';
  elsif p_action = 'hoje' then return public.replace_today(p_request, true);
  end if;
  raise exception 'invalido';
end $$;
revoke all on function public.admin_job_arrival(uuid, text) from public, anon;
grant execute on function public.admin_job_arrival(uuid, text) to authenticated;

-- Diarista: "Estou a caminho, chego em X minutos". A cliente fica sabendo na hora.
create or replace function public.pro_on_my_way(p_job uuid, p_minutes integer) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
  starts timestamptz;
  v_eta timestamptz := now() + make_interval(mins => p_minutes);
  hm text;
begin
  if p_minutes is null or p_minutes not between 5 and 60 then raise exception 'invalido'; end if;
  select * into j from public.jobs where id = p_job and owner = auth.uid() and request_id is not null for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if j.status not in ('esperando', 'confirmada') or j.arrived_at is not null or j.date <> public.today_br() then raise exception 'faxina_fechada'; end if;
  starts := (j.date + j.start_time::time) at time zone 'America/Sao_Paulo';
  if now() < starts - interval '60 minutes' then raise exception 'ainda_cedo'; end if;
  update public.jobs set eta_at = v_eta, status = 'confirmada' where id = j.id;
  hm := to_char(v_eta at time zone 'America/Sao_Paulo', 'HH24:MI');
  if v_eta > starts + interval '5 minutes' then
    if j.eta_at is null then
      perform public.enqueue_email('atraso_a_caminho', j.id::text, public.request_client_email(j.request_id), public.email_job_data(j.id) || jsonb_build_object('chega', hm));
    end if;
    perform public.push_queue('atraso', null, j.request_id, coalesce(nullif(public.first_name((select name from public.profiles where id = j.owner)), ''), 'A diarista') || ' está a caminho',
      'Deve chegar por volta das ' || hm || '.', '/pedido/' || j.request_id, 'atraso-cliente-' || j.id);
    perform public.push_kick();
  end if;
  return v_eta;
end $$;
revoke all on function public.pro_on_my_way(uuid, integer) from public, anon;
grant execute on function public.pro_on_my_way(uuid, integer) to authenticated;

create or replace function public.arrival_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  j record;
  r public.booking_requests;
  d jsonb;
  pro text;
  n integer := 0;
begin
  for j in
    select x.*, p_now - (x.date + x.start_time::time) at time zone 'America/Sao_Paulo' as late
    from public.jobs x
    where x.request_id is not null and x.status in ('esperando', 'confirmada') and x.arrived_at is null and x.contact_until is null
      and x.client_report is null and x.date = (p_now at time zone 'America/Sao_Paulo')::date
      and p_now - (x.date + x.start_time::time) at time zone 'America/Sao_Paulo' between interval '5 minutes' and interval '2 hours'
      and x.created_at <= p_now - interval '10 minutes'
  loop
    begin
      d := public.email_job_data(j.id);
      if j.eta_at is null and j.client_waiting_at is null and public.automation_first('atraso_diarista', j.id || ':' || j.owner) then
        perform public.enqueue_email('atraso_diarista', j.id || ':1', public.user_email(j.owner), (d - 'token' - 'whatsapp') || jsonb_build_object('vez', 1));
        perform public.push_queue('atraso', j.owner, j.request_id, 'Já chegou na casa de ' || public.first_name(j.client_name) || '?',
          'Toque em "Cheguei". Se vai atrasar, avise por lá a que horas chega.', '/diarista/faxina/' || j.id, 'atraso-' || j.id);
        n := n + 1;
      end if;
      if j.late >= interval '15 minutes' and j.client_waiting_at is null and (j.eta_at is null or j.eta_at <= p_now - interval '5 minutes')
        and public.automation_first('atraso_cliente', j.id || ':' || j.owner) then
        pro := coalesce(nullif(public.first_name((select name from public.profiles where id = j.owner)), ''), 'A diarista');
        perform public.enqueue_email('atraso_cliente', j.id || ':' || j.owner, public.request_client_email(j.request_id), d);
        perform public.push_queue('atraso', null, j.request_id, pro || ' já chegou?',
          'Toque para responder. Se não chegou, a gente ajuda a resolver.', '/pedido/' || j.request_id, 'atraso-cliente-' || j.id);
        n := n + 1;
      end if;
    exception when others then
      raise warning '[chegada] faxina %: %', j.id, sqlerrm;
    end;
  end loop;

  -- Chamamos outra para hoje e não deu certo: a cliente fica sabendo e escolhe outro dia.
  for r in
    select * from public.booking_requests b
    where b.same_day and b.status = 'aberto' and b.date = (p_now at time zone 'America/Sao_Paulo')::date and b.expires_at <= p_now
  loop
    if public.automation_first('hoje_acabou', public.request_round(r)) then
      perform public.enqueue_email('hoje_sem_diarista', public.request_round(r), public.request_client_email(r.id), public.email_request_data(r.id));
      perform public.push_queue('atraso', null, r.id, 'Não conseguimos uma diarista para hoje', 'Seu pedido está guardado. Toque para escolher outro dia.', '/pedido/' || r.id, 'desistencia-' || r.id);
      n := n + 1;
    end if;
  end loop;
  if n > 0 then perform public.push_kick(); end if;
  return n;
end $$;
revoke all on function public.arrival_tick(timestamptz) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.on_pro_gave_up()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  d jsonb;
  pro text;
  mail text;
  reached boolean;
  open_again boolean := new.date > public.today_br();
  answers integer := 0;
  today_at text;
begin
  select * into r from public.booking_requests where id = new.request_id for update;
  if not found or r.status <> 'aceito' or new.arrived_at is not null or new.date < public.today_br() then return null; end if;

  d := public.email_job_data(new.id);
  today_at := case when open_again then null else public.same_day_start(new.start_time) end;
  pro := public.first_name((select name from public.profiles where id = new.owner));
  mail := public.request_client_email(r.id);
  reached := public.client_reachable(r.id);
  update public.job_transfers set status = 'cancelada', answered_at = now() where job_id = new.id and status = 'pendente';

  if open_again then
    update public.jobs set request_id = null where id = new.id;
    perform public.reopen_request(r.id, new.date, new.start_time, new.end_time, new.owner);
    select count(*) into answers from public.bids where request_id = r.id and status = 'ativo';
  end if;
  d := d || jsonb_build_object('reaberto', open_again, 'respostas', answers, 'hoje_as', coalesce(today_at, ''), 'colega', coalesce(new.colleague, ''));

  perform public.enqueue_email('desistencia_cliente', new.id::text, mail, d);
  perform public.push_queue('desistencia', null, r.id, coalesce(nullif(pro, ''), 'A diarista') || ' não vai conseguir ir',
    case when today_at is not null then 'Toque para chamar outra para hoje ou escolher outro dia.'
         when not open_again then 'Toque para escolher outro dia. O pedido vai para as outras diaristas.'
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
    if not found or (j.status = 'falta' or (j.client_report = 'nao_veio' and j.status in ('esperando', 'confirmada'))
      or (j.client_waiting_at is not null and j.arrived_at is null and j.date = public.today_br() and j.status in ('esperando', 'confirmada')
          and now() >= (j.date + j.start_time::time) at time zone 'America/Sao_Paulo' + interval '30 minutes')) is not true then raise exception 'pedido_fechado'; end if;
    pro := j.owner;
  elsif r.status <> 'aberto' or r.left_at is null then
    raise exception 'pedido_fechado';
  end if;
  if public.request_is_open(r) and r.date = p_date and r.start_time = p_start then return true; end if;
  if r.reopened >= 8 then raise exception 'muitas_datas'; end if;
  if j.id is not null then perform public.mark_no_show(j.id); end if;
  hours := greatest(1, split_part(r.end_time, ':', 1)::int - split_part(r.start_time, ':', 1)::int);
  perform public.reopen_request(r.id, p_date, p_start,
    lpad(least(split_part(p_start, ':', 1)::int + hours, 23)::text, 2, '0') || ':' || split_part(p_start, ':', 2), pro);
  perform public.automation_first('cliente_avisada', r.id || ':' || extract(epoch from now())::bigint);
  perform public.push_kick();
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.keep_request_data()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user = 'authenticated' and old.request_id is not null then
    new.address := old.address;
    new.client_phone := old.client_phone;
    new.client_waiting_at := old.client_waiting_at;
    new.eta_at := old.eta_at;
    if old.arrived_at is not null then new.arrived_at := old.arrived_at; end if;
    if old.status = 'confirmada' and new.status = 'esperando' then new.status := old.status; end if;
  end if;
  -- Tela antiga da diarista: a faxina já foi passada para outra por falta.
  if current_user = 'authenticated' and old.status = 'falta' and old.client_report = 'nao_veio' and new.status <> 'falta' then raise exception 'faxina_passada'; end if;
  return new;
end $function$;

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
    if cardinality(targets) = 0 or r.same_day or coalesce(r.direct_opened_at, r.created_at) < now() - interval '10 minutes' then targets := public.push_targets_for_request(r.id, 0); end if;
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
        || jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = pro), 'reaberto', r.left_at is not null, 'hoje', r.same_day));
      n := n + 1;
    end loop;
  end loop;
  return n;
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
    'arrived_at', j.arrived_at,
    'waiting_at', j.client_waiting_at,
    'eta_at', j.eta_at,
    'today_at', case when j.id is not null then public.replace_today_at(r, j) end,
    'same_day', r.same_day,
    'direct_declined', r.direct_declined_at is not null,
    'contact_state', r.contact_state,
    'contact_deadline', r.contact_deadline,
    -- Pedido guardado que ficou sem dia: ela escolhe outro na mesma tela.
    'pick_day', v_status = 'expirado' and r.left_at is not null,
    'left_pro', case when r.status = 'aberto' and r.left_at is not null
                     then (select public.first_name(lp.name) from public.profiles lp where lp.id = r.left_by) end
  );
end $function$;

CREATE OR REPLACE FUNCTION public.ops_items(p_now timestamp with time zone DEFAULT now())
 RETURNS TABLE(kind text, request_id uuid, job_id uuid, round text, since timestamp with time zone, answers integer, urgent boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with t as (select p_now at time zone 'America/Sao_Paulo' as loc),
  open_requests as (
    select r.id, r.date, r.same_day, r.direct_opened_at, coalesce(r.direct_opened_at, r.created_at) as opened,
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
  select 'sem_resposta', o.id, null::uuid, o.round, o.opened, 0, o.opened <= p_now - case when o.same_day then interval '20 minutes' else interval '90 minutes' end
  from open_requests o where o.answers = 0 and o.opened <= p_now - case when o.same_day then interval '10 minutes' else interval '20 minutes' end
  union all
  select 'sem_escolha', o.id, null, o.round, greatest(o.first_answer, o.opened), o.answers,
         greatest(o.first_answer, o.opened) <= p_now - case when o.same_day then interval '20 minutes' else interval '4 hours' end
         or (o.date = t.loc::date + 1 and greatest(o.first_answer, o.opened) <= p_now - interval '90 minutes')
  from open_requests o cross join t where o.answers > 0 and greatest(o.first_answer, o.opened) <= p_now - case when o.same_day then interval '10 minutes' else interval '30 minutes' end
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
  -- A faxina já começou e ninguém marcou a chegada.
  select 'atrasada', j.request_id, j.id, j.id || ':' || j.owner, coalesce(j.client_waiting_at, (j.date + j.start_time::time) at time zone 'America/Sao_Paulo'), 0,
         j.client_waiting_at is not null or j.loc >= j.starts + interval '30 minutes' or not public.client_reachable(j.request_id)
  from (select x.*, t.loc, (x.date + x.start_time::time) as starts from public.jobs x cross join t
        where x.request_id is not null and x.status in ('esperando', 'confirmada') and x.arrived_at is null and x.contact_until is null
          and x.client_report is null and x.date = t.loc::date) j
  where j.loc >= j.starts + interval '15 minutes' and j.loc < j.date + j.end_time::time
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
             j.status = 'confirmada' as pro_ok, j.client_confirmed_at is not null as client_ok,
             j.client_waiting_at is not null as waiting, j.eta_at as eta_at,
             case when j.id is not null then public.replace_today_at(r, j, true) end as today_at
      from public.ops_items() i
      join public.booking_requests r on r.id = i.request_id
      left join public.jobs j on j.id = i.job_id
      left join public.profiles p on p.id = coalesce(j.owner, r.direct_to, case when i.kind in ('desistiu', 'avisar_cliente') then r.left_by end)
      left join public.service_types s on s.id = r.service_id
    ) x), '[]'::jsonb);
end $function$;

-- "Peça do seu jeito": conta quantas vezes a leitura por IA foi usada no dia, para segurar o gasto. Não guarda texto nem IP.
create table if not exists public.ai_usage (
  day date not null default public.today_br(),
  person text not null check (char_length(person) <= 64),
  uses integer not null default 0,
  primary key (day, person)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.ai_allow(p_key text, p_limit integer, p_total integer) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from public.ai_usage where day < public.today_br() - 60;
  if coalesce((select sum(uses) from public.ai_usage where day = public.today_br()), 0) >= p_total then return false; end if;
  insert into public.ai_usage as u (person, uses) values (left(p_key, 64), 1)
    on conflict (day, person) do update set uses = u.uses + 1 where u.uses < p_limit;
  return found;
end $$;
revoke all on function public.ai_allow(text, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_allow(text, integer, integer) to service_role;

select cron.schedule('lustrei-chegada', '*/2 * * * *', $$select public.arrival_tick()$$);
