-- Referência de clientes antigas: a diarista manda um link, a pessoa responde três perguntas,
-- e o perfil mostra quem recomenda, sempre separado das notas das faxinas feitas pelo Lustrei.

create table if not exists public.references_sent (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)),
  owner uuid not null references public.profiles (id) on delete cascade,
  -- Como a diarista chamou a pessoa ao mandar o link.
  label text not null check (char_length(label) between 2 and 40),
  -- enviada: sem resposta. publicada: no perfil. revisar: a equipe confere antes.
  -- guardada: não recomendou, só a equipe lê. retirada: a equipe tirou.
  status text not null default 'enviada' check (status in ('enviada', 'publicada', 'revisar', 'guardada', 'retirada')),
  name text not null default '' check (char_length(name) <= 60),
  neighborhood text not null default '' check (char_length(neighborhood) <= 60),
  phone text not null default '' check (char_length(phone) <= 20),
  worked text check (worked in ('ate6m', 'ate1a', 'ate3a', 'mais3a')),
  tags text[] not null default '{}',
  recommends boolean,
  quote text not null default '' check (char_length(quote) <= 240),
  review_reason text not null default '',
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists references_sent_owner_idx on public.references_sent (owner, status);
create index if not exists references_sent_phone_idx on public.references_sent (public.phone_key(phone)) where phone <> '';
alter table public.references_sent enable row level security;
revoke all on public.references_sent from public, anon, authenticated;

/* Diarista: cria o link de uma cliente antiga. */
create or replace function public.reference_new(p_label text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v public.references_sent;
  v_label text := left(trim(regexp_replace(coalesce(p_label, ''), '\s+', ' ', 'g')), 40);
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and name <> '') then raise exception 'sem_acesso'; end if;
  if char_length(v_label) < 2 then raise exception 'referencia_nome'; end if;
  perform pg_advisory_xact_lock(hashtext('referencia:' || auth.uid()));
  -- O mesmo nome ainda sem resposta: vale o link que já existe.
  select * into v from public.references_sent where owner = auth.uid() and status = 'enviada' and public.norm(label) = public.norm(v_label) order by created_at desc limit 1;
  if v.id is null then
    if (select count(*) from public.references_sent where owner = auth.uid() and created_at > now() - interval '1 day') >= 10
       or (select count(*) from public.references_sent where owner = auth.uid()) >= 60 then raise exception 'referencia_limite'; end if;
    insert into public.references_sent (owner, label) values (auth.uid(), v_label) returning * into v;
  end if;
  return jsonb_build_object('code', v.code, 'label', v.label);
end $$;

/* Diarista: os links dela. Não diz quando alguém respondeu que não recomenda. */
create or replace function public.my_references() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'published', count(*) filter (where status = 'publicada'),
    'items', coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', case when status <> 'publicada' then code end, 'label', label,
      'status', case when status = 'publicada' then 'publicada' else 'enviada' end,
      'name', case when status = 'publicada' then public.first_name(name) end, 'quote', case when status = 'publicada' then quote end,
      'created_at', created_at) order by status = 'publicada' desc, created_at desc), '[]'::jsonb))
  from public.references_sent where owner = auth.uid() and status <> 'retirada';
$$;

/* Quem recebeu o link: de quem é o pedido. */
create or replace function public.reference_info(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('pro', public.first_name(p.name), 'full_name', p.name, 'slug', p.slug, 'open', r.status = 'enviada', 'mine', coalesce(p.id = auth.uid(), false))
  from public.references_sent r join public.profiles p on p.id = r.owner
  where r.code = lower(trim(coalesce(p_code, ''))) and p.blocked_at is null;
$$;

/* A resposta, uma vez por link. */
create or replace function public.reference_answer(p_code text, p_name text, p_neighborhood text, p_phone text, p_worked text, p_tags text[], p_recommends boolean, p_quote text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.references_sent;
  p public.profiles;
  v_name text := left(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 60);
  v_area text := left(trim(regexp_replace(coalesce(p_neighborhood, ''), '\s+', ' ', 'g')), 60);
  v_quote text := left(trim(regexp_replace(coalesce(p_quote, ''), '\s+', ' ', 'g')), 240);
  v_key text := public.phone_key(coalesce(p_phone, ''));
  v_reason text := '';
  v_status text;
begin
  select * into r from public.references_sent where code = lower(trim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'referencia_nao_encontrada'; end if;
  if r.status <> 'enviada' then raise exception 'referencia_usada'; end if;
  select * into p from public.profiles where id = r.owner;
  if p.blocked_at is not null then raise exception 'referencia_nao_encontrada'; end if;
  if auth.uid() = r.owner or v_key = public.phone_key(p.phone) then raise exception 'referencia_propria'; end if;
  if char_length(v_name) < 2 or v_name ~ '[0-9@/]' or v_area ~ '[0-9@/]' then raise exception 'referencia_nome'; end if;
  if char_length(public.digits(coalesce(p_phone, ''))) not in (11, 13) or char_length(p_phone) > 20 then raise exception 'telefone_invalido'; end if;
  if p_worked is null or p_worked not in ('ate6m', 'ate1a', 'ate3a', 'mais3a') or p_recommends is null then raise exception 'referencia_incompleta'; end if;
  -- O comentário fica público: sem telefone, e-mail ou link.
  if char_length(public.digits(v_quote)) >= 8 or v_quote ~* '@|https?:|www\.' then raise exception 'referencia_contato'; end if;
  if exists (select 1 from public.references_sent x where x.owner = r.owner and x.phone <> '' and public.phone_key(x.phone) = v_key) then raise exception 'referencia_repetida'; end if;

  -- Situações que a equipe confere antes de publicar.
  if exists (select 1 from public.profiles x where x.name <> '' and x.phone <> '' and public.phone_key(x.phone) = v_key)
     or (auth.uid() is not null and exists (select 1 from public.profiles x where x.id = auth.uid() and x.name <> '')) then v_reason := 'outra_diarista';
  elsif (select count(distinct x.owner) from public.references_sent x where x.phone <> '' and public.phone_key(x.phone) = v_key) >= 2 then v_reason := 'muitas_diaristas';
  elsif (select count(*) from public.references_sent x where x.owner = r.owner and x.answered_at > now() - interval '1 hour') >= 5 then v_reason := 'muitas_juntas';
  end if;
  v_status := case when not p_recommends then 'guardada' when v_reason <> '' then 'revisar' else 'publicada' end;

  update public.references_sent set status = v_status, review_reason = v_reason, name = v_name, neighborhood = v_area, phone = trim(p_phone), worked = p_worked,
    tags = coalesce((select array_agg(t) from (select distinct t from unnest(coalesce(p_tags, '{}')) t
      where t in ('Pontual', 'Caprichosa', 'De confiança', 'Organizada', 'Cuidadosa com as coisas', 'Boa com crianças e bichos') limit 3) x), '{}'),
    recommends = p_recommends, quote = v_quote, answered_at = now()
  where id = r.id;
  if v_status = 'publicada' then perform public.reference_published(r.id);
  elsif v_status = 'revisar' then
    perform public.enqueue_email('admin_referencia', r.id::text, public.admin_inbox(), jsonb_build_object('diarista', p.name, 'cliente', v_name, 'motivo', v_reason));
  end if;
  return true;
end $$;

/* Avisa a diarista que a referência entrou no perfil. */
create or replace function public.reference_published(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.references_sent; p public.profiles;
begin
  select * into r from public.references_sent where id = p_id;
  if not public.automation_first('referencia', r.id::text) then return; end if;
  select * into p from public.profiles where id = r.owner;
  perform public.enqueue_email('referencia_recebida', r.id::text, public.user_email(p.id),
    jsonb_build_object('primeiro', public.first_name(p.name), 'cliente_primeiro', public.first_name(r.name), 'comentario', r.quote, 'slug', p.slug));
  perform public.push_queue('referencia', p.id, null, public.first_name(r.name) || ' recomendou você', 'A referência já aparece no seu perfil para as clientes.', '/diarista/eu', 'referencia-' || r.id);
  perform public.push_kick();
exception when others then
  raise warning 'reference_published %: %', p_id, sqlerrm;
end $$;

/* Perfil e cartão: quantas pessoas recomendam. Não entra na conta das estrelas. */
create or replace function public.pro_card(p public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', split_part(p.name, ' ', 1),
    'full_name', p.name,
    'slug', p.slug,
    'neighborhoods', p.neighborhoods,
    'extra_cities', p.extra_cities,
    'rating', (select round(avg(rating), 1) from public.reviews where owner = p.id),
    'review_count', (select count(*) from public.reviews where owner = p.id),
    'jobs_done', (select count(*) from public.jobs where owner = p.id and status = 'paga'),
    'since', p.created_at,
    'founder', p.founder,
    'references', (select count(*) from public.references_sent where owner = p.id and status = 'publicada'),
    'last_review', (select quote from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 1)
  );
$$;

create or replace function public.public_profile(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where lower(slug) = lower(p_slug);
  if not found or p.name = '' then return null; end if;
  return public.pro_card(p) || jsonb_build_object(
    'city', p.city,
    'services', public.enabled_services(p),
    'active', public.plan_active(p),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', split_part(r.name, ' ', 1), 'rating', r.rating, 'quote', r.quote, 'tags', r.tags, 'created_at', r.created_at))
      from (select * from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 5) r
    ), '[]'::jsonb),
    'reference_list', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', public.first_name(r.name), 'neighborhood', r.neighborhood, 'worked', r.worked, 'tags', r.tags, 'quote', r.quote))
      from (select * from public.references_sent where owner = p.id and status = 'publicada' order by (quote <> '') desc, answered_at desc limit 6) r
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_references() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'reason', r.review_reason, 'name', r.name, 'neighborhood', r.neighborhood, 'phone', r.phone,
      'worked', r.worked, 'tags', r.tags, 'quote', r.quote, 'answered_at', r.answered_at, 'pro_name', p.name, 'slug', p.slug)
      order by r.status = 'revisar' desc, r.answered_at desc)
    from (select * from public.references_sent where status <> 'enviada' order by status = 'revisar' desc, answered_at desc limit 100) r join public.profiles p on p.id = r.owner), '[]'::jsonb);
end $$;

/* Equipe: publica ou tira. Quem não recomendou nunca é publicado. */
create or replace function public.admin_reference_set(p_id uuid, p_publish boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.references_sent;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into r from public.references_sent where id = p_id and status <> 'enviada' for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if p_publish and not coalesce(r.recommends, false) then raise exception 'referencia_nao_recomenda'; end if;
  update public.references_sent set status = case when p_publish then 'publicada' else 'retirada' end where id = r.id;
  if p_publish then perform public.reference_published(r.id); end if;
  return true;
end $$;

revoke all on function public.reference_new(text), public.my_references(), public.reference_info(text), public.reference_answer(text, text, text, text, text, text[], boolean, text),
  public.reference_published(uuid), public.admin_references(), public.admin_reference_set(uuid, boolean) from public, anon, authenticated;
grant execute on function public.reference_new(text), public.my_references(), public.admin_references(), public.admin_reference_set(uuid, boolean) to authenticated;
grant execute on function public.reference_info(text), public.reference_answer(text, text, text, text, text, text[], boolean, text) to anon, authenticated;
