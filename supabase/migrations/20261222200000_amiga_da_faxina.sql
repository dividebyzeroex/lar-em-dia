-- Amiga da faxina: a diarista adiciona colegas de confiança e, em vez de só recusar,
-- indica uma solicitação para a amiga ou passa para ela uma faxina já confirmada.

-- ---------- Amizade ----------
create table public.pro_friends (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references public.profiles (id) on delete cascade,
  addressee uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'aceita')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (requester <> addressee)
);
create unique index pro_friends_pair on public.pro_friends (least(requester, addressee), greatest(requester, addressee));
create index pro_friends_addressee on public.pro_friends (addressee);
alter table public.pro_friends enable row level security;
create policy "diarista ve as proprias amizades" on public.pro_friends for select using (auth.uid() in (requester, addressee));
grant select on public.pro_friends to authenticated;

create or replace function public.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.pro_friends
    where status = 'aceita' and least(requester, addressee) = least(a, b) and greatest(requester, addressee) = greatest(a, b)
  );
$$;

create or replace function public.add_friend(p_slug text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  me public.profiles;
  other public.profiles;
  f public.pro_friends;
  v_slug text := lower(trim(both '/' from regexp_replace(coalesce(p_slug, ''), '^.*/', '')));
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or me.name = '' then raise exception 'sem_perfil'; end if;
  select * into other from public.profiles where slug = v_slug;
  if not found then raise exception 'amiga_nao_encontrada'; end if;
  if other.id = me.id then raise exception 'amiga_voce_mesma'; end if;
  select * into f from public.pro_friends
  where least(requester, addressee) = least(me.id, other.id) and greatest(requester, addressee) = greatest(me.id, other.id);
  if found then
    if f.status = 'aceita' then return 'ja_amigas'; end if;
    -- Ela já tinha convidado: aceitar aqui fecha a amizade.
    if f.addressee = me.id then
      update public.pro_friends set status = 'aceita', accepted_at = now() where id = f.id;
      return 'aceita';
    end if;
    return 'pendente';
  end if;
  if (select count(*) from public.pro_friends where requester = me.id and status = 'pendente') >= 30 then raise exception 'muitos_convites'; end if;
  insert into public.pro_friends (requester, addressee) values (me.id, other.id);
  return 'pendente';
end $$;

create or replace function public.answer_friend(p_id uuid, p_accept boolean) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if p_accept then
    update public.pro_friends set status = 'aceita', accepted_at = now() where id = p_id and addressee = auth.uid() and status = 'pendente';
  else
    delete from public.pro_friends where id = p_id and addressee = auth.uid() and status = 'pendente';
  end if;
  if not found then raise exception 'nao_encontrado'; end if;
  return true;
end $$;

create or replace function public.remove_friend(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  f public.pro_friends;
begin
  delete from public.pro_friends where id = p_id and auth.uid() in (requester, addressee) returning * into f;
  if not found then raise exception 'nao_encontrado'; end if;
  -- Faxinas oferecidas entre as duas e ainda sem resposta deixam de valer.
  update public.job_transfers set status = 'cancelada', answered_at = now()
  where status = 'pendente' and ((from_pro = f.requester and to_pro = f.addressee) or (from_pro = f.addressee and to_pro = f.requester));
  return true;
end $$;

-- ---------- Indicar uma solicitação aberta ----------
create table public.request_shares (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.booking_requests (id) on delete cascade,
  from_pro uuid not null references public.profiles (id) on delete cascade,
  to_pro uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (request_id, to_pro)
);
create index request_shares_to on public.request_shares (to_pro, created_at desc);
alter table public.request_shares enable row level security;
create policy "diarista ve indicacoes dela" on public.request_shares for select using (auth.uid() in (from_pro, to_pro));
grant select on public.request_shares to authenticated;

create or replace function public.share_request(p_request uuid, p_friend uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  r public.booking_requests;
  friend public.profiles;
begin
  if not public.are_friends(auth.uid(), p_friend) then raise exception 'nao_e_amiga'; end if;
  select * into r from public.booking_requests where id = p_request;
  if not found or not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  select * into friend from public.profiles where id = p_friend;
  if not public.plan_active(friend) then raise exception 'amiga_indisponivel'; end if;
  if public.norm(r.city) <> public.norm(friend.city) then raise exception 'amiga_outra_cidade'; end if;
  if not public.pro_does(friend, r.service_id) then raise exception 'amiga_nao_faz'; end if;
  if not public.pro_free_on(friend, r.date)
     or public.client_week_count(friend.id, r.phone, null, r.date, null) >= public.max_per_client_week() then
    raise exception 'amiga_ocupada';
  end if;
  if exists (select 1 from public.bids where request_id = r.id and owner = friend.id and status in ('ativo', 'aceito')) then
    raise exception 'amiga_ja_respondeu';
  end if;
  insert into public.request_shares (request_id, from_pro, to_pro) values (r.id, auth.uid(), friend.id)
  on conflict (request_id, to_pro) do nothing;
  return true;
end $$;

-- ---------- Passar uma faxina confirmada ----------
create table public.job_transfers (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  from_pro uuid not null references public.profiles (id) on delete cascade,
  to_pro uuid not null references public.profiles (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 200),
  status text not null default 'pendente' check (status in ('pendente', 'aceita', 'recusada', 'cancelada')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create unique index job_transfers_one_open on public.job_transfers (job_id) where status = 'pendente';
create index job_transfers_to on public.job_transfers (to_pro, status);
alter table public.job_transfers enable row level security;
create policy "diarista ve as passagens dela" on public.job_transfers for select using (auth.uid() in (from_pro, to_pro));
grant select on public.job_transfers to authenticated;

create or replace function public.offer_job(p_job uuid, p_friend uuid, p_note text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare
  j public.jobs;
  v_id uuid;
begin
  if not public.are_friends(auth.uid(), p_friend) then raise exception 'nao_e_amiga'; end if;
  select * into j from public.jobs where id = p_job and owner = auth.uid() for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if j.status not in ('confirmada', 'esperando') or j.arrived_at is not null or j.date < public.today_br() then raise exception 'faxina_nao_passa'; end if;
  update public.job_transfers set status = 'cancelada', answered_at = now() where job_id = j.id and status = 'pendente';
  insert into public.job_transfers (job_id, from_pro, to_pro, note)
  values (j.id, auth.uid(), p_friend, left(coalesce(trim(p_note), ''), 200))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.cancel_job_offer(p_offer uuid) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  update public.job_transfers set status = 'cancelada', answered_at = now()
  where id = p_offer and from_pro = auth.uid() and status = 'pendente';
  if not found then raise exception 'nao_encontrado'; end if;
  return true;
end $$;

create or replace function public.answer_job_offer(p_offer uuid, p_accept boolean) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  o public.job_transfers;
  j public.jobs;
  me public.profiles;
  v_client uuid;
  src public.clients;
begin
  select * into o from public.job_transfers where id = p_offer and to_pro = auth.uid() and status = 'pendente' for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not p_accept then
    update public.job_transfers set status = 'recusada', answered_at = now() where id = o.id;
    return true;
  end if;
  select * into j from public.jobs where id = o.job_id for update;
  if not found or j.owner <> o.from_pro or j.status not in ('confirmada', 'esperando') or j.arrived_at is not null or j.date < public.today_br() then
    update public.job_transfers set status = 'cancelada', answered_at = now() where id = o.id;
    raise exception 'faxina_nao_passa';
  end if;
  if not public.are_friends(o.from_pro, o.to_pro) then raise exception 'nao_e_amiga'; end if;
  select * into me from public.profiles where id = auth.uid();
  if not public.plan_active(me) then raise exception 'plano_pausado'; end if;
  if not public.pro_free_on(me, j.date) then raise exception 'dia_ocupado'; end if;
  if public.client_week_count(me.id, j.client_phone, null, j.date, null) >= public.max_per_client_week() then raise exception 'limite_semana'; end if;

  -- A cliente entra na lista de clientes da amiga (ou reaproveita a que já existe).
  select c.id into v_client from public.clients c
  where c.owner = me.id and char_length(public.digits(j.client_phone)) >= 10
    and right(public.digits(c.phone), 9) = right(public.digits(j.client_phone), 9)
  limit 1;
  if v_client is null then
    select * into src from public.clients where id = j.client_id;
    insert into public.clients (owner, name, phone, address, neighborhood, notes)
    values (me.id, j.client_name, j.client_phone, coalesce(nullif(j.address, ''), src.address, ''), coalesce(nullif(j.neighborhood, ''), src.neighborhood, ''), left(coalesce(src.notes, ''), 500))
    returning id into v_client;
  end if;

  update public.jobs set owner = me.id, client_id = v_client, status = 'confirmada', colleague = null where id = j.id;
  if j.request_id is not null then
    update public.booking_requests set owner = me.id where id = j.request_id;
  end if;
  update public.job_transfers set status = 'aceita', answered_at = now() where id = o.id;
  return true;
end $$;

-- ---------- O que a diarista vê ----------
create or replace function public.my_friends() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id,
        'pro_id', p.id,
        'status', f.status,
        'direction', case when f.requester = auth.uid() then 'enviado' else 'recebido' end,
        'name', p.name,
        'slug', p.slug,
        'city', p.city,
        'neighborhoods', p.neighborhoods,
        'rating', (select round(avg(rating), 1) from public.reviews where owner = p.id),
        'jobs_done', (select count(*) from public.jobs where owner = p.id and status = 'paga'),
        'active', public.plan_active(p),
        'created_at', f.created_at
      ) order by f.status, p.name)
      from public.pro_friends f
      join public.profiles p on p.id = case when f.requester = auth.uid() then f.addressee else f.requester end
      where auth.uid() in (f.requester, f.addressee)
    ), '[]'::jsonb),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'direction', case when o.from_pro = auth.uid() then 'enviado' else 'recebido' end,
        'status', o.status,
        'note', o.note,
        'job_id', j.id,
        'other_name', split_part(case when o.from_pro = auth.uid() then pt.name else pf.name end, ' ', 1),
        'client_name', split_part(j.client_name, ' ', 1),
        'date', j.date,
        'start_time', j.start_time,
        'end_time', j.end_time,
        'neighborhood', j.neighborhood,
        'service', j.service,
        'value', j.value,
        'frequency', j.frequency,
        'size', j.size,
        'rooms', j.rooms,
        'details', j.details,
        'created_at', o.created_at
      ) order by j.date, j.start_time)
      from public.job_transfers o
      join public.jobs j on j.id = o.job_id
      join public.profiles pf on pf.id = o.from_pro
      join public.profiles pt on pt.id = o.to_pro
      where o.status = 'pendente' and auth.uid() in (o.from_pro, o.to_pro)
    ), '[]'::jsonb)
  );
$$;

-- Feed: marca a solicitação que uma amiga indicou.
create or replace function public.pro_feed() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if not found then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(item order by (item ->> 'mine_status') is null, item ->> 'date', item ->> 'start_time')
    from (
      select jsonb_build_object(
        'id', r.id,
        'client_name', split_part(r.name, ' ', 1),
        'client', public.client_reputation(r.phone),
        'shared_by', (select string_agg(split_part(sp.name, ' ', 1), ', ') from public.request_shares s join public.profiles sp on sp.id = s.from_pro
                      where s.request_id = r.id and s.to_pro = p.id),
        'date', r.date,
        'start_time', r.start_time,
        'end_time', r.end_time,
        'city', r.city,
        'neighborhood', r.neighborhood,
        'size', r.size,
        'rooms', r.rooms,
        'frequency', r.frequency,
        'notes', r.notes,
        'details', r.details,
        'service_id', r.service_id,
        'service', t.name,
        'min_price', t.min_price,
        'hours', t.hours,
        'expires_at', r.expires_at,
        'status', case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end,
        'bid_count', (select count(*) from public.bids x where x.request_id = r.id and x.status = 'ativo'),
        'in_my_area', public.norm(r.neighborhood) in (select public.norm(n) from unnest(p.neighborhoods) n),
        'mine_price', b.price,
        'mine_message', b.message,
        'mine_status', b.status,
        'created_at', r.created_at
      ) as item
      from public.booking_requests r
      join public.service_types t on t.id = r.service_id
      left join public.bids b on b.request_id = r.id and b.owner = p.id
      where (
        -- Pedidos abertos na cidade dela, de faxina que ela faz, em dia livre e dentro do limite da cliente.
        b.id is null
        and public.request_is_open(r)
        and public.norm(r.city) = public.norm(p.city)
        and public.pro_does(p, r.service_id)
        and public.pro_free_on(p, r.date)
        and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week()
      ) or (
        -- Pedidos em que ela já respondeu (para acompanhar o resultado).
        b.id is not null and r.created_at > now() - interval '14 days'
      )
      limit 100
    ) feed
  ), '[]'::jsonb);
end $$;

-- A cliente sabe quando a diarista passou a faxina para uma amiga.
create or replace function public.request_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r public.booking_requests;
  t public.service_types;
  p public.profiles;
  j public.jobs;
  v_status text;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into t from public.service_types where id = r.service_id;
  v_status := case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end;
  if r.owner is not null then
    select * into p from public.profiles where id = r.owner;
    select * into j from public.jobs where request_id = r.id;
  end if;
  return jsonb_build_object(
    'status', v_status,
    'date', coalesce(j.date, r.date),
    'start_time', coalesce(j.start_time, r.start_time),
    'end_time', coalesce(j.end_time, r.end_time),
    'value', coalesce(j.value, r.value),
    'service_id', r.service_id,
    'service', t.name,
    'min_price', t.min_price,
    'size', r.size, 'rooms', r.rooms, 'frequency', r.frequency,
    'city', r.city, 'address', r.address, 'neighborhood', r.neighborhood, 'notes', r.notes, 'details', r.details,
    'name', r.name, 'phone', r.phone,
    'expires_at', r.expires_at,
    'bids', case when v_status = 'aberto' then coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'price', b.price, 'message', b.message, 'created_at', b.created_at, 'pro', public.pro_card(bp))
                       order by b.price, b.created_at)
      from public.bids b join public.profiles bp on bp.id = b.owner
      where b.request_id = r.id and b.status = 'ativo' and public.plan_active(bp)
    ), '[]'::jsonb) else '[]'::jsonb end,
    'pro', case when p.id is not null then public.pro_card(p) else null end,
    'pro_name', coalesce(p.name, ''),
    'pro_phone', coalesce(p.phone, ''),
    'pix_key', coalesce(p.pix_key, ''),
    'pix_key_type', coalesce(p.pix_key_type, 'celular'),
    'pix_city', coalesce(p.pix_city, ''),
    'job_status', j.status,
    'colleague', j.colleague,
    'passed_by', (select split_part(fp.name, ' ', 1) from public.job_transfers x join public.profiles fp on fp.id = x.from_pro
                  where x.job_id = j.id and x.status = 'aceita' order by x.answered_at desc limit 1),
    'reviewed', exists (select 1 from public.reviews where request_id = r.id)
  );
end $$;

-- ---------- Permissões ----------
revoke all on function public.are_friends(uuid, uuid) from public, anon, authenticated;
revoke all on function public.add_friend(text) from public, anon;
revoke all on function public.answer_friend(uuid, boolean) from public, anon;
revoke all on function public.remove_friend(uuid) from public, anon;
revoke all on function public.share_request(uuid, uuid) from public, anon;
revoke all on function public.offer_job(uuid, uuid, text) from public, anon;
revoke all on function public.cancel_job_offer(uuid) from public, anon;
revoke all on function public.answer_job_offer(uuid, boolean) from public, anon;
revoke all on function public.my_friends() from public, anon;
grant execute on function public.add_friend(text) to authenticated;
grant execute on function public.answer_friend(uuid, boolean) to authenticated;
grant execute on function public.remove_friend(uuid) to authenticated;
grant execute on function public.share_request(uuid, uuid) to authenticated;
grant execute on function public.offer_job(uuid, uuid, text) to authenticated;
grant execute on function public.cancel_job_offer(uuid) to authenticated;
grant execute on function public.answer_job_offer(uuid, boolean) to authenticated;
grant execute on function public.my_friends() to authenticated;
