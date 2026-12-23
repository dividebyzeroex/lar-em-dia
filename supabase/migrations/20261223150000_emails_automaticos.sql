-- E-mails automáticos: cada acontecimento põe um e-mail na fila (email_outbox);
-- o banco chama /api/emails na hora (pg_net) e, de 15 em 15 minutos, tenta de novo
-- o que ficou para trás (pg_cron). Um e-mail sai uma vez só por (tipo, referência, destinatário).
-- Nada aqui pode travar o app: erro na fila vira só um aviso no log.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.email_outbox (
  id bigint generated always as identity primary key,
  kind text not null,
  ref text not null,
  to_email text not null,
  data jsonb not null default '{}'::jsonb,
  status text not null default 'pendente' check (status in ('pendente', 'enviando', 'enviado', 'erro')),
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz,
  unique (kind, ref, to_email)
);
create index if not exists email_outbox_pending on public.email_outbox (status, created_at) where status in ('pendente', 'enviando');
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;

-- Chave que o banco manda para /api/emails provar que é ele.
insert into public.app_secrets (name, value)
values ('email_hook', jsonb_build_object('token', encode(extensions.gen_random_bytes(24), 'hex')))
on conflict (name) do nothing;

create or replace function public.admin_inbox() returns text language sql immutable as $$ select 'contato@lustrei.com.br'::text $$;

create or replace function public.user_email(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select lower(u.email) from auth.users u
  where u.id = p_user and u.email is not null and u.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and u.email not like '%@lustrei.local';
$$;

create or replace function public.first_name(p text) returns text language sql immutable as $$
  select coalesce(nullif(split_part(trim(coalesce(p, '')), ' ', 1), ''), '')
$$;

-- Acorda o envio (assíncrono: só sai depois que a transação termina).
create or replace function public.email_kick() returns void
language plpgsql security definer set search_path = public as $$
declare
  token text;
begin
  select value ->> 'token' into token from public.app_secrets where name = 'email_hook';
  if token is null then return; end if;
  perform net.http_post(
    url := 'https://lustrei.com.br/api/emails',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-lustrei-hook', token),
    timeout_milliseconds := 30000
  );
exception when others then
  raise warning 'email_kick: %', sqlerrm;
end $$;

create or replace function public.enqueue_email(p_kind text, p_ref text, p_email text, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_email is null or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return; end if;
  insert into public.email_outbox (kind, ref, to_email, data)
  values (p_kind, p_ref, lower(p_email), coalesce(p_data, '{}'::jsonb))
  on conflict (kind, ref, to_email) do nothing;
  if found then perform public.email_kick(); end if;
exception when others then
  raise warning 'enqueue_email %: %', p_kind, sqlerrm;
end $$;

-- ---------- Dados de um pedido / faxina para os modelos ----------

create or replace function public.email_request_data(p_request uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'request_id', r.id, 'token', r.client_token,
    'cliente', trim(r.name), 'cliente_primeiro', public.first_name(r.name),
    'servico', coalesce(t.name, r.service, 'Faxina'),
    'data', r.date, 'hora', r.start_time, 'fim', r.end_time,
    'bairro', coalesce(r.neighborhood, ''), 'cidade', coalesce(r.city, ''),
    'direto', r.direct_to is not null)
  from public.booking_requests r
  left join public.service_types t on t.id = r.service_id
  where r.id = p_request;
$$;

create or replace function public.email_job_data(p_job uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(public.email_request_data(j.request_id), '{}'::jsonb) || jsonb_build_object(
    'job_id', j.id,
    'cliente', trim(j.client_name), 'cliente_primeiro', public.first_name(j.client_name),
    'diarista', trim(p.name), 'diarista_primeiro', public.first_name(p.name), 'slug', p.slug,
    'servico', coalesce(j.service, 'Faxina'),
    'data', j.date, 'hora', j.start_time, 'fim', j.end_time,
    'bairro', coalesce(j.neighborhood, ''), 'endereco', coalesce(j.address, ''),
    'valor', j.value)
  from public.jobs j
  join public.profiles p on p.id = j.owner
  where j.id = p_job;
$$;

-- ---------- Cadastro ----------

create or replace function public.email_on_client_account() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  mail text := public.user_email(new.id);
begin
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
end $$;

drop trigger if exists client_accounts_email on public.client_accounts;
create trigger client_accounts_email after insert on public.client_accounts
  for each row execute function public.email_on_client_account();

create or replace function public.email_on_profile_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  mail text := public.user_email(new.id);
  pre boolean := exists (select 1 from public.launches l where l.city_key = public.norm(new.city) and l.status = 'pre');
begin
  perform public.enqueue_email('boas_vindas_diarista', new.id::text, mail,
    jsonb_build_object('nome', trim(new.name), 'primeiro', public.first_name(new.name), 'cidade', coalesce(new.city, ''),
      'slug', new.slug, 'teste_ate', new.trial_ends_at, 'pre_lancamento', pre));
  perform public.enqueue_email('admin_nova_diarista', new.id::text, public.admin_inbox(),
    jsonb_build_object('nome', trim(new.name), 'email', mail, 'telefone', new.phone, 'cidade', coalesce(new.city, ''),
      'slug', new.slug, 'origem', coalesce(new.source, ''), 'pre_lancamento', pre));
  return new;
exception when others then
  raise warning 'email_on_profile_insert: %', sqlerrm;
  return new;
end $$;

drop trigger if exists profiles_email_insert on public.profiles;
create trigger profiles_email_insert after insert on public.profiles
  for each row execute function public.email_on_profile_insert();

-- ---------- Assinatura, garantia e suspensão ----------

create or replace function public.admin_give_days(p_id uuid, p_days int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles;
  in_trial boolean;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  -- Dias de presente não são pagamento: não manda o e-mail de pagamento recebido.
  perform set_config('lustrei.dias_gratis', '1', true);
  if p_days is null or p_days < 1 or p_days > 365 then raise exception 'dias_invalidos'; end if;
  select * into p from public.profiles where id = p_id;
  if not found then raise exception 'nao_encontrado'; end if;
  in_trial := p.plan_status = 'trial' and (p.paid_until is null or p.paid_until < current_date);
  if in_trial then
    update public.profiles set trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + make_interval(days => p_days)
      where id = p_id returning * into p;
    return jsonb_build_object('kind', 'teste', 'until', (p.trial_ends_at at time zone 'America/Sao_Paulo')::date);
  end if;
  update public.profiles set paid_until = greatest(coalesce(paid_until, current_date - 1), current_date - 1) + p_days
    where id = p_id returning * into p;
  return jsonb_build_object('kind', 'pago', 'until', p.paid_until);
end $$;


create or replace function public.email_on_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  mail text := public.user_email(new.id);
  base jsonb := jsonb_build_object('nome', trim(new.name), 'primeiro', public.first_name(new.name));
begin
  if new.paid_until is not null and new.paid_until > coalesce(old.paid_until, '-infinity'::date) and new.paid_until >= current_date
     and coalesce(current_setting('lustrei.dias_gratis', true), '') <> '1' then
    perform public.enqueue_email('pagamento_recebido', new.id || ':' || new.paid_until, mail, base || jsonb_build_object('pago_ate', new.paid_until));
  end if;
  if new.plan_status = 'overdue' and old.plan_status is distinct from 'overdue' then
    perform public.enqueue_email('pagamento_falhou', new.id || ':' || public.today_br(), mail, base || jsonb_build_object('motivo', coalesce(new.payment_issue, '')));
  end if;
  if new.guarantee_status = 'devolvido' and old.guarantee_status is distinct from 'devolvido' then
    perform public.enqueue_email('garantia_devolvida', new.id::text, mail, base);
  end if;
  if new.blocked_at is not null and old.blocked_at is null then
    perform public.enqueue_email('conta_suspensa', new.id || ':' || new.blocked_at, mail, base || jsonb_build_object('motivo', coalesce(new.blocked_reason, '')));
  end if;
  if new.blocked_at is null and old.blocked_at is not null then
    perform public.enqueue_email('conta_reativada', new.id || ':' || now()::date, mail, base);
  end if;
  return new;
exception when others then
  raise warning 'email_on_profile_update: %', sqlerrm;
  return new;
end $$;

drop trigger if exists profiles_email_update on public.profiles;
create trigger profiles_email_update after update on public.profiles
  for each row execute function public.email_on_profile_update();

-- ---------- Pedidos ----------

create or replace function public.email_on_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  d jsonb := public.email_request_data(new.id);
  pro public.profiles;
begin
  if tg_op = 'INSERT' then
    if new.direct_to is not null then
      select * into pro from public.profiles where id = new.direct_to;
      d := d || jsonb_build_object('diarista', trim(pro.name), 'diarista_primeiro', public.first_name(pro.name));
      perform public.enqueue_email('pedido_direto', new.id::text, public.user_email(new.direct_to), d);
    end if;
    perform public.enqueue_email('pedido_recebido', new.id::text, public.user_email(new.client_user), d);
    -- Primeiro pedido deste telefone: cliente nova.
    if not exists (select 1 from public.booking_requests r
                   where r.id <> new.id and public.phone_key(r.phone) = public.phone_key(new.phone)) then
      perform public.enqueue_email('admin_novo_cliente', new.id::text, public.admin_inbox(), d || jsonb_build_object('telefone', new.phone));
    end if;
  elsif new.status = 'cancelado' and old.status = 'aberto' then
    perform public.enqueue_email('pedido_cancelado', new.id::text, public.user_email(new.client_user), d);
  end if;
  return new;
exception when others then
  raise warning 'email_on_request: %', sqlerrm;
  return new;
end $$;

drop trigger if exists booking_requests_email on public.booking_requests;
create trigger booking_requests_email after insert or update of status on public.booking_requests
  for each row execute function public.email_on_request();

-- Primeira resposta de uma diarista: avisa a cliente.
create or replace function public.email_on_bid() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
begin
  select * into r from public.booking_requests where id = new.request_id;
  if r.client_user is not null and r.status = 'aberto'
     and not exists (select 1 from public.bids b where b.request_id = new.request_id and b.id <> new.id) then
    perform public.enqueue_email('primeira_resposta', r.id::text, public.user_email(r.client_user), public.email_request_data(r.id));
  end if;
  return new;
exception when others then
  raise warning 'email_on_bid: %', sqlerrm;
  return new;
end $$;

drop trigger if exists bids_email on public.bids;
create trigger bids_email after insert on public.bids
  for each row execute function public.email_on_bid();

-- ---------- Faxinas (agenda) ----------

create or replace function public.email_on_job() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  d jsonb;
  client_mail text;
  pro_mail text := public.user_email(new.owner);
begin
  if new.request_id is null then return new; end if;
  select public.user_email(r.client_user) into client_mail from public.booking_requests r where r.id = new.request_id;
  d := public.email_job_data(new.id);

  if tg_op = 'INSERT' then
    if new.status in ('esperando', 'confirmada') then
      perform public.enqueue_email('agendado_cliente', new.id::text, client_mail, d);
      perform public.enqueue_email('agendado_diarista', new.id::text, pro_mail, d);
    end if;
    return new;
  end if;

  -- Faxina passada para uma amiga: a nova diarista recebe a confirmação.
  if new.owner <> old.owner and new.status in ('esperando', 'confirmada') then
    perform public.enqueue_email('agendado_diarista', new.id::text, pro_mail, d);
    perform public.enqueue_email('troca_diarista', new.id || ':' || new.owner, client_mail, d);
  end if;
  if new.status = 'cancelada' and old.status in ('esperando', 'confirmada') then
    perform public.enqueue_email('cancelado_cliente', new.id::text, client_mail, d);
    perform public.enqueue_email('cancelado_diarista', new.id::text, pro_mail, d);
  end if;
  if (new.status = 'paga' and old.status is distinct from 'paga')
     or (new.client_report = 'feita' and old.client_report is distinct from 'feita') then
    if not exists (select 1 from public.reviews v where v.request_id = new.request_id) then
      perform public.enqueue_email('finalizado_cliente', new.id::text, client_mail, d);
    end if;
  end if;
  return new;
exception when others then
  raise warning 'email_on_job: %', sqlerrm;
  return new;
end $$;

drop trigger if exists jobs_email on public.jobs;
create trigger jobs_email after insert or update of status, owner, client_report on public.jobs
  for each row execute function public.email_on_job();

-- Avaliação nova: avisa a diarista.
create or replace function public.email_on_review() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  pro public.profiles;
begin
  select * into pro from public.profiles where id = new.owner;
  if not found then return new; end if;
  perform public.enqueue_email('nova_avaliacao', new.id::text, public.user_email(new.owner),
    jsonb_build_object('primeiro', public.first_name(pro.name), 'cliente_primeiro', public.first_name(new.name),
      'nota', new.rating, 'comentario', coalesce(new.quote, ''), 'slug', pro.slug));
  return new;
exception when others then
  raise warning 'email_on_review: %', sqlerrm;
  return new;
end $$;

drop trigger if exists reviews_email on public.reviews;
create trigger reviews_email after insert on public.reviews
  for each row execute function public.email_on_review();

-- ---------- Diários (18h de Brasília) ----------

create or replace function public.emails_diarios() returns int
language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  j record;
  p record;
  tomorrow date := public.today_br() + 1;
begin
  -- Véspera: lembra cliente e diarista.
  for j in
    select jobs.id, jobs.owner, r.client_user from public.jobs
    join public.booking_requests r on r.id = jobs.request_id
    where jobs.date = tomorrow and jobs.status in ('esperando', 'confirmada')
  loop
    perform public.enqueue_email('vespera_cliente', j.id::text, public.user_email(j.client_user), public.email_job_data(j.id));
    perform public.enqueue_email('vespera_diarista', j.id::text, public.user_email(j.owner), public.email_job_data(j.id));
    n := n + 1;
  end loop;

  -- Teste grátis: 3 dias antes de acabar e no dia em que acabou.
  for p in
    select id, name, trial_ends_at from public.profiles
    where plan_status = 'trial' and blocked_at is null and trial_ends_at is not null
      and (paid_until is null or paid_until < current_date)
      and ((trial_ends_at at time zone 'America/Sao_Paulo')::date = public.today_br() + 3
           or (trial_ends_at at time zone 'America/Sao_Paulo')::date in (public.today_br(), public.today_br() - 1))
  loop
    if (p.trial_ends_at at time zone 'America/Sao_Paulo')::date = public.today_br() + 3 then
      perform public.enqueue_email('teste_acabando', p.id || ':' || p.trial_ends_at::date, public.user_email(p.id),
        jsonb_build_object('primeiro', public.first_name(p.name), 'teste_ate', p.trial_ends_at));
    elsif p.trial_ends_at < now() then
      perform public.enqueue_email('teste_acabou', p.id || ':' || p.trial_ends_at::date, public.user_email(p.id),
        jsonb_build_object('primeiro', public.first_name(p.name), 'teste_ate', p.trial_ends_at));
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- Envio (chamado só pela rota /api/emails) ----------

create or replace function public.email_claim(p_limit int default 20) returns setof public.email_outbox
language sql volatile security definer set search_path = public as $$
  update public.email_outbox o
  set status = 'enviando', claimed_at = now(), attempts = o.attempts + 1
  where o.id in (
    select id from public.email_outbox
    where (status = 'pendente' or (status = 'enviando' and claimed_at < now() - interval '10 minutes'))
      and attempts < 5
    order by created_at
    limit greatest(1, least(p_limit, 50))
    for update skip locked
  )
  returning o.*;
$$;

create or replace function public.email_done(p_id bigint, p_ok boolean, p_error text default null) returns void
language sql volatile security definer set search_path = public as $$
  update public.email_outbox
  set status = case when p_ok then 'enviado' when attempts >= 5 then 'erro' else 'pendente' end,
      sent_at = case when p_ok then now() else sent_at end,
      last_error = case when p_ok then null else left(p_error, 500) end
  where id = p_id;
$$;

-- Painel: últimos e-mails automáticos.
create or replace function public.admin_email_log(p_limit int default 50) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select id, kind, to_email, status, attempts, last_error, created_at, sent_at
      from public.email_outbox order by created_at desc limit greatest(1, least(p_limit, 200))
    ) x), '[]'::jsonb);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'admin_inbox()', 'user_email(uuid)', 'email_kick()', 'enqueue_email(text, text, text, jsonb)',
    'email_request_data(uuid)', 'email_job_data(uuid)', 'emails_diarios()', 'email_claim(int)', 'email_done(bigint, boolean, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
revoke all on function public.admin_email_log(int) from public, anon;
grant execute on function public.admin_email_log(int) to authenticated;

-- ---------- Agendamentos ----------
do $$
begin
  perform cron.unschedule(jobname) from cron.job where jobname in ('lustrei-emails-diarios', 'lustrei-emails-fila');
end $$;
select cron.schedule('lustrei-emails-diarios', '0 21 * * *', $$ select public.emails_diarios(); select public.email_kick(); $$);
select cron.schedule('lustrei-emails-fila', '*/15 * * * *',
  $$ select public.email_kick() where exists (select 1 from public.email_outbox where status in ('pendente', 'enviando') and attempts < 5); $$);
