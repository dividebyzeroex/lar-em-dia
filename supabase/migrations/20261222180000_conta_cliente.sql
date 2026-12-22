-- Conta de quem pede faxina: histórico em qualquer aparelho e reputação com as diaristas.
-- A cliente continua podendo pedir sem conta. Com conta (e-mail + PIN), os pedidos ficam guardados.
-- As diaristas avaliam a cliente depois da faxina. Só diaristas veem essa reputação; a cliente vê a própria.

create or replace function public.phone_key(t text) returns text language sql immutable as $$
  select right(public.digits(t), 9);
$$;

-- ---------- Conta da cliente ----------
create table public.client_accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 80),
  phone text not null check (char_length(public.digits(phone)) between 10 and 13),
  city text not null default '' check (char_length(city) <= 60),
  neighborhood text not null default '' check (char_length(neighborhood) <= 60),
  address text not null default '' check (char_length(address) <= 200),
  house jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.client_accounts enable row level security;
create policy "cliente le a propria conta" on public.client_accounts for select using (id = auth.uid());
create policy "cliente cria a propria conta" on public.client_accounts for insert with check (id = auth.uid());
create policy "cliente muda a propria conta" on public.client_accounts for update using (id = auth.uid()) with check (id = auth.uid());
grant select, insert, update on public.client_accounts to authenticated;

create or replace function public.touch_client_account() returns trigger
language plpgsql set search_path = public as $$
begin
  new.house := public.clean_details(new.house);
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_at := now(); end if;
  return new;
end $$;
create trigger client_accounts_touch before insert or update on public.client_accounts
for each row execute function public.touch_client_account();

-- Pedido ligado à conta (quando ela pede logada ou guarda os pedidos depois).
alter table public.booking_requests add column client_user uuid references public.client_accounts (id) on delete set null;
create index booking_requests_client_user on public.booking_requests (client_user, created_at desc);
create index booking_requests_phone_key on public.booking_requests (public.phone_key(phone));

create or replace function public.link_request_to_client() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.client_user := case
    when auth.uid() is not null and exists (select 1 from public.client_accounts where id = auth.uid()) then auth.uid()
    else null
  end;
  return new;
end $$;
create trigger booking_requests_link_client before insert on public.booking_requests
for each row execute function public.link_request_to_client();

-- ---------- Avaliação da cliente pela diarista ----------
create table public.client_reviews (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.booking_requests (id) on delete cascade,
  pro uuid not null references public.profiles (id) on delete cascade,
  phone_key text not null,
  rating int not null check (rating between 1 and 5),
  tags text[] not null default '{}',
  quote text not null default '' check (char_length(quote) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_reviews_phone_key on public.client_reviews (phone_key, created_at desc);
alter table public.client_reviews enable row level security;
create policy "diarista le as avaliacoes que fez" on public.client_reviews for select using (pro = auth.uid());
grant select on public.client_reviews to authenticated;

-- Reputação da cliente pelo celular (vale mesmo para quem pede sem conta).
create or replace function public.client_reputation(p_phone text) returns jsonb
language sql stable security definer set search_path = public as $$
  with k as (select public.phone_key(p_phone) as key)
  select jsonb_build_object(
    'rating', (select round(avg(rating), 1) from public.client_reviews, k where phone_key = k.key),
    'review_count', (select count(*) from public.client_reviews, k where phone_key = k.key),
    'jobs_done', (select count(*) from public.booking_requests r, k
                  where public.phone_key(r.phone) = k.key and r.status = 'aceito' and r.date <= public.today_br()),
    'since', (select min(r.created_at) from public.booking_requests r, k where public.phone_key(r.phone) = k.key),
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object('rating', q.rating, 'tags', q.tags, 'quote', q.quote, 'created_at', q.created_at) order by q.created_at desc)
      from (select c.* from public.client_reviews c, k where c.phone_key = k.key and (c.quote <> '' or cardinality(c.tags) > 0)
            order by c.created_at desc limit 3) q
    ), '[]'::jsonb)
  );
$$;

create or replace function public.review_client(p_request uuid, p_rating int, p_tags text[], p_quote text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
begin
  select * into r from public.booking_requests where id = p_request and owner = auth.uid() and status = 'aceito';
  if not found then raise exception 'nao_encontrado'; end if;
  select * into j from public.jobs where request_id = r.id and owner = auth.uid();
  if not found or j.status in ('cancelada', 'falta') then raise exception 'nao_encontrado'; end if;
  if j.status <> 'paga' and j.date > public.today_br() then raise exception 'cedo_demais'; end if;
  insert into public.client_reviews (request_id, pro, phone_key, rating, tags, quote)
  values (r.id, auth.uid(), public.phone_key(r.phone), greatest(1, least(p_rating, 5)), coalesce(p_tags[1:6], '{}'), left(coalesce(trim(p_quote), ''), 300))
  on conflict (request_id) do update
    set rating = excluded.rating, tags = excluded.tags, quote = excluded.quote, updated_at = now();
  return true;
end $$;

-- ---------- Cliente: guardar pedidos, ver histórico e a própria nota ----------
create or replace function public.claim_requests(p_items jsonb) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  n int;
begin
  if not exists (select 1 from public.client_accounts where id = auth.uid()) then raise exception 'sem_conta'; end if;
  update public.booking_requests r set client_user = auth.uid()
  from jsonb_to_recordset(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) as i(id uuid, token uuid)
  where r.id = i.id and r.client_token = i.token and r.client_user is null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.my_requests() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'token', r.client_token,
    'date', r.date,
    'start_time', r.start_time,
    'service', t.name,
    'service_id', r.service_id,
    'neighborhood', r.neighborhood,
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
  where r.client_user = auth.uid();
$$;

-- A cliente vê o que as diaristas acharam, sem saber quem escreveu cada uma.
create or replace function public.my_client_reputation() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'rating', round(avg(c.rating), 1),
    'review_count', count(c.id),
    'reviews', coalesce(jsonb_agg(jsonb_build_object('rating', c.rating, 'tags', c.tags, 'quote', c.quote, 'created_at', c.created_at)
                        order by c.created_at desc) filter (where c.id is not null), '[]'::jsonb)
  )
  from public.booking_requests r
  join public.client_reviews c on c.request_id = r.id
  where r.client_user = auth.uid();
$$;

-- ---------- Diarista vê a reputação da cliente antes de dar o preço ----------
create or replace function public.pro_feed() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'mine_status') is null, item ->> 'date', item ->> 'start_time')
    from (
      select jsonb_build_object(
        'id', r.id,
        'client_name', split_part(r.name, ' ', 1),
        'client', public.client_reputation(r.phone),
        'date', r.date,
        'start_time', r.start_time,
        'end_time', r.end_time,
        'city', r.city,
        'neighborhood', r.neighborhood,
        'size', r.size,
        'rooms', r.rooms,
        'frequency', r.frequency,
        'notes', r.notes,
        'details', r.details,
        'service_id', r.service_id,
        'service', t.name,
        'min_price', t.min_price,
        'hours', t.hours,
        'expires_at', r.expires_at,
        'status', case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end,
        'bid_count', (select count(*) from public.bids x where x.request_id = r.id and x.status = 'ativo'),
        'in_my_area', public.norm(r.neighborhood) in (select public.norm(n) from unnest(p.neighborhoods) n),
        'mine_price', b.price,
        'mine_message', b.message,
        'mine_status', b.status,
        'created_at', r.created_at
      ) as item
      from public.booking_requests r
      join public.service_types t on t.id = r.service_id
      left join public.bids b on b.request_id = r.id and b.owner = p.id
      where (
        -- Pedidos abertos na cidade dela, de faxina que ela faz, em dia livre e dentro do limite da cliente.
        b.id is null
        and public.request_is_open(r)
        and public.norm(r.city) = public.norm(p.city)
        and public.pro_does(p, r.service_id)
        and public.pro_free_on(p, r.date)
        and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week()
      ) or (
        -- Pedidos em que ela já deu lance (para acompanhar o resultado).
        b.id is not null and r.created_at > now() - interval '14 days'
      )
      limit 100
    ) feed
  ), '[]'::jsonb);
end $$;

-- ---------- Permissões ----------
revoke all on function public.client_reputation(text) from public, anon, authenticated;
revoke all on function public.link_request_to_client() from public, anon, authenticated;
revoke all on function public.touch_client_account() from public, anon, authenticated;
revoke all on function public.review_client(uuid, int, text[], text) from public, anon;
revoke all on function public.claim_requests(jsonb) from public, anon;
revoke all on function public.my_requests() from public, anon;
revoke all on function public.my_client_reputation() from public, anon;
grant execute on function public.review_client(uuid, int, text[], text) to authenticated;
grant execute on function public.claim_requests(jsonb) to authenticated;
grant execute on function public.my_requests() to authenticated;
grant execute on function public.my_client_reputation() to authenticated;
