-- E-mail de quem pede sem conta, e correção do WhatsApp errado (pela cliente ou pelo painel).
-- O e-mail fica numa tabela só dele: a diarista escolhida lê o pedido, mas não vê o e-mail.
create table if not exists public.request_contacts (
  request_id uuid primary key references public.booking_requests(id) on delete cascade,
  email text not null default '' check (char_length(email) <= 120),
  changes int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.request_contacts enable row level security;
revoke all on public.request_contacts from public, anon, authenticated;

-- Celular brasileiro de verdade: DDD que existe, 9 na frente e sem número de exemplo.
create or replace function public.valid_mobile(p text) returns boolean
language sql immutable set search_path = public as $$
  select d ~ '^(1[1-9]|2[12478]|3[1234578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])9\d{8}$'
     and right(d, 8) !~ '^(\d)\1{7}$' and right(d, 8) <> '12345678'
  from (select case when char_length(public.digits(p)) = 13 then regexp_replace(public.digits(p), '^55', '') else public.digits(p) end as d) x;
$$;

-- E-mail da cliente: o que ela deu no pedido ou, sem ele, o da conta.
create or replace function public.request_client_email(p_request uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(c.email, '') from public.request_contacts c where c.request_id = p_request),
    (select public.user_email(r.client_user) from public.booking_requests r where r.id = p_request));
$$;
revoke all on function public.request_client_email(uuid) from public, anon, authenticated;

-- Pedido novo com número impossível não entra, nem por versão antiga do app.
create or replace function public.check_new_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.valid_mobile(new.phone) then
    raise exception 'telefone_invalido';
  end if;
  if exists (select 1 from public.blocked_phones b where b.phone_key = public.phone_key_of(new.phone)) then
    raise exception 'telefone_bloqueado';
  end if;
  if new.service_id is not null and exists (select 1 from public.service_types t where t.id = new.service_id and not t.active) then
    raise exception 'servico_indisponivel';
  end if;
  return new;
end $$;

-- Troca o contato do pedido. Só as funções abaixo chamam.
create or replace function public.apply_request_contact(p_request uuid, p_phone text, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_email text := lower(trim(coalesce(p_email, '')));
  old_email text;
  d jsonb;
begin
  select * into r from public.booking_requests where id = p_request for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if r.status = 'cancelado' or r.date < public.today_br() then raise exception 'pedido_fechado'; end if;

  if v_phone is not null and public.digits(v_phone) <> public.digits(r.phone) then
    if not public.valid_mobile(v_phone) then raise exception 'telefone_invalido'; end if;
    if exists (select 1 from public.blocked_phones b where b.phone_key in (public.phone_key_of(v_phone), public.phone_key_of(r.phone))) then
      raise exception 'telefone_bloqueado';
    end if;
    if r.status = 'aberto' and (select count(*) from public.booking_requests x where x.status = 'aberto' and x.expires_at > now()
        and x.id <> r.id and public.digits(x.phone) = public.digits(v_phone)) >= 3 then
      raise exception 'limite';
    end if;
    update public.booking_requests set phone = left(v_phone, 20) where id = r.id;
    -- A diarista escolhida passa a ver o número certo na faxina e na lista de clientes dela.
    for j in select * from public.jobs where request_id = r.id loop
      update public.jobs set client_phone = left(v_phone, 20) where id = j.id;
      update public.clients set phone = left(v_phone, 20)
        where id = j.client_id and owner = j.owner and public.phone_key(phone) = public.phone_key(r.phone);
    end loop;
    update public.client_accounts set phone = left(v_phone, 20)
      where id = r.client_user and public.digits(phone) = public.digits(r.phone);
  end if;

  if v_email <> '' then
    if char_length(v_email) > 120 or v_email !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]{2,}$' or v_email like '%@lustrei.local' then
      raise exception 'email_invalido';
    end if;
    old_email := public.request_client_email(r.id);
    insert into public.request_contacts as c (request_id, email) values (r.id, v_email)
      on conflict (request_id) do update set email = excluded.email, updated_at = now();
    -- E-mail novo recebe a situação de agora: pedido, primeira resposta ou faxina marcada.
    if v_email is distinct from old_email then
      if r.status = 'aberto' then
        d := public.email_request_data(r.id);
        if r.direct_to is not null then
          select d || jsonb_build_object('diarista', trim(p.name), 'diarista_primeiro', public.first_name(p.name)) into d
            from public.profiles p where p.id = r.direct_to;
        end if;
        perform public.enqueue_email('pedido_recebido', r.id::text, v_email, d);
        if exists (select 1 from public.bids b where b.request_id = r.id and b.status = 'ativo') then
          perform public.enqueue_email('primeira_resposta', r.id::text, v_email, d);
        end if;
      else
        perform public.enqueue_email('agendado_cliente', x.id::text, v_email, public.email_job_data(x.id))
          from public.jobs x where x.request_id = r.id and x.status in ('esperando', 'confirmada');
      end if;
    end if;
  end if;
end $$;
revoke all on function public.apply_request_contact(uuid, text, text) from public, anon, authenticated;

-- Cliente: vê e corrige o contato do próprio pedido (precisa da chave do pedido).
create or replace function public.request_contact(p_id uuid, p_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('phone', r.phone, 'email', coalesce(public.request_client_email(r.id), ''))
  from public.booking_requests r where r.id = p_id and r.client_token = p_token;
$$;

create or replace function public.set_request_contact(p_id uuid, p_token uuid, p_phone text, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.booking_requests where id = p_id and client_token = p_token) then raise exception 'nao_encontrado'; end if;
  insert into public.request_contacts as c (request_id, changes) values (p_id, 1)
    on conflict (request_id) do update set changes = c.changes + 1;
  if (select changes from public.request_contacts where request_id = p_id) > 6 then raise exception 'muitas_trocas'; end if;
  perform public.apply_request_contact(p_id, p_phone, p_email);
  return true;
end $$;

-- Painel: corrige o contato quando a cliente avisa por outro meio.
create or replace function public.admin_request_contact(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (select jsonb_build_object('phone', r.phone, 'email', coalesce(public.request_client_email(r.id), ''))
          from public.booking_requests r where r.id = p_id);
end $$;

create or replace function public.admin_set_request_contact(p_id uuid, p_phone text, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  perform public.apply_request_contact(p_id, p_phone, p_email);
  return true;
end $$;

revoke all on function public.request_contact(uuid, uuid), public.set_request_contact(uuid, uuid, text, text) from public;
grant execute on function public.request_contact(uuid, uuid), public.set_request_contact(uuid, uuid, text, text) to anon, authenticated;
revoke all on function public.admin_request_contact(uuid), public.admin_set_request_contact(uuid, text, text) from public, anon;
grant execute on function public.admin_request_contact(uuid), public.admin_set_request_contact(uuid, text, text) to authenticated;

-- ---------- Tempo grátis em pré-lançamento ----------
-- Antes, os dias grátis só começavam na abertura oficial da cidade. Agora começam quando a diarista
-- manda o primeiro preço ou fecha a primeira faxina, com o prazo inteiro (founder_days) a partir daí.
alter table public.profiles add column if not exists free_started_at timestamptz;

create or replace function public.start_free_period(p_pro uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  p public.profiles;
  days int;
begin
  select l.founder_days into days from public.launches l join public.profiles x on l.city_key = public.norm(x.city)
    where x.id = p_pro and l.status = 'pre';
  if days is null then return false; end if;
  update public.profiles set free_started_at = now(), trial_ends_at = greatest(coalesce(trial_ends_at, now()), now() + make_interval(days => days))
    where id = p_pro and free_started_at is null and plan_status = 'trial' and (paid_until is null or paid_until < current_date)
    returning * into p;
  if not found then return false; end if;
  perform public.enqueue_email('gratis_comecou', p.id::text, public.user_email(p.id), jsonb_build_object(
    'primeiro', public.first_name(p.name), 'dias', days, 'teste_ate', p.trial_ends_at,
    -- Quem se cadastrou com a regra antiga recebe a explicação da mudança.
    'mudou', p.created_at < timestamptz '2026-12-24 12:00-03'));
  return true;
end $$;
revoke all on function public.start_free_period(uuid) from public, anon, authenticated;

create or replace function public.free_period_on_work() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.start_free_period(new.owner);
  return new;
exception when others then
  raise warning 'free_period_on_work: %', sqlerrm;
  return new;
end $$;
drop trigger if exists bids_free_period on public.bids;
create trigger bids_free_period after insert on public.bids for each row execute function public.free_period_on_work();
drop trigger if exists jobs_free_period on public.jobs;
create trigger jobs_free_period after insert or update of owner on public.jobs for each row
  when (new.request_id is not null and new.status in ('esperando', 'confirmada')) execute function public.free_period_on_work();

CREATE OR REPLACE FUNCTION public.protect_plan_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.plan_status := 'trial';
    new.trial_ends_at := now() + make_interval(days => public.setting_int('trial_days', 14));
    new.free_started_at := null;
    new.paid_until := null;
    new.stripe_customer_id := null;
    new.stripe_subscription_id := null;
    new.payment_issue := null;
    new.payment_issue_at := null;
    new.cancel_at := null;
    new.referred_by := null;
    new.blocked_at := null;
    new.blocked_reason := null;
  else
    new.plan_status := old.plan_status;
    new.trial_ends_at := old.trial_ends_at;
    new.free_started_at := old.free_started_at;
    new.paid_until := old.paid_until;
    new.stripe_customer_id := old.stripe_customer_id;
    new.stripe_subscription_id := old.stripe_subscription_id;
    new.payment_issue := old.payment_issue;
    new.payment_issue_at := old.payment_issue_at;
    new.cancel_at := old.cancel_at;
    new.referred_by := old.referred_by;
    new.blocked_at := old.blocked_at;
    new.blocked_reason := old.blocked_reason;
  end if;
  new.updated_at := now();
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.plan_active(p profiles)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.blocked_at is null and (
    (p.paid_until is not null and p.paid_until >= current_date)
    or (p.plan_status = 'trial' and p.trial_ends_at >= now())
    or (p.free_started_at is null and exists (select 1 from public.launches l where l.city_key = public.norm(p.city) and l.status = 'pre')));
$function$;

-- Com o tempo grátis correndo, a conta sai do modo pré-lançamento: vê a data e pode assinar.
CREATE OR REPLACE FUNCTION public.launch_info(p profiles)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'city', l.city,
    'goal', l.goal,
    'founder_days', l.founder_days,
    'pilot', to_jsonb(l.pilot_neighborhoods),
    'count', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x)),
    'position', case when public.pro_complete(p) then (
      select count(*) from public.profiles x
      where public.norm(x.city) = l.city_key and public.pro_complete(x) and x.created_at <= p.created_at
    ) end
  )
  from public.launches l
  where l.city_key = public.norm(p.city) and l.status = 'pre' and p.free_started_at is null;
$function$;

-- Na abertura oficial, quem já usou os dias grátis não ganha de novo.
CREATE OR REPLACE FUNCTION public.admin_open_launch(p_city_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  l public.launches;
  n_founders int;
  n_trials int;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into l from public.launches where city_key = p_city_key for update;
  if not found then raise exception 'nao_achei'; end if;
  if l.status = 'aberto' then raise exception 'ja_aberta'; end if;

  update public.launches set status = 'aberto', opened_at = now() where city_key = p_city_key;

  update public.profiles set founder = true
  where public.norm(city) = p_city_key and not founder;
  get diagnostics n_founders = row_count;

  -- Grátis conta a partir de hoje para quem ainda não paga.
  update public.profiles
  set trial_ends_at = greatest(coalesce(trial_ends_at, now()), now() + make_interval(days => l.founder_days))
  where public.norm(city) = p_city_key
    and free_started_at is null
    and plan_status = 'trial'
    and (paid_until is null or paid_until < current_date);
  get diagnostics n_trials = row_count;

  return jsonb_build_object('founders', n_founders, 'trials', n_trials, 'waitlist',
    (select count(*) from public.client_waitlist where city_key = p_city_key));
end $function$;

-- Os avisos que já existem passam a usar o e-mail do pedido, mesmo sem conta.
CREATE OR REPLACE FUNCTION public.email_on_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.status = 'cancelado' and old.status = 'aberto' then
    perform public.enqueue_email('pedido_cancelado', new.id::text, public.request_client_email(new.id), public.email_request_data(new.id));
  end if;
  return new;
exception when others then
  raise warning 'email_on_request: %', sqlerrm;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.email_on_bid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
begin
  select * into r from public.booking_requests where id = new.request_id;
  if r.status = 'aberto'
     and not exists (select 1 from public.bids b where b.request_id = new.request_id and b.id <> new.id) then
    perform public.enqueue_email('primeira_resposta', r.id::text, public.request_client_email(r.id), public.email_request_data(r.id));
  end if;
  return new;
exception when others then
  raise warning 'email_on_bid: %', sqlerrm;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.email_on_job()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d jsonb;
  client_mail text;
  pro_mail text := public.user_email(new.owner);
begin
  if new.request_id is null then return new; end if;
  client_mail := public.request_client_email(new.request_id);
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
end $function$;

CREATE OR REPLACE FUNCTION public.emails_diarios()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n int := 0;
  j record;
  p record;
  tomorrow date := public.today_br() + 1;
begin
  -- Véspera: lembra cliente e diarista.
  for j in
    select jobs.id, jobs.owner, jobs.request_id from public.jobs
    join public.booking_requests r on r.id = jobs.request_id
    where jobs.date = tomorrow and jobs.status in ('esperando', 'confirmada')
  loop
    perform public.enqueue_email('vespera_cliente', j.id::text, public.request_client_email(j.request_id), public.email_job_data(j.id));
    perform public.enqueue_email('vespera_diarista', j.id::text, public.user_email(j.owner), public.email_job_data(j.id));
    n := n + 1;
  end loop;

  -- Teste grátis: 3 dias antes de acabar e no dia em que acabou.
  for p in
    select id, name, trial_ends_at from public.profiles
    where plan_status = 'trial' and blocked_at is null and trial_ends_at is not null
      and (paid_until is null or paid_until < current_date)
      and (stripe_subscription_id is null or cancel_at is not null)
      and (free_started_at is not null or not exists (select 1 from public.launches l where l.city_key = public.norm(profiles.city) and l.status = 'pre'))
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
end $function$;


-- Quem já respondeu a um pedido ou fechou uma faxina: os 30 dias começam agora.
do $$
declare x record;
begin
  for x in select p.id from public.profiles p where p.name <> '' and (exists (select 1 from public.bids b where b.owner = p.id)
      or exists (select 1 from public.jobs j where j.owner = p.id and j.request_id is not null)) loop
    perform public.start_free_period(x.id);
  end loop;
end $$;
