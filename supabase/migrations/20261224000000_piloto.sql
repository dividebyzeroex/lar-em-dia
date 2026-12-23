-- Modo piloto: a cidade continua em pré-lançamento (nada é cobrado), mas alguns bairros já aceitam pedidos.
-- Junto: e-mail de pedido novo para a diarista sem avisos no celular e a lista "avisar no WhatsApp" do painel.

alter table public.launches add column if not exists pilot_neighborhoods text[] not null default '{}';

create or replace function public.is_pilot_area(p_city text, p_neighborhood text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.launches l, unnest(l.pilot_neighborhoods) n
    where l.city_key = public.norm(p_city) and l.status = 'pre'
      and public.norm(n) = public.norm(public.canon_neighborhood(p_city, p_neighborhood)));
$$;
revoke all on function public.is_pilot_area(text, text) from public, anon, authenticated;

create or replace function public.block_prelaunch_requests()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from public.launches where city_key = public.norm(new.city) and status = 'pre')
     and not public.is_pilot_area(new.city, new.neighborhood) then
    raise exception 'pre_lancamento';
  end if;
  return new;
end $$;

create or replace function public.join_waitlist(p_name text, p_phone text, p_city text, p_neighborhood text, p_service text default null, p_source text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  k text := public.norm(p_city);
begin
  if not exists (select 1 from public.launches where city_key = k and status = 'pre')
     or public.is_pilot_area(p_city, p_neighborhood) then
    return jsonb_build_object('open', true);
  end if;
  insert into public.client_waitlist (name, phone, phone_key, city, city_key, neighborhood, service_id, source)
  values (trim(p_name), p_phone, public.phone_key(p_phone), trim(p_city), k, trim(coalesce(p_neighborhood, '')),
          nullif(p_service, ''), nullif(left(coalesce(p_source, ''), 40), ''))
  on conflict (phone_key, city_key) do update
    set name = excluded.name, neighborhood = excluded.neighborhood,
        service_id = coalesce(excluded.service_id, client_waitlist.service_id);
  return jsonb_build_object('open', false, 'ok', true);
end $$;

create or replace function public.prelaunch_cities()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'city', l.city,
    'goal', l.goal,
    'founder_days', l.founder_days,
    'pilot', to_jsonb(l.pilot_neighborhoods),
    'count', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x))
  ) order by l.city), '[]'::jsonb)
  from public.launches l where l.status = 'pre';
$$;

create or replace function public.launch_info(p profiles)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'city', l.city,
    'goal', l.goal,
    'founder_days', l.founder_days,
    'pilot', to_jsonb(l.pilot_neighborhoods),
    'count', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x)),
    'position', case when public.pro_complete(p) then (
      select count(*) from public.profiles x
      where public.norm(x.city) = l.city_key and public.pro_complete(x) and x.created_at <= p.created_at
    ) end
  )
  from public.launches l
  where l.city_key = public.norm(p.city) and l.status = 'pre';
$$;

-- Em cidade que ainda não abriu, a diarista é Fundadora e nada é cobrado: o fim do teste não pausa a conta.
create or replace function public.plan_active(p profiles)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select p.blocked_at is null and (
    (p.paid_until is not null and p.paid_until >= current_date)
    or (p.plan_status = 'trial' and p.trial_ends_at >= now())
    or exists (select 1 from public.launches l where l.city_key = public.norm(p.city) and l.status = 'pre'));
$$;

-- ---------- Painel: bairros do piloto ----------

create or replace function public.admin_set_pilot(p_city_key text, p_neighborhoods text[])
returns text[] language plpgsql security definer set search_path to 'public' as $$
declare
  clean text[];
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select coalesce(array_agg(n.name order by n.name), '{}') into clean
  from public.neighborhoods n
  where n.city_key = p_city_key and n.status = 'ok'
    and public.norm(n.name) in (select public.norm(x) from unnest(coalesce(p_neighborhoods, '{}')) x);
  if cardinality(clean) <> (select count(distinct public.norm(x)) from unnest(coalesce(p_neighborhoods, '{}')) x) then
    raise exception 'bairro_invalido';
  end if;
  if cardinality(clean) > 60 then raise exception 'bairros_demais'; end if;
  update public.launches set pilot_neighborhoods = clean where city_key = p_city_key and status = 'pre';
  if not found then raise exception 'nao_encontrado'; end if;
  return clean;
end $$;
revoke all on function public.admin_set_pilot(text, text[]) from public, anon;
grant execute on function public.admin_set_pilot(text, text[]) to authenticated;

create or replace function public.admin_launches()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'city_key', l.city_key, 'city', l.city, 'status', l.status, 'goal', l.goal,
      'founder_days', l.founder_days, 'opened_at', l.opened_at,
      'pros_complete', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x)),
      'founders', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and x.founder),
      'waitlist', (select count(*) from public.client_waitlist w where w.city_key = l.city_key),
      'waitlist_notified', (select count(*) from public.client_waitlist w where w.city_key = l.city_key and w.notified_at is not null),
      'pilot', coalesce((
        select jsonb_agg(jsonb_build_object('name', n, 'pros', (
          select count(*) from public.profiles x where x.name <> '' and public.plan_active(x) and public.pro_serves(x, l.city, n))) order by n)
        from unnest(l.pilot_neighborhoods) n
      ), '[]'::jsonb),
      'people', coalesce((
        select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'phone', w.phone, 'neighborhood', w.neighborhood,
          'service_id', w.service_id, 'source', w.source, 'created_at', w.created_at, 'notified_at', w.notified_at,
          'ready', public.is_pilot_area(l.city, w.neighborhood))
          order by w.created_at)
        from public.client_waitlist w where w.city_key = l.city_key
      ), '[]'::jsonb)
    ) order by l.created_at)
    from public.launches l
  ), '[]'::jsonb);
end $$;

-- ---------- Painel: avisar diaristas no WhatsApp ----------

create table if not exists public.request_nudges (
  request_id uuid not null references public.booking_requests (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (request_id, profile_id)
);
create index if not exists request_nudges_profile on public.request_nudges (profile_id);
alter table public.request_nudges enable row level security;
revoke all on public.request_nudges from anon, authenticated;

create or replace function public.admin_request_pros(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into r from public.booking_requests where id = p_id;
  if not found then raise exception 'nao_encontrado'; end if;
  return coalesce((
    select jsonb_agg(x order by x.answered, x.near desc, x.name) from (
      select p.id, trim(p.name) as name, p.phone,
             public.pro_serves(p, r.city, r.neighborhood) as near,
             exists (select 1 from public.push_subscriptions s where s.profile_id = p.id) as push,
             exists (select 1 from public.email_outbox o where o.kind in ('pedido_novo', 'pedido_direto') and o.ref = r.id::text
                       and o.to_email = public.user_email(p.id) and o.status = 'enviado') as emailed,
             exists (select 1 from public.bids b where b.request_id = r.id and b.owner = p.id and b.status = 'ativo') as answered,
             (select n.created_at from public.request_nudges n where n.request_id = r.id and n.profile_id = p.id) as nudged_at
      from public.profiles p
      where p.id = any (public.push_targets_for_request(r.id, 0))
    ) x), '[]'::jsonb);
end $$;
revoke all on function public.admin_request_pros(uuid) from public, anon;
grant execute on function public.admin_request_pros(uuid) to authenticated;

create or replace function public.admin_mark_nudged(p_request uuid, p_profile uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  insert into public.request_nudges (request_id, profile_id) values (p_request, p_profile)
  on conflict (request_id, profile_id) do update set created_at = now();
  return true;
end $$;
revoke all on function public.admin_mark_nudged(uuid, uuid) from public, anon;
grant execute on function public.admin_mark_nudged(uuid, uuid) to authenticated;

-- ---------- E-mails do pedido ----------

-- Pedido novo: roda no fim da transação, quando já se sabe se é direto para uma diarista
-- (antes, o e-mail do pedido direto nunca saía: direct_to era gravado depois do insert).
create or replace function public.email_on_new_request()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  pro public.profiles;
  d jsonb;
  first_time boolean;
begin
  select * into r from public.booking_requests where id = new.id;
  if not found then return null; end if;
  d := public.email_request_data(r.id);
  if r.direct_to is not null then
    select * into pro from public.profiles where id = r.direct_to;
    d := d || jsonb_build_object('diarista', trim(pro.name), 'diarista_primeiro', public.first_name(pro.name));
    perform public.enqueue_email('pedido_direto', r.id::text, public.user_email(r.direct_to), d - 'token');
  end if;
  perform public.enqueue_email('pedido_recebido', r.id::text, public.user_email(r.client_user), d);
  -- A equipe recebe todo pedido, com quantas diaristas dá para avisar.
  first_time := not exists (select 1 from public.booking_requests x
                            where x.id <> r.id and public.phone_key(x.phone) = public.phone_key(r.phone));
  perform public.enqueue_email(case when first_time then 'admin_novo_cliente' else 'admin_novo_pedido' end, r.id::text, public.admin_inbox(),
    (d - 'token') || jsonb_build_object('telefone', r.phone, 'diaristas', cardinality(public.push_targets_for_request(r.id, 0))));
  return null;
exception when others then
  raise warning 'email_on_new_request: %', sqlerrm;
  return null;
end $$;
revoke all on function public.email_on_new_request() from public, anon, authenticated;

create or replace function public.email_on_request()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status = 'cancelado' and old.status = 'aberto' then
    perform public.enqueue_email('pedido_cancelado', new.id::text, public.user_email(new.client_user), public.email_request_data(new.id));
  end if;
  return new;
exception when others then
  raise warning 'email_on_request: %', sqlerrm;
  return new;
end $$;

drop trigger if exists booking_requests_email on public.booking_requests;
create trigger booking_requests_email after update of status on public.booking_requests
  for each row execute function public.email_on_request();
drop trigger if exists booking_requests_email_new on public.booking_requests;
create constraint trigger booking_requests_email_new after insert on public.booking_requests
  deferrable initially deferred for each row execute function public.email_on_new_request();

-- Diarista sem avisos no celular: recebe o pedido novo por e-mail (uma vez por pedido, até 6 por dia).
-- Roda de minuto em minuto; espera 45 segundos para o app marcar pedido de prédio, que é só do grupo por 30 minutos.
create or replace function public.email_new_requests()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  targets uuid[];
  pro uuid;
  mail text;
  n int := 0;
begin
  for r in
    select * from public.booking_requests b
    where b.status = 'aberto' and b.direct_to is null
      and coalesce(b.direct_opened_at, b.created_at) between now() - interval '6 hours' and now() - interval '45 seconds'
      and public.request_is_open(b)
    order by b.created_at
    limit 50
  loop
    targets := public.push_targets_for_request(r.id, 1);
    if r.partner_id is not null then targets := targets || public.push_targets_for_request(r.id, 3); end if;
    -- Ninguém atende o bairro: avisa as outras da cidade.
    if cardinality(targets) = 0 then targets := public.push_targets_for_request(r.id, 0); end if;
    for pro in select distinct t from unnest(targets) t loop
      mail := public.user_email(pro);
      if mail is null
         or exists (select 1 from public.push_subscriptions s where s.profile_id = pro)
         or exists (select 1 from public.bids b where b.request_id = r.id and b.owner = pro)
         or exists (select 1 from public.email_outbox o where o.kind = 'pedido_novo' and o.ref = r.id::text and o.to_email = mail)
         or (select count(*) from public.email_outbox o where o.kind = 'pedido_novo' and o.to_email = mail and o.created_at > now() - interval '24 hours') >= 6
      then continue; end if;
      perform public.enqueue_email('pedido_novo', r.id::text, mail,
        (public.email_request_data(r.id) - 'token' - 'cliente' - 'cliente_primeiro')
        || jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = pro)));
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.email_new_requests() from public, anon, authenticated;

select cron.schedule('lustrei-emails-pedido-novo', '* * * * *', 'select public.email_new_requests()');
select cron.schedule('lustrei-limpa-historico', '41 7 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);

-- Começo do piloto em São Paulo: cinco bairros com diaristas suficientes.
update public.launches
set pilot_neighborhoods = array['Moema', 'Saúde', 'Vila Clementino', 'Vila Mariana', 'Vila Nova Conceição']
where city_key = 'sao paulo' and status = 'pre' and pilot_neighborhoods = '{}';
