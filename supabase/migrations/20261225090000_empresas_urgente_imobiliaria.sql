-- Plano para empresas, faxina urgente e limpeza para imobiliárias.
-- Taxa por pedido: combinada ao pedir, cobrada só quando a cliente escolhe a diarista, devolvida se a faxina não acontecer.

-- ---------- Ajustes ----------
alter table public.app_settings drop constraint app_settings_key_check;
alter table public.app_settings add constraint app_settings_key_check check (key = any (array['trial_days', 'referral_trial_days', 'referral_cash', 'plan_price', 'job_mail_auto',
  'fee_urgente', 'fee_imobiliaria', 'biz_temporada', 'biz_negocio', 'biz_trial_days']));
insert into public.app_settings (key, value) values ('fee_urgente', 20), ('fee_imobiliaria', 40), ('biz_temporada', 49), ('biz_negocio', 99), ('biz_trial_days', 0)
on conflict (key) do nothing;

alter table public.terms_acceptances drop constraint terms_acceptances_kind_check;
alter table public.terms_acceptances add constraint terms_acceptances_kind_check check (kind = any (array['diarista', 'cliente', 'parceiro', 'pedido', 'empresa']));

-- ---------- Tabelas (só as funções e o servidor acessam) ----------
create table public.business_accounts (
  id uuid primary key references public.client_accounts(id) on delete cascade,
  kind text not null check (kind in ('temporada', 'negocio', 'imobiliaria')),
  name text not null check (char_length(name) between 2 and 80),
  doc text not null default '' check (doc ~ '^(\d{11}|\d{14})?$'),
  contact_name text not null check (char_length(contact_name) between 2 and 80),
  phone text not null check (char_length(phone) between 10 and 20),
  trial_ends_at timestamptz,
  paid_until date,
  cancel_at date,
  payment_issue text,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  quantity integer not null default 0,
  blocked_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.business_places (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_accounts(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  neighborhood text not null check (char_length(neighborhood) between 2 and 60),
  address text not null check (char_length(address) between 5 and 200),
  details jsonb not null default '{}',
  notes text not null default '' check (char_length(notes) <= 200),
  home_id uuid references public.homes(id) on delete set null,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index business_places_owner on public.business_places (business_id) where removed_at is null;
create table public.business_payments (
  ref text primary key,
  business_id uuid references public.business_accounts(id) on delete set null,
  amount integer not null,
  method text not null,
  paid_until date not null,
  created_at timestamptz not null default now()
);
create index business_payments_owner on public.business_payments (business_id);

alter table public.booking_requests
  add column business_id uuid references public.business_accounts(id) on delete set null,
  add column place_id uuid references public.business_places(id) on delete set null;
create index booking_requests_business on public.booking_requests (business_id) where business_id is not null;
create index booking_requests_place on public.booking_requests (place_id) where place_id is not null;

create table public.request_fees (
  id uuid primary key default gen_random_uuid(),
  request_id uuid unique references public.booking_requests(id) on delete set null,
  kind text not null check (kind in ('urgente', 'imobiliaria')),
  amount integer not null check (amount > 0),
  status text not null default 'pendente' check (status in ('pendente', 'paga', 'dispensada', 'devolver', 'devolvida')),
  bid_id uuid,
  session_id text,
  payment_intent text,
  paid_at timestamptz,
  refund_reason text,
  refund_id text,
  refunded_at timestamptz,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);
create index request_fees_status on public.request_fees (status);

alter table public.business_accounts enable row level security;
alter table public.business_places enable row level security;
alter table public.business_payments enable row level security;
alter table public.request_fees enable row level security;
revoke all on public.business_accounts, public.business_places, public.business_payments, public.request_fees from anon, authenticated;

-- O modo de entrar e o combinado de cada local ficam na casa dele; apagou o local, apaga junto.
create function public.place_gone() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  delete from public.homes where id = old.home_id;
  return null;
end $$;
create trigger business_places_gone after delete on public.business_places for each row execute function public.place_gone();

-- Conta apagada: os pedidos ficam no histórico, sem a empresa e o local (soltos de uma vez só).
create function public.business_gone() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  update public.booking_requests set business_id = null, place_id = null where business_id = old.id;
  return old;
end $$;
create trigger business_accounts_gone before delete on public.business_accounts for each row execute function public.business_gone();

-- Datas da diarista fixa de uma empresa continuam sendo da empresa.
create function public.copy_business() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.plan_id is not null and new.business_id is null then
    select r.business_id, r.place_id into new.business_id, new.place_id
    from public.fixed_plans f join public.booking_requests r on r.id = f.origin_request where f.id = new.plan_id;
  end if;
  return new;
end $$;
create trigger requests_copy_business before insert on public.booking_requests for each row when (new.plan_id is not null) execute function public.copy_business();

-- A equipe escolheu a diarista pela cliente: a taxa que ainda não foi paga deixa de valer.
create function public.fee_waive_on_close() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  update public.request_fees set status = 'dispensada' where request_id = new.id and status = 'pendente';
  return null;
end $$;
create trigger requests_fee_close after update of status on public.booking_requests for each row
  when (new.status <> 'aberto' and old.status = 'aberto') execute function public.fee_waive_on_close();

-- ---------- Empresas ----------
create function public.business_active(b public.business_accounts) returns boolean language sql stable set search_path to 'public' as $$
  select b.blocked_at is null and (b.kind = 'imobiliaria' or coalesce(b.trial_ends_at > now(), false) or coalesce(b.paid_until >= public.today_br(), false));
$$;
create function public.business_data(p_business uuid) returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('empresa', b.name, 'tipo', b.kind, 'contato', public.first_name(b.contact_name), 'nome_contato', b.contact_name,
    'telefone', b.phone, 'email', coalesce(public.user_email(b.id), ''), 'pago_ate', b.paid_until, 'teste_ate', b.trial_ends_at,
    'mensal', case b.kind when 'temporada' then public.setting_int('biz_temporada', 49) when 'negocio' then public.setting_int('biz_negocio', 99) end,
    'por_limpeza', case when b.kind = 'imobiliaria' then public.setting_int('fee_imobiliaria', 40) end)
  from public.business_accounts b where b.id = p_business;
$$;

create function public.save_business(p_kind text, p_name text, p_doc text, p_contact text, p_phone text) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare
  b public.business_accounts;
  v_doc text := public.digits(p_doc);
  days integer := public.setting_int('biz_trial_days', 0);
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
end $$;

create function public.save_business_place(p_id uuid, p_name text, p_neighborhood text, p_address text, p_details jsonb, p_access text, p_notes text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare
  b public.business_accounts;
  l public.business_places;
  v_home uuid;
begin
  select * into b from public.business_accounts where id = auth.uid() for update;
  if not found then raise exception 'sem_empresa'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 60 then raise exception 'local_nome'; end if;
  if char_length(trim(coalesce(p_neighborhood, ''))) not between 2 and 60 then raise exception 'local_bairro'; end if;
  if not public.address_ok(p_address) then raise exception 'endereco_incompleto'; end if;
  if p_id is null then
    if (select count(*) from public.business_places where business_id = b.id and removed_at is null) >= 100 then raise exception 'local_limite'; end if;
    insert into public.homes (client_user, neighborhood, access) values (null, trim(p_neighborhood), left(trim(coalesce(p_access, '')), 300)) returning id into v_home;
    insert into public.business_places (business_id, name, neighborhood, address, details, notes, home_id)
    values (b.id, trim(p_name), trim(p_neighborhood), trim(p_address), public.clean_details(p_details), left(trim(coalesce(p_notes, '')), 200), v_home) returning * into l;
    return l.id;
  end if;
  update public.business_places set name = trim(p_name), neighborhood = trim(p_neighborhood), address = trim(p_address), details = public.clean_details(p_details),
    notes = left(trim(coalesce(p_notes, '')), 200)
  where id = p_id and business_id = b.id and removed_at is null returning * into l;
  if not found then raise exception 'local_nao_encontrado'; end if;
  update public.homes set access = left(trim(coalesce(p_access, '')), 300), neighborhood = l.neighborhood, updated_at = now() where id = l.home_id;
  return l.id;
end $$;

create function public.remove_business_place(p_id uuid) returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  update public.business_places set removed_at = now() where id = p_id and business_id = auth.uid() and removed_at is null;
  return found;
end $$;

create function public.my_business() returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'kind', b.kind, 'name', b.name, 'doc', b.doc, 'contact_name', b.contact_name, 'phone', b.phone,
    'active', public.business_active(b), 'blocked', b.blocked_at is not null, 'trial_ends_at', b.trial_ends_at, 'paid_until', b.paid_until,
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
$$;

create function public.business_request(p_place uuid, p_date date, p_start text, p_service text, p_notes text, p_fee integer) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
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
  if not public.business_active(b) then raise exception 'plano_empresa'; end if;
  select * into l from public.business_places where id = p_place and business_id = b.id and removed_at is null;
  if not found then raise exception 'local_nao_encontrado'; end if;
  fee := case when b.kind = 'imobiliaria' then public.setting_int('fee_imobiliaria', 40) else 0 end;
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
  if fee > 0 then insert into public.request_fees (request_id, kind, amount) values ((v ->> 'id')::uuid, 'imobiliaria', fee); end if;
  return v;
end $$;

-- Pagamento confirmado pelo Stripe (o mesmo aviso repetido não conta de novo). Sem data: Pix, um mês a mais.
create function public.business_paid(p_business uuid, p_ref text, p_amount integer, p_method text, p_until date) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare
  b public.business_accounts;
  v_until date;
begin
  select * into b from public.business_accounts where id = p_business for update;
  if not found then return false; end if;
  v_until := coalesce(p_until, (greatest(public.today_br(), b.paid_until, (b.trial_ends_at at time zone 'America/Sao_Paulo')::date) + interval '1 month')::date);
  insert into public.business_payments (ref, business_id, amount, method, paid_until) values (p_ref, b.id, p_amount, p_method, v_until) on conflict do nothing;
  if not found then return false; end if;
  update public.business_accounts set paid_until = greatest(paid_until, v_until), payment_issue = null where id = b.id;
  if (select count(*) from public.business_payments where business_id = b.id) = 1 then
    perform public.enqueue_email('empresa_ativa', b.id::text, public.user_email(b.id), public.business_data(b.id));
    perform public.enqueue_email('admin_empresa_pagou', b.id::text, public.admin_inbox(), public.business_data(b.id) || jsonb_build_object('valor', p_amount / 100.0));
  end if;
  return true;
end $$;

create function public.business_issue(p_business uuid, p_ref text, p_text text) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  update public.business_accounts set payment_issue = left(p_text, 300) where id = p_business;
  if found then perform public.enqueue_email('empresa_falha', p_ref, public.user_email(p_business), public.business_data(p_business) || jsonb_build_object('motivo', p_text)); end if;
end $$;

-- ---------- Taxa por pedido ----------
-- Antes de cobrar: ensaia a escolha inteira e desfaz, para ninguém pagar por uma diarista que não pode mais.
create function public.fee_start(p_id uuid, p_token uuid, p_bid uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  f public.request_fees;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  select * into f from public.request_fees where request_id = r.id;
  if f.id is null or f.status <> 'pendente' then return jsonb_build_object('free', true); end if;
  begin
    perform set_config('lustrei.taxa_ok', '1', true);
    perform public.accept_bid(p_id, p_token, p_bid);
    raise exception 'ensaio_ok';
  exception when others then
    if sqlerrm <> 'ensaio_ok' then raise exception '%', sqlerrm; end if;
  end;
  return jsonb_build_object('free', false, 'amount', f.amount, 'kind', f.kind, 'session', f.session_id, 'date', r.date,
    'email', coalesce(public.request_client_email(r.id), ''));
end $$;

create function public.fee_paid(p_request uuid, p_session text, p_intent text, p_bid uuid) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  f public.request_fees;
begin
  select * into r from public.booking_requests where id = p_request for update;
  select * into f from public.request_fees where request_id = p_request for update;
  if f.id is null then return jsonb_build_object('result', 'duplicada'); end if;
  if f.session_id = p_session and f.status in ('paga', 'devolver', 'devolvida') then return jsonb_build_object('result', 'repetida'); end if;
  -- Pagou duas vezes, ou a equipe já tinha liberado: quem chamou devolve este pagamento.
  if f.status <> 'pendente' then return jsonb_build_object('result', 'duplicada'); end if;
  update public.request_fees set status = 'paga', session_id = p_session, payment_intent = p_intent, bid_id = p_bid, paid_at = now() where id = f.id;
  if not public.request_is_open(r) then
    update public.request_fees set status = 'devolver', refund_reason = 'O pedido já tinha encerrado.' where id = f.id;
    return jsonb_build_object('result', 'devolver');
  end if;
  begin
    perform public.accept_bid(r.id, r.client_token, p_bid);
    return jsonb_build_object('result', 'aceita', 'token', r.client_token);
  exception when others then
    raise warning 'fee_paid %: %', r.id, sqlerrm;
  end;
  perform public.enqueue_email('taxa_escolha', r.id::text, public.request_client_email(r.id), public.email_request_data(r.id) || jsonb_build_object('valor', f.amount));
  return jsonb_build_object('result', 'escolher');
end $$;

create function public.fee_refunded(p_id uuid, p_refund text, p_error text) returns void language plpgsql security definer set search_path to 'public' as $$
declare f public.request_fees;
begin
  if coalesce(p_error, '') = '' then
    update public.request_fees set status = 'devolvida', refund_id = p_refund, refunded_at = now() where id = p_id and status = 'devolver' returning * into f;
    if found then
      perform public.enqueue_email('taxa_devolvida', f.id::text, public.request_client_email(f.request_id),
        public.email_request_data(f.request_id) || jsonb_build_object('valor', f.amount, 'motivo', f.refund_reason));
    end if;
    return;
  end if;
  update public.request_fees set attempts = attempts + 1 where id = p_id and status = 'devolver' returning * into f;
  if f.attempts = 3 then
    perform public.enqueue_email('admin_taxa_erro', f.id::text, public.admin_inbox(), jsonb_build_object('valor', f.amount, 'motivo', left(p_error, 200)));
  end if;
end $$;

-- A cada 10 minutos: a faxina não aconteceu, a taxa volta. E lembra a empresa que paga por Pix.
create function public.fees_tick() returns integer language plpgsql security definer set search_path to 'public' as $$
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
    where x.kind <> 'imobiliaria' and x.stripe_subscription_id is null and x.blocked_at is null and x.paid_until between public.today_br() and public.today_br() + 3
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
end $$;

-- ---------- Painel ----------
create function public.admin_business() returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare m timestamptz := date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object(
    'month_plans', coalesce((select sum(amount) from public.business_payments where created_at >= m), 0) / 100.0,
    'month_urgent', coalesce((select sum(amount) from public.request_fees where kind = 'urgente' and status = 'paga' and paid_at >= m), 0),
    'month_agency', coalesce((select sum(amount) from public.request_fees where kind = 'imobiliaria' and status = 'paga' and paid_at >= m), 0),
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'kind', b.kind, 'name', b.name, 'contact', b.contact_name, 'phone', b.phone,
        'email', coalesce(public.user_email(b.id), ''), 'active', public.business_active(b), 'blocked', b.blocked_at is not null, 'trial_ends_at', b.trial_ends_at,
        'paid_until', b.paid_until, 'cancel_at', b.cancel_at, 'subscribed', b.stripe_subscription_id is not null, 'issue', coalesce(b.payment_issue, ''),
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
end $$;

create function public.admin_business_set(p_id uuid, p_days integer, p_blocked boolean) returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_days is not null and p_days not between 1 and 365 then raise exception 'dias_invalidos'; end if;
  update public.business_accounts set
    trial_ends_at = case when p_days is null then trial_ends_at else greatest(now(), trial_ends_at, (paid_until + 1)::timestamp at time zone 'America/Sao_Paulo') + p_days * interval '1 day' end,
    blocked_at = case when p_blocked is null then blocked_at when p_blocked then coalesce(blocked_at, now()) end
  where id = p_id;
  if not found then raise exception 'nao_encontrado'; end if;
  return true;
end $$;

create function public.admin_fee_set(p_id uuid, p_action text) returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_action = 'dispensar' then
    update public.request_fees set status = 'dispensada' where id = p_id and status = 'pendente';
  elsif p_action = 'devolver' then
    update public.request_fees set status = 'devolver', attempts = 0, refund_reason = coalesce(refund_reason, 'A equipe do Lustrei devolveu.') where id = p_id and status in ('paga', 'devolver');
  else raise exception 'invalido'; end if;
  if not found then raise exception 'taxa_mudou_admin'; end if;
  if p_action = 'devolver' then perform public.fees_tick(); end if;
  return true;
end $$;

-- A equipe pede no lugar da cliente: pode ser para hoje, e sem taxa.
create function public.admin_open_request(p_name text, p_phone text, p_city text, p_neighborhood text, p_address text, p_date date, p_start text, p_service text, p_size text,
  p_rooms integer, p_frequency text, p_notes text, p_details jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v jsonb;
  who text := current_setting('request.jwt.claims', true);
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  -- Sem a conta de quem é da equipe: os avisos e o histórico são da cliente.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('lustrei.negocio', '1', true);
  v := public.create_open_request(p_name, p_phone, p_city, p_neighborhood, p_address, p_date, p_start, p_service, p_size, p_rooms, p_frequency, p_notes, p_details);
  perform set_config('lustrei.negocio', '', true);
  perform set_config('request.jwt.claims', coalesce(who, ''), true);
  return v;
end $$;

-- ---------- Funções que já existiam ----------
drop function public.create_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb);
CREATE OR REPLACE FUNCTION public.create_open_request(p_name text, p_phone text, p_city text, p_neighborhood text, p_address text, p_date date, p_start text, p_service text, p_size text, p_rooms integer, p_frequency text, p_notes text, p_details jsonb DEFAULT '{}'::jsonb, p_fee integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.service_types;
  phone_digits text := public.digits(p_phone);
  start_hour int;
  new_row public.booking_requests;
  today date := public.today_br();
  -- Empresa com plano ou equipe: pode ser para hoje, sem a taxa de urgência.
  team boolean := coalesce(current_setting('lustrei.negocio', true), '') = '1';
  fee integer := public.setting_int('fee_urgente', 20);
begin
  select * into t from public.service_types where id = p_service;
  if not found then raise exception 'servico_indisponivel'; end if;
  if p_date is null or p_date < today or p_date > today + 30 or (p_date = today and p_fee is null and not team) then raise exception 'dia_indisponivel'; end if;
  if p_start !~ '^\d{2}:\d{2}$' then raise exception 'hora_invalida'; end if;
  start_hour := split_part(p_start, ':', 1)::int;
  if start_hour < 6 or start_hour > 16 then raise exception 'hora_invalida'; end if;
  if p_date = today and (p_date + p_start::time) at time zone 'America/Sao_Paulo' < now() + interval '60 minutes' then raise exception 'cedo_para_hoje'; end if;
  -- Só cobra quem viu o valor na tela. Quem está com o site antigo aberto não paga.
  if team or p_fee is null or p_date > today + 1 then fee := 0;
  elsif p_fee <> fee then raise exception 'taxa_mudou'; end if;
  if char_length(phone_digits) not between 10 and 13 then raise exception 'telefone_invalido'; end if;
  if char_length(trim(coalesce(p_city, ''))) < 2 then raise exception 'cidade_invalida'; end if;
  if (select count(*) from public.booking_requests where status = 'aberto' and expires_at > now() and public.digits(phone) = phone_digits) >= (case when team then 30 else 3 end) then
    raise exception 'limite';
  end if;
  if (select count(*) from public.booking_requests where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'limite';
  end if;

  insert into public.booking_requests (owner, name, phone, city, neighborhood, address, date, start_time, end_time, service_id, size, rooms, frequency, notes, value, status, expires_at, details, same_day)
  values (
    null, left(trim(p_name), 80), left(trim(p_phone), 20), left(trim(p_city), 60), left(trim(coalesce(p_neighborhood, '')), 60),
    left(trim(coalesce(p_address, '')), 200), p_date, p_start,
    lpad(least(start_hour + t.hours, 23)::text, 2, '0') || ':' || split_part(p_start, ':', 2),
    t.id, left(coalesce(p_size, 'Média'), 20), greatest(1, least(coalesce(p_rooms, 3), 20)),
    left(coalesce(p_frequency, 'Só uma vez'), 30), left(coalesce(p_notes, ''), 500), null, 'aberto',
    case when p_date = today then (p_date + p_start::time) at time zone 'America/Sao_Paulo' - interval '10 minutes'
      else least(now() + interval '24 hours', p_date::timestamp at time zone 'America/Sao_Paulo') end,
    public.clean_details(p_details), p_date = today
  )
  returning * into new_row;
  if fee > 0 then insert into public.request_fees (request_id, kind, amount) values (new_row.id, 'urgente', fee); end if;
  return jsonb_build_object('id', new_row.id, 'token', new_row.client_token);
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
  if coalesce(current_setting('lustrei.taxa_ok', true), '') <> '1' and exists (select 1 from public.request_fees f where f.request_id = r.id and f.status = 'pendente') then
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
    'fee', (select jsonb_build_object('kind', f.kind, 'amount', f.amount, 'status', f.status, 'started', f.session_id is not null) from public.request_fees f where f.request_id = r.id and f.status <> 'dispensada'),
    'business', r.business_id is not null,
    'place', coalesce((select l.name from public.business_places l where l.id = r.place_id), ''),
    'contact_deadline', r.contact_deadline,
    -- Pedido guardado que ficou sem dia: ela escolhe outro na mesma tela.
    'pick_day', v_status = 'expirado' and r.left_at is not null,
    'left_pro', case when r.status = 'aberto' and r.left_at is not null
                     then (select public.first_name(lp.name) from public.profiles lp where lp.id = r.left_by) end
  );
end $function$;

CREATE OR REPLACE FUNCTION public.my_requests()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'token', r.client_token,
    'date', r.date,
    'start_time', r.start_time,
    'service', t.name,
    'service_id', r.service_id,
    'neighborhood', r.neighborhood,
    'plan_id', r.plan_id,
    'status', case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end,
    'value', r.value,
    'pro_name', split_part(coalesce(p.name, ''), ' ', 1),
    'job_status', j.status,
    'reviewed', exists (select 1 from public.reviews v where v.request_id = r.id),
    'created_at', r.created_at
  ) order by r.date desc, r.created_at desc), '[]'::jsonb)
  from public.booking_requests r
  join public.service_types t on t.id = r.service_id
  left join public.profiles p on p.id = r.owner
  left join public.jobs j on j.request_id = r.id
  where r.client_user = auth.uid() and r.business_id is null;
$function$;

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
  if p_key in ('fee_urgente', 'fee_imobiliaria') and (p_value < 0 or p_value > 200) then raise exception 'taxa_invalida'; end if;
  if p_key in ('biz_temporada', 'biz_negocio') and (p_value < 10 or p_value > 1000) then raise exception 'plano_invalido'; end if;
  if p_key = 'biz_trial_days' and (p_value < 0 or p_value > 90) then raise exception 'dias_empresa_invalidos'; end if;
  if p_key not in ('trial_days', 'referral_trial_days', 'referral_cash', 'fee_urgente', 'fee_imobiliaria', 'biz_temporada', 'biz_negocio', 'biz_trial_days') then raise exception 'sem_acesso'; end if;
  -- Taxa desligada: quem ainda não pagou fica livre para escolher.
  if p_key in ('fee_urgente', 'fee_imobiliaria') and p_value = 0 then
    update public.request_fees set status = 'dispensada' where status = 'pendente' and kind = replace(p_key, 'fee_', '');
  end if;
  update public.app_settings set value = p_value, updated_at = now() where key = p_key;
  return found;
end $function$;

CREATE OR REPLACE FUNCTION public.accept_terms(p_kind text, p_version text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare meta jsonb := public.terms_request_meta();
begin
  if auth.uid() is null then raise exception 'sem_perfil'; end if;
  if p_kind not in ('diarista', 'cliente', 'parceiro', 'empresa') then raise exception 'termos_invalidos'; end if;
  if exists (select 1 from public.terms_acceptances where user_id = auth.uid() and kind = p_kind and version = p_version) then
    return true;
  end if;
  insert into public.terms_acceptances (user_id, kind, version, ip, user_agent)
  values (auth.uid(), p_kind, left(p_version, 20), meta ->> 'ip', meta ->> 'ua');
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.email_on_client_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  mail text := public.user_email(new.id);
begin
  if public.quiet() then return new; end if;
  if exists (select 1 from public.profiles where id = new.id) then return new; end if;
  perform public.enqueue_email('boas_vindas_cliente', new.id::text, mail,
    jsonb_build_object('nome', trim(new.name), 'primeiro', public.first_name(new.name)));
  perform public.enqueue_email('admin_nova_cliente', new.id::text, public.admin_inbox(),
    jsonb_build_object('nome', trim(new.name), 'email', mail, 'telefone', new.phone,
      'cidade', coalesce(new.city, ''), 'bairro', coalesce(new.neighborhood, '')));
  return new;
exception when others then
  raise warning 'email_on_client_account: %', sqlerrm;
  return new;
end $function$;

-- ---------- Quem pode chamar ----------
revoke all on function public.create_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, integer) from public;
grant execute on function public.create_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, integer) to anon, authenticated, service_role;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in (
    'place_gone', 'business_gone', 'copy_business', 'fee_waive_on_close', 'business_active', 'business_data', 'save_business', 'save_business_place', 'remove_business_place', 'my_business',
    'business_request', 'business_paid', 'business_issue', 'fee_start', 'fee_paid', 'fee_refunded', 'fees_tick', 'admin_business', 'admin_business_set', 'admin_fee_set', 'admin_open_request')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('save_business', 'save_business_place', 'remove_business_place', 'my_business', 'business_request', 'admin_business', 'admin_business_set', 'admin_fee_set', 'admin_open_request') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

select cron.schedule('lustrei-taxas', '4-59/10 * * * *', 'select public.fees_tick()');
