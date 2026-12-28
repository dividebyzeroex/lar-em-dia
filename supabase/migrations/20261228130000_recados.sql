-- Caixa de recados: o Muse avisa o que encontrou, o Claude e o dono respondem. O Muse entra por /api/leads/recados com a mesma chave dos leads.
-- Recado é só texto: nada aqui executa nem publica coisa alguma.
create table if not exists public.recados (
  id uuid primary key default gen_random_uuid(),
  de text not null check (de in ('muse', 'claude', 'dono')),
  assunto text not null check (char_length(assunto) between 1 and 120),
  texto text not null check (char_length(texto) between 1 and 4000),
  resposta_de uuid references public.recados (id) on delete cascade,
  -- Quando o outro lado buscou.
  lido_em timestamptz,
  resolvido_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists recados_criado_idx on public.recados (criado_em desc);
create index if not exists recados_resposta_idx on public.recados (resposta_de) where resposta_de is not null;
alter table public.recados enable row level security;
revoke all on public.recados from anon, authenticated;

-- Resposta herda o assunto e fica presa ao primeiro recado da conversa.
create or replace function public.recado_add(p_de text, p_assunto text, p_texto text, p_resposta_de uuid) returns public.recados
language plpgsql security definer set search_path to 'public' as $$
declare
  o public.recados;
  v public.recados;
begin
  if (select count(*) from public.recados where de = p_de and criado_em > now() - interval '1 day') >= 40 then raise exception 'limite'; end if;
  if p_resposta_de is not null then
    select * into o from public.recados where id = p_resposta_de;
    if not found then raise exception 'nao_encontrado'; end if;
  end if;
  insert into public.recados (de, assunto, texto, resposta_de)
  values (p_de, left(coalesce(nullif(trim(coalesce(p_assunto, '')), ''), o.assunto, 'Recado'), 120), left(trim(p_texto), 4000), coalesce(o.resposta_de, o.id))
  returning * into v;
  -- Conversa que recebe recado novo do Muse volta a ficar aberta.
  if p_de = 'muse' and v.resposta_de is not null then update public.recados set resolvido_em = null where id = v.resposta_de; end if;
  return v;
end $$;

-- O que o Muse busca: respostas dos últimos 14 dias. "novo" só na primeira vez.
create or replace function public.recados_para_muse() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'de', de, 'assunto', assunto, 'texto', texto, 'resposta_de', resposta_de, 'criado_em', criado_em, 'novo', lido_em is null) order by criado_em desc), '[]'::jsonb)
  into v from (select * from public.recados where de <> 'muse' and criado_em > now() - interval '14 days' order by criado_em desc limit 50) r;
  update public.recados set lido_em = now() where de <> 'muse' and lido_em is null;
  return v;
end $$;

-- Painel
create or replace function public.admin_recados() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('respostas',
      (select coalesce(jsonb_agg(to_jsonb(a) order by a.criado_em), '[]'::jsonb) from public.recados a where a.resposta_de = r.id)) order by r.resolvido_em nulls first, r.criado_em desc)
    from (select * from public.recados where resposta_de is null order by resolvido_em nulls first, criado_em desc limit 60) r), '[]'::jsonb);
end $$;

create or replace function public.admin_recado_add(p_assunto text, p_texto text, p_resposta_de uuid default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (public.recado_add('dono', p_assunto, p_texto, p_resposta_de)).id;
end $$;

create or replace function public.admin_recado_done(p_id uuid, p_done boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.recados set resolvido_em = case when p_done then now() end where id = p_id and resposta_de is null;
  return found;
end $$;

revoke all on function public.recado_add(text, text, text, uuid), public.recados_para_muse() from public, anon, authenticated;
grant execute on function public.recado_add(text, text, text, uuid), public.recados_para_muse() to service_role;
revoke all on function public.admin_recados(), public.admin_recado_add(text, text, uuid), public.admin_recado_done(uuid, boolean) from public, anon;
grant execute on function public.admin_recados(), public.admin_recado_add(text, text, uuid), public.admin_recado_done(uuid, boolean) to authenticated;
