-- Empresas pagam por faxina, só ao escolher a diarista. A primeira é sem taxa.
-- O plano por mês continua pronto, mas desligado: liga em Ajustes (biz_plano).

alter table public.app_settings drop constraint app_settings_key_check;
alter table public.app_settings add constraint app_settings_key_check check (key = any (array['trial_days', 'referral_trial_days', 'referral_cash', 'plan_price', 'job_mail_auto',
  'fee_urgente', 'fee_imobiliaria', 'biz_temporada', 'biz_negocio', 'biz_trial_days', 'fee_empresa', 'biz_gratis', 'biz_plano']));
insert into public.app_settings (key, value) values ('fee_empresa', 20), ('biz_gratis', 1), ('biz_plano', 0) on conflict (key) do nothing;

alter table public.request_fees drop constraint request_fees_kind_check;
alter table public.request_fees add constraint request_fees_kind_check check (kind in ('urgente', 'imobiliaria', 'empresa'));

-- Coberta: com dias grátis ou plano pago, não há taxa por faxina.
create or replace function public.business_active(b public.business_accounts) returns boolean language sql stable set search_path to 'public' as $$
  select b.blocked_at is null and (coalesce(b.trial_ends_at > now(), false) or coalesce(b.paid_until >= public.today_br(), false));
$$;

create function public.business_rate(b public.business_accounts) returns integer language sql stable set search_path to 'public' as $$
  select case when public.business_active(b) then 0 when b.kind = 'imobiliaria' then public.setting_int('fee_imobiliaria', 40) else public.setting_int('fee_empresa', 20) end;
$$;

-- Faxinas que a empresa já teve sem taxa. A que não aconteceu não conta. Outra conta com o mesmo celular ou documento é a mesma empresa.
create function public.business_free_used(p_business uuid, p_open boolean) returns integer language sql stable security definer set search_path to 'public' as $$
  select count(*)::int
  from public.business_accounts b
  join public.business_accounts x on x.id = b.id or public.phone_key(x.phone) = public.phone_key(b.phone) or (b.doc <> '' and x.doc = b.doc)
  join public.booking_requests r on r.business_id = x.id
  where b.id = p_business
    and not exists (select 1 from public.request_fees f where f.request_id = r.id and f.status <> 'dispensada')
    and ((p_open and r.status = 'aberto' and public.request_is_open(r))
      or (r.status = 'aceito' and exists (select 1 from public.jobs j where j.request_id = r.id and j.status not in ('falta', 'cancelada') and j.client_report is distinct from 'nao_veio')));
$$;

-- Pediu várias de uma vez: a primeira que fechar é a sem taxa, seja qual for.
create function public.fee_waived(p_request uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.booking_requests r join public.request_fees f on f.request_id = r.id
    where r.id = p_request and r.business_id is not null and f.status = 'pendente'
      and public.business_free_used(r.business_id, false) < public.setting_int('biz_gratis', 1));
$$;

CREATE OR REPLACE FUNCTION public.business_data(p_business uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('empresa', b.name, 'tipo', b.kind, 'contato', public.first_name(b.contact_name), 'nome_contato', b.contact_name,
    'telefone', b.phone, 'email', coalesce(public.user_email(b.id), ''), 'pago_ate', b.paid_until, 'teste_ate', b.trial_ends_at,
    'mensal', case b.kind when 'temporada' then public.setting_int('biz_temporada', 49) when 'negocio' then public.setting_int('biz_negocio', 99) end,
    'por_faxina', case when b.kind = 'imobiliaria' then public.setting_int('fee_imobiliaria', 40) else public.setting_int('fee_empresa', 20) end,
    'gratis', public.setting_int('biz_gratis', 1), 'plano', public.setting_int('biz_plano', 0) = 1)
  from public.business_accounts b where b.id = p_business;
$function$;

CREATE OR REPLACE FUNCTION public.save_business(p_kind text, p_name text, p_doc text, p_contact text, p_phone text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b public.business_accounts;
  v_doc text := public.digits(p_doc);
  days integer := case when public.setting_int('biz_plano', 0) = 1 then public.setting_int('biz_trial_days', 0) else 0 end;
begin
  if auth.uid() is null then raise exception 'sem_conta'; end if;
  if p_kind not in ('temporada', 'negocio', 'imobiliaria') then raise exception 'empresa_tipo'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 80 then raise exception 'empresa_nome'; end if;
  if char_length(trim(coalesce(p_contact, ''))) not between 2 and 80 then raise exception 'nome_invalido'; end if;
  if char_length(v_doc) not in (0, 11, 14) then raise exception 'empresa_documento'; end if;
  if not public.valid_mobile(p_phone) then raise exception 'telefone_invalido'; end if;
  select * into b from public.business_accounts where id = auth.uid() for update;
  if b.id is not null then
    -- O tipo muda o preço: com plano pago em dia, só a equipe troca.
    if b.kind <> p_kind and (b.stripe_subscription_id is not null or b.paid_until >= public.today_br()) then raise exception 'empresa_tipo_pago'; end if;
    update public.business_accounts set kind = p_kind, name = trim(p_name), doc = v_doc, contact_name = trim(p_contact), phone = trim(p_phone) where id = b.id;
    return true;
  end if;
  -- Um e-mail de boas-vindas só: o da empresa.
  perform set_config('lustrei.quiet', '1', true);
  insert into public.client_accounts (id, name, phone, city) values (auth.uid(), trim(p_contact), trim(p_phone), 'São Paulo') on conflict (id) do nothing;
  perform set_config('lustrei.quiet', '', true);
  insert into public.business_accounts (id, kind, name, doc, contact_name, phone, trial_ends_at)
  values (auth.uid(), p_kind, trim(p_name), v_doc, trim(p_contact), trim(p_phone), case when p_kind <> 'imobiliaria' and days > 0 then now() + days * interval '1 day' end);
  perform public.enqueue_email('empresa_bem_vinda', auth.uid()::text, public.user_email(auth.uid()), public.business_data(auth.uid()));
  perform public.enqueue_email('admin_nova_empresa', auth.uid()::text, public.admin_inbox(), public.business_data(auth.uid()));
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.my_business()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'kind', b.kind, 'name', b.name, 'doc', b.doc, 'contact_name', b.contact_name, 'phone', b.phone,
    'active', public.business_active(b), 'rate', public.business_rate(b),
    'free_left', greatest(0, public.setting_int('biz_gratis', 1) - public.business_free_used(b.id, true)), 'blocked', b.blocked_at is not null, 'trial_ends_at', b.trial_ends_at, 'paid_until', b.paid_until,
    'cancel_at', b.cancel_at, 'payment_issue', coalesce(b.payment_issue, ''), 'subscribed', b.stripe_subscription_id is not null, 'quantity', b.quantity,
    'places', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'neighborhood', l.neighborhood, 'address', l.address, 'details', l.details,
        'notes', l.notes, 'access', coalesce(h.access, '')) order by l.created_at)
      from public.business_places l left join public.homes h on h.id = l.home_id where l.business_id = b.id and l.removed_at is null), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(x.item order by x.date desc, x.created_at desc) from (
      select r.date, r.created_at, jsonb_build_object('id', r.id, 'token', r.client_token, 'date', r.date, 'start_time', r.start_time, 'service', t.name,
        'neighborhood', r.neighborhood, 'place', coalesce(l.name, ''), 'plan_id', r.plan_id,
        'status', case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end,
        'answers', (select count(*) from public.bids q where q.request_id = r.id and q.status = 'ativo'),
        'value', r.value, 'pro_name', public.first_name(p.name), 'job_status', j.status,
        'reviewed', exists (select 1 from public.reviews v where v.request_id = r.id), 'created_at', r.created_at,
        'fee', case when f.status in ('paga', 'devolver', 'devolvida') then f.amount end, 'fee_status', f.status) as item
      from public.booking_requests r
      join public.service_types t on t.id = r.service_id
      left join public.business_places l on l.id = r.place_id
      left join public.profiles p on p.id = r.owner
      left join public.jobs j on j.request_id = r.id
      left join public.request_fees f on f.request_id = r.id
      where r.business_id = b.id order by r.date desc, r.created_at desc limit 100) x), '[]'::jsonb))
  from public.business_accounts b where b.id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.business_request(p_place uuid, p_date date, p_start text, p_service text, p_notes text, p_fee integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b public.business_accounts;
  l public.business_places;
  v jsonb;
  fee integer;
  rooms integer;
  halls integer;
begin
  select * into b from public.business_accounts where id = auth.uid() for update;
  if not found then raise exception 'sem_empresa'; end if;
  if b.blocked_at is not null then raise exception 'empresa_bloqueada'; end if;
  select * into l from public.business_places where id = p_place and business_id = b.id and removed_at is null;
  if not found then raise exception 'local_nao_encontrado'; end if;
  fee := case when public.business_free_used(b.id, true) < public.setting_int('biz_gratis', 1) then 0 else public.business_rate(b) end;
  if fee > 0 and p_fee is distinct from fee then raise exception 'taxa_mudou'; end if;
  halls := coalesce((l.details ->> 'bedrooms')::int, 0) + coalesce((l.details ->> 'living_rooms')::int, 0);
  rooms := greatest(1, halls + coalesce((l.details ->> 'bathrooms')::int, 1));
  perform set_config('lustrei.negocio', '1', true);
  v := public.create_open_request(b.contact_name, b.phone, 'São Paulo', l.neighborhood, l.address, p_date, p_start, p_service,
    case when halls <= 2 then 'Pequena' when halls <= 4 then 'Média' else 'Grande' end, rooms, 'Só uma vez',
    left('Local: ' || case b.kind when 'temporada' then 'imóvel de temporada' when 'imobiliaria' then 'imóvel de imobiliária' else 'escritório, consultório ou loja' end
      || case when l.notes <> '' then E'\nSobre o local: ' || regexp_replace(l.notes, '\s+', ' ', 'g') else '' end
      || case when trim(coalesce(p_notes, '')) <> '' then E'\nRecado: ' || regexp_replace(trim(p_notes), '\s+', ' ', 'g') else '' end, 500),
    l.details);
  perform set_config('lustrei.negocio', '', true);
  update public.booking_requests set business_id = b.id, place_id = l.id, client_user = b.id, home_id = l.home_id where id = (v ->> 'id')::uuid;
  if fee > 0 then insert into public.request_fees (request_id, kind, amount) values ((v ->> 'id')::uuid, case when b.kind = 'imobiliaria' then 'imobiliaria' else 'empresa' end, fee); end if;
  return v;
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
  if coalesce(current_setting('lustrei.taxa_ok', true), '') <> '1' and exists (select 1 from public.request_fees f where f.request_id = r.id and f.status = 'pendente')
    and not public.fee_waived(r.id) then
    raise exception 'taxa_pendente';
  end if;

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

CREATE OR REPLACE FUNCTION public.fee_start(p_id uuid, p_token uuid, p_bid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  f public.request_fees;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  select * into f from public.request_fees where request_id = r.id;
  if f.id is null or f.status <> 'pendente' or public.fee_waived(r.id) then return jsonb_build_object('free', true); end if;
  begin
    perform set_config('lustrei.taxa_ok', '1', true);
    perform public.accept_bid(p_id, p_token, p_bid);
    raise exception 'ensaio_ok';
  exception when others then
    if sqlerrm <> 'ensaio_ok' then raise exception '%', sqlerrm; end if;
  end;
  return jsonb_build_object('free', false, 'amount', f.amount, 'kind', f.kind, 'session', f.session_id, 'date', r.date,
    'email', coalesce(public.request_client_email(r.id), ''));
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
    'receiver', r.receiver_name, 'receiver_phone', r.receiver_phone,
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
    'fee', (select jsonb_build_object('kind', f.kind, 'amount', f.amount, 'status', f.status, 'started', f.session_id is not null) from public.request_fees f where f.request_id = r.id and f.status <> 'dispensada' and not public.fee_waived(r.id)),
    'waived_fee', (select f.amount from public.request_fees f where f.request_id = r.id and public.fee_waived(r.id)),
    'business', r.business_id is not null,
    'place', coalesce((select l.name from public.business_places l where l.id = r.place_id), ''),
    'contact_deadline', r.contact_deadline,
    -- Pedido guardado que ficou sem dia: ela escolhe outro na mesma tela.
    'pick_day', v_status = 'expirado' and r.left_at is not null,
    'left_pro', case when r.status = 'aberto' and r.left_at is not null
                     then (select public.first_name(lp.name) from public.profiles lp where lp.id = r.left_by) end
  );
end $function$;

-- Diarista fixa marca as datas sozinha, sem hora de pagar a taxa: para empresa, só com o plano.
CREATE OR REPLACE FUNCTION public.fixed_client(p_id uuid, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  j public.jobs;
  p public.profiles;
  f public.fixed_plans;
  live boolean;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into f from public.fixed_of(r.id);
  live := f.status in ('convite', 'ativa');
  if live is not true then
    select * into j from public.fixed_done_job(r.id);
    -- Já é fixa por outro pedido dela.
    if j.id is not null then
      select * into p from public.profiles where id = j.owner;
    end if;
  end if;
  return jsonb_build_object(
    'invite', case when p.id is not null and public.plan_active(p) and public.address_ok(r.address)
        and not exists (select 1 from public.business_accounts b where b.id = r.business_id and public.business_rate(b) > 0)
        and not exists (select 1 from public.fixed_plans x where x.owner = p.id and public.phone_key(x.phone) = public.phone_key(r.phone)
                        and (x.status in ('convite', 'ativa') or (x.status in ('recusada', 'vencida') and coalesce(x.answered_at, x.created_at) > now() - interval '7 days')))
      then jsonb_build_object('pro', public.first_name(p.name), 'value', j.value, 'start', j.start_time, 'date', j.date,
        'days', coalesce((select jsonb_agg(d::date order by d) from generate_series((public.today_br() + 1)::timestamp, (public.today_br() + 21)::timestamp, interval '1 day') d
                          where public.pro_free_on(p, d::date) and public.client_week_count(p.id, r.phone, null, d::date, null) < public.max_per_client_week()), '[]'::jsonb)) end,
    'plan', case when f.id is not null and (live or coalesce(f.ended_at, f.answered_at, f.created_at) > now() - interval '30 days') then (
      select jsonb_build_object('id', f.id, 'status', f.status, 'pro', public.first_name(x.name), 'slug', x.slug, 'every', f.every_days, 'date', f.first_date,
        'start', f.start_time, 'end', f.end_time, 'value', f.value, 'ended_by', f.ended_by, 'until', f.created_at + interval '72 hours',
        'dates', coalesce((
          select jsonb_agg(jsonb_build_object('date', coalesce(jj.date, q.date, d.date), 'key', d.date, 'request_id', d.request_id,
            'state', case when d.status <> 'marcada' then d.status when q.status = 'aberto' then 'procurando' when jj.id is null or jj.status in ('cancelada', 'falta') then 'cancelada'
                          when jj.owner <> f.owner then 'outra' else 'marcada' end,
            'pro', case when jj.owner <> f.owner then public.first_name((select o.name from public.profiles o where o.id = jj.owner)) end,
            'can_skip', f.status = 'ativa' and d.date >= public.today_br() + 2 and (jj.id is null or jj.owner = f.owner)) order by d.date)
          from public.fixed_dates d left join public.booking_requests q on q.id = d.request_id left join public.jobs jj on jj.request_id = d.request_id
          where d.plan_id = f.id and d.date >= public.today_br() and (f.status = 'ativa' or d.status = 'marcada')), '[]'::jsonb))
      from public.profiles x where x.id = f.owner) end);
end $function$;

CREATE OR REPLACE FUNCTION public.fixed_invite(p_id uuid, p_token uuid, p_every integer, p_date date, p_start text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  j public.jobs;
  p public.profiles;
  hours integer;
  v uuid;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  select * into j from public.fixed_done_job(r.id);
  if j.id is null then raise exception 'cedo_para_fixa'; end if;
  if exists (select 1 from public.business_accounts b where b.id = r.business_id and public.business_rate(b) > 0) then raise exception 'empresa_sem_fixa'; end if;
  if p_every not in (7, 14) then raise exception 'invalido'; end if;
  if coalesce(p_start, '') !~ '^(0[6-9]|1[0-5]):[0-5]\d$' and coalesce(p_start, '') <> '16:00' then raise exception 'hora_invalida'; end if;
  if p_date is null or p_date <= public.today_br() or p_date > public.today_br() + 28 then raise exception 'dia_indisponivel'; end if;
  if not public.address_ok(r.address) then raise exception 'endereco_incompleto'; end if;
  select * into p from public.profiles where id = j.owner;
  if not public.plan_active(p) or not public.pro_does(p, r.service_id) then raise exception 'diarista_indisponivel'; end if;
  if not public.pro_free_on(p, p_date) then raise exception 'diarista_ocupada'; end if;
  if exists (select 1 from public.fixed_plans f where f.owner = p.id and public.phone_key(f.phone) = public.phone_key(r.phone) and f.status in ('convite', 'ativa')) then
    raise exception 'ja_fixa';
  end if;
  if exists (select 1 from public.fixed_plans f where f.owner = p.id and public.phone_key(f.phone) = public.phone_key(r.phone)
             and f.status in ('recusada', 'vencida') and coalesce(f.answered_at, f.created_at) > now() - interval '7 days') then
    raise exception 'fixa_recusada';
  end if;
  if (select count(*) from public.fixed_plans f where public.phone_key(f.phone) = public.phone_key(r.phone) and f.created_at > now() - interval '1 day') >= 5 then
    raise exception 'limite';
  end if;
  hours := greatest(1, split_part(j.end_time, ':', 1)::int - split_part(j.start_time, ':', 1)::int);
  insert into public.fixed_plans (owner, origin_request, client_token, client_user, home_id, name, phone, city, neighborhood, address, service_id, size, rooms, notes, details,
                                  every_days, first_date, start_time, end_time, value)
  values (p.id, r.id, r.client_token, r.client_user, r.home_id, r.name, r.phone, r.city, r.neighborhood, r.address, r.service_id, coalesce(r.size, ''), coalesce(r.rooms, 1), coalesce(r.notes, ''), coalesce(r.details, '{}'),
          p_every, p_date, p_start, lpad(least(split_part(p_start, ':', 1)::int + hours, 23)::text, 2, '0') || ':' || split_part(p_start, ':', 2), j.value)
  returning id into v;
  perform public.enqueue_email('fixa_convite', v || ':1', public.user_email(p.id), public.fixed_data(v) - 'token');
  perform public.push_queue('fixa', p.id, r.id, public.first_name(r.name) || ' quer você ' || public.every_text(p_every),
    'Faxina garantida na sua agenda, por R$ ' || replace(trim(to_char(j.value, 'FM999990.00')), '.00', '') || '. Toque para responder.', '/diarista', 'fixa-' || v);
  perform public.push_kick();
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.fees_tick()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n integer;
  b public.business_accounts;
begin
  update public.request_fees f set status = 'devolver',
    refund_reason = case when r.status = 'cancelado' then 'O pedido foi cancelado.' when r.status = 'aberto' then 'Nenhuma diarista ficou com a faxina.' else 'A faxina não aconteceu.' end
  from public.booking_requests r
  where r.id = f.request_id and f.status = 'paga'
    and (r.status = 'cancelado'
      or (r.status = 'aberto' and not public.request_is_open(r) and r.expires_at < now() - interval '3 hours')
      or (r.status = 'aceito' and r.date < public.today_br() and not exists (
        select 1 from public.jobs j where j.request_id = r.id and (j.status not in ('falta', 'cancelada') and j.client_report is distinct from 'nao_veio' or j.date >= public.today_br()))));
  for b in select * from public.business_accounts x
    where public.setting_int('biz_plano', 0) = 1 and x.kind <> 'imobiliaria' and x.stripe_subscription_id is null and x.blocked_at is null and x.paid_until between public.today_br() and public.today_br() + 3
      and (now() at time zone 'America/Sao_Paulo')::time between time '09:00' and time '20:00' loop
    if public.automation_first('empresa_vence', b.id || ':' || b.paid_until) then
      perform public.enqueue_email('empresa_vence', b.id || ':' || b.paid_until, public.user_email(b.id), public.business_data(b.id));
    end if;
  end loop;
  select count(*) into n from public.request_fees where status = 'devolver' and attempts < 6;
  if n > 0 then
    perform net.http_post(url := 'https://lustrei.com.br/api/garantia', body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-lustrei-hook', (select value ->> 'token' from public.app_secrets where name = 'email_hook')),
      timeout_milliseconds := 30000);
  end if;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_business()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object(
    'month_plans', coalesce((select sum(amount) from public.business_payments where created_at >= m), 0) / 100.0,
    'month_urgent', coalesce((select sum(amount) from public.request_fees where kind = 'urgente' and status = 'paga' and paid_at >= m), 0),
    'month_business', coalesce((select sum(amount) from public.request_fees where kind = 'empresa' and status = 'paga' and paid_at >= m), 0),
    'month_agency', coalesce((select sum(amount) from public.request_fees where kind = 'imobiliaria' and status = 'paga' and paid_at >= m), 0),
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'kind', b.kind, 'name', b.name, 'contact', b.contact_name, 'phone', b.phone,
        'email', coalesce(public.user_email(b.id), ''), 'active', public.business_active(b), 'blocked', b.blocked_at is not null, 'trial_ends_at', b.trial_ends_at,
        'paid_until', b.paid_until, 'free_used', public.business_free_used(b.id, false), 'cancel_at', b.cancel_at, 'subscribed', b.stripe_subscription_id is not null, 'issue', coalesce(b.payment_issue, ''),
        'places', (select count(*) from public.business_places l where l.business_id = b.id and l.removed_at is null),
        'requests', (select count(*) from public.booking_requests r where r.business_id = b.id),
        'total', coalesce((select sum(y.amount) from public.business_payments y where y.business_id = b.id), 0) / 100.0
          + coalesce((select sum(f.amount) from public.request_fees f join public.booking_requests r on r.id = f.request_id where r.business_id = b.id and f.status = 'paga'), 0),
        'created_at', b.created_at) order by b.created_at desc) from public.business_accounts b), '[]'::jsonb),
    'fees', coalesce((select jsonb_agg(x.item order by x.created_at desc) from (
      select f.created_at, jsonb_build_object('id', f.id, 'kind', f.kind, 'amount', f.amount, 'status', f.status, 'reason', coalesce(f.refund_reason, ''), 'failed', f.attempts >= 3,
        'paid_at', f.paid_at, 'created_at', f.created_at, 'client', coalesce(r.name, ''), 'date', r.date, 'open', r.id is not null and public.request_is_open(r)) as item
      from public.request_fees f left join public.booking_requests r on r.id = f.request_id
      where f.status <> 'dispensada' and (f.status <> 'pendente' or public.request_is_open(r)) order by f.created_at desc limit 60) x), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION public.admin_set_setting(p_key text, p_value integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_key = 'trial_days' and (p_value < 1 or p_value > 90) then raise exception 'dias_teste_invalidos'; end if;
  if p_key = 'referral_trial_days' and (p_value < 1 or p_value > 120) then raise exception 'dias_convite_invalidos'; end if;
  -- Sempre abaixo da mensalidade: conta falsa paga para ganhar o prêmio dá prejuízo.
  if p_key = 'referral_cash' and (p_value < 0 or p_value >= public.setting_int('plan_price', 59)) then raise exception 'premio_invalido'; end if;
  if p_key in ('fee_urgente', 'fee_imobiliaria', 'fee_empresa') and (p_value < 0 or p_value > 200) then raise exception 'taxa_invalida'; end if;
  if p_key in ('biz_temporada', 'biz_negocio') and (p_value < 10 or p_value > 1000) then raise exception 'plano_invalido'; end if;
  if p_key = 'biz_trial_days' and (p_value < 0 or p_value > 90) then raise exception 'dias_empresa_invalidos'; end if;
  if p_key = 'biz_gratis' and (p_value < 0 or p_value > 10) then raise exception 'gratis_invalido'; end if;
  if p_key = 'biz_plano' and p_value not in (0, 1) then raise exception 'invalido'; end if;
  if p_key not in ('trial_days', 'referral_trial_days', 'referral_cash', 'fee_urgente', 'fee_imobiliaria', 'biz_temporada', 'biz_negocio', 'biz_trial_days', 'fee_empresa', 'biz_gratis', 'biz_plano') then raise exception 'sem_acesso'; end if;
  -- Taxa desligada: quem ainda não pagou fica livre para escolher.
  if p_key in ('fee_urgente', 'fee_imobiliaria', 'fee_empresa') and p_value = 0 then
    update public.request_fees set status = 'dispensada' where status = 'pendente' and kind = replace(p_key, 'fee_', '');
  end if;
  update public.app_settings set value = p_value, updated_at = now() where key = p_key;
  return found;
end $function$;

revoke all on function public.business_active(public.business_accounts), public.business_rate(public.business_accounts), public.business_free_used(uuid, boolean), public.fee_waived(uuid) from public, anon, authenticated;
grant execute on function public.business_active(public.business_accounts), public.business_rate(public.business_accounts), public.business_free_used(uuid, boolean), public.fee_waived(uuid) to service_role;
