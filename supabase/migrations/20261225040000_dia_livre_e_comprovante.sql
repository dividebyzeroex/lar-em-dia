-- 1) "Tenho um dia livre": a diarista avisa, num toque, as clientes da região que aceitaram receber.
-- 2) Comprovante de trabalho: totais das faxinas pagas, com código que qualquer pessoa pode conferir.

-- Quem aceitou receber avisos de dia livre. Um e-mail, um bairro. Desliga pelo link que vai em todo aviso.
create table if not exists public.free_watch (
  email text primary key check (char_length(email) between 5 and 120),
  user_id uuid references auth.users (id) on delete cascade,
  request_id uuid references public.booking_requests (id) on delete set null,
  name text not null default '',
  city text not null,
  neighborhood text not null default '',
  code text not null unique default lower(replace(gen_random_uuid()::text, '-', '')),
  is_on boolean not null default true,
  on_at timestamptz not null default now(),
  last_sent timestamptz
);
create index if not exists free_watch_on_idx on public.free_watch (last_sent) where is_on;
alter table public.free_watch enable row level security;
revoke all on public.free_watch from public, anon, authenticated;

create table if not exists public.free_days (
  owner uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  told integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (owner, date)
);
alter table public.free_days enable row level security;
revoke all on public.free_days from public, anon, authenticated;

create or replace function public.free_watch_save(p_email text, p_user uuid, p_request uuid, p_name text, p_city text, p_neighborhood text) returns void
language sql security definer set search_path = public as $$
  insert into public.free_watch (email, user_id, request_id, name, city, neighborhood)
  values (lower(p_email), p_user, p_request, public.first_name(p_name), p_city, coalesce(p_neighborhood, ''))
  on conflict (email) do update set is_on = true, on_at = case when free_watch.is_on then free_watch.on_at else now() end,
    user_id = coalesce(excluded.user_id, free_watch.user_id), request_id = coalesce(excluded.request_id, free_watch.request_id),
    name = excluded.name, city = excluded.city, neighborhood = excluded.neighborhood;
$$;

/* Tela do pedido: os avisos deste e-mail estão ligados? Sem e-mail no pedido: vazio, e o botão não aparece. */
create or replace function public.free_watch_state(p_id uuid, p_token uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when m.mail is not null then coalesce((select w.is_on from public.free_watch w where w.email = lower(m.mail)), false) end
  from (select public.request_client_email(r.id) as mail from public.booking_requests r where r.id = p_id and r.client_token = p_token) m;
$$;

create or replace function public.free_watch_set(p_id uuid, p_token uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.booking_requests; mail text;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if r.id is null then raise exception 'nao_encontrado'; end if;
  mail := public.request_client_email(r.id);
  if mail is null then raise exception 'email_invalido'; end if;
  if p_on then perform public.free_watch_save(mail, r.client_user, r.id, r.name, r.city, r.neighborhood);
  else update public.free_watch set is_on = false where email = lower(mail); end if;
  return coalesce(p_on, false);
end $$;

/* Conta da cliente: vê com p_on vazio, liga ou desliga. */
create or replace function public.my_free_watch(p_on boolean default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare a public.client_accounts; mail text := public.user_email(auth.uid());
begin
  select * into a from public.client_accounts where id = auth.uid();
  if a.id is null or mail is null then return null; end if;
  if p_on then
    if coalesce(a.city, '') = '' or coalesce(a.neighborhood, '') = '' then raise exception 'falta_bairro'; end if;
    perform public.free_watch_save(mail, a.id, null, a.name, a.city, a.neighborhood);
  elsif p_on is not null then update public.free_watch set is_on = false where email = mail; end if;
  return coalesce((select is_on from public.free_watch where email = mail), false);
end $$;

/* Link do e-mail: mostra a situação; só muda quando a pessoa toca no botão. */
create or replace function public.free_watch_link(p_code text, p_on boolean default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_on is not null then update public.free_watch set is_on = p_on where code = p_code; end if;
  return (select jsonb_build_object('on', is_on, 'neighborhood', neighborhood) from public.free_watch where code = p_code);
end $$;

/* Dias que a diarista já avisou, de hoje em diante. */
create or replace function public.my_free_days() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(to_char(date, 'YYYY-MM-DD'), told), '{}'::jsonb) from public.free_days where owner = auth.uid() and date >= public.today_br();
$$;

/* "Estou livre": avisa quem aceitou, atende o bairro dela e não tem faxina no dia. Devolve quantas pessoas. */
create or replace function public.free_day_tell(p_date date) returns integer
language plpgsql security definer set search_path = public as $$
declare p public.profiles; w public.free_watch; n integer := 0; t time := (now() at time zone 'America/Sao_Paulo')::time;
begin
  select * into p from public.profiles where id = auth.uid() and name <> '' for update;
  if p.id is null or coalesce(p.slug, '') = '' then raise exception 'sem_perfil'; end if;
  if not public.plan_active(p) then raise exception 'plano_pausado'; end if;
  if p_date is null or p_date <= public.today_br() or p_date > public.today_br() + 7 then raise exception 'dia_livre_invalido'; end if;
  if exists (select 1 from public.free_days where owner = p.id and date = p_date and told > 0) then raise exception 'dia_ja_avisado'; end if;
  if not public.pro_free_on(p, p_date) or exists (select 1 from public.jobs j where j.owner = p.id and j.date = p_date and j.status in ('esperando', 'confirmada')) then
    raise exception 'dia_com_faxina';
  end if;
  if (select count(*) from public.free_days where owner = p.id and told > 0 and created_at > now() - interval '7 days') >= 3 then raise exception 'muitos_dias_livres'; end if;
  -- Ninguém avisado não conta: ela pode tentar de novo mais tarde.
  insert into public.free_days (owner, date) values (p.id, p_date) on conflict (owner, date) do update set created_at = now();
  for w in
    select f.* from public.free_watch f
    where f.is_on and (f.last_sent is null or f.last_sent < now() - interval '3 days')
      and public.pro_serves(p, f.city, f.neighborhood)
      and f.email is distinct from public.user_email(p.id)
      and not exists (select 1 from public.email_optout o where o.email = f.email)
      -- Quem já tem faxina ou pedido aberto para o dia não precisa do aviso.
      and not exists (
        select 1 from public.booking_requests r left join public.jobs j on j.request_id = r.id
        where r.date = p_date and lower(public.request_client_email(r.id)) = f.email
          and (r.status = 'aberto' or j.status in ('esperando', 'confirmada')))
    -- Primeiro quem já teve faxina com ela, depois quem está há mais tempo sem aviso.
    order by exists (select 1 from public.jobs j where j.owner = p.id and j.status = 'paga' and j.request_id is not null
      and lower(public.request_client_email(j.request_id)) = f.email) desc, f.last_sent nulls first, f.on_at
    limit 40
  loop
    update public.free_watch set last_sent = now() where email = w.email;
    perform public.enqueue_email('dia_livre', p.id || ':' || p_date, w.email, jsonb_build_object('primeiro', w.name, 'diarista', public.first_name(p.name),
      'slug', p.slug, 'data', p_date, 'bairro', w.neighborhood, 'codigo', w.code));
    if w.request_id is not null and t between time '08:00' and time '21:30' then
      perform public.push_queue('dia_livre', null, w.request_id, public.first_name(p.name) || ' está livre ' || public.day_text(p_date),
        'Atende o seu bairro. Toque para pedir a faxina.', '/pedir?diarista=' || p.slug || '&dia=' || p_date, 'livre-' || p.id);
    end if;
    n := n + 1;
  end loop;
  update public.free_days set told = n where owner = p.id and date = p_date;
  if n > 0 then perform public.push_kick(); end if;
  return n;
end $$;

-- ---------- Comprovante de trabalho ----------

create table if not exists public.work_proofs (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles (id) on delete cascade,
  code text not null unique,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists work_proofs_owner_idx on public.work_proofs (owner, created_at);
alter table public.work_proofs enable row level security;
revoke all on public.work_proofs from public, anon, authenticated;

/* Soma as faxinas pagas do período. As que ela mesma anotou ficam sempre separadas das pedidas no Lustrei. */
create or replace function public.work_proof_make(p_months integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p public.profiles; first date; d jsonb; list jsonb; v_code text; made timestamptz;
begin
  select * into p from public.profiles where id = auth.uid() and name <> '';
  if p.id is null then raise exception 'sem_perfil'; end if;
  if p_months is null or p_months not in (3, 6, 12) then raise exception 'periodo_invalido'; end if;
  first := (date_trunc('month', public.today_br()) - make_interval(months => p_months - 1))::date;
  delete from public.work_proofs where created_at < now() - interval '90 days';
  if (select count(*) from public.work_proofs where owner = p.id and created_at > now() - interval '1 day') >= 10 then raise exception 'muitos_comprovantes'; end if;

  with done as (
    select j.date, j.value, j.request_id is not null as app, coalesce(nullif(j.service, ''), 'Faxina') as service, coalesce(j.neighborhood, '') as neighborhood
    from public.jobs j where j.owner = p.id and j.status = 'paga' and j.date between first and public.today_br()
  ), months as (
    select to_char(date, 'YYYY-MM') as m, count(*) filter (where app) as an, coalesce(sum(value) filter (where app), 0) as av,
      count(*) filter (where not app) as pn, coalesce(sum(value) filter (where not app), 0) as pv from done group by 1
  )
  select jsonb_build_object('name', p.name, 'city', p.city, 'since', (p.created_at at time zone 'America/Sao_Paulo')::date, 'from', first, 'to', public.today_br(),
      'app_count', count(*) filter (where app), 'app_total', coalesce(sum(value) filter (where app), 0),
      'own_count', count(*) filter (where not app), 'own_total', coalesce(sum(value) filter (where not app), 0),
      'months', (select jsonb_agg(jsonb_build_object('month', m, 'app_count', an, 'app_total', av, 'own_count', pn, 'own_total', pv) order by m) from months)),
    jsonb_agg(jsonb_build_object('date', date, 'service', service, 'neighborhood', neighborhood, 'value', value, 'app', app) order by date)
  into d, list from done;
  if list is null then raise exception 'sem_faxinas_pagas'; end if;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.work_proofs (owner, code, data) values (p.id, v_code, d) returning created_at into made;
  return d || jsonb_build_object('jobs', list, 'code', v_code, 'created_at', made);
end $$;

/* Quem recebeu o PDF confere aqui: nome, período e totais. Sem lista de faxinas nem bairros. Vale 90 dias. */
create or replace function public.work_proof_page(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select data || jsonb_build_object('created_at', created_at) from public.work_proofs
  where code = upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g')) and created_at > now() - interval '90 days';
$$;

revoke all on function public.free_watch_save(text, uuid, uuid, text, text, text), public.free_watch_state(uuid, uuid), public.free_watch_set(uuid, uuid, boolean),
  public.my_free_watch(boolean), public.free_watch_link(text, boolean), public.my_free_days(), public.free_day_tell(date),
  public.work_proof_make(integer), public.work_proof_page(text) from public, anon, authenticated;
grant execute on function public.free_watch_state(uuid, uuid), public.free_watch_set(uuid, uuid, boolean), public.free_watch_link(text, boolean), public.work_proof_page(text) to anon, authenticated;
grant execute on function public.my_free_watch(boolean), public.my_free_days(), public.free_day_tell(date), public.work_proof_make(integer) to authenticated;
