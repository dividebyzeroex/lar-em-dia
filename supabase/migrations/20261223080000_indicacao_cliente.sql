-- Cliente indica a própria diarista para o Lustrei.
-- A cliente gera um convite (código curto) e manda pelo WhatsApp; nada da diarista é guardado
-- até ela mesma se cadastrar pelo link.

create table if not exists public.client_invites (
  code text primary key check (code ~ '^[a-z0-9]{8}$'),
  client_name text not null check (char_length(client_name) between 1 and 80),
  neighborhood text not null default '' check (char_length(neighborhood) <= 80),
  city text not null default '' check (char_length(city) <= 80),
  created_at timestamptz not null default now()
);
alter table public.client_invites enable row level security;
create index if not exists client_invites_created on public.client_invites (created_at desc);

alter table public.profiles add column if not exists client_invite text references public.client_invites (code) on delete set null;

-- A cliente (com ou sem conta) cria o convite.
create or replace function public.create_client_invite(p_name text, p_neighborhood text, p_city text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_code text;
begin
  if char_length(trim(coalesce(p_name, ''))) < 1 then raise exception 'invalido'; end if;
  -- Contra abuso: no máximo 500 convites por hora no total.
  if (select count(*) from public.client_invites where created_at > now() - interval '1 hour') >= 500 then raise exception 'muitos'; end if;
  loop
    v_code := substr(md5(random()::text || clock_timestamp()::text), 1, 8);
    exit when v_code ~ '^[a-z0-9]{8}$' and not exists (select 1 from public.client_invites where code = v_code);
  end loop;
  insert into public.client_invites (code, client_name, neighborhood, city)
  values (v_code, left(trim(p_name), 80), left(trim(coalesce(p_neighborhood, '')), 80), left(trim(coalesce(p_city, '')), 80));
  return v_code;
end $$;

-- Quem indicou (primeiro nome e bairro) e quais diaristas já entraram pelo convite.
create or replace function public.client_invite_info(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'client', split_part(i.client_name, ' ', 1),
    'neighborhood', i.neighborhood,
    'city', i.city,
    'joined', coalesce((
      select jsonb_agg(split_part(p.name, ' ', 1) order by p.created_at)
      from public.profiles p where p.client_invite = i.code and p.name <> ''
    ), '[]'::jsonb)
  )
  from public.client_invites i where i.code = lower(p_code);
$$;

-- A diarista recém-cadastrada grava por qual convite chegou (uma vez só, nos primeiros 7 dias).
create or replace function public.set_my_client_invite(p_code text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  update public.profiles set client_invite = lower(p_code)
  where id = auth.uid() and client_invite is null and created_at > now() - interval '7 days'
    and exists (select 1 from public.client_invites where code = lower(p_code));
  return found;
end $$;

revoke all on function public.create_client_invite(text, text, text) from public;
revoke all on function public.client_invite_info(text) from public;
revoke all on function public.set_my_client_invite(text) from public, anon;
grant execute on function public.create_client_invite(text, text, text) to anon, authenticated;
grant execute on function public.client_invite_info(text) to anon, authenticated;
grant execute on function public.set_my_client_invite(text) to authenticated;

-- Painel: clientes que trouxeram diaristas.
create or replace function public.admin_client_invites() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object(
    'invites', (select count(*) from public.client_invites),
    'joined', (select count(*) from public.profiles where client_invite is not null and name <> ''),
    'top', coalesce((
      select jsonb_agg(t order by t.joined desc, t.created_at desc) from (
        select i.client_name, i.neighborhood, i.city, i.created_at,
               (select count(*) from public.profiles p where p.client_invite = i.code and p.name <> '') as joined,
               (select coalesce(jsonb_agg(p.name order by p.created_at), '[]'::jsonb) from public.profiles p where p.client_invite = i.code and p.name <> '') as pros
        from public.client_invites i
        where exists (select 1 from public.profiles p where p.client_invite = i.code and p.name <> '')
        limit 50
      ) t
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_client_invites() from public, anon;
grant execute on function public.admin_client_invites() to authenticated;
