-- De onde veio cada diarista e cada pedido, e o painel de administração com os números da semana.

-- ---------- Origem (canal) ----------
-- O canal é só uma etiqueta curta que vem no link (?origem=grupo-diaristas-zona-sul).
alter table public.profiles add column source text check (source ~ '^[a-z0-9][a-z0-9-]{0,39}$');
alter table public.booking_requests add column source text check (source ~ '^[a-z0-9][a-z0-9-]{0,39}$');

create or replace function public.clean_source(p text) returns text language sql immutable as $$
  select case when lower(trim(coalesce(p, ''))) ~ '^[a-z0-9][a-z0-9-]{0,39}$' then lower(trim(p)) end;
$$;

-- A diarista recém-cadastrada grava o canal uma vez; depois não muda mais.
create or replace function public.set_my_source(p_source text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  s text := public.clean_source(p_source);
begin
  if auth.uid() is null or s is null then return false; end if;
  update public.profiles set source = s where id = auth.uid() and source is null;
  return found;
end $$;

-- Quem pediu a faxina grava o canal do pedido (só com o token do pedido, e só uma vez).
create or replace function public.set_request_source(p_id uuid, p_token uuid, p_source text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  s text := public.clean_source(p_source);
begin
  if s is null then return false; end if;
  update public.booking_requests set source = s
  where id = p_id and client_token = p_token and source is null and created_at > now() - interval '1 hour';
  return found;
end $$;

revoke all on function public.clean_source(text) from public, anon, authenticated;
revoke all on function public.set_my_source(text) from public;
revoke all on function public.set_request_source(uuid, uuid, text) from public;
grant execute on function public.set_my_source(text) to authenticated;
grant execute on function public.set_request_source(uuid, uuid, text) to anon, authenticated;

-- ---------- Administradores ----------
-- Sem políticas: ninguém lê pela API. Para liberar alguém, rode no SQL do Supabase:
--   insert into public.admins (email) values ('email@exemplo.com');
create table public.admins (
  email text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------- Números do painel ----------
create or replace function public.admin_metrics(p_days int default 7) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := greatest(1, least(coalesce(p_days, 7), 90));
  since timestamptz := now() - make_interval(days => days);
  result jsonb;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;

  with
  reqs as (
    select r.*,
      (select min(b.created_at) from public.bids b where b.request_id = r.id) as first_bid,
      (select count(*) from public.bids b where b.request_id = r.id) as bid_count
    from public.booking_requests r
    where r.service_id is not null
  ),
  pros as (
    select p.*,
      coalesce(p.source, case when p.referred_by is not null then 'indicacao' end, 'direto') as channel,
      (p.paid_until is not null and p.paid_until >= current_date) as paying,
      (p.plan_status = 'trial' and p.trial_ends_at >= now()) as in_trial
    from public.profiles p
    where p.name <> ''
  ),
  win as (select * from reqs where created_at >= since),
  weeks as (
    select generate_series(date_trunc('week', now() - interval '7 weeks'), date_trunc('week', now()), interval '1 week') as wk
  )
  select jsonb_build_object(
    'days', days,
    'requests', (select count(*) from win),
    'responded_4h', (select count(*) from win where first_bid is not null and first_bid <= created_at + interval '4 hours'),
    'responded', (select count(*) from win where first_bid is not null),
    'chosen', (select count(*) from win where status = 'aceito'),
    'median_minutes', (select round(percentile_cont(0.5) within group (order by extract(epoch from first_bid - created_at) / 60))
                         from win where first_bid is not null),
    'avg_bids', (select round(avg(bid_count)::numeric, 1) from win),
    'pros_total', (select count(*) from pros),
    'pros_new', (select count(*) from pros where created_at >= since),
    'pros_paying', (select count(*) from pros where paying),
    'pros_trial', (select count(*) from pros where in_trial and not paying),
    'pros_overdue', (select count(*) from pros where plan_status = 'overdue'),
    'pros_canceled', (select count(*) from pros where plan_status = 'canceled' and updated_at >= since),
    'pros_active', (select count(distinct b.owner) from public.bids b join pros p on p.id = b.owner where p.paying and b.created_at >= since),
    'trial_ended', (select count(*) from pros where trial_ends_at between now() - interval '90 days' and now()),
    'trial_converted', (select count(*) from pros where trial_ends_at between now() - interval '90 days' and now() and paid_until is not null),
    'clients_60d', (select count(distinct public.phone_key(phone)) from reqs where status = 'aceito' and created_at >= now() - interval '60 days'),
    'clients_repeat_60d', (select count(*) from (
        select public.phone_key(phone) from reqs where status = 'aceito' and created_at >= now() - interval '60 days'
        group by 1 having count(*) > 1) x),
    'referrals', (select count(*) from public.referrals where created_at >= since),
    'mrr', (select count(*) from pros where paying) * 59,
    'channels', coalesce((
      select jsonb_agg(c order by c.pros_new desc, c.requests desc, c.channel) from (
        select ch.channel,
          (select count(*) from pros p where p.channel = ch.channel and p.created_at >= since) as pros_new,
          (select count(*) from pros p where p.channel = ch.channel and p.paying) as pros_paying,
          (select count(*) from win r where coalesce(r.source, 'direto') = ch.channel) as requests,
          (select count(*) from win r where coalesce(r.source, 'direto') = ch.channel and r.status = 'aceito') as chosen
        from (
          select channel from pros
          union select coalesce(source, 'direto') from reqs where created_at >= since
        ) ch
      ) c where c.pros_new > 0 or c.pros_paying > 0 or c.requests > 0), '[]'::jsonb),
    'cities', coalesce((
      select jsonb_agg(c order by c.requests desc) from (
        select min(w.city) as city,
          count(*) as requests,
          count(*) filter (where first_bid is not null and first_bid <= created_at + interval '4 hours') as responded_4h,
          (select count(*) from pros p where public.norm(p.city) = w.k and (p.paying or p.in_trial)) as pros
        from (select *, public.norm(city) as k from win) w group by w.k
      ) c), '[]'::jsonb),
    'weekly', (
      select jsonb_agg(jsonb_build_object(
        'week', to_char(wk, 'YYYY-MM-DD'),
        'requests', (select count(*) from reqs r where r.created_at >= wk and r.created_at < wk + interval '1 week'),
        'responded_4h', (select count(*) from reqs r where r.created_at >= wk and r.created_at < wk + interval '1 week'
                          and r.first_bid is not null and r.first_bid <= r.created_at + interval '4 hours'),
        'pros_new', (select count(*) from pros p where p.created_at >= wk and p.created_at < wk + interval '1 week')
      ) order by wk) from weeks)
  ) into result;
  return result;
end $$;

revoke all on function public.admin_metrics(int) from public, anon;
grant execute on function public.admin_metrics(int) to authenticated;
