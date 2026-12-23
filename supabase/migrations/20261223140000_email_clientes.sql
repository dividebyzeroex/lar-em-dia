-- E-mail personalizado do painel: quem recebe e quem pediu para sair.

create table if not exists public.email_optout (
  email text primary key,
  created_at timestamptz not null default now()
);
alter table public.email_optout enable row level security;
revoke all on public.email_optout from anon, authenticated;

-- Lista de quem recebe (só a rota /api/email chama, com a chave de serviço).
create or replace function public.email_audience(p_audience text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('email', x.email, 'nome', x.nome) order by x.email), '[]'::jsonb)
  from (
    select distinct on (lower(u.email)) lower(u.email) as email, coalesce(nullif(trim(a.name), ''), '') as nome
    from public.client_accounts a
    join auth.users u on u.id = a.id
    where p_audience = 'clientes'
      and u.email is not null and u.email not like '%@lustrei.local'
      and not exists (select 1 from public.profiles p where p.id = a.id)
    union all
    select distinct on (lower(u.email)) lower(u.email), coalesce(nullif(trim(p.name), ''), '')
    from public.profiles p
    join auth.users u on u.id = p.id
    where p_audience = 'diaristas'
      and u.email is not null and u.email not like '%@lustrei.local'
      and p.blocked_at is null
  ) x
  where not exists (select 1 from public.email_optout o where o.email = x.email);
$$;
revoke all on function public.email_audience(text) from public, anon, authenticated;
grant execute on function public.email_audience(text) to service_role;
