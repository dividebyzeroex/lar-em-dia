-- Lustrei: estrutura inicial do banco.
-- Cada diarista só enxerga os próprios dados (RLS). O cliente, que não tem conta,
-- usa só as funções públicas no fim deste arquivo.

create extension if not exists pgcrypto;

-- ---------- Perfil da diarista ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 80),
  phone text not null default '' check (char_length(phone) <= 20),
  slug text unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  neighborhoods text[] not null default '{}',
  daily_rate numeric(10, 2) not null default 180 check (daily_rate > 0 and daily_rate < 10000),
  pix_key text not null default '' check (char_length(pix_key) <= 100),
  pix_key_type text not null default 'celular' check (pix_key_type in ('cpf', 'celular', 'email', 'aleatoria')),
  pix_city text not null default 'São Paulo' check (char_length(pix_city) <= 40),
  work_days int[] not null default '{1,2,3,4,5,6}',
  slots jsonb not null default '[{"start":"08:00","end":"14:00","label":"Manhã cedo"},{"start":"09:00","end":"15:00","label":"Manhã"},{"start":"13:00","end":"18:00","label":"Tarde"}]',
  max_per_day int not null default 1 check (max_per_day between 1 and 4),
  colleagues jsonb not null default '[]',
  -- Plano: só o servidor (webhook de pagamento) muda estes campos.
  plan_status text not null default 'trial' check (plan_status in ('trial', 'active', 'overdue', 'canceled')),
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  paid_until date,
  asaas_customer_id text,
  asaas_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index profiles_slug_lower on public.profiles (lower(slug));

-- A diarista edita o perfil, mas não consegue mexer no plano pelo navegador.
create or replace function public.protect_plan_columns() returns trigger
language plpgsql as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.plan_status := 'trial';
    new.trial_ends_at := now() + interval '14 days';
    new.paid_until := null;
    new.asaas_customer_id := null;
    new.asaas_subscription_id := null;
  else
    new.plan_status := old.plan_status;
    new.trial_ends_at := old.trial_ends_at;
    new.paid_until := old.paid_until;
    new.asaas_customer_id := old.asaas_customer_id;
    new.asaas_subscription_id := old.asaas_subscription_id;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_protect_plan before insert or update on public.profiles
for each row execute function public.protect_plan_columns();

-- ---------- Clientes ----------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  phone text not null default '' check (char_length(phone) <= 20),
  address text not null default '' check (char_length(address) <= 200),
  neighborhood text not null default '' check (char_length(neighborhood) <= 60),
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);
create index clients_owner on public.clients (owner);

-- ---------- Pedidos que chegam pelo link ----------
create table public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  client_token uuid not null default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  phone text not null check (char_length(phone) between 10 and 20),
  date date not null,
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null check (end_time ~ '^\d{2}:\d{2}$'),
  address text not null default '' check (char_length(address) <= 200),
  neighborhood text not null default '' check (char_length(neighborhood) <= 60),
  size text not null default 'Média' check (char_length(size) <= 20),
  rooms int not null default 3 check (rooms between 1 and 20),
  frequency text not null default 'Só uma vez' check (char_length(frequency) <= 30),
  value numeric(10, 2) not null,
  notes text not null default '' check (char_length(notes) <= 500),
  status text not null default 'novo' check (status in ('novo', 'aceito', 'recusado')),
  created_at timestamptz not null default now()
);
create index booking_requests_owner on public.booking_requests (owner, created_at desc);

-- ---------- Faxinas na agenda ----------
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  client_id uuid references public.clients (id) on delete set null,
  request_id uuid references public.booking_requests (id) on delete set null,
  client_name text not null check (char_length(client_name) between 1 and 80),
  client_phone text not null default '',
  date date not null,
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null check (end_time ~ '^\d{2}:\d{2}$'),
  address text not null default '',
  neighborhood text not null default '',
  value numeric(10, 2) not null check (value >= 0),
  status text not null default 'confirmada' check (status in ('esperando', 'confirmada', 'falta', 'paga', 'cancelada')),
  size text not null default 'Média',
  rooms int not null default 3,
  frequency text not null default 'Só uma vez',
  arrived_at timestamptz,
  paid_at timestamptz,
  colleague text,
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);
create index jobs_owner_date on public.jobs (owner, date);
create unique index jobs_request_unique on public.jobs (request_id) where request_id is not null;

-- ---------- Dias fechados ----------
create table public.blocked_days (
  owner uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  date date not null,
  primary key (owner, date)
);

-- ---------- Avaliações ----------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  request_id uuid unique references public.booking_requests (id) on delete set null,
  name text not null,
  rating int not null check (rating between 1 and 5),
  quote text not null default '' check (char_length(quote) <= 300),
  tags text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index reviews_owner on public.reviews (owner, created_at desc);

-- ---------- Segurança: cada diarista só vê o que é dela ----------
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.booking_requests enable row level security;
alter table public.jobs enable row level security;
alter table public.blocked_days enable row level security;
alter table public.reviews enable row level security;

create policy "perfil próprio" on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());
create policy "clientes próprios" on public.clients for all
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy "faxinas próprias" on public.jobs for all
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy "dias próprios" on public.blocked_days for all
  using (owner = auth.uid()) with check (owner = auth.uid());
-- Pedidos e avaliações só entram pelas funções públicas; a diarista lê e responde.
create policy "ler pedidos" on public.booking_requests for select using (owner = auth.uid());
create policy "responder pedidos" on public.booking_requests for update
  using (owner = auth.uid()) with check (owner = auth.uid());
create policy "ler avaliações" on public.reviews for select using (owner = auth.uid());

-- A diarista só muda o status do pedido, não o que o cliente escreveu.
revoke update on public.booking_requests from authenticated;
grant update (status) on public.booking_requests to authenticated;

-- ---------- Regras do plano ----------
create or replace function public.plan_active(p public.profiles) returns boolean
language sql stable as $$
  select (p.paid_until is not null and p.paid_until >= current_date)
      or (p.plan_status = 'trial' and p.trial_ends_at >= now());
$$;

-- ---------- Funções públicas (cliente sem conta) ----------

-- Dados que aparecem na página da diarista. Não mostra telefone, chave Pix nem endereços.
create or replace function public.public_profile(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
  result jsonb;
begin
  select * into p from public.profiles where lower(slug) = lower(p_slug);
  if not found or p.name = '' then
    return null;
  end if;
  select jsonb_build_object(
    'name', p.name,
    'neighborhoods', p.neighborhoods,
    'daily_rate', p.daily_rate,
    'work_days', p.work_days,
    'slots', p.slots,
    'accepting', public.plan_active(p),
    'busy', coalesce((
      select jsonb_agg(d) from (
        select date as d from public.blocked_days where owner = p.id and date >= current_date
        union
        select date from public.jobs
          where owner = p.id and date >= current_date and status not in ('cancelada', 'falta')
          group by date having count(*) >= p.max_per_day
      ) busy
    ), '[]'::jsonb),
    'rating', (select avg(rating) from public.reviews where owner = p.id),
    'review_count', (select count(*) from public.reviews where owner = p.id),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', split_part(r.name, ' ', 1), 'rating', r.rating, 'quote', r.quote, 'tags', r.tags, 'created_at', r.created_at))
      from (select * from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 3) r
    ), '[]'::jsonb)
  ) into result;
  return result;
end $$;

create or replace function public.create_booking_request(
  p_slug text, p_name text, p_phone text, p_date date, p_start text, p_end text,
  p_size text, p_rooms int, p_frequency text, p_address text, p_neighborhood text, p_notes text
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  p public.profiles;
  phone_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  pending int;
  taken int;
  new_row public.booking_requests;
begin
  select * into p from public.profiles where lower(slug) = lower(p_slug);
  if not found then raise exception 'nao_encontrado'; end if;
  if not public.plan_active(p) then raise exception 'pausado'; end if;
  if p_date <= current_date or p_date > current_date + 60 then raise exception 'dia_indisponivel'; end if;
  if not (extract(dow from p_date)::int = any (p.work_days)) then raise exception 'dia_indisponivel'; end if;
  if exists (select 1 from public.blocked_days where owner = p.id and date = p_date) then raise exception 'dia_indisponivel'; end if;
  select count(*) into taken from public.jobs where owner = p.id and date = p_date and status not in ('cancelada', 'falta');
  if taken >= p.max_per_day then raise exception 'dia_indisponivel'; end if;
  if char_length(phone_digits) not between 10 and 13 then raise exception 'telefone_invalido'; end if;
  -- Contra abuso: no máximo 3 pedidos esperando por telefone e 30 por dia por diarista.
  select count(*) into pending from public.booking_requests
    where owner = p.id and status = 'novo' and regexp_replace(phone, '\D', '', 'g') = phone_digits;
  if pending >= 3 then raise exception 'limite'; end if;
  select count(*) into pending from public.booking_requests where owner = p.id and created_at > now() - interval '1 day';
  if pending >= 30 then raise exception 'limite'; end if;

  insert into public.booking_requests (owner, name, phone, date, start_time, end_time, address, neighborhood, size, rooms, frequency, value, notes)
  values (p.id, left(trim(p_name), 80), left(trim(p_phone), 20), p_date, p_start, p_end, left(coalesce(p_address, ''), 200),
          left(coalesce(p_neighborhood, ''), 60), left(coalesce(p_size, 'Média'), 20), greatest(1, least(coalesce(p_rooms, 3), 20)),
          left(coalesce(p_frequency, 'Só uma vez'), 30), p.daily_rate, left(coalesce(p_notes, ''), 500))
  returning * into new_row;
  return jsonb_build_object('id', new_row.id, 'token', new_row.client_token);
end $$;

-- O cliente acompanha o pedido com o código secreto que só o aparelho dele tem.
create or replace function public.booking_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.booking_requests;
  p public.profiles;
  j public.jobs;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into p from public.profiles where id = r.owner;
  select * into j from public.jobs where request_id = r.id;
  return jsonb_build_object(
    'status', r.status,
    'date', coalesce(j.date, r.date),
    'start_time', coalesce(j.start_time, r.start_time),
    'end_time', coalesce(j.end_time, r.end_time),
    'value', coalesce(j.value, r.value),
    'size', r.size, 'rooms', r.rooms, 'frequency', r.frequency,
    'address', r.address, 'neighborhood', r.neighborhood,
    'name', r.name, 'phone', r.phone,
    'pro_name', p.name,
    'pro_phone', case when r.status = 'aceito' then p.phone else '' end,
    'pix_key', case when r.status = 'aceito' then p.pix_key else '' end,
    'pix_key_type', p.pix_key_type,
    'pix_city', p.pix_city,
    'job_status', j.status,
    'colleague', j.colleague,
    'reviewed', exists (select 1 from public.reviews where request_id = r.id)
  );
end $$;

create or replace function public.submit_review(p_id uuid, p_token uuid, p_rating int, p_tags text[], p_quote text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token and status = 'aceito';
  if not found then raise exception 'nao_encontrado'; end if;
  if not exists (select 1 from public.jobs where request_id = r.id and (status = 'paga' or date <= current_date)) then
    raise exception 'cedo_demais';
  end if;
  insert into public.reviews (owner, request_id, name, rating, quote, tags)
  values (r.owner, r.id, r.name, greatest(1, least(p_rating, 5)), left(coalesce(p_quote, ''), 300), coalesce(p_tags[1:6], '{}'))
  on conflict (request_id) do update set rating = excluded.rating, quote = excluded.quote, tags = excluded.tags;
  return true;
end $$;

revoke all on function public.public_profile(text) from public;
revoke all on function public.create_booking_request(text, text, text, date, text, text, text, int, text, text, text, text) from public;
revoke all on function public.booking_status(uuid, uuid) from public;
revoke all on function public.submit_review(uuid, uuid, int, text[], text) from public;
grant execute on function public.public_profile(text) to anon, authenticated;
grant execute on function public.create_booking_request(text, text, text, date, text, text, text, int, text, text, text, text) to anon, authenticated;
grant execute on function public.booking_status(uuid, uuid) to anon, authenticated;
grant execute on function public.submit_review(uuid, uuid, int, text[], text) to anon, authenticated;

-- Saber se um endereço de link está livre durante o cadastro.
create or replace function public.slug_available(p_slug text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.profiles where lower(slug) = lower(p_slug) and id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid));
$$;
grant execute on function public.slug_available(text) to anon, authenticated;
