-- O preço da diarista só aparece para as clientes depois que ela confirma.
-- Guarda o valor confirmado de cada faxina: mudou o preço por outro caminho, deixa de valer.
alter table public.profiles add column if not exists confirmed_prices jsonb not null default '{}'::jsonb;

-- Preço cadastrado de uma faxina, nunca abaixo do mínimo.
create or replace function public.listed_price(p public.profiles, p_service text) returns numeric
language sql stable set search_path = public as $$
  select greatest(t.min_price, nullif(s ->> 'price', '')::numeric)
  from public.service_types t, jsonb_array_elements(p.services) s
  where t.id = p_service and s ->> 'id' = p_service and nullif(s ->> 'price', '') is not null limit 1;
$$;

-- O que a cliente vê: o preço, se ela confirmou exatamente esse valor.
create or replace function public.shown_price(p public.profiles, p_service text) returns numeric
language sql stable set search_path = public as $$
  select v from (select public.listed_price(p, p_service) as v) x
  where v = nullif(p.confirmed_prices ->> p_service, '')::numeric;
$$;

-- Preço que a própria diarista digita já vale como confirmado.
create or replace function public.confirm_changed_prices() returns trigger
language plpgsql security definer set search_path = public as $$
declare s jsonb; was numeric; now_price numeric; floor_price numeric;
begin
  if auth.uid() is distinct from new.id or jsonb_typeof(new.services) is distinct from 'array' then return new; end if;
  for s in select value from jsonb_array_elements(new.services) loop
    now_price := nullif(s ->> 'price', '')::numeric;
    if now_price is null then continue; end if;
    if tg_op = 'INSERT' then
      -- No cadastro ela só digita o preço da faxina padrão; os outros saem prontos.
      if s ->> 'id' <> 'padrao' then continue; end if;
    else
      select nullif(o ->> 'price', '')::numeric into was from jsonb_array_elements(old.services) o where o ->> 'id' = s ->> 'id' limit 1;
      select min_price into floor_price from public.service_types where id = s ->> 'id';
      -- Sem preço antes, igual, ou só subiu sozinho até o mínimo: ela não escolheu.
      if was is null or was = now_price or (was < floor_price and now_price = floor_price) then continue; end if;
    end if;
    new.confirmed_prices := coalesce(new.confirmed_prices, '{}'::jsonb) || jsonb_build_object(s ->> 'id', now_price);
  end loop;
  return new;
end $$;
drop trigger if exists confirm_changed_prices on public.profiles;
create trigger confirm_changed_prices before insert or update of services on public.profiles
for each row execute function public.confirm_changed_prices();
revoke all on function public.confirm_changed_prices() from public, anon, authenticated;

-- A diarista vê o que falta confirmar.
create or replace function public.my_price_check() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'price', public.listed_price(p, t.id)) order by t.id <> 'padrao', t.name), '[]'::jsonb)
  from public.profiles p, public.service_types t
  where p.id = auth.uid() and t.active and t.id <> 'troca-hospede' and public.pro_does(p, t.id)
    and public.listed_price(p, t.id) is not null and public.shown_price(p, t.id) is null;
$$;

-- "Está certo": confirma só os valores que ela viu na tela.
create or replace function public.confirm_my_prices(p_prices jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare p public.profiles; good jsonb;
begin
  select * into p from public.profiles where id = auth.uid() for update;
  if not found then raise exception 'sem_acesso'; end if;
  if jsonb_typeof(p_prices) is distinct from 'object' then return false; end if;
  select coalesce(jsonb_object_agg(t.id, public.listed_price(p, t.id)), '{}'::jsonb) into good
  from public.service_types t
  where p_prices ->> t.id = trim_scale(public.listed_price(p, t.id))::text;
  update public.profiles set confirmed_prices = confirmed_prices || good where id = p.id;
  return good <> '{}'::jsonb;
end $$;
revoke all on function public.my_price_check(), public.confirm_my_prices(jsonb), public.listed_price(public.profiles, text), public.shown_price(public.profiles, text) from public, anon;
grant execute on function public.my_price_check(), public.confirm_my_prices(jsonb) to authenticated;
-- O banco mostra o perfil inteiro para a dona: estas duas só leem a linha recebida.
revoke all on function public.listed_price(public.profiles, text), public.shown_price(public.profiles, text) from authenticated;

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
      select p.*, public.shown_price(p, t.id) as price,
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
                 'jobs_done', x.jobs_done, 'founder', x.founder,
                 'references', (select count(*) from public.references_sent r where r.owner = x.id and r.status = 'publicada')) as card,
               -- Nota, faxinas, preço confirmado e, no empate, uma ordem que muda todo dia: todas aparecem.
               row_number() over (order by x.rating desc nulls last, x.jobs_done desc, x.price is null, md5(x.id::text || today::text)) as ord
        from free x order by ord limit 40) c), '[]'::jsonb))
    from free f);
end $$;
revoke all on function public.free_pros(text, date, text) from public;
grant execute on function public.free_pros(text, date, text) to anon, authenticated;

