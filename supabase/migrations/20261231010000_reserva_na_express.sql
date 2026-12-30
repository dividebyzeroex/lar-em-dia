-- Reserva na Faxina express: a cliente paga um preço fechado no Pix, e só depois chamamos as diaristas.
-- A primeira que aceita fica. Sem ninguém em 2 horas, devolvemos tudo em até 3 dias úteis: no Pix, o Stripe só devolve com saldo já
-- liberado, e o Pix leva 2 dias úteis. O sistema tenta de hora em hora, e a equipe pode fazer o Pix por fora e marcar.
-- Junto: aviso quando uma diarista aceita e a cliente não volta, e "pedir de novo" quando as propostas venceram.

create table if not exists public.express_reservations (
  id uuid primary key default gen_random_uuid(),
  token uuid not null default gen_random_uuid(),
  service_id text not null references public.service_types (id),
  neighborhood text not null,
  date date not null,
  arrive text not null check (arrive ~ '^\d{2}:\d{2}$'),
  bedrooms integer not null,
  bathrooms integer not null,
  price numeric not null check (price > 0),
  pro_amount numeric not null check (pro_amount >= 0),
  fee_pct integer not null,
  contact jsonb,
  status text not null default 'pendente' check (status in ('pendente', 'paga', 'confirmada', 'devolver', 'devolvida')),
  -- Por que devolvemos: 'prazo' (ninguém pôde ir), 'cliente' (ela desistiu), 'equipe' ou 'erro'.
  reason text,
  session_id text,
  payment_intent text,
  paid_at timestamptz,
  deadline timestamptz,
  alerted_at timestamptz,
  warned_at timestamptz,
  search_id uuid references public.express_searches (id) on delete set null,
  request_id uuid references public.booking_requests (id) on delete set null,
  attempts integer not null default 0,
  last_try_at timestamptz,
  last_error text,
  -- A equipe vai devolver por fora: o sistema para de tentar, para não devolver duas vezes.
  by_hand boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists express_reservations_status on public.express_reservations (status);
alter table public.express_reservations enable row level security;
revoke all on public.express_reservations from public, anon, authenticated;

alter table public.express_searches
  add column if not exists reservation_id uuid references public.express_reservations (id) on delete set null,
  add column if not exists accept_alerted_at timestamptz,
  add column if not exists renewals integer not null default 0,
  add column if not exists renewed_at timestamptz;

do $do$
declare keys text[];
begin
  select array_agg(distinct k order by k) into keys from (select key k from public.app_settings union select unnest('{biz_gratis,biz_negocio,biz_plano,biz_temporada,biz_trial_days,card_extra_pct,demand_pro_share_pct,demand_today_pct,demand_tomorrow_pct,demand_weekend_pct,express,express_reserva,express_reserva_max,express_reserva_preco,fee_base_pct,fee_empresa,fee_imobiliaria,fee_max_pct,fee_min_pct,fee_own_pct,fee_premium_pct,fee_urgente,job_mail_auto,pay_in_app,pay_late_pct,plan_price,promo_bonus,promo_cliente_valor,promo_clientes,promo_diaristas,promo_repasse,promo_repasse_clientes,promo_teto,referral_cash,referral_trial_days,trial_days}'::text[])) x;
  alter table public.app_settings drop constraint if exists app_settings_key_check;
  execute format('alter table public.app_settings add constraint app_settings_key_check check (key = any (%L::text[]))', keys);
end $do$;
insert into public.app_settings (key, value) values ('express_reserva', 1), ('express_reserva_preco', 250), ('express_reserva_max', 3)
on conflict (key) do nothing;

-- ---------- O que dá para reservar ----------

-- Dia em que o banco funciona. 31/12 entra como parado por segurança. Feriados que mudam de data: até 2028.
create or replace function public.bank_day(p_day date) returns boolean
language sql immutable set search_path = public as $$
  select extract(isodow from p_day) < 6
    and to_char(p_day, 'MM-DD') not in ('01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25', '12-31')
    and p_day not in (date '2027-02-08', date '2027-02-09', date '2027-03-26', date '2027-05-27', date '2028-02-28', date '2028-02-29', date '2028-04-14', date '2028-06-15');
$$;

-- A partir de 3 dias, e só depois do dia em que o Pix cai no banco (2 dias úteis): assim o repasse sai no dia da faxina sem adiantar dinheiro.
create or replace function public.reserve_from(p_today date default public.today_br()) returns date
language sql stable set search_path = public as $$
  select greatest(p_today + 3, (select max(d) from (select g::date as d from generate_series(p_today + 1, p_today + 20, interval '1 day') g where public.bank_day(g::date) order by g limit 2) x) + 1);
$$;

create or replace function public.reserve_open() returns boolean
language sql stable security definer set search_path = public as $$
  select public.setting_int('express', 0) = 1 and public.setting_int('pay_in_app', 0) = 1 and public.setting_int('express_reserva', 0) = 1
    and (now() at time zone 'America/Sao_Paulo')::time between time '08:00' and time '18:00'
    and (select count(*) from public.express_reservations where status = 'paga' or (status = 'pendente' and session_id is not null and created_at > now() - interval '10 minutes'))
      < public.setting_int('express_reserva_max', 3);
$$;

create or replace function public.reserve_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('open', public.reserve_open(), 'price', public.setting_int('express_reserva_preco', 250),
    'from', public.reserve_from(), 'to', public.today_br() + 14, 'bedrooms', 2, 'bathrooms', 1,
    'times', to_jsonb(public.express_times('padrao', public.reserve_from())));
$$;

-- ---------- Pagamento (só o servidor chama) ----------

create or replace function public.reserve_start(p_neighborhood text, p_date date, p_arrive text, p_bedrooms integer, p_bathrooms integer,
  p_name text, p_phone text, p_email text, p_address text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  hood text := public.canon_neighborhood('São Paulo', p_neighborhood);
  mail text := lower(trim(coalesce(p_email, '')));
  v_price numeric := public.setting_int('express_reserva_preco', 250);
  fee integer := least(public.setting_int('fee_max_pct', 25), greatest(public.setting_int('fee_min_pct', 10), 10, public.setting_int('fee_base_pct', 15)));
  v public.express_reservations;
begin
  perform pg_advisory_xact_lock(hashtext('express_reserva'));
  if not public.reserve_open() then raise exception 'reserva_fechada'; end if;
  if v_price < (select min_price from public.service_types where id = 'padrao') then raise exception 'reserva_fechada'; end if;
  if p_date is null or p_date < public.reserve_from() or p_date > public.today_br() + 14 then raise exception 'reserva_dia'; end if;
  if not (coalesce(p_arrive, '') = any (public.express_times('padrao', p_date))) then raise exception 'express_hora'; end if;
  if p_bedrooms is null or p_bathrooms is null or p_bedrooms not between 0 and 2 or p_bathrooms <> 1 then raise exception 'reserva_tamanho'; end if;
  if not exists (select 1 from public.neighborhoods n where n.city_key = 'sao paulo' and n.status = 'ok' and n.name = hood) then raise exception 'express_bairro'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then raise exception 'nome_invalido'; end if;
  if not public.valid_mobile(p_phone) then raise exception 'telefone_invalido'; end if;
  if char_length(mail) > 120 or mail !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' or mail like '%@lustrei.local' then raise exception 'email_invalido'; end if;
  if not public.address_ok(p_address) then raise exception 'endereco_incompleto'; end if;
  if (select count(*) from public.express_reservations x where x.created_at > now() - interval '24 hours' and public.digits(x.contact ->> 'phone') = public.digits(p_phone)) >= 5
    or (select count(*) from public.express_reservations x where x.created_at > now() - interval '1 hour') >= 30 then raise exception 'express_muitas'; end if;
  -- Sem gente bastante livre no dia, melhor não cobrar.
  if (select count(*) from public.express_pros('padrao', hood, p_date) p where public.pay_pro_ready(p.id)) < 3 then raise exception 'reserva_sem_diarista'; end if;
  insert into public.express_reservations (service_id, neighborhood, date, arrive, bedrooms, bathrooms, price, pro_amount, fee_pct, contact)
  values ('padrao', hood, p_date, p_arrive, p_bedrooms, p_bathrooms, v_price, round(v_price * (1 - fee / 100.0), 2), fee,
    jsonb_build_object('name', left(trim(p_name), 80), 'phone', left(trim(p_phone), 20), 'email', mail, 'address', left(trim(p_address), 200)))
  returning * into v;
  return jsonb_build_object('id', v.id, 'token', v.token, 'price', v.price, 'email', mail);
end $$;

-- Voltou sem pagar: abre outro Pix para a mesma reserva, se ainda couber.
create or replace function public.reserve_again(p_id uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.express_reservations;
begin
  select * into v from public.express_reservations where id = p_id and token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if v.status <> 'pendente' then raise exception 'pedido_encerrado'; end if;
  if v.date < public.reserve_from() then raise exception 'reserva_dia'; end if;
  if (now() at time zone 'America/Sao_Paulo')::time not between time '08:00' and time '18:00' or public.setting_int('express_reserva', 0) <> 1 then raise exception 'reserva_fechada'; end if;
  return jsonb_build_object('id', v.id, 'token', v.token, 'price', v.price, 'email', v.contact ->> 'email', 'session', v.session_id);
end $$;

create or replace function public.reserve_session(p_id uuid, p_session text) returns void
language sql security definer set search_path = public as $$
  update public.express_reservations set session_id = p_session where id = p_id and status = 'pendente';
$$;

-- O Pix caiu: abre a busca com preço fixo e chama as diaristas.
create or replace function public.reserve_paid(p_id uuid, p_session text, p_intent text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v public.express_reservations;
  s public.express_searches;
  p record;
  mail text;
  reached uuid[] := '{}';
  gets text;
begin
  select * into v from public.express_reservations where id = p_id for update;
  if v.payment_intent = p_intent then return jsonb_build_object('result', 'repetida'); end if;
  if v.id is null or v.status <> 'pendente' or v.session_id is distinct from p_session then return jsonb_build_object('result', 'duplicada'); end if;
  update public.express_reservations set payment_intent = p_intent, status = 'paga', paid_at = now(), deadline = now() + interval '2 hours' where id = v.id returning * into v;
  begin
    if v.date <= public.today_br() then raise exception 'reserva_dia'; end if;
    insert into public.express_searches (service_id, neighborhood, date, bedrooms, bathrooms, expires_at, reservation_id)
    values (v.service_id, v.neighborhood, v.date, v.bedrooms, v.bathrooms, v.deadline, v.id) returning * into s;
    gets := 'R$ ' || replace(trim(to_char(v.pro_amount, 'FM999990.00')), '.', ',');
    for p in select x.id, public.first_name(x.name) as first from public.express_pros(v.service_id, v.neighborhood, v.date) x where public.pay_pro_ready(x.id) order by md5(x.id::text || s.id::text) limit 60 loop
      reached := reached || p.id;
      if exists (select 1 from public.push_subscriptions b where b.profile_id = p.id) then
        perform public.push_queue('express', p.id, null, 'Faxina já paga: você recebe ' || gets,
          public.express_when(v.date) || ' às ' || v.arrive || ', em ' || v.neighborhood || '. A primeira que aceitar fica.', '/diarista/express/' || s.id, 'express-' || s.id);
      end if;
      mail := public.user_email(p.id);
      if mail is not null then
        perform public.enqueue_email('express_paga', s.id::text, mail, jsonb_build_object('primeiro', p.first, 'bairro', v.neighborhood, 'busca', s.id,
          'quando', public.express_when(v.date), 'chegada', v.arrive, 'recebe', v.pro_amount, 'valor', v.price, 'quartos', v.bedrooms, 'banheiros', v.bathrooms));
      end if;
    end loop;
    update public.express_searches set called = reached where id = s.id;
    update public.express_reservations set search_id = s.id where id = v.id;
  exception when others then
    raise warning 'reserve_paid %: %', p_id, sqlerrm;
    update public.express_reservations set status = 'devolver', reason = 'erro' where id = v.id;
    return jsonb_build_object('result', 'devolver');
  end;
  perform public.enqueue_email('reserva_paga', v.id::text, v.contact ->> 'email', jsonb_build_object('primeiro', public.first_name(v.contact ->> 'name'), 'valor', v.price,
    'quando', public.express_when(v.date), 'chegada', v.arrive, 'bairro', v.neighborhood, 'ate', to_char(v.deadline at time zone 'America/Sao_Paulo', 'HH24:MI'), 'reserva', v.id, 'token', v.token));
  perform public.admin_push('reserva', 'admin_reserva', 'Reserva paga em ' || v.neighborhood,
    'Para ' || public.express_when(v.date) || ' às ' || v.arrive || '. ' || cardinality(reached) || ' diaristas chamadas. Confirme uma até ' || to_char(v.deadline at time zone 'America/Sao_Paulo', 'HH24:MI') || '.',
    '/admin#operar/express', 'reserva-' || v.id);
  perform public.push_kick();
  return jsonb_build_object('result', 'aceita');
end $$;

-- ---------- Uma diarista fica com a faxina ----------

-- Trava sempre na mesma ordem (busca, depois reserva): duas aceitando juntas, só a primeira leva.
create or replace function public.reserve_match(p_search uuid, p_pro uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  v public.express_reservations;
  o public.express_offers;
  done jsonb;
begin
  select * into s from public.express_searches where id = p_search for update;
  select * into v from public.express_reservations where id = s.reservation_id for update;
  if v.id is null or v.status <> 'paga' or s.status <> 'buscando' or v.deadline <= now() then raise exception 'pedido_fechado'; end if;
  if not public.pay_pro_ready(p_pro) then raise exception 'sem_pix'; end if;
  insert into public.express_offers as x (search_id, owner, price, arrive, bedrooms, bathrooms)
  values (s.id, p_pro, v.price, v.arrive, v.bedrooms, v.bathrooms)
  on conflict (search_id, owner) do update set price = excluded.price, arrive = excluded.arrive, bedrooms = excluded.bedrooms, bathrooms = excluded.bathrooms, status = 'ativa', updated_at = now()
  returning * into o;
  perform set_config('lustrei.pago', '1', true);
  perform set_config('lustrei.preco', v.price::text, true);
  perform set_config('lustrei.dela', v.pro_amount::text, true);
  done := public.express_close(s.id, s.token, o.id, v.contact ->> 'name', v.contact ->> 'phone', v.contact ->> 'email', v.contact ->> 'address');
  insert into public.faxina_payments (request_id, bid_id, pro, price, lance, pro_amount, fee_pct, demand_pct, method, status, session_id, payment_intent, paid_at)
  select r.id, r.accepted_bid, p_pro, v.price, v.price, v.pro_amount, v.fee_pct, 0, 'pix', 'paga', v.session_id, v.payment_intent, v.paid_at
  from public.booking_requests r where r.id = (done ->> 'id')::uuid;
  perform set_config('lustrei.pago', '', true);
  perform set_config('lustrei.preco', '', true);
  perform set_config('lustrei.dela', '', true);
  update public.express_reservations set status = 'confirmada', request_id = (done ->> 'id')::uuid, contact = null where id = v.id;
  perform public.admin_push('reserva', 'admin_reserva', 'Reserva confirmada em ' || v.neighborhood,
    (select public.first_name(name) from public.profiles where id = p_pro) || ' vai fazer a faxina de ' || public.express_when(v.date) || '.', '/admin#operar/express', 'reserva-' || v.id);
end $$;

create or replace function public.express_card(s express_searches, p profiles)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object('id', s.id, 'service', t.name, 'neighborhood', s.neighborhood, 'date', s.date, 'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms,
    'min_price', t.min_price, 'usual', public.listed_price(p, t.id), 'slots', to_jsonb(public.express_times(t.id, s.date)),
    'open', public.express_open(s), 'plan', public.plan_active(p),
    -- Reserva já paga pela cliente: ela só diz se vai.
    'fixed', (select jsonb_build_object('price', v.price, 'gets', v.pro_amount, 'arrive', v.arrive, 'pix', public.pay_pro_ready(p.id)) from public.express_reservations v where v.id = s.reservation_id),
    'mine', (select jsonb_build_object('price', o.price, 'arrive', o.arrive,
        'status', case when o.status in ('ativa', 'rever') and not (public.express_fresh(o) and public.express_open(s)) then 'venceu' else o.status end)
      from public.express_offers o where o.search_id = s.id and o.owner = p.id))
  from public.service_types t where t.id = s.service_id;
$function$;

create or replace function public.express_accept(p_id uuid, p_price numeric, p_arrive text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.express_searches;
  p public.profiles;
  t public.service_types;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then raise exception 'sem_perfil'; end if;
  select * into s from public.express_searches where id = p_id for update;
  if not found or not (p.id = any (s.called)) then raise exception 'pedido_fechado'; end if;
  if not public.express_open(s) then raise exception 'pedido_fechado'; end if;
  if not public.plan_active(p) then raise exception 'plano_pausado'; end if;
  if not public.pro_free_on(p, s.date) then raise exception 'dia_ocupado'; end if;
  -- Reserva já paga: preço e hora são fixos, e a primeira que aceita fica com a faxina.
  if s.reservation_id is not null then
    perform public.reserve_match(s.id, p.id);
    return public.express_card((select e from public.express_searches e where e.id = s.id), p);
  end if;
  select * into t from public.service_types where id = s.service_id;
  if p_price is null or p_price < t.min_price then raise exception 'abaixo_do_piso'; end if;
  if not (p_arrive = any (public.express_times(t.id, s.date)))
    -- Só confirmando o valor: a hora que ela já tinha dito continua valendo.
    and not exists (select 1 from public.express_offers o where o.search_id = s.id and o.owner = p.id and o.arrive = p_arrive and public.express_fresh(o))
  then raise exception 'express_hora'; end if;
  insert into public.express_offers as o (search_id, owner, price, arrive, bedrooms, bathrooms)
  values (s.id, p.id, round(p_price, 2), p_arrive, s.bedrooms, s.bathrooms)
  on conflict (search_id, owner) do update
    set price = excluded.price, arrive = excluded.arrive, bedrooms = excluded.bedrooms, bathrooms = excluded.bathrooms, status = 'ativa', updated_at = now(),
      told_at = null, confirmed = o.status = 'rever'
    where o.status in ('ativa', 'rever', 'recusada');
  -- A busca dura pelo menos o tempo deste aceite (sem entrar no dia da faxina marcada para outro dia).
  update public.express_searches set expires_at = case when date = public.today_br() then greatest(expires_at, now() + interval '20 minutes')
      else greatest(expires_at, least(now() + interval '6 hours', (date + time '00:00') at time zone 'America/Sao_Paulo')) end where id = s.id;
  -- Quem saiu da tela é avisada agora; quem acabou de sair, na próxima volta do relógio.
  if public.express_tell(s.id) > 0 then perform public.push_kick(); end if;
  return public.express_card((select e from public.express_searches e where e.id = s.id), p);
end $function$;

-- ---------- Devolução ----------

-- Encerra a procura e marca para devolver. Devolve false se já não estava esperando diarista.
create or replace function public.reserve_stop(p_id uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v public.express_reservations;
begin
  select * into v from public.express_reservations where id = p_id;
  if v.search_id is not null then perform 1 from public.express_searches where id = v.search_id for update; end if;
  select * into v from public.express_reservations where id = p_id for update;
  if v.id is null or v.status <> 'paga' then return false; end if;
  update public.express_searches set status = 'cancelada' where id = v.search_id and status = 'buscando';
  update public.express_reservations set status = 'devolver', reason = p_reason where id = v.id;
  perform public.enqueue_email('reserva_fim', v.id::text, v.contact ->> 'email', jsonb_build_object('primeiro', public.first_name(v.contact ->> 'name'), 'valor', v.price,
    'quando', public.express_when(v.date), 'bairro', v.neighborhood, 'motivo', p_reason));
  return true;
end $$;

create or replace function public.reserve_cancel(p_id uuid, p_token uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.express_reservations where id = p_id and token = p_token) then raise exception 'nao_encontrado'; end if;
  if not public.reserve_stop(p_id, 'cliente') then return false; end if;
  perform public.pay_kick();
  return true;
end $$;

create or replace function public.reserve_retry(v public.express_reservations) returns boolean
language sql stable set search_path = public as $$
  select v.status = 'devolver' and not v.by_hand and v.payment_intent is not null and v.attempts < 200 and (v.last_try_at is null or v.last_try_at < now() - interval '55 minutes');
$$;

create or replace function public.reserve_due() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'payment_intent', payment_intent)), '[]'::jsonb)
  from public.express_reservations v where public.reserve_retry(v);
$$;

create or replace function public.reserve_refunded(p_id uuid, p_error text) returns void
language plpgsql security definer set search_path = public as $$
declare v public.express_reservations;
begin
  if coalesce(p_error, '') <> '' then
    update public.express_reservations set attempts = attempts + 1, last_try_at = now(), last_error = left(p_error, 300) where id = p_id and status = 'devolver' returning * into v;
    if v.attempts = 1 then
      perform public.admin_push('reserva', 'admin_reserva', 'Devolver R$ ' || replace(trim(to_char(v.price, 'FM999990.00')), '.', ',') || ' da reserva', 'O Stripe ainda não tem saldo para devolver a reserva de ' || v.neighborhood || '. Toque para fazer o Pix à cliente.', '/admin#operar/express', 'reserva-' || v.id);
      perform public.push_kick();
    end if;
    return;
  end if;
  update public.express_reservations set status = 'devolvida', last_error = null where id = p_id and status = 'devolver' returning * into v;
  if not found then return; end if;
  perform public.enqueue_email('reserva_devolvida', v.id::text, v.contact ->> 'email', jsonb_build_object('primeiro', public.first_name(v.contact ->> 'name'), 'valor', v.price,
    'quando', public.express_when(v.date), 'dia', v.date, 'bairro', v.neighborhood, 'motivo', v.reason, 'por_fora', v.by_hand));
end $$;

create or replace function public.reserve_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v public.express_reservations;
  n integer := 0;
  late integer := 0;
begin
  -- 1. 15 minutos sem ninguém: a equipe chama por fora.
  for v in update public.express_reservations set alerted_at = p_now where status = 'paga' and alerted_at is null and paid_at <= p_now - interval '15 minutes' and deadline > p_now returning * loop
    n := n + public.admin_push('reserva', 'admin_reserva', 'Ninguém aceitou a reserva de ' || v.neighborhood,
      'Já faz 15 minutos. Toque para ver quem chamar no WhatsApp. O prazo é ' || to_char(v.deadline at time zone 'America/Sao_Paulo', 'HH24:MI') || '.', '/admin#operar/express', 'reserva-' || v.id);
  end loop;
  -- 2. Últimos 30 minutos.
  for v in update public.express_reservations set warned_at = p_now where status = 'paga' and warned_at is null and deadline <= p_now + interval '30 minutes' and deadline > p_now returning * loop
    n := n + public.admin_push('reserva', 'admin_reserva', 'Faltam 30 minutos para a reserva de ' || v.neighborhood,
      'Sem diarista até ' || to_char(v.deadline at time zone 'America/Sao_Paulo', 'HH24:MI') || ', a reserva acaba e o dinheiro volta para a cliente.', '/admin#operar/express', 'reserva-' || v.id);
  end loop;
  -- 3. Acabou o prazo: devolve tudo.
  for v in select * from public.express_reservations where status = 'paga' and deadline <= p_now loop
    if public.reserve_stop(v.id, 'prazo') then
      late := late + 1;
      n := n + public.admin_push('reserva', 'admin_reserva', 'Reserva de ' || v.neighborhood || ' sem diarista', 'O prazo acabou. Já avisamos a cliente que o dinheiro volta.', '/admin#operar/express', 'reserva-' || v.id);
    end if;
  end loop;
  delete from public.express_reservations where status = 'pendente' and created_at < p_now - interval '2 days';
  update public.express_reservations set contact = null where contact is not null and status = 'devolvida' and created_at < p_now - interval '30 days';
  if n > 0 then perform public.push_kick(); end if;
  if late > 0 then perform public.pay_kick(); end if;
  return n;
end $$;
select cron.schedule('lustrei-reserva', '* * * * *', 'select public.reserve_tick()');

create or replace function public.pay_tick()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer;
begin
  update public.faxina_payments f set status = 'liberar', pro_due = f.pro_amount
  from public.booking_requests r join public.jobs j on j.request_id = r.id
  where r.id = f.request_id and f.status = 'paga'
    and j.status not in ('falta', 'cancelada') and j.client_report is distinct from 'nao_veio'
    and (j.client_report = 'feita' or (j.date + j.end_time::time) at time zone 'America/Sao_Paulo' < now() - interval '24 hours');
  get diagnostics n = row_count;
  if n > 0 then
    perform public.enqueue_email('admin_pagar_diarista', to_char(now(), 'YYYY-MM-DD HH24:MI'), 'contato@lustrei.com.br', jsonb_build_object('quantas', n));
  end if;
  update public.faxina_payments f set status = 'devolver', penalty = 0, reason = 'A faxina não aconteceu.'
  from public.booking_requests r left join public.jobs j on j.request_id = r.id
  where r.id = f.request_id and f.status = 'paga'
    and (j.id is null or j.status in ('falta', 'cancelada') or j.client_report = 'nao_veio' or r.status in ('aberto', 'cancelado'));
  delete from public.express_payments where status = 'pendente' and created_at < now() - interval '2 days';
  select (select count(*) from public.faxina_payments where status = 'devolver' and attempts < 6)
    + (select count(*) from public.express_payments where status = 'devolver' and attempts < 6)
    + (select count(*) from public.express_reservations v where public.reserve_retry(v)) into n;
  return n;
end $function$;

-- ---------- O que a cliente vê ----------

create or replace function public.reserve_status(p_id uuid, p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('status', v.status, 'reason', v.reason, 'price', v.price, 'date', v.date, 'arrive', v.arrive, 'neighborhood', v.neighborhood,
    'bedrooms', v.bedrooms, 'bathrooms', v.bathrooms, 'deadline', v.deadline, 'called', coalesce(cardinality(s.called), 0),
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(p.name), 'slug', p.slug, 'photo', public.pro_photo(p.id)))
      from (select id, name, slug from public.profiles where id = any (s.called) order by md5(id::text || s.id::text) limit 9) p), '[]'::jsonb),
    'pro', (select public.first_name(p.name) from public.booking_requests r join public.profiles p on p.id = r.owner where r.id = v.request_id),
    'request', (select jsonb_build_object('id', r.id, 'token', r.client_token) from public.booking_requests r where r.id = v.request_id))
  from public.express_reservations v left join public.express_searches s on s.id = v.search_id where v.id = p_id and v.token = p_token;
$$;

-- ---------- Painel ----------

create or replace function public.admin_reservations() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'status', v.status, 'reason', v.reason, 'price', v.price, 'gets', v.pro_amount, 'date', v.date, 'arrive', v.arrive,
      'neighborhood', v.neighborhood, 'bedrooms', v.bedrooms, 'bathrooms', v.bathrooms, 'paid_at', v.paid_at, 'deadline', v.deadline, 'search_id', v.search_id,
      'client', coalesce(v.contact ->> 'name', r.name, ''), 'client_phone', coalesce(v.contact ->> 'phone', r.phone, ''),
      'pro', (select name from public.profiles where id = r.owner), 'error', v.last_error, 'by_hand', v.by_hand, 'payment_intent', v.payment_intent,
      -- Quem está livre no dia: primeiro as do bairro, depois as da cidade. Quem disse não fica no fim.
      'pros', case when v.status = 'paga' then coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'phone', q.phone, 'near', q.near, 'refused', q.refused, 'push', q.push) order by q.refused, q.near desc, q.push desc, q.name)
        from (select p.id, p.name, p.phone, p.id = any (coalesce(s.called, '{}')) as near,
            exists (select 1 from public.express_offers o where o.search_id = s.id and o.owner = p.id and o.status = 'recusada') as refused,
            exists (select 1 from public.push_subscriptions b where b.profile_id = p.id) as push
          from public.express_pros(v.service_id, '', v.date) p where public.pay_pro_ready(p.id) limit 80) q), '[]'::jsonb) else '[]'::jsonb end)
      order by v.status <> 'paga', v.status <> 'devolver', v.paid_at desc)
    from public.express_reservations v left join public.express_searches s on s.id = v.search_id left join public.booking_requests r on r.id = v.request_id
    where v.status in ('paga', 'devolver') or (v.status in ('confirmada', 'devolvida') and v.paid_at > now() - interval '7 days')), '[]'::jsonb);
end $$;

-- A diarista disse sim por telefone ou WhatsApp: a equipe marca por ela.
create or replace function public.admin_reserve_assign(p_id uuid, p_pro uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_search uuid;
  p public.profiles;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select search_id into v_search from public.express_reservations where id = p_id and status = 'paga';
  if v_search is null then raise exception 'pedido_fechado'; end if;
  select * into p from public.profiles where id = p_pro;
  if not found then raise exception 'atribuir_sem_diarista'; end if;
  update public.express_searches set called = case when p_pro = any (called) then called else called || p_pro end where id = v_search;
  perform public.reserve_match(v_search, p_pro);
  return true;
end $$;

create or replace function public.admin_reserve_refund(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if not public.reserve_stop(p_id, 'equipe') then
    -- Já era para devolver e falhou: tenta tudo de novo.
    update public.express_reservations set last_try_at = null, by_hand = false where id = p_id and status = 'devolver';
    if not found then return false; end if;
  end if;
  perform public.pay_kick();
  return true;
end $$;

-- Pix por fora, em dois passos: primeiro o sistema para de tentar; depois a equipe marca que fez.
create or replace function public.admin_reserve_by_hand(p_id uuid, p_done boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.express_reservations set by_hand = true where id = p_id and status = 'devolver' and (not p_done or by_hand);
  if not found then return false; end if;
  if p_done then perform public.reserve_refunded(p_id, ''); end if;
  return true;
end $$;

create or replace function public.admin_reserve_get() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object('on', public.setting_int('express_reserva', 0) = 1, 'price', public.setting_int('express_reserva_preco', 250));
end $$;

create or replace function public.admin_reserve_set(p_on boolean, p_price integer) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_price is null or p_price > 1000 or p_price < (select min_price from public.service_types where id = 'padrao') then raise exception 'abaixo_do_piso'; end if;
  update public.app_settings set value = case when p_on then 1 else 0 end, updated_at = now() where key = 'express_reserva';
  update public.app_settings set value = p_price, updated_at = now() where key = 'express_reserva_preco';
  return true;
end $$;

create or replace function public.admin_express()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(x.item order by x.created_at desc) from (
    select s.created_at, jsonb_build_object(
      'id', s.id, 'created_at', s.created_at, 'service', t.name, 'neighborhood', s.neighborhood, 'date', coalesce(j.date, s.date),
      'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms, 'called', cardinality(s.called),
      'state', case when s.request_id is not null then 'fechada' when s.status = 'cancelada' then 'cancelada' when public.express_open(s) then 'aberta' else 'acabou' end,
      'client', coalesce(r.name, ''), 'client_phone', coalesce(r.phone, s.phone, ''), 'client_email', coalesce(s.email, ''), 'seen_at', s.seen_at, 'token', s.token,
      -- Uma diarista aceitou, está esperando, e a cliente ainda não respondeu.
      'waiting', s.request_id is null and public.express_open(s) and exists (select 1 from public.express_offers w where w.search_id = s.id and w.status = 'ativa' and public.express_fresh(w)),
      'pro', coalesce(p.name, ''), 'pro_phone', coalesce(p.phone, ''), 'pro_slug', p.slug,
      'price', coalesce(j.value, r.value), 'start', j.start_time, 'job_status', j.status, 'client_report', j.client_report,
      'minutes', case when s.request_id is not null then round(extract(epoch from r.created_at - s.created_at) / 60) end,
      'offers', coalesce((select jsonb_agg(jsonb_build_object('pro', public.first_name(op.name), 'price', o.price, 'arrive', o.arrive, 'chosen', o.status = 'aceita', 'fresh', o.status = 'ativa' and public.express_fresh(o)) order by o.created_at)
        from public.express_offers o join public.profiles op on op.id = o.owner where o.search_id = s.id and o.status <> 'recusada'), '[]'::jsonb),
      'refused', (select count(*) from public.express_offers o where o.search_id = s.id and o.status = 'recusada')) as item
    from public.express_searches s
    join public.service_types t on t.id = s.service_id
    left join public.booking_requests r on r.id = s.request_id
    left join lateral (select * from public.jobs k where k.request_id = s.request_id order by k.created_at desc limit 1) j on true
    left join public.profiles p on p.id = coalesce(j.owner, r.owner)
    -- Reserva paga ainda sem diarista tem a lista dela (admin_reservations).
    where s.reservation_id is null or s.request_id is not null
    order by s.created_at desc limit 200) x), '[]'::jsonb);
end $function$;

-- ---------- As propostas venceram: pedir de novo a quem já aceitou ----------

create or replace function public.express_lapsed(s public.express_searches) returns setof public.express_offers
language sql stable security definer set search_path = public as $$
  select o.* from public.express_offers o join public.profiles p on p.id = o.owner
  where o.search_id = s.id and o.status in ('ativa', 'rever') and not (public.express_open(s) and public.express_fresh(o)) and public.plan_active(p) and public.pro_free_on(p, s.date);
$$;

create or replace function public.express_can_renew(s public.express_searches) returns boolean
language sql stable security definer set search_path = public as $$
  select s.status = 'buscando' and s.reservation_id is null and s.date >= public.today_br() and s.renewals < 3 and public.setting_int('express', 0) = 1
    and coalesce(s.renewed_at, s.created_at) < now() - interval '10 minutes'
    and (now() at time zone 'America/Sao_Paulo')::time between time '07:00' and time '21:30'
    and cardinality(public.express_times(s.service_id, s.date)) > 0
    and exists (select 1 from public.express_lapsed(s));
$$;

create or replace function public.express_renew(p_id uuid, p_token uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  s public.express_searches;
  o record;
  mail text;
  asked uuid[] := '{}';
begin
  select * into s from public.express_searches where id = p_id and token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not public.express_can_renew(s) then raise exception 'express_acabou'; end if;
  for o in select x.owner, public.first_name(p.name) as first from public.express_lapsed(s) x join public.profiles p on p.id = x.owner loop
    asked := asked || o.owner;
    if exists (select 1 from public.push_subscriptions b where b.profile_id = o.owner) then
      perform public.push_queue('express', o.owner, null, 'A cliente voltou: você ainda pode ir?',
        'Faxina ' || public.express_when(s.date) || ', em ' || s.neighborhood || '. Toque para confirmar o seu preço.', '/diarista/express/' || s.id, 'express-' || s.id);
    end if;
    mail := public.user_email(o.owner);
    if mail is not null then
      perform public.enqueue_email('express_volta', s.id || ':' || (s.renewals + 1), mail, jsonb_build_object('primeiro', o.first, 'bairro', s.neighborhood, 'busca', s.id, 'quando', public.express_when(s.date)));
    end if;
  end loop;
  update public.express_searches set renewals = renewals + 1, renewed_at = now(), told = 0, ended_at = null, reminded_at = null, accept_alerted_at = null, seen_at = now(),
    called = (select array_agg(distinct x) from unnest(called || asked) x),
    expires_at = case when date = public.today_br() then now() + interval '40 minutes'
      else greatest(least(now() + interval '24 hours', (date - 1 + time '22:00') at time zone 'America/Sao_Paulo'), now() + interval '60 minutes') end
  where id = s.id;
  perform public.push_kick();
  return cardinality(asked);
end $$;

do $do$
declare def text;
begin
  -- A cliente passa a saber que houve propostas e que elas venceram, em vez de ler "ninguém aceitou".
  def := pg_get_functiondef('public.express_status(uuid, uuid)'::regprocedure);
  if position('''lapsed''' in def) = 0 then
    def := replace(def, '''created_at'', s.created_at,', '''created_at'', coalesce(s.renewed_at, s.created_at), ''renew'', public.express_can_renew(s),
    ''lapsed'', coalesce((select jsonb_agg(jsonb_build_object(''name'', public.first_name(p.name), ''price'', coalesce((public.express_app_price(s, l.price, l.owner) ->> ''pix'')::numeric, l.price)) order by l.price)
      from public.express_lapsed(s) l join public.profiles p on p.id = l.owner), ''[]''::jsonb),');
    if position('''lapsed''' in def) = 0 then raise exception 'express_status mudou: confira a migração'; end if;
    execute def;
  end if;
  -- O e-mail do fim da busca leva de volta à busca.
  def := pg_get_functiondef('public.express_tick(timestamp with time zone)'::regprocedure);
  if position('''fim_token''' in def) = 0 then
    def := replace(def, '''tipo'', s.service_id,', '''tipo'', s.service_id, ''busca'', s.id, ''fim_token'', s.token, ''volta'', public.express_can_renew(s),');
    if position('''fim_token''' in def) = 0 then raise exception 'express_tick mudou: confira a migração'; end if;
    execute def;
  end if;
  -- A reserva tem os próprios avisos; e o preço fixo não entra na conta de quanto costuma custar.
  def := pg_get_functiondef('public.visit_tick(timestamp with time zone)'::regprocedure);
  if position('accept_alerted_at' in def) = 0 then
    def := replace(def, 'e.team_alerted_at is null', 'e.team_alerted_at is null and e.reservation_id is null');
    def := replace(def, '  if sent > 0 then perform public.push_kick(); end if;', '  -- 3. Uma diarista aceitou há 5 minutos e a cliente não voltou para ver.
  for s in update express_searches e set accept_alerted_at = p_now
    where e.status = ''buscando'' and e.expires_at > p_now and e.accept_alerted_at is null and e.reservation_id is null and e.phone is not null
      and exists (select 1 from express_offers o where o.search_id = e.id and o.status = ''ativa'' and public.express_fresh(o) and o.updated_at <= p_now - interval ''5 minutes'' and o.updated_at > e.seen_at)
    returning e.*, (select count(*) from express_offers o where o.search_id = e.id and o.status = ''ativa'' and public.express_fresh(o)) as n,
      (select min(coalesce((public.express_app_price(e, o.price, o.owner) ->> ''pix'')::numeric, o.price)) from express_offers o where o.search_id = e.id and o.status = ''ativa'' and public.express_fresh(o)) as low,
      (select public.first_name(p.name) from express_offers o join profiles p on p.id = o.owner where o.search_id = e.id and o.status = ''ativa'' and public.express_fresh(o) order by o.price limit 1) as first
  loop
    sent := sent + public.admin_push(''express_aceite'', ''admin_express_aceite'',
      case when s.n = 1 then s.first || '' aceitou'' else s.n || '' diaristas aceitaram'' end || '' e a cliente não voltou'',
      s.neighborhood || '', '' || public.express_when(s.date) || '', '' || case when s.n = 1 then ''por R$ '' else ''a partir de R$ '' end || replace(trim(to_char(s.low, ''FM999990.00'')), ''.'', '','') || ''. Toque para chamar no WhatsApp.'',
      ''/admin#operar/express'', ''express-aceite-'' || s.id);
  end loop;

  if sent > 0 then perform public.push_kick(); end if;');
    if position('accept_alerted_at' in def) = 0 then raise exception 'visit_tick mudou: confira a migração'; end if;
    execute def;
  end if;
  def := pg_get_functiondef('public.price_guide()'::regprocedure);
  if position('reservation_id' in def) = 0 then
    def := replace(def, 'where f.created_at > now() - interval ''180 days'')', 'where f.created_at > now() - interval ''180 days'' and e.reservation_id is null)');
    if position('reservation_id' in def) = 0 then raise exception 'price_guide mudou: confira a migração'; end if;
    execute def;
  end if;
  -- Ao vivo: telas e botões novos.
  def := pg_get_functiondef('public.track_visit(uuid, text, text, text)'::regprocedure);
  if position('express_reserva' in def) = 0 then
    def := replace(def, '''express_dia'',', '''express_dia'', ''express_reserva'', ''express_reservou'',');
    if position('express_reserva' in def) = 0 then raise exception 'track_visit mudou: confira a migração'; end if;
    execute def;
  end if;
  def := pg_get_functiondef('public.gesture_ok(text)'::regprocedure);
  if position('pedir_de_novo' in def) = 0 then
    def := replace(def, '''pedir_precos'',', '''pedir_precos'', ''pedir_de_novo'', ''comparar_precos'',');
    if position('pedir_de_novo' in def) = 0 then raise exception 'gesture_ok mudou: confira a migração'; end if;
    execute def;
  end if;
end $do$;

-- Três assuntos de aviso, cada um com o seu liga e desliga. Quem já recebe avisos começa com os novos ligados.
alter table public.push_subscriptions alter column admin_topics set default '{clientes,pendencias,diaristas,parceiros,resumo,visita_parada,express_sozinha,express_aceite,reserva}';
update public.push_subscriptions set admin_topics = admin_topics || '{express_aceite,reserva}'::text[]
where admin_id is not null and not admin_topics && '{express_aceite,reserva}'::text[];

-- ---------- Quem pode chamar o quê ----------
revoke all on function public.bank_day(date), public.reserve_from(date), public.reserve_open(), public.reserve_info(), public.reserve_start(text, date, text, integer, integer, text, text, text, text), public.reserve_again(uuid, uuid),
  public.reserve_session(uuid, text), public.reserve_paid(uuid, text, text), public.reserve_match(uuid, uuid), public.reserve_stop(uuid, text), public.reserve_cancel(uuid, uuid), public.reserve_due(), public.reserve_retry(public.express_reservations),
  public.admin_reserve_by_hand(uuid, boolean), public.reserve_refunded(uuid, text), public.reserve_tick(timestamptz), public.reserve_status(uuid, uuid), public.admin_reservations(), public.admin_reserve_assign(uuid, uuid), public.admin_reserve_refund(uuid),
  public.admin_reserve_get(), public.admin_reserve_set(boolean, integer), public.express_lapsed(public.express_searches), public.express_can_renew(public.express_searches), public.express_renew(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_info(), public.reserve_status(uuid, uuid), public.reserve_cancel(uuid, uuid), public.express_renew(uuid, uuid) to anon, authenticated, service_role;
grant execute on function public.reserve_start(text, date, text, integer, integer, text, text, text, text), public.reserve_again(uuid, uuid), public.reserve_session(uuid, text), public.reserve_paid(uuid, text, text),
  public.reserve_due(), public.reserve_refunded(uuid, text) to service_role;
grant execute on function public.admin_reservations(), public.admin_reserve_assign(uuid, uuid), public.admin_reserve_refund(uuid), public.admin_reserve_by_hand(uuid, boolean), public.admin_reserve_get(), public.admin_reserve_set(boolean, integer) to authenticated, service_role;
