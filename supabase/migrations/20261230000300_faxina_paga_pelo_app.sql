-- Faxina paga pelo app (Stripe Connect, cobrança na plataforma e transferência depois da faxina).
-- Nasce desligada: só vale quando a equipe põe pay_in_app = 1. Enquanto isso, tudo segue como hoje
-- (Pix direto para a diarista).
--
-- Como o dinheiro anda:
-- 1. A cliente escolhe a diarista e paga o preço inteiro ao Lustrei (cartão ou Pix). pay_start / pay_paid.
-- 2. O dinheiro fica no saldo do Lustrei no Stripe até a faxina.
-- 3. 24h depois do fim da faxina, sem a cliente dizer que a diarista não veio: transfere a parte dela
--    (preço menos a taxa) para a conta conectada da diarista. pay_tick marca 'liberar'.
-- 4. Falta da diarista ou pedido cancelado: devolve à cliente o preço menos a multa; a multa
--    (menos a taxa) vai para a diarista. pay_tick ou pay_cancel_client marcam 'devolver'.

-- A tabela de ajustes só aceita chaves conhecidas: soma as novas às que já existem.
do $$
declare
  def text;
  keys text[];
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'app_settings_key_check' and conrelid = 'public.app_settings'::regclass;
  select coalesce(array_agg(m[1]), '{}') into keys from regexp_matches(coalesce(def, ''), '''([a-z_]+)''', 'g') as m;
  keys := keys || array['pay_in_app', 'fee_min_pct', 'fee_base_pct', 'fee_own_pct', 'fee_premium_pct', 'fee_max_pct', 'demand_today_pct',
    'demand_tomorrow_pct', 'demand_weekend_pct', 'demand_pro_share_pct', 'card_extra_pct', 'pay_late_pct'];
  alter table public.app_settings drop constraint if exists app_settings_key_check;
  execute format('alter table public.app_settings add constraint app_settings_key_check check (key = any (%L::text[]))', (select array_agg(distinct k) from unnest(keys) as k));
end $$;

-- Mesmos números de src/lib/rules.ts. A taxa nunca fica abaixo de fee_min_pct.
insert into public.app_settings (key, value) values
  ('pay_in_app', 0), ('fee_min_pct', 10), ('fee_base_pct', 15), ('fee_own_pct', 10), ('fee_premium_pct', 20), ('fee_max_pct', 25),
  ('demand_today_pct', 20), ('demand_tomorrow_pct', 10), ('demand_weekend_pct', 10), ('demand_pro_share_pct', 50),
  ('card_extra_pct', 3), ('pay_late_pct', 100)
on conflict (key) do nothing;

create table if not exists public.pro_payout_accounts (
  pro uuid primary key references public.profiles(id) on delete cascade,
  stripe_account text not null unique,
  payouts_enabled boolean not null default false,
  details_submitted boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.pro_payout_accounts enable row level security;
revoke all on public.pro_payout_accounts from anon, authenticated;

create table if not exists public.faxina_payments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.booking_requests(id) on delete restrict,
  bid_id uuid not null,
  pro uuid not null references public.profiles(id),
  -- O que a cliente paga, o lance da diarista e o que ela recebe se a faxina acontecer.
  price numeric(10, 2) not null check (price > 0),
  lance numeric(10, 2) not null check (lance > 0),
  pro_amount numeric(10, 2) not null check (pro_amount >= 0),
  fee_pct integer not null check (fee_pct between 10 and 40),
  demand_pct integer not null default 0,
  method text not null default 'pix' check (method in ('pix', 'card')),
  status text not null default 'pendente' check (status in ('pendente', 'paga', 'liberar', 'liberada', 'devolver', 'devolvida')),
  session_id text,
  payment_intent text,
  -- O que fica com a diarista quando a cliente desiste (antes da taxa).
  penalty numeric(10, 2) not null default 0 check (penalty >= 0),
  reason text,
  transfer_id text,
  refund_id text,
  attempts integer not null default 0,
  last_error text,
  paid_at timestamptz,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.faxina_payments enable row level security;
revoke all on public.faxina_payments from anon, authenticated;

-- Mesma regra da tela (src/lib/rules.ts). Aqui é a que vale.
create or replace function public.pay_cancel_charge(p_price numeric, p_starts timestamptz, p_paid timestamptz, p_arrived boolean) returns numeric
language plpgsql stable set search_path to 'public' as $$
declare hours numeric := extract(epoch from (p_starts - now())) / 3600;
begin
  if p_arrived then return p_price; end if;
  if p_paid is not null and now() - p_paid <= interval '10 minutes' then return 0; end if;
  if hours >= 24 then return 0; end if;
  if hours >= 3 then return round(least(p_price * 0.2, 40), 2); end if;
  return round(p_price * public.setting_int('pay_late_pct', 100) / 100.0, 2);
end $$;

/** Preço da cliente e parte da diarista. Mesma conta de quote() em src/lib/rules.ts. */
create or replace function public.pay_quote(r public.booking_requests, p_lance numeric, p_pro uuid, p_method text) returns jsonb
language plpgsql stable set search_path to 'public' as $$
declare
  ahead integer := r.date - public.today_br();
  fee integer;
  demand integer := 0;
  extra numeric;
  card numeric := 0;
  total numeric;
begin
  -- Premium: o id tem que ser o mesmo do serviço criado na tarefa da categoria Premium.
  fee := case when r.service_id = 'premium' then public.setting_int('fee_premium_pct', 20)
    when r.direct_to = p_pro then public.setting_int('fee_own_pct', 10) else public.setting_int('fee_base_pct', 15) end;
  fee := least(public.setting_int('fee_max_pct', 25), greatest(public.setting_int('fee_min_pct', 10), 10, fee));
  if ahead <= 0 then demand := public.setting_int('demand_today_pct', 20);
  elsif ahead = 1 then demand := public.setting_int('demand_tomorrow_pct', 10); end if;
  if extract(isodow from r.date) in (6, 7) then demand := greatest(demand, public.setting_int('demand_weekend_pct', 10)); end if;
  extra := round(p_lance * demand / 100.0, 2);
  if p_method = 'card' then card := round((p_lance + extra) * public.setting_int('card_extra_pct', 3) / 100.0, 2); end if;
  total := round(p_lance + extra + card, 2);
  return jsonb_build_object('price', total, 'fee_pct', fee, 'demand_pct', demand,
    'pro_amount', round(p_lance * (1 - fee / 100.0) + extra * public.setting_int('demand_pro_share_pct', 50) / 100.0, 2));
end $$;

create or replace function public.pay_starts_at(r public.booking_requests) returns timestamptz
language sql stable set search_path to 'public' as $$
  select (r.date + r.start_time::time) at time zone 'America/Sao_Paulo';
$$;

/** A cliente vai escolher: confere tudo antes de abrir o pagamento. */
create or replace function public.pay_start(p_id uuid, p_token uuid, p_bid uuid, p_method text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  b public.bids;
  a public.pro_payout_accounts;
  f public.faxina_payments;
  q jsonb;
begin
  if public.setting_int('pay_in_app', 0) <> 1 then return jsonb_build_object('off', true); end if;
  if p_method not in ('pix', 'card') then raise exception 'invalido'; end if;
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  select * into b from public.bids where id = p_bid and request_id = r.id and status = 'ativo';
  if not found then raise exception 'lance_indisponivel'; end if;
  select * into a from public.pro_payout_accounts where pro = b.owner and payouts_enabled;
  if not found then raise exception 'diarista_sem_conta'; end if;
  -- Ensaia a escolha para não cobrar algo que não vai fechar.
  begin
    perform set_config('lustrei.taxa_ok', '1', true);
    perform public.accept_bid(p_id, p_token, p_bid);
    raise exception 'ensaio_ok';
  exception when others then
    if sqlerrm <> 'ensaio_ok' then raise exception '%', sqlerrm; end if;
  end;
  q := public.pay_quote(r, b.price, b.owner, p_method);
  insert into public.faxina_payments (request_id, bid_id, pro, price, lance, pro_amount, fee_pct, demand_pct, method)
  values (r.id, b.id, b.owner, (q ->> 'price')::numeric, b.price, (q ->> 'pro_amount')::numeric, (q ->> 'fee_pct')::int, (q ->> 'demand_pct')::int, p_method)
  on conflict (request_id) do update set bid_id = excluded.bid_id, pro = excluded.pro, price = excluded.price, lance = excluded.lance,
    pro_amount = excluded.pro_amount, fee_pct = excluded.fee_pct, demand_pct = excluded.demand_pct, method = excluded.method
    where public.faxina_payments.status = 'pendente'
  returning * into f;
  if f.id is null then raise exception 'pedido_encerrado'; end if;
  return jsonb_build_object('off', false, 'amount', f.price, 'session', f.session_id, 'email', coalesce(public.request_client_email(r.id), ''));
end $$;

create or replace function public.pay_session(p_request uuid, p_session text) returns void
language sql security definer set search_path to 'public' as $$
  update public.faxina_payments set session_id = p_session where request_id = p_request and status = 'pendente';
$$;

/** Pagamento confirmado: fecha com a diarista. Pode ser chamado mais de uma vez. */
create or replace function public.pay_paid(p_request uuid, p_session text, p_intent text, p_bid uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  f public.faxina_payments;
begin
  select * into r from public.booking_requests where id = p_request for update;
  select * into f from public.faxina_payments where request_id = p_request for update;
  if f.id is null then return jsonb_build_object('result', 'duplicada'); end if;
  if f.session_id = p_session and f.status <> 'pendente' then return jsonb_build_object('result', 'repetida'); end if;
  if f.status <> 'pendente' then return jsonb_build_object('result', 'duplicada'); end if;
  update public.faxina_payments set status = 'paga', session_id = p_session, payment_intent = p_intent, bid_id = p_bid, paid_at = now() where id = f.id;
  begin
    perform set_config('lustrei.taxa_ok', '1', true);
    perform public.accept_bid(r.id, r.client_token, p_bid);
    return jsonb_build_object('result', 'aceita', 'token', r.client_token);
  exception when others then
    raise warning 'pay_paid %: %', r.id, sqlerrm;
  end;
  update public.faxina_payments set status = 'devolver', reason = 'A diarista não pôde mais ir.' where id = f.id;
  return jsonb_build_object('result', 'devolver');
end $$;

/** A cliente desiste de uma faxina paga. Devolve o que a regra manda e cancela o pedido. */
create or replace function public.pay_cancel_client(p_id uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  j public.jobs;
  f public.faxina_payments;
  charge numeric;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  select * into f from public.faxina_payments where request_id = r.id and status = 'paga' for update;
  if not found then return jsonb_build_object('paid', false); end if;
  select * into j from public.jobs where request_id = r.id;
  charge := public.pay_cancel_charge(f.price, public.pay_starts_at(r), f.paid_at, j.arrived_at is not null);
  update public.faxina_payments set status = 'devolver', penalty = charge,
    reason = case when charge = 0 then 'Você desistiu no prazo sem custo.' else 'Desistência perto da hora: parte fica com a diarista.' end
  where id = f.id;
  update public.jobs set status = 'cancelada' where id = j.id and status not in ('paga', 'falta');
  update public.booking_requests set status = 'cancelado' where id = r.id;
  return jsonb_build_object('paid', true, 'charge', charge, 'refund', f.price - charge);
end $$;

/** A cada 10 minutos: libera a parte da diarista ou marca a devolução. */
create or replace function public.pay_tick() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  -- Faxina feita: 24h depois do fim, sem a cliente dizer que ela não veio.
  update public.faxina_payments f set status = 'liberar'
  from public.booking_requests r join public.jobs j on j.request_id = r.id
  where r.id = f.request_id and f.status = 'paga'
    and j.status not in ('falta', 'cancelada') and j.client_report is distinct from 'nao_veio'
    and (r.date + r.end_time::time) at time zone 'America/Sao_Paulo' < now() - interval '24 hours';
  -- Diarista faltou ou a faxina caiu: devolve tudo.
  update public.faxina_payments f set status = 'devolver', penalty = 0, reason = 'A faxina não aconteceu.'
  from public.booking_requests r left join public.jobs j on j.request_id = r.id
  where r.id = f.request_id and f.status = 'paga'
    and (j.status in ('falta', 'cancelada') or j.client_report = 'nao_veio' or r.status = 'cancelado');
  select count(*) into n from public.faxina_payments where status in ('liberar', 'devolver') and attempts < 6;
  return n;
end $$;

/** Lista para a função do servidor (api/garantia) mexer no Stripe. */
create or replace function public.pay_due() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'request_id', f.request_id, 'status', f.status, 'price', f.price, 'pro_amount', f.pro_amount,
    'penalty', f.penalty, 'payment_intent', f.payment_intent, 'transfer_id', f.transfer_id, 'account', a.stripe_account) order by f.created_at), '[]'::jsonb)
  from public.faxina_payments f left join public.pro_payout_accounts a on a.pro = f.pro
  where f.status in ('liberar', 'devolver') and f.attempts < 6;
$$;

create or replace function public.pay_done(p_id uuid, p_transfer text, p_refund text, p_error text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(p_error, '') <> '' then
    update public.faxina_payments set attempts = attempts + 1, last_error = left(p_error, 300) where id = p_id;
    return;
  end if;
  update public.faxina_payments set
    status = case status when 'liberar' then 'liberada' when 'devolver' then 'devolvida' else status end,
    transfer_id = coalesce(nullif(p_transfer, ''), transfer_id), refund_id = coalesce(nullif(p_refund, ''), refund_id), done_at = now()
  where id = p_id and status in ('liberar', 'devolver');
end $$;

/** Guarda a transferência assim que ela sai, para nunca transferir duas vezes. */
create or replace function public.pay_transfer_saved(p_id uuid, p_transfer text) returns void
language sql security definer set search_path to 'public' as $$
  update public.faxina_payments set transfer_id = p_transfer where id = p_id and transfer_id is null;
$$;

create or replace function public.pay_account_set(p_pro uuid, p_account text, p_payouts boolean, p_details boolean) returns void
language sql security definer set search_path to 'public' as $$
  insert into public.pro_payout_accounts (pro, stripe_account, payouts_enabled, details_submitted)
  values (p_pro, p_account, p_payouts, p_details)
  on conflict (pro) do update set stripe_account = excluded.stripe_account, payouts_enabled = excluded.payouts_enabled,
    details_submitted = excluded.details_submitted, updated_at = now();
$$;

/** A diarista vê se já pode receber pelo app. */
create or replace function public.my_payout() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('on', public.setting_int('pay_in_app', 0) = 1, 'fee_pct', public.setting_int('fee_base_pct', 15),
    'fee_min_pct', public.setting_int('fee_min_pct', 10),
    'ready', coalesce((select payouts_enabled from public.pro_payout_accounts where pro = auth.uid()), false),
    'started', exists (select 1 from public.pro_payout_accounts where pro = auth.uid()));
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'pay_cancel_charge', 'pay_quote', 'pay_starts_at', 'pay_start', 'pay_session', 'pay_paid', 'pay_cancel_client', 'pay_tick', 'pay_due', 'pay_done', 'pay_transfer_saved', 'pay_account_set', 'my_payout')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname = 'my_payout' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

select cron.schedule('lustrei-faxina-paga', '2-59/10 * * * *', 'select public.pay_tick()');
