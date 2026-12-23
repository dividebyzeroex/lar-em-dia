-- Registro do aceite dos termos de uso: quem, qual versão, quando, de onde.

create table public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  request_id uuid references public.booking_requests (id) on delete set null,
  kind text not null check (kind in ('diarista', 'cliente', 'parceiro', 'pedido')),
  version text not null check (char_length(version) between 1 and 20),
  accepted_at timestamptz not null default now(),
  ip text,
  user_agent text
);
create index terms_acceptances_user on public.terms_acceptances (user_id, kind, version);
create index terms_acceptances_request on public.terms_acceptances (request_id);
alter table public.terms_acceptances enable row level security;
-- Sem políticas: só as funções abaixo escrevem; o admin lê por função.

create or replace function public.terms_request_meta() returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'ip', nullif(trim(split_part(coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip', h ->> 'x-forwarded-for', ''), ',', 1)), ''),
    'ua', left(h ->> 'user-agent', 300))
  from (select coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb as h) s;
$$;

create or replace function public.accept_terms(p_kind text, p_version text) returns boolean
language plpgsql security definer set search_path = public as $$
declare meta jsonb := public.terms_request_meta();
begin
  if auth.uid() is null then raise exception 'sem_perfil'; end if;
  if p_kind not in ('diarista', 'cliente', 'parceiro') then raise exception 'termos_invalidos'; end if;
  if exists (select 1 from public.terms_acceptances where user_id = auth.uid() and kind = p_kind and version = p_version) then
    return true;
  end if;
  insert into public.terms_acceptances (user_id, kind, version, ip, user_agent)
  values (auth.uid(), p_kind, left(p_version, 20), meta ->> 'ip', meta ->> 'ua');
  return true;
end $$;
revoke all on function public.accept_terms(text, text) from public, anon;
grant execute on function public.accept_terms(text, text) to authenticated;

-- Pedido sem conta: vale o código secreto do pedido.
create or replace function public.accept_terms_request(p_request uuid, p_token text, p_version text) returns boolean
language plpgsql security definer set search_path = public as $$
declare meta jsonb := public.terms_request_meta();
begin
  if not exists (select 1 from public.booking_requests where id = p_request and client_token::text = p_token) then
    return false;
  end if;
  if exists (select 1 from public.terms_acceptances where request_id = p_request and version = p_version) then return true; end if;
  insert into public.terms_acceptances (user_id, request_id, kind, version, ip, user_agent)
  values (auth.uid(), p_request, 'pedido', left(p_version, 20), meta ->> 'ip', meta ->> 'ua');
  return true;
end $$;
revoke all on function public.accept_terms_request(uuid, text, text) from public;
grant execute on function public.accept_terms_request(uuid, text, text) to anon, authenticated;

create or replace function public.terms_accepted(p_kind text, p_version text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.terms_acceptances where user_id = auth.uid() and kind = p_kind and version = p_version);
$$;
revoke all on function public.terms_accepted(text, text) from public, anon;
grant execute on function public.terms_accepted(text, text) to authenticated;

-- Admin: histórico de aceites de uma pessoa (pelo e-mail ou pelo id).
create or replace function public.admin_terms_history(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'version', version, 'accepted_at', accepted_at, 'ip', ip, 'user_agent', user_agent)
    order by accepted_at desc) from public.terms_acceptances where user_id = p_user), '[]'::jsonb);
end $$;
revoke all on function public.admin_terms_history(uuid) from public, anon;
grant execute on function public.admin_terms_history(uuid) to authenticated;
