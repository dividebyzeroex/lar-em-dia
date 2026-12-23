-- Confirmação na véspera e "a faxina aconteceu?" pelos dois lados.
-- Objetivo: medir faltas e calotes antes de decidir sobre pagamento pelo app.

-- ---------- Colunas ----------
alter table public.jobs
  add column if not exists client_confirmed_at timestamptz,
  add column if not exists client_report text check (client_report in ('feita', 'nao_veio')),
  add column if not exists client_report_at timestamptz,
  add column if not exists pro_confirmed_at timestamptz;

-- Só as funções da cliente (abaixo) mudam o que a cliente respondeu.
create or replace function public.protect_client_answers() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('lustrei.client_answer', true), '') <> '1' then
    if tg_op = 'INSERT' then
      new.client_confirmed_at := null;
      new.client_report := null;
      new.client_report_at := null;
    else
      new.client_confirmed_at := old.client_confirmed_at;
      new.client_report := old.client_report;
      new.client_report_at := old.client_report_at;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists jobs_protect_client_answers on public.jobs;
create trigger jobs_protect_client_answers before insert or update on public.jobs
  for each row execute function public.protect_client_answers();

-- Faxina que veio de um pedido do app e é para depois de hoje: a diarista confirma na véspera.
-- Guarda também quando a diarista confirmou (para o painel).
create or replace function public.jobs_eve_status() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' and new.request_id is not null and new.status = 'confirmada' and new.date > public.today_br() then
    new.status := 'esperando';
  end if;
  if tg_op = 'UPDATE' and old.status = 'esperando' and new.status = 'confirmada' then
    new.pro_confirmed_at := now();
  end if;
  return new;
end $$;

drop trigger if exists jobs_eve_status on public.jobs;
create trigger jobs_eve_status before insert or update on public.jobs
  for each row execute function public.jobs_eve_status();

-- ---------- Cliente ----------
-- A cliente confirma que vai estar em casa (pelo link do pedido).
create or replace function public.client_confirm_job(p_id uuid, p_token uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  j public.jobs;
begin
  select j2.* into j from public.jobs j2 join public.booking_requests r on r.id = j2.request_id
  where r.id = p_id and r.client_token = p_token;
  if not found then raise exception 'nao_encontrado'; end if;
  if j.status not in ('esperando', 'confirmada') or j.date < public.today_br() then raise exception 'faxina_fechada'; end if;
  perform set_config('lustrei.client_answer', '1', true);
  update public.jobs set client_confirmed_at = coalesce(client_confirmed_at, now()) where id = j.id;
  return true;
end $$;

-- Depois do dia: a cliente diz se a faxina aconteceu.
create or replace function public.client_report_job(p_id uuid, p_token uuid, p_report text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  j public.jobs;
begin
  if p_report not in ('feita', 'nao_veio') then raise exception 'invalido'; end if;
  select j2.* into j from public.jobs j2 join public.booking_requests r on r.id = j2.request_id
  where r.id = p_id and r.client_token = p_token;
  if not found then raise exception 'nao_encontrado'; end if;
  if j.status in ('cancelada', 'falta') or j.date > public.today_br() then raise exception 'faxina_fechada'; end if;
  perform set_config('lustrei.client_answer', '1', true);
  update public.jobs set client_report = p_report, client_report_at = now() where id = j.id;
  return true;
end $$;

revoke all on function public.client_confirm_job(uuid, uuid) from public;
revoke all on function public.client_report_job(uuid, uuid, text) from public;
grant execute on function public.client_confirm_job(uuid, uuid) to anon, authenticated;
grant execute on function public.client_report_job(uuid, uuid, text) to anon, authenticated;

-- O status do pedido passa a dizer o que a cliente já respondeu.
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
    'passed_by', (select split_part(fp.name, ' ', 1) from public.job_transfers x join public.profiles fp on fp.id = x.from_pro
                  where x.job_id = j.id and x.status = 'aceita' order by x.answered_at desc limit 1),
    'reviewed', exists (select 1 from public.reviews where request_id = r.id),
    'client_confirmed', j.client_confirmed_at is not null,
    'pro_confirmed', j.status = 'confirmada' or j.status = 'paga' or j.arrived_at is not null,
    'client_report', j.client_report
  );
end $$;

-- ---------- Lembretes (cron, só o servidor) ----------
-- Faxinas de amanhã (véspera) e de hoje/ontem ainda sem pagamento marcado.
create or replace function public.job_reminders() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tomorrow', coalesce((
      select jsonb_agg(jsonb_build_object('id', j.id, 'owner', j.owner, 'request_id', j.request_id, 'client_name', j.client_name,
                                          'pro_name', split_part(p.name, ' ', 1), 'start_time', j.start_time, 'status', j.status,
                                          'client_confirmed', j.client_confirmed_at is not null))
      from public.jobs j join public.profiles p on p.id = j.owner
      where j.date = public.today_br() + 1 and j.status in ('esperando', 'confirmada')
    ), '[]'::jsonb),
    'unpaid', coalesce((
      select jsonb_agg(jsonb_build_object('id', j.id, 'owner', j.owner, 'request_id', j.request_id, 'client_name', j.client_name,
                                          'pro_name', split_part(p.name, ' ', 1), 'date', j.date, 'client_report', j.client_report))
      from public.jobs j join public.profiles p on p.id = j.owner
      where j.date between public.today_br() - 1 and public.today_br() and j.status in ('esperando', 'confirmada')
    ), '[]'::jsonb)
  );
$$;
revoke all on function public.job_reminders() from public, anon, authenticated;
grant execute on function public.job_reminders() to service_role;

-- ---------- Painel: faltas e pagamentos ----------
create or replace function public.admin_job_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  since date := public.today_br() - greatest(1, least(p_days, 365));
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (
    select jsonb_build_object(
      'days', p_days,
      'total', count(*),
      'from_app', count(*) filter (where j.request_id is not null),
      'paid', count(*) filter (where j.status = 'paga'),
      'unmarked', count(*) filter (where j.status in ('esperando', 'confirmada')),
      'pro_absence', count(*) filter (where j.status = 'falta'),
      'canceled', count(*) filter (where j.status = 'cancelada'),
      'pro_confirmed_eve', count(*) filter (where j.pro_confirmed_at is not null),
      'pro_never_confirmed', count(*) filter (where j.request_id is not null and j.pro_confirmed_at is null and j.status in ('esperando')),
      'client_confirmed_eve', count(*) filter (where j.client_confirmed_at is not null),
      'client_said_done', count(*) filter (where j.client_report = 'feita'),
      'client_said_no_show', count(*) filter (where j.client_report = 'nao_veio'),
      'done_not_paid', count(*) filter (where j.client_report = 'feita' and j.status <> 'paga')
    )
    from public.jobs j
    where j.date >= since and j.date < public.today_br()
  );
end $$;
revoke all on function public.admin_job_stats(int) from public, anon;
grant execute on function public.admin_job_stats(int) to authenticated;
