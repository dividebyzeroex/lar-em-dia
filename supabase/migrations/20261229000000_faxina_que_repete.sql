-- Cliente fixa da própria diarista: ela anota uma vez e a agenda se completa sozinha, 8 semanas à frente.
-- É só organização dela: não passa por pedido, não avisa a cliente e funciona com o plano pausado.
create table if not exists public.job_repeats (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  client_id uuid references public.clients (id) on delete set null,
  client_name text not null check (char_length(client_name) between 2 and 80),
  client_phone text not null default '' check (char_length(client_phone) <= 30),
  address text not null default '' check (char_length(address) <= 200),
  neighborhood text not null default '' check (char_length(neighborhood) <= 60),
  value numeric(10, 2) not null check (value > 0 and value <= 20000),
  size text not null default 'Média',
  rooms int not null default 3 check (rooms between 1 and 60),
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null check (end_time ~ '^\d{2}:\d{2}$'),
  every_days int not null check (every_days in (7, 14, 28)),
  first_date date not null,
  stopped_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists job_repeats_owner on public.job_repeats (owner) where stopped_at is null;
create index if not exists job_repeats_client on public.job_repeats (client_id) where client_id is not null;
alter table public.job_repeats enable row level security;
revoke all on public.job_repeats from anon, authenticated;

alter table public.jobs add column if not exists repeat_id uuid references public.job_repeats (id) on delete set null;
-- Uma faxina por data. A desmarcada continua contando: a agenda não marca de novo o que ela tirou.
create unique index if not exists jobs_repeat_date on public.jobs (repeat_id, date) where repeat_id is not null;

create or replace function public.protect_job_repeat() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user = 'authenticated' then new.repeat_id := case when tg_op = 'UPDATE' then old.repeat_id end; end if;
  return new;
end $$;
drop trigger if exists jobs_protect_repeat on public.jobs;
create trigger jobs_protect_repeat before insert or update on public.jobs for each row execute function public.protect_job_repeat();

create or replace function public.repeat_fill(p_id uuid) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare
  r public.job_repeats;
  today date := public.today_br();
  d date;
  n integer := 0;
begin
  select * into r from public.job_repeats where id = p_id and stopped_at is null for update;
  if not found then return 0; end if;
  for d in select g::date from generate_series(r.first_date, today + 56, make_interval(days => r.every_days)) g where g::date >= today loop
    if exists (select 1 from public.jobs where repeat_id = r.id and date = d) then continue; end if;
    if exists (select 1 from public.blocked_days where owner = r.owner and date = d) then continue; end if;
    begin
      insert into public.jobs (owner, client_id, repeat_id, client_name, client_phone, date, start_time, end_time, address, neighborhood, value, status, size, rooms, frequency)
      values (r.owner, r.client_id, r.id, r.client_name, r.client_phone, d, r.start_time, r.end_time, r.address, r.neighborhood, r.value,
        case when d > today then 'esperando' else 'confirmada' end, r.size, r.rooms,
        case r.every_days when 7 then 'Toda semana' when 14 then 'A cada 15 dias' else 'A cada 4 semanas' end);
      n := n + 1;
    exception when others then
      -- Semana que já tem 2 faxinas com a mesma cliente: pula esta data.
      if sqlerrm not like '%limite_semana%' then raise; end if;
    end;
  end loop;
  return n;
end $$;

create or replace function public.repeat_create(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  me uuid := auth.uid();
  v_client uuid := nullif(p ->> 'client_id', '')::uuid;
  v_first date := (p ->> 'date')::date;
  r public.job_repeats;
  n integer;
begin
  if me is null or not exists (select 1 from public.profiles where id = me and name <> '') then raise exception 'sem_acesso'; end if;
  if v_first is null or v_first < public.today_br() or v_first > public.today_br() + 56 then raise exception 'dia_invalido'; end if;
  if v_client is not null and not exists (select 1 from public.clients where id = v_client and owner = me) then raise exception 'cliente_invalida'; end if;
  if (select count(*) from public.job_repeats where owner = me and stopped_at is null) >= 60 then raise exception 'muitas_fixas'; end if;
  insert into public.job_repeats (owner, client_id, client_name, client_phone, address, neighborhood, value, size, rooms, start_time, end_time, every_days, first_date)
  values (me, v_client, trim(p ->> 'client_name'), coalesce(p ->> 'client_phone', ''), coalesce(p ->> 'address', ''), coalesce(p ->> 'neighborhood', ''), (p ->> 'value')::numeric,
    coalesce(nullif(p ->> 'size', ''), 'Média'), coalesce((p ->> 'rooms')::int, 3), p ->> 'start', p ->> 'end', (p ->> 'every')::int, v_first)
  returning * into r;
  n := public.repeat_fill(r.id);
  if n = 0 then raise exception 'sem_vaga'; end if;
  return jsonb_build_object('id', r.id, 'count', n);
end $$;

-- Tira da agenda o que vem de amanhã em diante. O que já foi feito ou pago fica, e o que ela passou para uma amiga também.
create or replace function public.repeat_stop(p_id uuid) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  update public.job_repeats set stopped_at = coalesce(stopped_at, now()) where id = p_id and owner = auth.uid();
  if not found then raise exception 'nao_encontrado'; end if;
  delete from public.jobs where repeat_id = p_id and owner = auth.uid() and date > public.today_br()
    and status in ('esperando', 'confirmada') and arrived_at is null and paid_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.repeats_tick() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare
  x uuid;
  n integer := 0;
begin
  for x in select r.id from public.job_repeats r join public.profiles p on p.id = r.owner where r.stopped_at is null and p.blocked_at is null loop
    begin
      n := n + public.repeat_fill(x);
    exception when others then
      raise warning '[repete] %: %', x, sqlerrm;
    end;
  end loop;
  return n;
end $$;

revoke all on function public.protect_job_repeat(), public.repeat_fill(uuid), public.repeat_create(jsonb), public.repeat_stop(uuid), public.repeats_tick() from public, anon, authenticated;
grant execute on function public.repeat_create(jsonb), public.repeat_stop(uuid) to authenticated;

select cron.schedule('lustrei-repete', '23 7 * * *', 'select public.repeats_tick()');
