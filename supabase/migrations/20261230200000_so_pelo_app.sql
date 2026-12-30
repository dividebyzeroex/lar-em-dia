-- Toda faxina pedida no Lustrei é paga pela aplicação, com preço fechado. Ninguém paga direto à diarista.
-- (Com pay_in_app = 0 no painel, volta ao jeito antigo.)

create or replace function pg_temp.troca(p_fn regprocedure, p_de text, p_por text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(p_fn), chr(13), '');
begin
  p_de := replace(p_de, chr(13), '');
  p_por := replace(p_por, chr(13), '');
  if (length(d) - length(replace(d, p_de, ''))) / length(p_de) <> 1 then raise exception 'trecho não achado em %: %', p_fn, left(p_de, 60); end if;
  execute replace(d, p_de, p_por);
end $$;

-- 1. Vale para todas as diaristas com chave Pix. O aceite da taxa é o aceite dos termos novos (item 4).
create or replace function public.pay_pro_ready(p_pro uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.setting_int('pay_in_app', 0) = 1 and exists (select 1 from public.profiles p where p.id = p_pro and trim(coalesce(p.pix_key, '')) <> '');
$$;

-- 2. O acréscimo do dia é o de quando a cliente pediu: o preço não muda enquanto ela decide.
select pg_temp.troca('public.pay_quote(public.booking_requests,numeric,uuid,text)', 'ahead integer := r.date - public.today_br();',
  'ahead integer := r.date - coalesce((r.created_at at time zone ''America/Sao_Paulo'')::date, public.today_br());');
select pg_temp.troca('public.express_app_price(public.express_searches,numeric,uuid)', 'r.date := s.date; r.service_id := s.service_id;', 'r.date := s.date; r.service_id := s.service_id; r.created_at := s.created_at;');
select pg_temp.troca('public.express_pay_start(uuid,uuid,uuid,text,text,text,text,text)', 'r.date := s.date; r.service_id := s.service_id;', 'r.date := s.date; r.service_id := s.service_id; r.created_at := s.created_at;');

-- 3. Nenhuma faxina fica marcada sem pagamento, por nenhum caminho. Empresas também pagam a faxina no app.
select pg_temp.troca('public.accept_bid(uuid,uuid,uuid)', $a$  if not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;$a$, $b$  if not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  if public.setting_int('pay_in_app', 0) = 1 and coalesce(current_setting('lustrei.app_ok', true), '') <> '1' and coalesce(current_setting('lustrei.pago', true), '') <> '1' then raise exception 'pague_no_app'; end if;$b$);
select pg_temp.troca('public.admin_accept_bid(uuid,uuid,uuid)', $a$  if not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;$a$, $b$  if not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  if public.setting_int('pay_in_app', 0) = 1 then raise exception 'pague_no_app'; end if;$b$);
select pg_temp.troca('public.pay_start(uuid,uuid,uuid,text)', $a$    perform set_config('lustrei.taxa_ok', '1', true);$a$, $b$    perform set_config('lustrei.taxa_ok', '1', true);
    perform set_config('lustrei.app_ok', '1', true);$b$);
select pg_temp.troca('public.pay_paid(uuid,text,text,uuid)', $a$    perform set_config('lustrei.taxa_ok', '1', true);$a$, $b$    perform set_config('lustrei.taxa_ok', '1', true);
    perform set_config('lustrei.app_ok', '1', true);$b$);
select pg_temp.troca('public.fee_start(uuid,uuid,uuid)', $a$    perform set_config('lustrei.taxa_ok', '1', true);$a$, $b$    perform set_config('lustrei.taxa_ok', '1', true);
    perform set_config('lustrei.app_ok', '1', true);$b$);
select pg_temp.troca('public.express_pay_start(uuid,uuid,uuid,text,text,text,text,text)', $a$    perform public.express_close($a$, $b$    perform set_config('lustrei.app_ok', '1', true);
    perform public.express_close($b$);
select pg_temp.troca('public.pay_start(uuid,uuid,uuid,text)', $a$  if r.business_id is not null then return jsonb_build_object('off', true); end if;$a$,
$b$  if exists (select 1 from public.request_fees x where x.request_id = r.id and x.status = 'pendente') and not public.fee_waived(r.id) then raise exception 'taxa_pendente'; end if;$b$);
select pg_temp.troca('public.pay_app_price(public.booking_requests,numeric,uuid)', 'if r.business_id is not null or not public.pay_pro_ready(p_pro)', 'if not public.pay_pro_ready(p_pro)');
-- Diarista fixa marcava faxinas sem pagamento: fica parada enquanto tudo é pago pelo app.
select pg_temp.troca('public.fixed_client(uuid,uuid)', $a$'invite', case when p.id is not null$a$, $b$'invite', case when public.setting_int('pay_in_app', 0) = 0 and p.id is not null$b$);
select pg_temp.troca('public.fixed_invite(uuid,uuid,integer,date,text)', $a$  if p_every not in (7, 14) then$a$, $b$  if public.setting_int('pay_in_app', 0) = 1 then raise exception 'fixa_pausada'; end if;
  if p_every not in (7, 14) then$b$);

-- 4. Só manda preço quem aceitou os termos com a taxa e tem chave Pix para receber.
create or replace function public.pro_rules_ok() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is distinct from new.owner or public.setting_int('pay_in_app', 0) <> 1 then return new; end if;
  if not exists (select 1 from public.terms_acceptances t where t.user_id = new.owner and t.kind = 'diarista' and t.version >= '2026-12-30') then raise exception 'aceite_regras'; end if;
  if not exists (select 1 from public.profiles p where p.id = new.owner and trim(coalesce(p.pix_key, '')) <> '') then raise exception 'sem_pix'; end if;
  return new;
end $$;
revoke all on function public.pro_rules_ok() from public, anon, authenticated;
drop trigger if exists bids_rules on public.bids;
create trigger bids_rules before insert or update of price, status on public.bids for each row when (new.status = 'ativo') execute function public.pro_rules_ok();
drop trigger if exists express_offers_rules on public.express_offers;
create trigger express_offers_rules before insert or update of price, status on public.express_offers for each row when (new.status = 'ativa') execute function public.pro_rules_ok();

-- 5. Acabou a faxina: a parte dela entra na lista assim que a cliente confirma, ou 24 horas depois. Recebe quando o dinheiro cai: Pix em até 3 dias úteis depois da faxina, cartão em cerca de 30 dias.
create or replace function public.biz_add(p_day date, p_days integer) returns date
language sql immutable set search_path to 'public' as $$
  select max(d) from (select d::date as d from generate_series(p_day + 1, p_day + p_days + 6, interval '1 day') d where extract(isodow from d) < 6 order by d limit p_days) x;
$$;
create or replace function public.pay_lands_on(p_method text, p_paid timestamptz) returns date
language sql stable set search_path to 'public' as $$
  select case when p_method = 'card' then (p_paid at time zone 'America/Sao_Paulo')::date + 31 else public.biz_add((p_paid at time zone 'America/Sao_Paulo')::date, 2) end;
$$;
revoke all on function public.biz_add(date, integer) from public, anon, authenticated;
select pg_temp.troca('public.pay_tick()', $a$    and (j.date + j.end_time::time) at time zone 'America/Sao_Paulo' < now() - interval '24 hours';$a$,
$b$    and (j.client_report = 'feita' or (j.date + j.end_time::time) at time zone 'America/Sao_Paulo' < now() - interval '24 hours');$b$);
select pg_temp.troca('public.my_job_payments()', $a$'by', greatest(j.date + 3, public.pay_lands_on(f.method, f.paid_at))$a$, $b$'by', greatest(public.biz_add(j.date, 3), public.pay_lands_on(f.method, f.paid_at) + 1), 'price', f.price$b$);

-- 6. "Ela me cobrou por fora": segura o Pix da diarista até o João conferir.
alter table public.faxina_payments add column if not exists hold_at timestamptz;
alter table public.faxina_payments add column if not exists hold_note text;
alter table public.faxina_payments_old add column if not exists hold_at timestamptz;
alter table public.faxina_payments_old add column if not exists hold_note text;

create or replace function public.client_charged_outside(p_id uuid, p_token uuid, p_note text) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare r public.booking_requests; f public.faxina_payments;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then raise exception 'nao_encontrado'; end if;
  select * into f from public.faxina_payments where request_id = r.id and status in ('paga', 'liberar', 'liberada') for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if f.hold_at is not null then return true; end if;
  update public.faxina_payments set hold_at = now(), hold_note = nullif(left(trim(coalesce(p_note, '')), 300), '') where id = f.id;
  perform public.enqueue_email('admin_cobrou_fora', f.id::text, 'contato@lustrei.com.br', jsonb_build_object(
    'cliente', public.first_name(r.name), 'diarista', (select p.name from public.profiles p where p.id = f.pro), 'data', r.date, 'recado', left(trim(coalesce(p_note, '')), 300), 'ja_pago', f.pro_paid_at is not null));
  return true;
end $$;
revoke all on function public.client_charged_outside(uuid, uuid, text) from public;
grant execute on function public.client_charged_outside(uuid, uuid, text) to anon, authenticated, service_role;

create or replace function public.admin_app_unhold(p_id uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.faxina_payments set hold_at = null where id = p_id;
end $$;
revoke all on function public.admin_app_unhold(uuid) from public, anon;
grant execute on function public.admin_app_unhold(uuid) to authenticated, service_role;

select pg_temp.troca('public.admin_app_paid(uuid)', 'where id = p_id and pro_due > 0 and pro_paid_at is null', 'where id = p_id and hold_at is null and pro_due > 0 and pro_paid_at is null');
select pg_temp.troca('public.admin_app_payments()', $a$'date', r.date, 'amount', f.pro_due, 'price', f.price$a$, $b$'date', r.date, 'held', f.hold_at is not null, 'held_note', f.hold_note, 'client_phone', r.phone, 'due', greatest(public.biz_add(r.date, 3), public.pay_lands_on(f.method, f.paid_at) + 1), 'amount', case when f.status = 'paga' then f.pro_amount else f.pro_due end, 'price', f.price$b$);
select pg_temp.troca('public.admin_app_payments()', $a$      where f.pro_due > 0 and f.pro_paid_at is null and f.status in ('liberar', 'devolvida')), '[]'::jsonb),$a$,
$b$      where f.pro_paid_at is null and ((f.pro_due > 0 and f.status in ('liberar', 'devolvida')) or (f.hold_at is not null and f.status = 'paga'))), '[]'::jsonb),$b$);
select pg_temp.troca('public.admin_app_payments()', $a$'pros_on', (select count(*) from public.pro_app_pay a where public.pay_pro_ready(a.pro))$a$, $b$'pros_on', (select count(*) from public.profiles p where trim(coalesce(p.pix_key, '')) <> '')$b$);
select pg_temp.troca('public.request_status(uuid,uuid)', $a$'method', f.method, 'paid_at', f.paid_at)$a$, $b$'method', f.method, 'paid_at', f.paid_at, 'held', f.hold_at is not null)$b$);

-- 7. O Stripe não conseguiu devolver: avisa o João na primeira falha.
create or replace function public.pay_done(p_id uuid, p_transfer text, p_refund text, p_error text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  if coalesce(p_error, '') <> '' then
    update public.faxina_payments set attempts = attempts + 1, last_error = left(p_error, 300) where id = p_id returning attempts into n;
    if n = 1 then perform public.enqueue_email('admin_devolver', p_id::text, 'contato@lustrei.com.br', '{}'::jsonb); end if;
    return;
  end if;
  update public.faxina_payments set status = 'devolvida', refund_id = coalesce(nullif(p_refund, ''), refund_id), done_at = now(),
    last_error = null, pro_due = round(penalty * pro_amount / price, 2)
  where id = p_id and status = 'devolver';
end $$;

-- 8. Avisos e "escolher por mim" usam o valor final, o mesmo da tela de pagar.
create or replace function public.final_price(r public.booking_requests, p_lance numeric) returns numeric
language sql stable security definer set search_path to 'public' as $$
  select case when public.setting_int('pay_in_app', 0) = 1 then (public.pay_quote(r, p_lance, null, 'pix') ->> 'price')::numeric else p_lance end;
$$;
revoke all on function public.final_price(public.booking_requests, numeric) from public, anon, authenticated;
select pg_temp.troca('public.auto_step(uuid,timestamptz,boolean)', 'x where x.price <= a.max_price order by', 'x where public.final_price(r, x.price) <= a.max_price order by');
select pg_temp.troca('public.auto_step(uuid,timestamptz,boolean)', 'select min(x.price) into lowest', 'select min(public.final_price(r, x.price)) into lowest');
select pg_temp.troca('public.auto_step(uuid,timestamptz,boolean)', $a$'preco', a.price, 'ate'$a$, $b$'preco', public.final_price(r, a.price), 'no_app', public.setting_int('pay_in_app', 0) = 1, 'ate'$b$);
select pg_temp.troca('public.auto_step(uuid,timestamptz,boolean)', $a$    'R$ ' || replace(replace(a.price::text, '.00', ''), '.', ',') || '. Se quiser trocar, toque até as ' || to_char(a.confirm_at at time zone 'America/Sao_Paulo', 'HH24:MI') || '.',$a$,
$b$    'R$ ' || replace(replace(public.final_price(r, a.price)::numeric(10,2)::text, '.00', ''), '.', ',') || case when public.setting_int('pay_in_app', 0) = 1 then '. Toque para pagar e marcar, ou para trocar.' else '. Se quiser trocar, toque até as ' || to_char(a.confirm_at at time zone 'America/Sao_Paulo', 'HH24:MI') || '.' end,$b$);
select pg_temp.troca('public.auto_step(uuid,timestamptz,boolean)', $a$      if r.business_id is null and public.pay_pro_ready(pro.id) then$a$, $b$      if public.pay_pro_ready(pro.id) then$b$);
select pg_temp.troca('public.express_tell(uuid)', $a$'valor', o.price,$a$, $b$'valor', coalesce((public.express_app_price(s, o.price, o.owner) ->> 'pix')::numeric, o.price),$b$);
select pg_temp.troca('public.express_tell(uuid)', $a$to_char(o.price, 'FM999990.00')$a$, $b$to_char(coalesce((public.express_app_price(s, o.price, o.owner) ->> 'pix')::numeric, o.price), 'FM999990.00')$b$);
select pg_temp.troca('public.express_tick(timestamptz)', $a$'valor', o.price,$a$, $b$'valor', coalesce((public.express_app_price(s, o.price, o.owner) ->> 'pix')::numeric, o.price),$b$);
-- Nos e-mails da faxina marcada: quanto a cliente pagou e quanto a diarista recebe.
select pg_temp.troca('public.express_pay_paid(uuid,text,text)', $a$    perform set_config('lustrei.pago', '1', true);$a$, $b$    perform set_config('lustrei.pago', '1', true);
    perform set_config('lustrei.preco', f.price::text, true);
    perform set_config('lustrei.dela', f.pro_amount::text, true);$b$);
select pg_temp.troca('public.email_request_data(uuid)', $a$    'automatico', public.auto_on(r.id),$a$, $b$    'automatico', public.auto_on(r.id),
    'preco_cliente', coalesce((select f.price from public.faxina_payments f where f.request_id = r.id and f.status in ('paga', 'liberar', 'liberada')), nullif(current_setting('lustrei.preco', true), '')::numeric),
    'preco_diarista', coalesce((select f.pro_amount from public.faxina_payments f where f.request_id = r.id and f.status in ('paga', 'liberar', 'liberada')), nullif(current_setting('lustrei.dela', true), '')::numeric),$b$);
