-- Avisos no celular (Web Push). Só o servidor (/api/push, com a chave de serviço) lê e escreve aqui.

-- Celulares que aceitaram receber avisos. A diarista fica ligada ao perfil; a cliente, aos pedidos.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  profile_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index push_subscriptions_profile on public.push_subscriptions (profile_id);

-- Pedidos que a cliente quer acompanhar por aviso.
create table public.push_watch (
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  request_id uuid not null references public.booking_requests (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (subscription_id, request_id)
);
create index push_watch_request on public.push_watch (request_id);

-- Cada aviso sai uma vez só (evita repetição e abuso).
create table public.push_log (
  kind text not null,
  ref text not null,
  sent_at timestamptz not null default now(),
  primary key (kind, ref)
);

-- Chaves do servidor de avisos (VAPID), criadas pelo próprio servidor na primeira vez.
create table public.app_secrets (
  name text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
alter table public.push_watch enable row level security;
alter table public.push_log enable row level security;
alter table public.app_secrets enable row level security;
revoke all on public.push_subscriptions, public.push_watch, public.push_log, public.app_secrets from anon, authenticated;

-- Diaristas que devem saber de um pedido novo: as mesmas que o veem na lista de solicitações.
create or replace function public.push_targets_for_request(p_request uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(p.id), '{}')
  from public.booking_requests r
  join public.profiles p on public.norm(p.city) = public.norm(r.city)
  where r.id = p_request
    and public.request_is_open(r)
    and p.name <> ''
    and public.plan_active(p)
    and public.pro_does(p, r.service_id)
    and public.pro_free_on(p, r.date)
    and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week();
$$;

revoke all on function public.push_targets_for_request(uuid) from public, anon, authenticated;
grant execute on function public.push_targets_for_request(uuid) to service_role;
