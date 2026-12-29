-- Mensagens sugeridas: o Claude (ou o dono) deixa um texto pronto no painel e o dono manda a cada diarista pelo WhatsApp dele.
-- Nada aqui envia mensagem: o painel só abre o WhatsApp com o texto preenchido e guarda quando o dono abriu para quem.
-- No texto, {nome} vira o primeiro nome da diarista e {link} o endereço da página dela.
create table if not exists public.mensagens_sugeridas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 1 and 120),
  texto text not null check (char_length(texto) between 1 and 2000),
  de text not null default 'claude' check (de in ('claude', 'dono')),
  arquivada_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists mensagens_sugeridas_criado_idx on public.mensagens_sugeridas (criado_em desc);
alter table public.mensagens_sugeridas enable row level security;
revoke all on public.mensagens_sugeridas from anon, authenticated;

-- Para quem o dono já abriu o WhatsApp com cada mensagem (não garante que ele tocou em enviar).
create table if not exists public.mensagens_sugeridas_abertas (
  mensagem_id uuid not null references public.mensagens_sugeridas (id) on delete cascade,
  pro_id uuid not null references public.profiles (id) on delete cascade,
  aberto_em timestamptz not null default now(),
  primary key (mensagem_id, pro_id)
);
alter table public.mensagens_sugeridas_abertas enable row level security;
revoke all on public.mensagens_sugeridas_abertas from anon, authenticated;

create or replace function public.admin_mensagens() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(to_jsonb(m) || jsonb_build_object('abertas',
      (select coalesce(jsonb_object_agg(a.pro_id, a.aberto_em), '{}'::jsonb) from public.mensagens_sugeridas_abertas a where a.mensagem_id = m.id))
    order by m.arquivada_em nulls first, m.criado_em desc)
    from (select * from public.mensagens_sugeridas order by arquivada_em nulls first, criado_em desc limit 60) m), '[]'::jsonb);
end $$;

create or replace function public.admin_mensagem_add(p_titulo text, p_texto text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v uuid;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  insert into public.mensagens_sugeridas (titulo, texto, de) values (left(trim(p_titulo), 120), left(trim(p_texto), 2000), 'dono') returning id into v;
  return v;
end $$;

create or replace function public.admin_mensagem_editar(p_id uuid, p_titulo text, p_texto text) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.mensagens_sugeridas set titulo = left(trim(p_titulo), 120), texto = left(trim(p_texto), 2000) where id = p_id;
  return found;
end $$;

create or replace function public.admin_mensagem_arquivar(p_id uuid, p_arquivar boolean) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.mensagens_sugeridas set arquivada_em = case when p_arquivar then now() end where id = p_id;
  return found;
end $$;

-- p_aberta = false desfaz a marca (tocou sem querer).
create or replace function public.admin_mensagem_aberta(p_mensagem uuid, p_pro uuid, p_aberta boolean default true) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_aberta then
    insert into public.mensagens_sugeridas_abertas (mensagem_id, pro_id) values (p_mensagem, p_pro)
    on conflict (mensagem_id, pro_id) do update set aberto_em = now();
  else
    delete from public.mensagens_sugeridas_abertas where mensagem_id = p_mensagem and pro_id = p_pro;
  end if;
  return true;
end $$;

revoke all on function public.admin_mensagens(), public.admin_mensagem_add(text, text), public.admin_mensagem_editar(uuid, text, text), public.admin_mensagem_arquivar(uuid, boolean), public.admin_mensagem_aberta(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_mensagens(), public.admin_mensagem_add(text, text), public.admin_mensagem_editar(uuid, text, text), public.admin_mensagem_arquivar(uuid, boolean), public.admin_mensagem_aberta(uuid, uuid, boolean) to authenticated;
