-- MCP: a IA que atende o WhatsApp usa o Lustrei por uma porta só (/mcp), com chave própria e ações contadas.
-- Tudo aqui é chamado pela rota (chave de serviço) ou pelo painel (is_admin). Ninguém mais.

-- ---------- Chaves ----------
create table if not exists public.mcp_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- Só o resumo (sha256) da chave. A chave aparece uma vez, no painel, e não fica guardada.
  key_hash text not null unique,
  hint text not null default '',
  -- Teste: consulta de verdade, mas não cadastra, não pede e não cancela nada.
  test boolean not null default true,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table public.mcp_keys enable row level security;
revoke all on public.mcp_keys from anon, authenticated;

-- ---------- Registro do que a IA fez ----------
create table if not exists public.mcp_calls (
  id bigint generated always as identity primary key,
  key_id uuid not null references public.mcp_keys (id) on delete cascade,
  tool text not null,
  -- Código que não volta atrás, só para contar o uso de cada pessoa. O telefone não fica aqui.
  person text not null default '',
  writes boolean not null default false,
  ok boolean,
  note text not null default '',
  request_id uuid references public.booking_requests (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists mcp_calls_key_idx on public.mcp_calls (key_id, created_at desc);
create index if not exists mcp_calls_person_idx on public.mcp_calls (person, created_at desc) where person <> '';
create index if not exists mcp_calls_request_idx on public.mcp_calls (request_id) where request_id is not null;
alter table public.mcp_calls enable row level security;
revoke all on public.mcp_calls from anon, authenticated;

/** Confere a chave e os limites, e abre o registro. Volta { error } ou { call, test }. */
create or replace function public.mcp_start(p_hash text, p_tool text, p_person text, p_writes boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  k public.mcp_keys;
  v_call bigint;
begin
  select * into k from public.mcp_keys where key_hash = p_hash and revoked_at is null for update;
  if not found then return jsonb_build_object('error', 'chave'); end if;
  if (select count(*) from public.mcp_calls where key_id = k.id and created_at > now() - interval '1 minute') >= 120
    or (select count(*) from public.mcp_calls where key_id = k.id and created_at > now() - interval '1 day') >= 6000
    or (p_writes and (select count(*) from public.mcp_calls where key_id = k.id and writes and created_at > now() - interval '1 day') >= 400)
    or (p_person <> '' and (select count(*) from public.mcp_calls where person = p_person and created_at > now() - interval '1 hour') >= 80)
    or (p_person <> '' and p_writes and (select count(*) from public.mcp_calls where person = p_person and writes and created_at > now() - interval '1 day') >= 30) then
    return jsonb_build_object('error', 'limite');
  end if;
  insert into public.mcp_calls (key_id, tool, person, writes) values (k.id, left(p_tool, 40), left(p_person, 64), coalesce(p_writes, false)) returning id into v_call;
  update public.mcp_keys set last_used_at = now() where id = k.id;
  delete from public.mcp_calls where key_id = k.id and created_at < now() - interval '90 days';
  return jsonb_build_object('call', v_call, 'test', k.test);
end $$;

/** A chave vale? Usado antes de mostrar a lista de ações. */
create or replace function public.mcp_check(p_hash text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mcp_keys where key_hash = p_hash and revoked_at is null);
$$;

create or replace function public.mcp_end(p_call bigint, p_ok boolean, p_note text, p_request uuid)
returns void language sql security definer set search_path = public as $$
  update public.mcp_calls set ok = p_ok, note = left(coalesce(p_note, ''), 120),
    request_id = (select id from public.booking_requests where id = p_request)
  where id = p_call;
$$;

-- ---------- Consultas pelo WhatsApp de quem está falando ----------
/** Os últimos pedidos deste celular (11 números, com DDD). O código secreto só é usado pela rota. */
create or replace function public.mcp_requests(p_phone text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'token', r.client_token, 'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
  from (
    select * from public.booking_requests
    where p_phone ~ '^\d{11}$' and service_id is not null and right(public.digits(phone), 11) = p_phone and created_at > now() - interval '120 days'
    order by created_at desc limit 8
  ) r;
$$;

/** Diaristas que podem ir: primeiro nome e avaliações. Sem telefone, sobrenome ou total de quantas são. */
create or replace function public.mcp_search_pros(p_neighborhood text, p_date date, p_service text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(x) - 'ord' order by x.ord), '[]'::jsonb)
  from (
    select public.first_name(p.name) as nome,
      (select round(avg(v.rating), 1) from public.reviews v where v.owner = p.id) as nota,
      (select count(*) from public.reviews v where v.owner = p.id) as avaliacoes,
      (select count(*) from public.references_sent f where f.owner = p.id and f.status = 'publicada') as referencias,
      p.founder as fundadora,
      row_number() over (order by (select avg(v.rating) from public.reviews v where v.owner = p.id) desc nulls last, md5(p.id::text || public.today_br()::text)) as ord
    from public.profiles p
    where trim(p.name) <> '' and public.plan_active(p) and public.pro_does(p, p_service)
      and public.pro_serves(p, 'São Paulo', public.canon_neighborhood('São Paulo', p_neighborhood))
      and (p_date is null or public.pro_free_on(p, p_date))
    order by ord limit 5
  ) x;
$$;

/** Pedido feito pela conversa. Mesmas regras do site: limite de abertos, taxa de urgência, cidade e bloqueios. */
create or replace function public.mcp_open_request(p_name text, p_phone text, p_email text, p_neighborhood text, p_address text, p_date date, p_start text,
  p_service text, p_size text, p_rooms integer, p_frequency text, p_notes text, p_details jsonb, p_fee integer, p_terms text, p_verified boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
  who text := current_setting('request.jwt.claims', true);
  v_client uuid;
begin
  -- Só entra sozinho na conta que nasceu deste mesmo WhatsApp conferido. As outras podem ter o número digitado por outra pessoa.
  if p_verified then
    select c.id into v_client from public.client_accounts c join auth.users u on u.id = c.id
    where u.raw_app_meta_data ->> 'whatsapp' = public.phone_key_of(p_phone) limit 1;
  end if;
  perform set_config('request.jwt.claims', case when v_client is null then '{"role":"anon"}' else jsonb_build_object('role', 'authenticated', 'sub', v_client)::text end, true);
  v := public.create_open_request(p_name, p_phone, 'São Paulo', p_neighborhood, p_address, p_date, p_start, p_service, p_size, p_rooms, p_frequency, p_notes, p_details, p_fee);
  update public.booking_requests set source = 'whatsapp' where id = (v ->> 'id')::uuid;
  insert into public.terms_acceptances (user_id, request_id, kind, version, ip, user_agent)
    values (v_client, (v ->> 'id')::uuid, 'pedido', left(p_terms, 20), null, 'Conversa no WhatsApp (IA)');
  if coalesce(trim(p_email), '') <> '' then
    perform public.set_request_contact((v ->> 'id')::uuid, (v ->> 'token')::uuid, p_phone, p_email);
  end if;
  perform set_config('request.jwt.claims', coalesce(who, ''), true);
  return v;
end $$;

-- ---------- Avisos para a equipe ----------
create table if not exists public.team_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  urgent boolean not null default false,
  test boolean not null default false,
  name text not null default '',
  phone text not null default '',
  -- false: o número foi digitado na conversa, não veio do WhatsApp.
  phone_checked boolean not null default false,
  summary text not null,
  request_id uuid references public.booking_requests (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null
);
create index if not exists team_alerts_open_idx on public.team_alerts (created_at desc) where done_at is null;
create index if not exists team_alerts_request_idx on public.team_alerts (request_id) where request_id is not null;
create index if not exists team_alerts_done_by_idx on public.team_alerts (done_by) where done_by is not null;
alter table public.team_alerts enable row level security;
revoke all on public.team_alerts from anon, authenticated;

/** Guarda o recado e avisa a equipe por e-mail. O mesmo assunto da mesma pessoa vira um recado só. */
create or replace function public.team_alert_add(p_kind text, p_urgent boolean, p_test boolean, p_name text, p_phone text, p_checked boolean, p_summary text, p_request uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  a public.team_alerts;
  v_summary text := left(trim(coalesce(p_summary, '')), 1000);
  v_request uuid := (select id from public.booking_requests where id = p_request);
begin
  if v_summary = '' then raise exception 'recado_vazio'; end if;
  if p_phone <> '' then
    select * into a from public.team_alerts
    where done_at is null and kind = p_kind and phone = p_phone and test = p_test and created_at > now() - interval '12 hours'
    order by created_at desc limit 1 for update;
  end if;
  if a.id is not null then
    update public.team_alerts set summary = right(summary || case when position(v_summary in summary) > 0 then '' else E'\n' || v_summary end, 2000),
      urgent = urgent or p_urgent, name = case when name = '' then left(p_name, 80) else name end, request_id = coalesce(v_request, request_id), updated_at = now()
    where id = a.id;
    -- Só manda outro e-mail se ficou urgente agora.
    if a.urgent or not p_urgent then return 'juntou'; end if;
    select * into a from public.team_alerts where id = a.id;
  else
    insert into public.team_alerts (kind, urgent, test, name, phone, phone_checked, summary, request_id)
    values (p_kind, coalesce(p_urgent, false), coalesce(p_test, false), left(coalesce(p_name, ''), 80), left(coalesce(p_phone, ''), 20), coalesce(p_checked, false), v_summary, v_request)
    returning * into a;
  end if;
  perform public.enqueue_email('admin_recado_ia', a.id || ':' || a.urgent, public.admin_inbox(),
    jsonb_build_object('assunto', a.kind, 'urgente', a.urgent, 'teste', a.test, 'nome', a.name, 'telefone', a.phone, 'resumo', a.summary));
  return 'novo';
end $$;

-- ---------- Painel ----------
create or replace function public.admin_mcp()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object(
    'keys', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'hint', k.hint, 'test', k.test, 'created_at', k.created_at, 'last_used_at', k.last_used_at,
        'calls_week', (select count(*) from public.mcp_calls c where c.key_id = k.id and c.created_at > now() - interval '7 days')) order by k.created_at desc)
      from public.mcp_keys k where k.revoked_at is null), '[]'::jsonb),
    'calls', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'tool', c.tool, 'ok', c.ok, 'note', c.note, 'created_at', c.created_at, 'key', c.name,
        'client', c.client) order by c.created_at desc, c.id desc)
      from (select c.*, k.name, public.first_name(r.name) as client from public.mcp_calls c join public.mcp_keys k on k.id = c.key_id
            left join public.booking_requests r on r.id = c.request_id order by c.created_at desc, c.id desc limit 30) c), '[]'::jsonb));
end $$;

create or replace function public.admin_mcp_create(p_name text, p_hash text, p_hint text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 40 then raise exception 'nome_invalido'; end if;
  if coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'chave_invalida'; end if;
  if (select count(*) from public.mcp_keys where revoked_at is null) >= 5 then raise exception 'chaves_demais'; end if;
  insert into public.mcp_keys (name, key_hash, hint) values (trim(p_name), p_hash, right(coalesce(p_hint, ''), 4)) returning id into v;
  return v;
end $$;

/** p_action: 'ligar' (vale de verdade), 'testar' (só simula) ou 'desligar' (a chave para de funcionar para sempre). */
create or replace function public.admin_mcp_set(p_id uuid, p_action text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_action not in ('ligar', 'testar', 'desligar') then raise exception 'invalido'; end if;
  update public.mcp_keys set test = case p_action when 'ligar' then false when 'testar' then true else test end,
    revoked_at = case when p_action = 'desligar' then now() end
  where id = p_id and revoked_at is null;
  if not found then raise exception 'nao_encontrado'; end if;
  return true;
end $$;

create or replace function public.admin_team_alerts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'urgent', a.urgent, 'test', a.test, 'name', a.name, 'phone', a.phone,
      'phone_checked', a.phone_checked, 'summary', a.summary, 'request_id', a.request_id, 'created_at', a.created_at,
      'request', (select jsonb_build_object('name', r.name, 'date', r.date, 'start_time', r.start_time) from public.booking_requests r where r.id = a.request_id))
      order by a.urgent desc, a.created_at)
    from public.team_alerts a where a.done_at is null), '[]'::jsonb);
end $$;

create or replace function public.admin_team_alert_done(p_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.team_alerts set done_at = now(), done_by = auth.uid() where id = p_id and done_at is null;
  return true;
end $$;

-- ---------- Quem pode chamar ----------
revoke all on function public.mcp_start(text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.mcp_check(text) from public, anon, authenticated;
revoke all on function public.mcp_end(bigint, boolean, text, uuid) from public, anon, authenticated;
revoke all on function public.mcp_requests(text) from public, anon, authenticated;
revoke all on function public.mcp_search_pros(text, date, text) from public, anon, authenticated;
revoke all on function public.mcp_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, integer, text, boolean) from public, anon, authenticated;
revoke all on function public.team_alert_add(text, boolean, boolean, text, text, boolean, text, uuid) from public, anon, authenticated;
grant all on public.mcp_keys, public.mcp_calls, public.team_alerts to service_role;
grant execute on function public.mcp_start(text, text, text, boolean), public.mcp_check(text), public.mcp_end(bigint, boolean, text, uuid), public.mcp_requests(text),
  public.mcp_search_pros(text, date, text),
  public.mcp_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, integer, text, boolean),
  public.team_alert_add(text, boolean, boolean, text, text, boolean, text, uuid) to service_role;
revoke all on function public.admin_mcp(), public.admin_mcp_create(text, text, text), public.admin_mcp_set(uuid, text), public.admin_team_alerts(), public.admin_team_alert_done(uuid) from public, anon;
grant execute on function public.admin_mcp(), public.admin_mcp_create(text, text, text), public.admin_mcp_set(uuid, text), public.admin_team_alerts(), public.admin_team_alert_done(uuid) to authenticated;
