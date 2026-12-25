-- O link do WhatsApp mandado pelo painel funciona para qualquer diarista chamada:
-- ela vê o pedido, manda o preço dela e a cliente pode escolher, mesmo sem o dia, o bairro ou o tipo de faxina marcados.
-- Continua valendo: plano ativo, preço mínimo, pedido direto para outra e no máximo 2 faxinas por semana com a mesma cliente.

-- E-mail com as faxinas abertas (parte de baixo deste arquivo): o que cada uma já recebeu.
create table if not exists public.request_mails (
  round text not null,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null references public.booking_requests(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (round, profile_id)
);
create index if not exists request_mails_request on public.request_mails (request_id, profile_id);
create index if not exists request_mails_profile on public.request_mails (profile_id);
alter table public.request_mails enable row level security;
revoke all on public.request_mails from public, anon, authenticated;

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

-- O Lustrei chamou esta diarista para este pedido, pelo WhatsApp do painel ou pelo e-mail das faxinas abertas.
create or replace function public.request_invited(p_request uuid, p_profile uuid)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from public.request_nudges n where n.request_id = p_request and n.profile_id = p_profile)
    or exists (select 1 from public.request_mails m where m.request_id = p_request and m.profile_id = p_profile);
$function$;
revoke all on function public.request_invited(uuid, uuid) from public, anon, authenticated;

-- A resposta de quem foi chamada vale fora dos dias dela,
-- menos se depois de responder ela marcou folga ou pegou outra faxina e o dia encheu.
create or replace function public.invited_bid_stands(b public.bids, p_date date)
returns boolean language sql stable security definer set search_path to 'public' as $function$
  select public.request_invited(b.request_id, b.owner)
    and (exists (select 1 from public.request_nudges n where n.request_id = b.request_id and n.profile_id = b.owner and n.day_off)
      or not exists (select 1 from public.blocked_days d where d.owner = b.owner and d.date = p_date))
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


-- ---------- E-mail com as faxinas abertas, para todas as diaristas que podem fazer ----------
-- Um e-mail por diarista, com a lista. Sai pelo botão do painel ou sozinho, às 9h10 e às 17h10.
-- Nunca repete: a mesma faxina não vai duas vezes para a mesma pessoa (por este e-mail nem depois do aviso de pedido novo),
-- e dois pedidos iguais da mesma cliente contam como um. Um pedido que reabriu porque a diarista desistiu conta como novo.
-- Só vai faxina da cidade em que a diarista se cadastrou.

create table if not exists public.job_mailings (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  auto boolean not null,
  pros integer not null,
  jobs integer not null
);
alter table public.job_mailings enable row level security;
revoke all on public.job_mailings from public, anon, authenticated;

alter table public.app_settings drop constraint if exists app_settings_key_check;
alter table public.app_settings add constraint app_settings_key_check
  check (key in ('trial_days', 'referral_trial_days', 'referral_cash', 'plan_price', 'job_mail_auto'));
insert into public.app_settings (key, value) values ('job_mail_auto', 1) on conflict (key) do nothing;

-- O mesmo pedido feito duas vezes: mesma cliente, mesmo dia e mesmo tipo de faxina.
create or replace function public.same_job(a public.booking_requests, b public.booking_requests)
returns boolean language sql immutable set search_path to 'public' as $function$
  select a.date = b.date and a.service_id = b.service_id
    and right(public.digits(a.phone), 9) = right(public.digits(b.phone), 9);
$function$;

-- Quem recebe o quê agora.
create or replace function public.job_mail_pairs(p_auto boolean)
returns table (profile_id uuid, email text, request_id uuid, round text, off_day boolean)
language sql stable security definer set search_path to 'public' as $function$
  with open_jobs as (
    select r as req from public.booking_requests r
    where public.request_is_open(r) and r.service_id is not null and r.direct_to is null
      -- Sozinho, espera meia hora: primeiro sai o aviso de pedido novo para quem está livre.
      and (not p_auto or coalesce(r.direct_opened_at, r.created_at) < now() - interval '30 minutes')
      and not exists (
        select 1 from public.booking_requests newer
        where newer.id <> r.id and public.request_is_open(newer) and newer.direct_to is null and public.same_job(newer, r)
          and (newer.created_at, newer.id) > (r.created_at, r.id))
  ), pros as (
    select p as pro, public.user_email(p.id) as mail from public.profiles p
    where p.name <> '' and p.blocked_at is null and public.plan_active(p)
  )
  select (pro).id, mail, (req).id, public.request_round(req), not public.pro_free_on(pro, (req).date)
  from pros cross join open_jobs
  where mail is not null
    and not exists (select 1 from public.email_optout x where x.email = mail)
    and public.norm((pro).city) = public.norm((req).city)
    and public.pro_does(pro, (req).service_id)
    and public.request_visible_to(req, pro)
    and public.pro_to_call(req, (pro).id)
    -- Dia da semana que ela não marcou ainda pode receber (o e-mail avisa). Folga e dia cheio, não.
    and not exists (select 1 from public.blocked_days d where d.owner = (pro).id and d.date = (req).date)
    and (select count(*) from public.jobs j where j.owner = (pro).id and j.date = (req).date and j.status not in ('cancelada', 'falta')) < (pro).max_per_day
    and public.client_week_count((pro).id, (req).phone, null, (req).date, null) < public.max_per_client_week()
    and not exists (select 1 from public.request_mails m where m.round = public.request_round(req) and m.profile_id = (pro).id)
    and not exists (select 1 from public.email_outbox o where o.kind = 'pedido_novo' and o.to_email = mail and o.ref = public.request_round(req))
    and not exists (
      select 1 from public.booking_requests twin
      where twin.id <> (req).id and public.same_job(twin, req)
        and (exists (select 1 from public.request_mails m where m.request_id = twin.id and m.profile_id = (pro).id)
          or exists (select 1 from public.email_outbox o where o.kind = 'pedido_novo' and o.to_email = mail and o.ref = public.request_round(twin))));
$function$;

create or replace function public.job_mail_send(p_auto boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  v_id bigint;
  v_pros integer;
  v_jobs integer;
begin
  -- Dois toques no botão, ou o botão junto com o horário: um espera o outro e não acha nada para repetir.
  perform pg_advisory_xact_lock(hashtext('job_mail_send'));
  create temp table if not exists job_mail_now (profile_id uuid, email text, request_id uuid, round text, off_day boolean) on commit drop;
  truncate job_mail_now;
  -- Até 12 faxinas por e-mail, as mais próximas primeiro. As outras vão no próximo.
  insert into job_mail_now
  select x.profile_id, x.email, x.request_id, x.round, x.off_day from (
    select t.*, row_number() over (partition by t.profile_id order by r.date, r.start_time, r.id) as pos
    from public.job_mail_pairs(p_auto) t join public.booking_requests r on r.id = t.request_id
  ) x where x.pos <= 12;
  select count(distinct profile_id), count(distinct request_id) into v_pros, v_jobs from job_mail_now;
  if v_pros = 0 then return jsonb_build_object('pros', 0, 'jobs', 0); end if;

  insert into public.job_mailings (auto, pros, jobs) values (p_auto, v_pros, v_jobs) returning id into v_id;
  insert into public.email_outbox (kind, ref, to_email, data)
  select 'faxinas_abertas', v_id::text, n.email, jsonb_build_object(
      'primeiro', (select public.first_name(p.name) from public.profiles p where p.id = n.profile_id),
      'faxinas', jsonb_agg(jsonb_build_object('id', r.id, 'servico', coalesce(t.name, 'Faxina'), 'data', r.date, 'hora', r.start_time, 'fim', r.end_time,
        'bairro', coalesce(r.neighborhood, ''), 'fora', n.off_day) order by r.date, r.start_time, r.id))
  from job_mail_now n
  join public.booking_requests r on r.id = n.request_id
  left join public.service_types t on t.id = r.service_id
  group by n.profile_id, n.email
  on conflict (kind, ref, to_email) do nothing;
  insert into public.request_mails (round, profile_id, request_id)
  select round, profile_id, request_id from job_mail_now on conflict do nothing;
  perform public.email_kick();
  return jsonb_build_object('pros', v_pros, 'jobs', v_jobs);
end $function$;

create or replace function public.job_mail_tick()
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
begin
  if public.setting_int('job_mail_auto', 1) <> 1 then return null; end if;
  return public.job_mail_send(true);
end $function$;

-- Painel: o que sairia agora, o interruptor e o último envio.
create or replace function public.admin_job_mail()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (
    with now_pairs as materialized (select * from public.job_mail_pairs(false))
    select jsonb_build_object(
      'auto', public.setting_int('job_mail_auto', 1) = 1,
      'pros', (select count(distinct profile_id) from now_pairs),
      'open', (select count(*) from public.booking_requests r where public.request_is_open(r) and r.direct_to is null and r.service_id is not null),
      'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'service', coalesce(t.name, 'Faxina'), 'date', r.date, 'start_time', r.start_time,
                 'neighborhood', coalesce(r.neighborhood, ''), 'pros', g.n) order by r.date, r.start_time, r.id)
               from (select request_id, count(*) n from now_pairs group by 1) g
               join public.booking_requests r on r.id = g.request_id
               left join public.service_types t on t.id = r.service_id), '[]'::jsonb),
      'last', (select jsonb_build_object('at', l.created_at, 'auto', l.auto, 'pros', l.pros, 'jobs', l.jobs) from public.job_mailings l order by l.id desc limit 1)));
end $function$;

create or replace function public.admin_job_mail_send()
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return public.job_mail_send(false);
end $function$;

create or replace function public.admin_job_mail_auto(p_on boolean)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.app_settings set value = case when p_on then 1 else 0 end, updated_at = now() where key = 'job_mail_auto';
  return p_on;
end $function$;

revoke all on function public.job_mail_pairs(boolean), public.job_mail_send(boolean), public.job_mail_tick(), public.same_job(public.booking_requests, public.booking_requests) from public, anon, authenticated;
revoke all on function public.admin_job_mail(), public.admin_job_mail_send(), public.admin_job_mail_auto(boolean) from public, anon;
grant execute on function public.admin_job_mail(), public.admin_job_mail_send(), public.admin_job_mail_auto(boolean) to authenticated;

-- O aviso de pedido novo também não repete o que já foi neste e-mail.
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
         or exists (select 1 from public.request_mails m where m.round = public.request_round(r) and m.profile_id = pro)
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


-- Nem a segunda chamada por e-mail.
CREATE OR REPLACE FUNCTION public.automation_tick(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  loc timestamp := p_now at time zone 'America/Sao_Paulo';
  t time := loc::time;
  today date := loc::date;
  i record;
  j record;
  r public.booking_requests;
  pro uuid;
  mail text;
  slot text;
  step integer;
  d jsonb;
  place text;
  urgent jsonb := '[]'::jsonb;
  n integer := 0;
begin
  -- Orçamentos: cliente que ainda não escolheu (30 min e 3 h) e segunda chamada das diaristas (1 h).
  if t between time '08:00' and time '21:30' then
    for i in select * from public.ops_items(p_now) o where o.kind in ('sem_escolha', 'sem_resposta') loop
      begin
        select * into r from public.booking_requests where id = i.request_id;
        d := public.email_request_data(r.id);
        place := case when coalesce(r.neighborhood, '') <> '' then r.neighborhood || ', ' else '' end || public.day_text(r.date);
        if i.kind = 'sem_escolha' then
          step := case
            when not exists (select 1 from public.automation_log l where l.kind = 'escolha' and l.ref = r.id || ':' || i.round || ':1') then 1
            when i.since <= p_now - interval '3 hours'
              and exists (select 1 from public.automation_log l where l.kind = 'escolha' and l.ref = r.id || ':' || i.round || ':1' and l.created_at <= p_now - interval '2 hours') then 2
            else 0 end;
          if step > 0 and public.automation_first('escolha', r.id || ':' || i.round || ':' || step) then
            perform public.enqueue_email('lembrete_escolha', r.id || ':' || i.round || ':' || step, public.request_client_email(r.id), d || jsonb_build_object('vez', step));
            perform public.push_queue('escolha', null, r.id,
              case when step = 1 then 'Já tem diarista para a sua faxina' else 'Falta escolher a diarista' end,
              case when step = 1 then 'Toque para ver o preço e as avaliações e escolher.' else 'Sua faxina só fica marcada quando você escolhe. Toque para ver.' end,
              '/pedido/' || r.id, 'resposta-' || r.id);
            n := n + 1;
          end if;
        elsif i.since <= p_now - interval '1 hour' and r.direct_declined_at is null
          and public.automation_first('chamada', r.id || ':' || i.round) then
          if r.direct_to is not null then
            perform public.enqueue_email('direto_lembrete', r.id::text, public.user_email(r.direct_to),
              (d - 'token') || jsonb_build_object('diarista_primeiro', (select public.first_name(name) from public.profiles where id = r.direct_to)));
            perform public.push_queue('chamada', r.direct_to, r.id, public.first_name(r.name) || ' espera a sua resposta',
              place || '. Toque para responder ou avisar que não pode.', '/diarista/pedido/' || r.id, 'pedido-' || r.id);
          else
            for pro in
              select x from unnest(public.push_targets_for_request(r.id, 0)) x
              where not exists (select 1 from public.bids b where b.request_id = r.id and b.owner = x)
            loop
              if exists (select 1 from public.push_subscriptions s where s.profile_id = pro) then
                -- No máximo 3 segundas chamadas por dia no celular de cada uma.
                if (select count(*) from public.push_outbox o where o.kind = 'chamada' and o.profile_id = pro and o.created_at > now() - interval '24 hours') < 3 then
                  perform public.push_queue('chamada', pro, r.id, 'Ainda dá tempo de responder', 'Faxina: ' || place || '. Toque para mandar o seu preço.', '/diarista/pedido/' || r.id, 'pedido-' || r.id);
                end if;
              else
                mail := public.user_email(pro);
                if mail is not null and not exists (select 1 from public.request_mails m where m.round = public.request_round(r) and m.profile_id = pro) and (select count(*) from public.email_outbox o where o.kind in ('pedido_novo', 'pedido_lembrete') and o.to_email = mail and o.created_at > now() - interval '24 hours') < 6 then
                  perform public.enqueue_email('pedido_lembrete', r.id || ':' || i.round, mail,
                    (d - 'token' - 'cliente' - 'cliente_primeiro') || jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = pro)));
                end if;
              end if;
            end loop;
          end if;
          n := n + 1;
        end if;
      exception when others then
        raise warning '[automacao] % %: %', i.kind, i.request_id, sqlerrm;
      end;
    end loop;
  end if;

  -- Faxina marcada: confirmação e endereço, às 20h da véspera e às 6h30 do dia.
  for j in
    select jobs.*, (jobs.date + jobs.start_time::time) as starts from public.jobs
    where jobs.request_id is not null and jobs.status in ('esperando', 'confirmada') and jobs.arrived_at is null
      and jobs.date >= today and (jobs.date + jobs.start_time::time) > loc
  loop
    begin
      slot := case
        when j.date = today and t >= time '06:30' then 'dia'
        when j.date = today + 1 and t >= time '20:00' and t < time '22:00' and j.created_at <= p_now - interval '10 minutes' then 'vespera'
      end;
      d := public.email_job_data(j.id) || jsonb_build_object('quando', slot);
      place := case when j.date = today then 'Hoje' else 'Amanhã' end || ' às ' || left(j.start_time, 5);

      if slot is not null and j.status = 'esperando' and public.automation_first('confirma_diarista', j.id || ':' || j.owner || ':' || slot) then
        perform public.enqueue_email('confirma_diarista', j.id || ':' || slot, public.user_email(j.owner), d - 'token');
        perform public.push_queue('confirma', j.owner, j.request_id, place || ': você vai?',
          'A faxina na casa de ' || coalesce(nullif(j.receiver_name, ''), public.first_name(j.client_name)) || ' ainda está sem a sua confirmação. Toque para confirmar.', '/diarista/faxina/' || j.id, 'vespera-' || j.id);
        n := n + 1;
      end if;

      if not public.address_ok(j.address) then
        if slot is null and j.date > today and t between time '08:00' and time '21:30' and not (j.date = today + 1 and t >= time '19:00')
          and j.created_at <= p_now - interval '15 minutes' then slot := 'marcada'; end if;
        if slot is not null and public.automation_first('endereco', j.id || ':' || slot) then
          perform public.enqueue_email('falta_endereco', j.id || ':' || slot, public.request_client_email(j.request_id), d);
          perform public.push_queue('endereco', null, j.request_id, 'Falta o endereço da sua faxina',
            public.first_name((select name from public.profiles where id = j.owner)) || ' precisa dele para chegar. Toque e escreva a rua e o número.', '/pedido/' || j.request_id, 'vespera-cliente-' || j.id);
          n := n + 1;
        end if;
      elsif slot is not null and j.client_confirmed_at is null
        and (slot = 'vespera' or j.start_time::time < time '09:30' or t >= time '08:00')
        and public.automation_first('confirma_cliente', j.id || ':' || slot) then
        perform public.enqueue_email('confirma_cliente', j.id || ':' || slot, public.request_client_email(j.request_id), d);
        perform public.push_queue('confirma', null, j.request_id, place || ': ' || coalesce(nullif(j.receiver_name, ''), 'você') || ' vai estar em casa?',
          public.first_name((select name from public.profiles where id = j.owner)) || ' espera a sua confirmação. Leva um segundo.', '/pedido/' || j.request_id, 'vespera-cliente-' || j.id);
        n := n + 1;
      end if;
    exception when others then
      raise warning '[automacao] faxina %: %', j.id, sqlerrm;
    end;
  end loop;

  -- Ninguém resolveu: um e-mail só para a equipe, com tudo que ficou urgente agora.
  if t between time '06:30' and time '22:00' then
    for i in
      select o.*, r2.name as client_name, r2.neighborhood, coalesce(jb.date, r2.date) as on_date, coalesce(jb.start_time, r2.start_time) as at_time, p.name as pro_name
      from public.ops_items(p_now) o
      join public.booking_requests r2 on r2.id = o.request_id
      left join public.jobs jb on jb.id = o.job_id
      left join public.profiles p on p.id = coalesce(jb.owner, r2.direct_to)
      where o.urgent
        -- De manhã, primeiro o sistema tenta (8h); a equipe só é chamada meia hora depois.
        and (o.kind not in ('sem_resposta', 'sem_escolha') or t >= time '08:30')
      order by coalesce(jb.date, r2.date), coalesce(jb.start_time, r2.start_time)
    loop
      if public.automation_first('alerta', i.kind || ':' || i.request_id || ':' || i.round) then
        urgent := urgent || jsonb_build_object('tipo', i.kind, 'cliente', trim(i.client_name), 'diarista', trim(i.pro_name),
          'bairro', coalesce(i.neighborhood, ''), 'data', i.on_date, 'hora', left(i.at_time, 5));
      end if;
    end loop;
    if jsonb_array_length(urgent) > 0 then
      perform public.enqueue_email('admin_precisa_voce', gen_random_uuid()::text, public.admin_inbox(), jsonb_build_object('itens', urgent));
      n := n + 1;
    end if;
  end if;

  if exists (select 1 from public.push_outbox o where o.sent_at is null and o.created_at > now() - interval '2 hours') then
    begin
      perform net.http_post(
        url := 'https://lustrei.com.br/api/push',
        body := jsonb_build_object('action', 'notify', 'kind', 'fila'),
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-lustrei-hook', (select value ->> 'token' from public.app_secrets where name = 'email_hook')),
        timeout_milliseconds := 30000);
    exception when others then
      raise warning '[automacao] fila: %', sqlerrm;
    end;
  end if;

  delete from public.push_outbox where created_at < now() - interval '60 days';
  delete from public.automation_log where created_at < now() - interval '120 days';
  return n;
end $function$;


-- 9h10 e 17h10 em São Paulo.
select cron.schedule('lustrei-emails-faxinas-abertas', '10 12,20 * * *', 'select public.job_mail_tick()');
