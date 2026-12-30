-- Pagamento pelo app: o dinheiro cai na conta Stripe do Lustrei e o João faz o Pix para a diarista.
-- (No Brasil o Stripe não deixa segurar saldo, então o repasse automático pelo Connect não funciona com Pix.)
-- A diarista liga "Receber pelo app" e aceita a taxa. Quem não ligou segue como hoje: Pix direto, sem taxa.
-- Quem pagou no app não é mais cobrada por Pix no fim, a express também é paga pelo app,
-- e a devolução sai sozinha quando a diarista desiste (se o Stripe não tiver saldo, vai para a lista do João).

-- 0. A diarista escolhe receber pelo app.
create table if not exists public.pro_app_pay (
  pro uuid primary key references public.profiles(id) on delete cascade,
  is_on boolean not null default true,
  accepted_at timestamptz not null default now(),
  fee_pct integer not null
);
alter table public.pro_app_pay enable row level security;
revoke all on public.pro_app_pay from anon, authenticated;

alter table public.faxina_payments add column if not exists pro_due numeric(10, 2) not null default 0;
alter table public.faxina_payments add column if not exists pro_paid_at timestamptz;

-- 1. Um pagamento devolvido dá lugar a outro no mesmo pedido (a cliente escolheu outra diarista).
create table if not exists public.faxina_payments_old (like public.faxina_payments including defaults);
alter table public.faxina_payments_old enable row level security;
revoke all on public.faxina_payments_old from anon, authenticated;
create index if not exists faxina_payments_old_intent on public.faxina_payments_old (payment_intent);

create or replace function public.pay_pro_ready(p_pro uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.setting_int('pay_in_app', 0) = 1 and exists (
    select 1 from public.pro_app_pay a join public.profiles p on p.id = a.pro where a.pro = p_pro and a.is_on and trim(coalesce(p.pix_key, '')) <> '');
$$;

create or replace function public.pay_ready(p_bid uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.bids b where b.id = p_bid and b.status = 'ativo' and public.pay_pro_ready(b.owner));
$$;

create or replace function public.my_payout() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('on', public.setting_int('pay_in_app', 0) = 1, 'fee_pct', public.setting_int('fee_base_pct', 15),
    'fee_min_pct', public.setting_int('fee_min_pct', 10), 'ready', public.pay_pro_ready(auth.uid()),
    'has_pix', exists (select 1 from public.profiles p where p.id = auth.uid() and trim(coalesce(p.pix_key, '')) <> ''));
$$;

/** A diarista liga ou desliga o "Receber pelo app". O que já foi pago continua valendo. */
create or replace function public.set_app_pay(p_on boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid()) then raise exception 'nao_encontrado'; end if;
  if p_on and not exists (select 1 from public.profiles p where p.id = auth.uid() and trim(coalesce(p.pix_key, '')) <> '') then raise exception 'sem_pix'; end if;
  insert into public.pro_app_pay (pro, is_on, fee_pct) values (auth.uid(), p_on, public.setting_int('fee_base_pct', 15))
  on conflict (pro) do update set is_on = excluded.is_on, fee_pct = excluded.fee_pct,
    accepted_at = case when excluded.is_on then now() else public.pro_app_pay.accepted_at end;
  return public.pay_pro_ready(auth.uid());
end $$;

/** O que a cliente paga no app por este lance. Nulo: esta faxina é paga direto à diarista. */
create or replace function public.pay_app_price(r public.booking_requests, p_lance numeric, p_pro uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare q jsonb;
begin
  if r.business_id is not null or not public.pay_pro_ready(p_pro) then return null; end if;
  q := public.pay_quote(r, p_lance, p_pro, 'pix');
  return jsonb_build_object('pix', q -> 'price', 'card', public.pay_quote(r, p_lance, p_pro, 'card') -> 'price', 'demand', q -> 'demand_pct');
end $$;

create or replace function public.express_app_price(s public.express_searches, p_lance numeric, p_pro uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare r public.booking_requests;
begin
  r.date := s.date; r.service_id := s.service_id;
  return public.pay_app_price(r, p_lance, p_pro);
end $$;

-- Troca um trecho de uma função que já existe. Se o trecho mudou, a migração para aqui.
create or replace function pg_temp.troca(p_fn regprocedure, p_de text, p_por text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(p_fn), chr(13), '');
begin
  -- Colar pelo navegador pode trocar a quebra de linha.
  p_de := replace(p_de, chr(13), '');
  p_por := replace(p_por, chr(13), '');
  if (length(d) - length(replace(d, p_de, ''))) / length(p_de) <> 1 then raise exception 'trecho não achado em %: %', p_fn, left(p_de, 60); end if;
  execute replace(d, p_de, p_por);
end $$;

select pg_temp.troca('public.pay_start(uuid,uuid,uuid,text)', $a$  q := public.pay_quote(r, b.price, b.owner, p_method);$a$,
$b$  if r.business_id is not null then return jsonb_build_object('off', true); end if;
  select * into f from public.faxina_payments where request_id = r.id for update;
  -- A diarista de antes desistiu e a devolução ainda não saiu: a função do servidor devolve e tenta de novo.
  if f.status in ('paga', 'devolver') then raise exception 'devolvendo'; end if;
  if f.status = 'devolvida' then
    insert into public.faxina_payments_old select f.*;
    delete from public.faxina_payments where id = f.id;
  end if;
  q := public.pay_quote(r, b.price, b.owner, p_method);$b$);

select pg_temp.troca('public.pay_start(uuid,uuid,uuid,text)', $a$  select * into a from public.pro_payout_accounts where pro = b.owner and payouts_enabled;
  if not found then raise exception 'diarista_sem_conta'; end if;$a$, $b$  if not public.pay_pro_ready(b.owner) then return jsonb_build_object('off', true); end if;$b$);
select pg_temp.troca('public.pay_start(uuid,uuid,uuid,text)', $a$  a public.pro_payout_accounts;
$a$, '');

select pg_temp.troca('public.pay_paid(uuid,text,text,uuid)', $a$  if f.id is null then return$a$,
$b$  if exists (select 1 from public.faxina_payments_old o where o.payment_intent = p_intent) then return jsonb_build_object('result', 'repetida'); end if;
  if f.id is null then return$b$);

/** A cada 10 minutos: põe a parte da diarista na lista do João ou marca a devolução. */
create or replace function public.pay_tick() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  -- Faxina feita: 24h depois do fim, sem a cliente dizer que ela não veio.
  update public.faxina_payments f set status = 'liberar', pro_due = f.pro_amount
  from public.booking_requests r join public.jobs j on j.request_id = r.id
  where r.id = f.request_id and f.status = 'paga'
    and j.status not in ('falta', 'cancelada') and j.client_report is distinct from 'nao_veio'
    and (j.date + j.end_time::time) at time zone 'America/Sao_Paulo' < now() - interval '24 hours';
  get diagnostics n = row_count;
  if n > 0 then
    perform public.enqueue_email('admin_pagar_diarista', to_char(now(), 'YYYY-MM-DD HH24:MI'), 'contato@lustrei.com.br', jsonb_build_object('quantas', n));
  end if;
  -- Diarista faltou, desistiu (o pedido reabre e a faxina se solta dele) ou caiu: devolve tudo.
  update public.faxina_payments f set status = 'devolver', penalty = 0, reason = 'A faxina não aconteceu.'
  from public.booking_requests r left join public.jobs j on j.request_id = r.id
  where r.id = f.request_id and f.status = 'paga'
    and (j.id is null or j.status in ('falta', 'cancelada') or j.client_report = 'nao_veio' or r.status in ('aberto', 'cancelado'));
  -- Endereço de quem abriu o pagamento da express e não pagou não fica guardado.
  delete from public.express_payments where status = 'pendente' and created_at < now() - interval '2 days';
  select (select count(*) from public.faxina_payments where status = 'devolver' and attempts < 6)
    + (select count(*) from public.express_payments where status = 'devolver' and attempts < 6) into n;
  return n;
end $$;

-- 2. Faxina express paga pelo app: a faxina só nasce depois do pagamento.
create table if not exists public.express_payments (
  search_id uuid primary key references public.express_searches(id) on delete cascade,
  offer_id uuid not null,
  pro uuid not null references public.profiles(id) on delete cascade,
  contact jsonb,
  price numeric(10, 2) not null check (price > 0),
  lance numeric(10, 2) not null,
  pro_amount numeric(10, 2) not null,
  fee_pct integer not null,
  demand_pct integer not null default 0,
  method text not null check (method in ('pix', 'card')),
  status text not null default 'pendente' check (status in ('pendente', 'paga', 'devolver', 'devolvida')),
  session_id text,
  payment_intent text,
  request_id uuid,
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now()
);
alter table public.express_payments enable row level security;
revoke all on public.express_payments from anon, authenticated;

create or replace function public.express_pay_start(p_id uuid, p_token uuid, p_offer uuid, p_name text, p_phone text, p_email text, p_address text, p_method text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  s public.express_searches;
  o public.express_offers;
  f public.express_payments;
  r public.booking_requests;
  q jsonb;
begin
  if p_method not in ('pix', 'card') then raise exception 'invalido'; end if;
  select * into s from public.express_searches where id = p_id and token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if s.status = 'fechada' then raise exception 'pedido_encerrado'; end if;
  select * into o from public.express_offers where id = p_offer and search_id = s.id;
  if not found then raise exception 'lance_indisponivel'; end if;
  if not public.pay_pro_ready(o.owner) then return jsonb_build_object('off', true); end if;
  select * into f from public.express_payments where search_id = s.id for update;
  if f.status = 'paga' then raise exception 'pedido_encerrado'; end if;
  if f.status = 'devolver' then raise exception 'devolvendo'; end if;
  -- Ensaia o fechamento para não cobrar algo que não vai fechar.
  begin
    perform public.express_close(p_id, p_token, p_offer, p_name, p_phone, p_email, p_address);
    raise exception 'ensaio_ok';
  exception when others then
    if sqlerrm <> 'ensaio_ok' then raise exception '%', sqlerrm; end if;
  end;
  r.date := s.date; r.service_id := s.service_id;
  q := public.pay_quote(r, o.price, o.owner, p_method);
  -- Segura a proposta enquanto ela paga.
  update public.express_offers set updated_at = now() where id = o.id;
  update public.express_searches set expires_at = greatest(expires_at, now() + interval '40 minutes') where id = s.id;
  insert into public.express_payments (search_id, offer_id, pro, contact, price, lance, pro_amount, fee_pct, demand_pct, method)
  values (s.id, o.id, o.owner, jsonb_build_object('name', p_name, 'phone', p_phone, 'email', p_email, 'address', p_address),
    (q ->> 'price')::numeric, o.price, (q ->> 'pro_amount')::numeric, (q ->> 'fee_pct')::int, (q ->> 'demand_pct')::int, p_method)
  on conflict (search_id) do update set offer_id = excluded.offer_id, pro = excluded.pro, contact = excluded.contact, price = excluded.price, lance = excluded.lance,
    pro_amount = excluded.pro_amount, fee_pct = excluded.fee_pct, demand_pct = excluded.demand_pct, method = excluded.method,
    status = 'pendente', payment_intent = null, attempts = 0, last_error = null, created_at = now();
  return jsonb_build_object('off', false, 'amount', q -> 'price', 'session', f.session_id, 'email', lower(trim(p_email)));
end $$;

create or replace function public.express_pay_session(p_search uuid, p_session text) returns void
language sql security definer set search_path to 'public' as $$
  update public.express_payments set session_id = p_session where search_id = p_search and status = 'pendente';
$$;

/** Pagamento confirmado: cria a faxina já paga. Pode ser chamado mais de uma vez. */
create or replace function public.express_pay_paid(p_search uuid, p_session text, p_intent text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  s public.express_searches;
  f public.express_payments;
  done jsonb;
begin
  select * into s from public.express_searches where id = p_search for update;
  select * into f from public.express_payments where search_id = p_search for update;
  if f.payment_intent = p_intent then return jsonb_build_object('result', 'repetida'); end if;
  if f.search_id is null or f.status <> 'pendente' or f.session_id is distinct from p_session then return jsonb_build_object('result', 'duplicada'); end if;
  update public.express_payments set payment_intent = p_intent where search_id = f.search_id;
  begin
    update public.express_offers set updated_at = now() where id = f.offer_id and status = 'ativa';
    perform set_config('lustrei.pago', '1', true);
    done := public.express_close(s.id, s.token, f.offer_id, f.contact ->> 'name', f.contact ->> 'phone', f.contact ->> 'email', f.contact ->> 'address');
    insert into public.faxina_payments (request_id, bid_id, pro, price, lance, pro_amount, fee_pct, demand_pct, method, status, session_id, payment_intent, paid_at)
    select r.id, r.accepted_bid, f.pro, f.price, f.lance, f.pro_amount, f.fee_pct, f.demand_pct, f.method, 'paga', p_session, p_intent, now()
    from public.booking_requests r where r.id = (done ->> 'id')::uuid;
    perform set_config('lustrei.pago', '', true);
    update public.express_payments set status = 'paga', request_id = (done ->> 'id')::uuid, contact = null where search_id = f.search_id;
    return done || jsonb_build_object('result', 'aceita');
  exception when others then
    raise warning 'express_pay_paid %: %', p_search, sqlerrm;
  end;
  perform set_config('lustrei.pago', '', true);
  update public.express_payments set status = 'devolver', contact = null where search_id = f.search_id;
  return jsonb_build_object('result', 'devolver');
end $$;

create or replace function public.express_pay_due() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('search_id', search_id, 'payment_intent', payment_intent)), '[]'::jsonb)
  from public.express_payments where status = 'devolver' and payment_intent is not null and attempts < 6;
$$;

create or replace function public.express_pay_refunded(p_search uuid, p_error text) returns void
language sql security definer set search_path to 'public' as $$
  update public.express_payments set
    status = case when coalesce(p_error, '') = '' then 'devolvida' else status end,
    attempts = attempts + case when coalesce(p_error, '') = '' then 0 else 1 end,
    last_error = nullif(left(coalesce(p_error, ''), 300), '')
  where search_id = p_search and status = 'devolver';
$$;

select pg_temp.troca('public.express_status(uuid,uuid)', $a$'pro', public.pro_card(p)) order by$a$, $b$'pro', public.pro_card(p), 'app', public.express_app_price(s, o.price, o.owner)) order by$b$);

-- 3. A devolução sai a cada 10 minutos, e não só uma vez por dia. A parte da diarista é o João que paga.
create or replace function public.pay_due() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'request_id', f.request_id, 'price', f.price, 'penalty', f.penalty, 'payment_intent', f.payment_intent) order by f.created_at), '[]'::jsonb)
  from public.faxina_payments f where f.status = 'devolver' and f.attempts < 6;
$$;

create or replace function public.pay_done(p_id uuid, p_transfer text, p_refund text, p_error text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(p_error, '') <> '' then
    update public.faxina_payments set attempts = attempts + 1, last_error = left(p_error, 300) where id = p_id;
    return;
  end if;
  -- Na desistência em cima da hora, a diarista fica com a parte dela da multa.
  update public.faxina_payments set status = 'devolvida', refund_id = coalesce(nullif(p_refund, ''), refund_id), done_at = now(),
    last_error = null, pro_due = round(penalty * pro_amount / price, 2)
  where id = p_id and status = 'devolver';
end $$;

/** Quando o dinheiro desta faxina cai no banco do João: Pix em até 2 dias úteis, cartão em 30 dias. */
create or replace function public.pay_lands_on(p_method text, p_paid timestamptz) returns date
language sql stable set search_path to 'public' as $$
  select (p_paid at time zone 'America/Sao_Paulo')::date + case when p_method = 'card' then 31 else 2 end;
$$;

/** Painel: quem o João precisa pagar, devoluções que o Stripe não fez e o que já foi pago. */
create or replace function public.admin_app_payments() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object(
    'to_pay', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'request_id', r.id, 'pro', p.name, 'phone', p.phone, 'pix_key', p.pix_key, 'pix_key_type', p.pix_key_type,
        'client', public.first_name(r.name), 'date', r.date, 'amount', f.pro_due, 'price', f.price, 'fee_pct', f.fee_pct, 'method', f.method,
        'penalty', f.status = 'devolvida', 'lands_on', public.pay_lands_on(f.method, f.paid_at)) order by public.pay_lands_on(f.method, f.paid_at), r.date)
      from public.faxina_payments f join public.booking_requests r on r.id = f.request_id join public.profiles p on p.id = f.pro
      where f.pro_due > 0 and f.pro_paid_at is null and f.status in ('liberar', 'devolvida')), '[]'::jsonb),
    'refunds', coalesce((select jsonb_agg(x) from (
        select f.id, 'faxina' as kind, public.first_name(r.name) as client, r.phone, r.date, f.price - f.penalty as amount, f.payment_intent, f.last_error as error
        from public.faxina_payments f join public.booking_requests r on r.id = f.request_id where f.status = 'devolver' and f.attempts > 0
        union all
        select e.search_id, 'express', '', '', s.date, e.price, e.payment_intent, e.last_error
        from public.express_payments e join public.express_searches s on s.id = e.search_id where e.status = 'devolver' and e.attempts > 0) x), '[]'::jsonb),
    'waiting', coalesce((select jsonb_build_object('count', count(*), 'price', coalesce(sum(f.price), 0), 'pros', coalesce(sum(f.pro_amount), 0)) from public.faxina_payments f where f.status = 'paga'), '{}'::jsonb),
    'paid', coalesce((select jsonb_agg(x) from (select f.id, p.name as pro, f.pro_due as amount, f.pro_paid_at as at from public.faxina_payments f join public.profiles p on p.id = f.pro
      where f.pro_paid_at is not null order by f.pro_paid_at desc limit 20) x), '[]'::jsonb),
    'pros_on', (select count(*) from public.pro_app_pay a where public.pay_pro_ready(a.pro)));
end $$;

/** O João fez o Pix para a diarista. */
create or replace function public.admin_app_paid(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare f public.faxina_payments;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.faxina_payments set pro_paid_at = now(), done_at = coalesce(done_at, now()), status = case status when 'liberar' then 'liberada' else status end
  where id = p_id and pro_due > 0 and pro_paid_at is null and status in ('liberar', 'devolvida') returning * into f;
  if not found then raise exception 'ja_pago'; end if;
  perform public.push_queue('pagamento', f.pro, null, 'O Lustrei fez o seu Pix', 'R$ ' || replace(to_char(f.pro_due, 'FM999990.00'), '.', ',') || ' da sua faxina. Confira no seu banco.', '/diarista/eu', 'pix-' || f.id);
  perform public.push_kick();
end $$;

/** O Stripe não tinha saldo e o João devolveu por fora. */
create or replace function public.admin_app_refunded(p_id uuid, p_kind text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_kind = 'express' then perform public.express_pay_refunded(p_id, '');
  else perform public.pay_done(p_id, '', 'por_fora', ''); end if;
end $$;

create or replace function public.pay_kick() returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if public.pay_tick() = 0 then return; end if;
  perform net.http_post(url := 'https://lustrei.com.br/api/garantia', body := '{"faxinas":true}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-lustrei-hook', (select value ->> 'token' from public.app_secrets where name = 'email_hook')),
    timeout_milliseconds := 30000);
exception when others then
  raise warning 'pay_kick: %', sqlerrm;
end $$;
select cron.schedule('lustrei-faxina-paga', '2-59/10 * * * *', 'select public.pay_kick()');

-- 4. Passou a faxina paga para uma amiga: a amiga recebe, e por isso precisa ter conta.
create or replace function public.pay_follow_owner() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from public.faxina_payments f where f.request_id = new.request_id and f.status = 'paga') then
    if not public.pay_pro_ready(new.owner) then raise exception 'amiga_sem_conta'; end if;
    update public.faxina_payments set pro = new.owner where request_id = new.request_id and status = 'paga';
  end if;
  return new;
end $$;
drop trigger if exists jobs_pay_owner on public.jobs;
create trigger jobs_pay_owner before update of owner on public.jobs for each row
  when (new.owner is distinct from old.owner and new.request_id is not null) execute function public.pay_follow_owner();

-- 5. As telas e os avisos sabem que já está pago.
select pg_temp.troca('public.request_status(uuid,uuid)', $a$'created_at', b.created_at, 'pro', public.pro_card(bp))$a$, $b$'created_at', b.created_at, 'pro', public.pro_card(bp), 'app', public.pay_app_price(r, b.price, b.owner))$b$);
select pg_temp.troca('public.request_status(uuid,uuid)', $a$    'business', r.business_id is not null,$a$, $b$    'payment', (select jsonb_build_object('status', f.status, 'price', f.price, 'refund', f.price - f.penalty, 'penalty', f.penalty, 'method', f.method, 'paid_at', f.paid_at)
      from public.faxina_payments f where f.request_id = r.id and f.status <> 'pendente'),
    'business', r.business_id is not null,$b$);
select pg_temp.troca('public.email_request_data(uuid)', $a$    'automatico', public.auto_on(r.id),$a$, $b$    'automatico', public.auto_on(r.id),
    'pago_app', coalesce(current_setting('lustrei.pago', true), '') = '1' or exists (select 1 from public.faxina_payments f where f.request_id = r.id and f.status in ('paga', 'liberar', 'liberada')),$b$);
select pg_temp.troca('public.job_done(uuid)', $a$pro || ' terminou. Toque para ver e pagar pelo Pix.'$a$, $b$pro || case when exists (select 1 from public.faxina_payments f where f.request_id = j.request_id and f.status in ('paga', 'liberar', 'liberada')) then ' terminou. Toque para ver e avaliar.' else ' terminou. Toque para ver e pagar pelo Pix.' end$b$);
select pg_temp.troca('public.job_reminders()', $a$'date', j.date, 'client_report', j.client_report)$a$, $b$'date', j.date, 'client_report', j.client_report,
                                          'pago_app', exists (select 1 from public.faxina_payments f where f.request_id = j.request_id and f.status in ('paga', 'liberar', 'liberada')))$b$);

/** As faxinas dela que a cliente já pagou no app, com o que ela recebe. */
create or replace function public.my_job_payments() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(j.id, jsonb_build_object('status', f.status, 'amount', case when f.status = 'paga' then f.pro_amount else f.pro_due end, 'method', f.method, 'paid_at', f.pro_paid_at, 'by', greatest(j.date + 3, public.pay_lands_on(f.method, f.paid_at)))), '{}'::jsonb)
  from public.jobs j join public.faxina_payments f on f.request_id = j.request_id
  where j.owner = auth.uid() and f.pro = auth.uid() and f.status in ('paga', 'liberar', 'liberada');
$$;

-- Pagou no app o preço cheio: o desconto de indicação fica guardado para uma faxina paga direto.
select pg_temp.troca('public.promo_job_new()', $a$r.business_id is not null) then return new; end if;$a$,
$b$r.business_id is not null) then return new; end if;
  if coalesce(current_setting('lustrei.pago', true), '') = '1' or exists (select 1 from public.faxina_payments f where f.request_id = new.request_id and f.status = 'paga') then return new; end if;$b$);

-- 6. "O Lustrei escolhe por mim": com pagamento no app, a faxina só fica marcada depois que ela paga.
select pg_temp.troca('public.auto_step(uuid,timestamptz,boolean)', $a$      select p.* into pro from public.bids b join public.profiles p on p.id = b.owner where b.id = a.bid_id;
      begin$a$, $b$      select p.* into pro from public.bids b join public.profiles p on p.id = b.owner where b.id = a.bid_id;
      if r.business_id is null and public.pay_pro_ready(pro.id) then
        if public.automation_first('auto_pagar', r.id || ':' || a.bid_id) then
          update public.booking_requests set expires_at = greatest(expires_at, least(last_call, p_now + interval '12 hours')) where id = r.id;
          perform public.enqueue_email('auto_pagar', r.id || ':' || a.bid_id, public.request_client_email(r.id),
            public.email_request_data(r.id) || jsonb_build_object('diarista_primeiro', public.first_name(pro.name), 'preco', public.pay_app_price(r, a.price, pro.id) -> 'pix'));
          perform public.push_queue('auto', null, r.id, 'Falta pagar para marcar com ' || public.first_name(pro.name),
            'Toque para pagar no Pix ou no cartão. Ela só recebe depois da faxina.', '/pedido/' || r.id, 'resposta-' || r.id);
        end if;
        return 'espera';
      end if;
      begin$b$);

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'pay_pro_ready', 'pay_app_price', 'express_app_price', 'express_pay_start', 'express_pay_session', 'express_pay_paid', 'express_pay_due', 'express_pay_refunded', 'pay_kick', 'pay_follow_owner', 'my_job_payments', 'pay_tick',
    'pay_due', 'pay_done', 'pay_lands_on', 'set_app_pay', 'my_payout', 'admin_app_payments', 'admin_app_paid', 'admin_app_refunded')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('my_job_payments', 'set_app_pay', 'my_payout', 'admin_app_payments', 'admin_app_paid', 'admin_app_refunded') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
