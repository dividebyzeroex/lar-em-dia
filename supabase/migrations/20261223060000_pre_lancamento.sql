-- Pré-lançamento por cidade: as diaristas se cadastram antes de os pedidos abrirem.
-- Enquanto a cidade está em 'pre':
--   * pedidos de faxina são recusados (as clientes entram na lista de espera);
--   * nada é cobrado da diarista e o teste grátis não corre.
-- Quando o admin abre a cidade, as diaristas já cadastradas viram Fundadoras
-- (selo no perfil) e ganham founder_days de grátis a partir da abertura.

create table public.launches (
  city_key text primary key,
  city text not null,
  status text not null default 'pre' check (status in ('pre', 'aberto')),
  goal int not null default 50 check (goal between 1 and 10000),
  founder_days int not null default 30 check (founder_days between 0 and 365),
  opened_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.launches enable row level security;

insert into public.launches (city_key, city, goal, founder_days)
values (public.norm('São Paulo'), 'São Paulo', 50, 30);

-- Selo de Fundadora: só o servidor marca.
alter table public.profiles add column founder boolean not null default false;

create or replace function public.protect_founder_column() returns trigger
language plpgsql as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.founder := false;
  else
    new.founder := old.founder;
  end if;
  return new;
end $$;
create trigger profiles_protect_founder before insert or update on public.profiles
for each row execute function public.protect_founder_column();

-- Cadastro completo para a contagem da meta: tem nome e cidade.
create or replace function public.pro_complete(p public.profiles) returns boolean
language sql stable as $$
  select p.name <> '' and p.city <> '';
$$;

-- Situação da cidade da diarista (campo calculado: select=*,launch_info).
-- null quando a cidade já abriu ou não tem pré-lançamento.
create or replace function public.launch_info(p public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'city', l.city,
    'goal', l.goal,
    'founder_days', l.founder_days,
    'count', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x)),
    'position', case when public.pro_complete(p) then (
      select count(*) from public.profiles x
      where public.norm(x.city) = l.city_key and public.pro_complete(x) and x.created_at <= p.created_at
    ) end
  )
  from public.launches l
  where l.city_key = public.norm(p.city) and l.status = 'pre';
$$;
grant execute on function public.launch_info(public.profiles) to authenticated, service_role;

-- Cidades em pré-lançamento (para a tela de pedir faxina).
create or replace function public.prelaunch_cities() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'city', l.city,
    'goal', l.goal,
    'founder_days', l.founder_days,
    'count', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x))
  ) order by l.city), '[]'::jsonb)
  from public.launches l where l.status = 'pre';
$$;
grant execute on function public.prelaunch_cities() to anon, authenticated;

-- Sem pedidos de faxina antes da abertura.
create or replace function public.block_prelaunch_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.launches where city_key = public.norm(new.city) and status = 'pre') then
    raise exception 'pre_lancamento';
  end if;
  return new;
end $$;
create trigger booking_requests_prelaunch before insert on public.booking_requests
for each row execute function public.block_prelaunch_requests();

-- ---------- Lista de espera das clientes ----------
create table public.client_waitlist (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (char_length(public.digits(phone)) between 10 and 13),
  phone_key text not null,
  city text not null check (char_length(city) between 2 and 60),
  city_key text not null,
  neighborhood text not null default '' check (char_length(neighborhood) <= 60),
  service_id text,
  source text,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (phone_key, city_key)
);
alter table public.client_waitlist enable row level security;

create or replace function public.join_waitlist(
  p_name text, p_phone text, p_city text, p_neighborhood text, p_service text default null, p_source text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  k text := public.norm(p_city);
begin
  if not exists (select 1 from public.launches where city_key = k and status = 'pre') then
    return jsonb_build_object('open', true);
  end if;
  insert into public.client_waitlist (name, phone, phone_key, city, city_key, neighborhood, service_id, source)
  values (trim(p_name), p_phone, public.phone_key(p_phone), trim(p_city), k, trim(coalesce(p_neighborhood, '')),
          nullif(p_service, ''), nullif(left(coalesce(p_source, ''), 40), ''))
  on conflict (phone_key, city_key) do update
    set name = excluded.name, neighborhood = excluded.neighborhood,
        service_id = coalesce(excluded.service_id, client_waitlist.service_id);
  return jsonb_build_object('open', false, 'ok', true);
end $$;
revoke all on function public.join_waitlist(text, text, text, text, text, text) from public;
grant execute on function public.join_waitlist(text, text, text, text, text, text) to anon, authenticated;

-- ---------- Selo de Fundadora na reputação ----------
create or replace function public.pro_card(p public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', split_part(p.name, ' ', 1),
    'full_name', p.name,
    'slug', p.slug,
    'neighborhoods', p.neighborhoods,
    'rating', (select round(avg(rating), 1) from public.reviews where owner = p.id),
    'review_count', (select count(*) from public.reviews where owner = p.id),
    'jobs_done', (select count(*) from public.jobs where owner = p.id and status = 'paga'),
    'since', p.created_at,
    'founder', p.founder,
    'last_review', (select quote from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 1)
  );
$$;

-- ---------- Painel ----------
create or replace function public.admin_launches() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'city_key', l.city_key, 'city', l.city, 'status', l.status, 'goal', l.goal,
      'founder_days', l.founder_days, 'opened_at', l.opened_at,
      'pros_complete', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x)),
      'founders', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and x.founder),
      'waitlist', (select count(*) from public.client_waitlist w where w.city_key = l.city_key),
      'waitlist_notified', (select count(*) from public.client_waitlist w where w.city_key = l.city_key and w.notified_at is not null),
      'people', coalesce((
        select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'phone', w.phone, 'neighborhood', w.neighborhood,
          'service_id', w.service_id, 'source', w.source, 'created_at', w.created_at, 'notified_at', w.notified_at)
          order by w.created_at)
        from public.client_waitlist w where w.city_key = l.city_key
      ), '[]'::jsonb)
    ) order by l.created_at)
    from public.launches l
  ), '[]'::jsonb);
end $$;

-- Cria ou ajusta uma cidade em pré-lançamento.
create or replace function public.admin_set_launch(p_city text, p_goal int, p_founder_days int default 30) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  insert into public.launches (city_key, city, goal, founder_days)
  values (public.norm(p_city), trim(p_city), p_goal, p_founder_days)
  on conflict (city_key) do update set goal = excluded.goal, founder_days = excluded.founder_days;
end $$;

-- Abre a cidade: Fundadoras + grátis a partir de hoje.
create or replace function public.admin_open_launch(p_city_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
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
    and plan_status = 'trial'
    and (paid_until is null or paid_until < current_date);
  get diagnostics n_trials = row_count;

  return jsonb_build_object('founders', n_founders, 'trials', n_trials, 'waitlist',
    (select count(*) from public.client_waitlist where city_key = p_city_key));
end $$;

create or replace function public.admin_mark_waitlist(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.client_waitlist set notified_at = now() where id = p_id;
end $$;

revoke all on function public.admin_launches() from public, anon;
revoke all on function public.admin_set_launch(text, int, int) from public, anon;
revoke all on function public.admin_open_launch(text) from public, anon;
revoke all on function public.admin_mark_waitlist(uuid) from public, anon;
grant execute on function public.admin_launches() to authenticated;
grant execute on function public.admin_set_launch(text, int, int) to authenticated;
grant execute on function public.admin_open_launch(text) to authenticated;
grant execute on function public.admin_mark_waitlist(uuid) to authenticated;

-- Avisos no celular da abertura: diaristas da cidade.
create or replace function public.push_targets_for_city(p_city_key text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from public.profiles where public.norm(city) = p_city_key;
$$;
revoke all on function public.push_targets_for_city(text) from public, anon, authenticated;
grant execute on function public.push_targets_for_city(text) to service_role;
