-- Leads de prospecção: pessoas que pediram faxina (ou trabalho) em redes sociais e foram abordadas pelo agente Muse.
-- O agente entra por /api/leads com chave própria, que só alcança estas tabelas. O painel usa as funções admin_*.

create table if not exists public.lead_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Muse',
  -- Só o resumo (sha256). A chave aparece uma vez, no painel, e não fica guardada.
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  hint text not null default '',
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table public.lead_keys enable row level security;
revoke all on public.lead_keys from anon, authenticated;

create table if not exists public.leads_prospeccao (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 120),
  tipo text not null check (tipo in ('cliente', 'diarista')),
  servico text not null check (servico in ('faxina_padrao', 'faxina_rapida', 'faxina_pesada', 'passar_roupa', 'cozinhar_semana', 'pos_obra', 'mudanca', 'organizacao', 'pos_festa', 'airbnb', 'comercial', 'outro')),
  cidade text not null check (char_length(cidade) between 1 and 80),
  bairro text check (char_length(bairro) <= 80),
  canal text not null check (canal in ('facebook', 'instagram', 'threads', 'whatsapp', 'grupo_post')),
  -- Só https: o painel abre estes endereços com um toque.
  post_url text check (post_url ~* '^https://' and char_length(post_url) <= 600),
  comentario_url text check (comentario_url ~* '^https://' and char_length(comentario_url) <= 600),
  texto_abordagem text check (char_length(texto_abordagem) <= 3000),
  status text not null default 'abordado' check (status in ('abordado', 'respondeu', 'interessado', 'pediu', 'sem_resposta', 'recusou', 'fora_de_area', 'invalido')),
  data_post timestamptz,
  abordado_em timestamptz not null,
  respondeu_em timestamptz,
  pedido_id uuid references public.booking_requests (id) on delete set null,
  observacao text check (char_length(observacao) <= 3000),
  dedupe_key text not null unique check (char_length(dedupe_key) between 1 and 200),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists leads_abordado_idx on public.leads_prospeccao (abordado_em desc);
create index if not exists leads_status_idx on public.leads_prospeccao (status);
create index if not exists leads_pedido_idx on public.leads_prospeccao (pedido_id) where pedido_id is not null;
alter table public.leads_prospeccao enable row level security;
revoke all on public.leads_prospeccao from anon, authenticated;

-- ---------- O miolo, usado pela rota e pelo painel ----------

-- Quem respondeu ganha a hora da resposta; quem tem pedido vira "pediu".
create or replace function public.leads_touch() returns trigger language plpgsql set search_path to 'public' as $$
begin
  new.atualizado_em := now();
  if new.pedido_id is not null and (tg_op = 'INSERT' or new.pedido_id is distinct from old.pedido_id) then new.status := 'pediu'; end if;
  if new.respondeu_em is null and new.status in ('respondeu', 'interessado', 'pediu', 'recusou') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    new.respondeu_em := case when tg_op = 'INSERT' then new.abordado_em else now() end;
  end if;
  return new;
end $$;
drop trigger if exists leads_touch on public.leads_prospeccao;
create trigger leads_touch before insert or update on public.leads_prospeccao for each row execute function public.leads_touch();

create or replace function public.lead_key_check(p_hash text) returns text
language plpgsql security definer set search_path to 'public' as $$
declare k public.lead_keys;
begin
  select * into k from public.lead_keys where key_hash = p_hash and revoked_at is null;
  if not found then return 'chave'; end if;
  if k.last_used_at is null or k.last_used_at < now() - interval '1 minute' then update public.lead_keys set last_used_at = now() where id = k.id; end if;
  return 'ok';
end $$;

-- Os campos já chegam conferidos pela rota. Chave repetida não cria outro: devolve o que existe.
create or replace function public.leads_insert(p_leads jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  x jsonb;
  v public.leads_prospeccao;
  v_id uuid;
  v_out jsonb := '[]'::jsonb;
begin
  if (select count(*) from public.leads_prospeccao where criado_em > now() - interval '1 day') + jsonb_array_length(p_leads) > 3000 then raise exception 'limite'; end if;
  for x in select value from jsonb_array_elements(p_leads) loop
    v_id := null;
    begin
      insert into public.leads_prospeccao (nome, tipo, servico, cidade, bairro, canal, post_url, comentario_url, texto_abordagem, status, data_post, abordado_em, respondeu_em, pedido_id, observacao, dedupe_key)
      values (x ->> 'nome', x ->> 'tipo', x ->> 'servico', x ->> 'cidade', x ->> 'bairro', x ->> 'canal', x ->> 'post_url', x ->> 'comentario_url', x ->> 'texto_abordagem',
        coalesce(x ->> 'status', 'abordado'), (x ->> 'data_post')::timestamptz, (x ->> 'abordado_em')::timestamptz, (x ->> 'respondeu_em')::timestamptz, (x ->> 'pedido_id')::uuid, x ->> 'observacao', x ->> 'dedupe_key')
      on conflict (dedupe_key) do nothing returning id into v_id;
      if v_id is null then
        select * into v from public.leads_prospeccao where dedupe_key = x ->> 'dedupe_key';
        v_out := v_out || jsonb_build_object('dedupe_key', v.dedupe_key, 'id', v.id, 'duplicado', true, 'status', v.status);
      else
        v_out := v_out || jsonb_build_object('dedupe_key', x ->> 'dedupe_key', 'id', v_id, 'duplicado', false);
      end if;
    exception
      when foreign_key_violation then v_out := v_out || jsonb_build_object('dedupe_key', x ->> 'dedupe_key', 'erro', 'pedido_id não encontrado');
      when check_violation or not_null_violation then v_out := v_out || jsonb_build_object('dedupe_key', x ->> 'dedupe_key', 'erro', 'campo inválido');
    end;
  end loop;
  return v_out;
end $$;

-- Só mexe no que veio em p_patch.
create or replace function public.leads_change(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v public.leads_prospeccao;
begin
  select * into v from public.leads_prospeccao where id = p_id for update;
  if not found then return null; end if;
  if p_patch ->> 'pedido_id' is not null and not exists (select 1 from public.booking_requests where id = (p_patch ->> 'pedido_id')::uuid) then raise exception 'pedido_nao_encontrado'; end if;
  v := jsonb_populate_record(v, p_patch - 'id' - 'dedupe_key' - 'criado_em' - 'atualizado_em');
  update public.leads_prospeccao set nome = v.nome, tipo = v.tipo, servico = v.servico, cidade = v.cidade, bairro = v.bairro, canal = v.canal, post_url = v.post_url,
    comentario_url = v.comentario_url, texto_abordagem = v.texto_abordagem, status = v.status, data_post = v.data_post, abordado_em = v.abordado_em,
    respondeu_em = v.respondeu_em, pedido_id = v.pedido_id, observacao = v.observacao
  where id = p_id returning * into v;
  return to_jsonb(v);
end $$;

create or replace function public.leads_find(p_filter jsonb, p_page integer, p_size integer) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with f as materialized (
    select * from public.leads_prospeccao l
    where (coalesce(p_filter ->> 'status', '') = '' or l.status = p_filter ->> 'status')
      and (coalesce(p_filter ->> 'tipo', '') = '' or l.tipo = p_filter ->> 'tipo')
      and (coalesce(p_filter ->> 'servico', '') = '' or l.servico = p_filter ->> 'servico')
      and (coalesce(p_filter ->> 'cidade', '') = '' or public.norm(l.cidade) = public.norm(p_filter ->> 'cidade'))
      and (coalesce(p_filter ->> 'de', '') = '' or l.abordado_em >= (p_filter ->> 'de')::date::timestamp at time zone 'America/Sao_Paulo')
      and (coalesce(p_filter ->> 'ate', '') = '' or l.abordado_em < ((p_filter ->> 'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo')
      and (coalesce(p_filter ->> 'busca', '') = '' or position(public.norm(p_filter ->> 'busca') in public.norm(l.nome)) > 0)
  )
  select jsonb_build_object('total', (select count(*) from f), 'leads', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.abordado_em desc, x.id) from (
      select * from f order by abordado_em desc, id limit greatest(1, least(p_size, 200)) offset (greatest(p_page, 1) - 1) * greatest(1, least(p_size, 200))
    ) x), '[]'::jsonb));
$$;

create or replace function public.leads_summary() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'total', count(*),
    'hoje', count(*) filter (where (abordado_em at time zone 'America/Sao_Paulo')::date = public.today_br()),
    'semana', count(*) filter (where (abordado_em at time zone 'America/Sao_Paulo')::date > public.today_br() - 7),
    'responderam', count(*) filter (where respondeu_em is not null),
    'pediram', count(*) filter (where status = 'pediu'),
    'conversao_pediu_pct', coalesce(round(100.0 * count(*) filter (where status = 'pediu') / nullif(count(*), 0), 1), 0),
    'por_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from public.leads_prospeccao group by 1) x),
    'por_cidade', (select coalesce(jsonb_object_agg(cidade, n), '{}'::jsonb) from (select min(cidade) cidade, count(*) n from public.leads_prospeccao group by public.norm(cidade)) x),
    'por_servico', (select coalesce(jsonb_object_agg(servico, n), '{}'::jsonb) from (select servico, count(*) n from public.leads_prospeccao group by 1) x))
  from public.leads_prospeccao;
$$;

-- ---------- Painel ----------

create or replace function public.admin_leads(p_filter jsonb default '{}', p_page integer default 1, p_size integer default 50) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return public.leads_find(coalesce(p_filter, '{}'::jsonb), p_page, p_size)
    || jsonb_build_object('resumo', public.leads_summary());
end $$;

create or replace function public.admin_lead_save(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  -- Pelo painel mudam só a situação, a observação e o pedido.
  v := public.leads_change(p_id, (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(p_patch) where key in ('status', 'observacao', 'pedido_id')));
  if v is null then raise exception 'nao_encontrado'; end if;
  return v;
end $$;

-- A pessoa pediu para sair da lista, ou foi um teste.
create or replace function public.admin_lead_remove(p_id uuid) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  delete from public.leads_prospeccao where id = p_id;
  return found;
end $$;

create or replace function public.admin_lead_keys() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'hint', hint, 'created_at', created_at, 'last_used_at', last_used_at) order by created_at desc)
    from public.lead_keys where revoked_at is null), '[]'::jsonb);
end $$;

create or replace function public.admin_lead_key_create(p_hash text, p_hint text) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v uuid;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if (select count(*) from public.lead_keys where revoked_at is null) >= 3 then raise exception 'chaves_demais'; end if;
  insert into public.lead_keys (key_hash, hint) values (p_hash, right(coalesce(p_hint, ''), 4)) returning id into v;
  return v;
end $$;

create or replace function public.admin_lead_key_revoke(p_id uuid) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.lead_keys set revoked_at = now() where id = p_id and revoked_at is null;
  return found;
end $$;

revoke all on function public.leads_touch(), public.lead_key_check(text), public.leads_insert(jsonb), public.leads_change(uuid, jsonb), public.leads_find(jsonb, integer, integer), public.leads_summary() from public, anon, authenticated;
grant execute on function public.lead_key_check(text), public.leads_insert(jsonb), public.leads_change(uuid, jsonb), public.leads_find(jsonb, integer, integer), public.leads_summary() to service_role;
revoke all on function public.admin_leads(jsonb, integer, integer), public.admin_lead_save(uuid, jsonb), public.admin_lead_remove(uuid), public.admin_lead_keys(), public.admin_lead_key_create(text, text), public.admin_lead_key_revoke(uuid) from public, anon;
grant execute on function public.admin_leads(jsonb, integer, integer), public.admin_lead_save(uuid, jsonb), public.admin_lead_remove(uuid), public.admin_lead_keys(), public.admin_lead_key_create(text, text), public.admin_lead_key_revoke(uuid) to authenticated;
