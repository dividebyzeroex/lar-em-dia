-- Selo "Identidade conferida". A equipe confere o documento em chamada de vídeo ou pessoalmente.
-- Nenhuma imagem e nenhum número de documento é guardado: só quando, quem conferiu, como, e o nome conferido.
create table if not exists public.identity_checks (
  owner uuid primary key references public.profiles (id) on delete cascade,
  requested_at timestamptz,
  checked_at timestamptz,
  checked_by uuid references auth.users (id) on delete set null,
  method text check (method in ('video', 'pessoalmente')),
  checked_name text
);
alter table public.identity_checks enable row level security;
revoke all on public.identity_checks from anon, authenticated;

-- O selo vale para o nome que foi conferido. Trocou o nome, o selo some até a equipe conferir de novo.
create or replace function public.identity_at(p public.profiles) returns timestamptz
language sql stable security definer set search_path = public as $$
  select c.checked_at from public.identity_checks c
  where c.owner = p.id and c.checked_at is not null and public.norm(c.checked_name) = public.norm(p.name);
$$;
revoke all on function public.identity_at(public.profiles) from public, anon, authenticated;

-- A diarista: como está o selo dela, e o pedido para conferir.
create or replace function public.my_identity() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'checked_at', public.identity_at(p),
    'requested', coalesce((select c.requested_at is not null from public.identity_checks c where c.owner = p.id), false),
    'name_changed', public.identity_at(p) is null and exists (select 1 from public.identity_checks c where c.owner = p.id and c.checked_at is not null))
  from public.profiles p where p.id = auth.uid();
$$;
create or replace function public.request_identity_check() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and trim(p.name) <> '') then raise exception 'sem_acesso'; end if;
  insert into public.identity_checks (owner, requested_at) values (auth.uid(), now())
  on conflict (owner) do update set requested_at = coalesce(identity_checks.requested_at, now());
  return true;
end $$;
revoke all on function public.my_identity(), public.request_identity_check() from public, anon;
grant execute on function public.my_identity(), public.request_identity_check() to authenticated;

-- Painel: primeiro quem pediu e ainda espera.
create or replace function public.admin_identity() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'phone', x.phone, 'slug', x.slug, 'requested_at', x.requested_at,
      'checked_at', x.valid_at, 'method', x.method, 'checked_by', x.by_email, 'old_name', case when x.valid_at is null and x.checked_at is not null then x.checked_name end)
      order by x.valid_at is not null, x.requested_at is null, x.requested_at, x.name)
    from (
      select p.id, p.name, p.phone, p.slug, c.requested_at, c.checked_at, c.method, c.checked_name, public.identity_at(p) as valid_at,
        (select u.email from auth.users u where u.id = c.checked_by) as by_email
      from public.profiles p left join public.identity_checks c on c.owner = p.id
      where trim(p.name) <> '' and p.blocked_at is null
    ) x), '[]'::jsonb);
end $$;

create or replace function public.admin_identity_set(p_id uuid, p_ok boolean, p_name text default '', p_method text default 'video') returns boolean
language plpgsql security definer set search_path = public as $$
declare p public.profiles;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into p from public.profiles where id = p_id for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not p_ok then
    update public.identity_checks set checked_at = null, checked_by = null, method = null, checked_name = null, requested_at = null where owner = p.id;
    return true;
  end if;
  if p_method is null or p_method not in ('video', 'pessoalmente') then raise exception 'identidade_metodo'; end if;
  -- O nome mudou entre abrir a tela e tocar no botão.
  if trim(p.name) = '' or p.name is distinct from p_name then raise exception 'identidade_nome_mudou'; end if;
  insert into public.identity_checks as c (owner, checked_at, checked_by, method, checked_name) values (p.id, now(), auth.uid(), p_method, p.name)
  on conflict (owner) do update set checked_at = excluded.checked_at, checked_by = excluded.checked_by, method = excluded.method, checked_name = excluded.checked_name, requested_at = null;
  return true;
end $$;
revoke all on function public.admin_identity(), public.admin_identity_set(uuid, boolean, text, text) from public, anon;
grant execute on function public.admin_identity(), public.admin_identity_set(uuid, boolean, text, text) to authenticated;

-- O selo vai junto com a nota, em todo lugar que mostra a diarista.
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
    'identity_at', public.identity_at(p),
    'references', (select count(*) from public.references_sent where owner = p.id and status = 'publicada'),
    'last_review', (select quote from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 1)
  );
$$;

create or replace function public.free_pros(p_service text, p_date date default null, p_neighborhood text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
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
        select jsonb_build_object('name', public.first_name(x.name), 'slug', x.slug, 'price', x.price, 'rating', x.rating, 'review_count', x.review_count,
                 'jobs_done', x.jobs_done, 'founder', x.founder, 'identity', x.identity_at is not null,
                 'references', (select count(*) from public.references_sent r where r.owner = x.id and r.status = 'publicada')) as card,
               -- Nota, faxinas, preço confirmado e, no empate, uma ordem que muda todo dia: todas aparecem.
               row_number() over (order by x.rating desc nulls last, x.jobs_done desc, x.price is null, md5(x.id::text || today::text)) as ord
        from free x order by ord limit 40) c), '[]'::jsonb))
    from free f);
end $$;
