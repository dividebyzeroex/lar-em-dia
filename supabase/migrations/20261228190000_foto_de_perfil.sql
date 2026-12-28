-- Foto de perfil. A da diarista é pública: aparece na página dela e junto do preço.
-- A da cliente fica em pasta fechada: só a diarista escolhida vê, até o dia seguinte da faxina.
-- Quem envia e apaga é o servidor (/api/fotos). Aqui fica só o nome do arquivo.
create table if not exists public.profile_photos (
  user_id uuid not null references auth.users (id) on delete cascade,
  side text not null check (side in ('diarista', 'cliente')),
  -- Nulo: tirou a foto. A linha fica para contar as trocas do dia.
  path text unique check (path ~ '^[0-9a-f-]{36}\.jpg$'),
  day date not null default current_date,
  changes int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, side)
);
alter table public.profile_photos enable row level security;
revoke all on public.profile_photos from anon, authenticated;

-- Arquivos que saíram de uso, à espera de sumir do armazenamento.
create table if not exists public.profile_photo_trash (
  path text primary key,
  side text not null,
  created_at timestamptz not null default now()
);
alter table public.profile_photo_trash enable row level security;
revoke all on public.profile_photo_trash from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-diarista', 'fotos-diarista', true, 400000, array['image/jpeg']),
       ('fotos-cliente', 'fotos-cliente', false, 400000, array['image/jpeg'])
on conflict (id) do nothing;

create or replace function public.profile_photo_to_trash() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if old.path is not null and (tg_op = 'DELETE' or new.path is distinct from old.path) then
    insert into public.profile_photo_trash (path, side) values (old.path, old.side) on conflict do nothing;
  end if;
  return null;
end $$;
drop trigger if exists profile_photo_trash on public.profile_photos;
create trigger profile_photo_trash after update or delete on public.profile_photos for each row execute function public.profile_photo_to_trash();

create or replace function public.profile_photo_set(p_user uuid, p_side text, p_path text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v public.profile_photos;
begin
  if p_side = 'diarista' then
    if not exists (select 1 from public.profiles where id = p_user and name <> '' and blocked_at is null) then raise exception 'sem_perfil'; end if;
  elsif not exists (select 1 from public.client_accounts where id = p_user) then raise exception 'sem_perfil';
  end if;
  insert into public.profile_photos (user_id, side, day) values (p_user, p_side, public.today_br()) on conflict do nothing;
  select * into v from public.profile_photos where user_id = p_user and side = p_side for update;
  if v.day = public.today_br() and v.changes >= 10 then raise exception 'limite'; end if;
  update public.profile_photos
  set path = p_path, day = public.today_br(), changes = case when v.day = public.today_br() then v.changes + 1 else 1 end, updated_at = now()
  where user_id = p_user and side = p_side;
end $$;

-- A própria pessoa ou a equipe.
create or replace function public.profile_photo_remove(p_by uuid, p_user uuid, p_side text) returns boolean
language plpgsql security definer set search_path to 'public' as $$
begin
  if p_by is null or (p_by <> p_user and not exists (select 1 from public.admins where user_id = p_by)) then raise exception 'sem_acesso'; end if;
  update public.profile_photos set path = null, updated_at = now() where user_id = p_user and side = p_side and path is not null;
  return found;
end $$;

-- Quem pode ver a foto da cliente: ela mesma, a equipe e a diarista escolhida, até o dia seguinte da faxina.
create or replace function public.profile_photo_client(p_viewer uuid, p_user uuid, p_job uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select f.path from public.profile_photos f
  where f.side = 'cliente' and f.path is not null and p_viewer is not null and case
    when p_job is not null then f.user_id = (
      select r.client_user from public.jobs j join public.booking_requests r on r.id = j.request_id
      where j.id = p_job and j.owner = p_viewer and j.status in ('esperando', 'confirmada', 'paga') and j.date >= public.today_br() - 1
        and not exists (select 1 from public.person_blocks b where b.pro_id = j.owner and b.client_user = r.client_user))
    else f.user_id = p_user and (p_user = p_viewer or exists (select 1 from public.admins where user_id = p_viewer))
  end;
$$;

create or replace function public.pro_photo(p_id uuid) returns text
language sql stable security definer set search_path to 'public' as $$
  select path from public.profile_photos where user_id = p_id and side = 'diarista';
$$;

create or replace function public.my_pro_photo() returns text
language sql stable security definer set search_path to 'public' as $$ select public.pro_photo(auth.uid()); $$;

create or replace function public.profile_photo_sweep() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', path, 'side', side)), '[]'::jsonb)
  from (select path, side from public.profile_photo_trash order by created_at limit 500) x;
$$;
create or replace function public.profile_photo_swept(p_paths jsonb) returns void
language sql security definer set search_path to 'public' as $$ delete from public.profile_photo_trash where p_paths ? path; $$;

revoke all on function public.profile_photo_to_trash(), public.profile_photo_set(uuid, text, text), public.profile_photo_remove(uuid, uuid, text),
  public.profile_photo_client(uuid, uuid, uuid), public.pro_photo(uuid), public.my_pro_photo(), public.profile_photo_sweep(), public.profile_photo_swept(jsonb) from public, anon, authenticated;
grant execute on function public.profile_photo_set(uuid, text, text), public.profile_photo_remove(uuid, uuid, text), public.profile_photo_client(uuid, uuid, uuid),
  public.pro_photo(uuid), public.profile_photo_sweep(), public.profile_photo_swept(jsonb) to service_role;
grant execute on function public.my_pro_photo() to authenticated;

-- A foto acompanha o cartão da diarista em todo lugar em que ele aparece.
CREATE OR REPLACE FUNCTION public.pro_card(p profiles)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'name', split_part(p.name, ' ', 1),
    'full_name', p.name,
    'slug', p.slug,
    'photo', public.pro_photo(p.id),
    'neighborhoods', p.neighborhoods,
    'extra_cities', p.extra_cities,
    'rating', (select round(avg(rating), 1) from public.reviews where owner = p.id),
    'review_count', (select count(*) from public.reviews where owner = p.id),
    'jobs_done', (select count(*) from public.jobs where owner = p.id and status = 'paga'),
    'since', p.created_at,
    'founder', p.founder,
    'identity_at', public.identity_at(p),
    'references', (select count(*) from public.references_sent where owner = p.id and status = 'publicada'),
    'last_review', (select quote from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 1)
  );
$function$;

CREATE OR REPLACE FUNCTION public.free_pros(p_service text, p_date date DEFAULT NULL::date, p_neighborhood text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.service_types;
  today date := public.today_br();
  v_day date := p_date;
  v_hood text := nullif(trim(coalesce(p_neighborhood, '')), '');
begin
  select * into t from public.service_types where id = p_service and active and id <> 'troca-hospede';
  if not found then return null; end if;
  if v_day is not null and (v_day <= today or v_day > today + 21) then return null; end if;
  -- Sem dia escolhido: o primeiro com alguém livre, a partir de amanhã.
  if v_day is null then
    select d::date into v_day from generate_series(today + 1, today + 21, interval '1 day') d
    where exists (select 1 from public.profiles p where trim(p.name) <> '' and p.slug is not null and public.plan_active(p)
      and public.pro_covers(p, 'São Paulo') and public.pro_does(p, t.id) and public.pro_free_on(p, d::date)
      and (v_hood is null or public.pro_serves(p, 'São Paulo', v_hood)))
    order by d limit 1;
  end if;
  return (
    with free as (
      select p.*, public.shown_price(p, t.id) as price, public.identity_at(p) as identity_at,
        (select round(avg(v.rating), 1) from public.reviews v where v.owner = p.id) as rating,
        (select count(*) from public.reviews v where v.owner = p.id) as review_count,
        (select count(*) from public.jobs j where j.owner = p.id and j.status = 'paga') as jobs_done
      from public.profiles p
      where v_day is not null and trim(p.name) <> '' and p.slug is not null and public.plan_active(p)
        and public.pro_covers(p, 'São Paulo') and public.pro_does(p, t.id) and public.pro_free_on(p, v_day)
        and (v_hood is null or public.pro_serves(p, 'São Paulo', v_hood))
    )
    select jsonb_build_object('date', v_day, 'total', count(*), 'from', min(f.price),
      'pros', coalesce((select jsonb_agg(card order by ord) from (
        select jsonb_build_object('name', public.first_name(x.name), 'slug', x.slug, 'photo', public.pro_photo(x.id), 'price', x.price, 'rating', x.rating, 'review_count', x.review_count,
                 'jobs_done', x.jobs_done, 'founder', x.founder, 'identity', x.identity_at is not null,
                 'references', (select count(*) from public.references_sent r where r.owner = x.id and r.status = 'publicada')) as card,
               -- Nota, faxinas, preço confirmado e, no empate, uma ordem que muda todo dia: todas aparecem.
               row_number() over (order by x.rating desc nulls last, x.jobs_done desc, x.price is null, md5(x.id::text || today::text)) as ord
        from free x order by ord limit 40) c), '[]'::jsonb))
    from free f);
end $function$;

CREATE OR REPLACE FUNCTION public.my_friends()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id,
        'pro_id', p.id,
        'status', f.status,
        'direction', case when f.requester = auth.uid() then 'enviado' else 'recebido' end,
        'name', p.name,
        'slug', p.slug,
        'photo', case when f.status = 'aceita' then public.pro_photo(p.id) end,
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
$function$;
