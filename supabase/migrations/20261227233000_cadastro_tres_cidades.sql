-- Caçapava, São José dos Campos e Campinas: abre só o CADASTRO de diaristas.
-- Pedidos de clientes continuam só em São Paulo: quem decide é served_city(), que não muda.
-- As três entram em pré-lançamento sem nenhum bairro ligado: os dias grátis das diaristas só contam no primeiro pedido respondido.

-- Onde a diarista pode se cadastrar: cidade atendida ou com lançamento criado.
create or replace function public.pro_city(p_city text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.served_city(p_city)
    or exists (select 1 from public.launches l where l.city_key = public.norm(public.canon_city(coalesce(p_city, ''))));
$$;
revoke all on function public.pro_city(text) from public, anon, authenticated;

create or replace function public.block_unserved_city()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  -- Cadastro ainda sem cidade: a cidade vem no passo seguinte.
  if public.norm(coalesce(new.city, '')) = '' and tg_table_name <> 'booking_requests' then return new; end if;
  if public.served_city(new.city) then return new; end if;
  if tg_table_name = 'profiles' and public.pro_city(new.city) then return new; end if;
  if tg_op = 'UPDATE' then
    if public.norm(new.city) = public.norm(old.city) then return new; end if;
  elsif tg_table_name = 'profiles' then
    -- O app salva o perfil com "upsert", que passa por aqui mesmo quando a conta já existe.
    if exists (select 1 from public.profiles p where p.id = new.id and public.norm(p.city) = public.norm(new.city)) then return new; end if;
  end if;
  raise exception 'cidade_fechada';
end $$;

-- As páginas públicas e o pedido só conhecem as cidades que aceitam pedidos.
create or replace function public.prelaunch_cities()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'city', l.city,
    'goal', l.goal,
    'founder_days', l.founder_days,
    'pilot', to_jsonb(l.pilot_neighborhoods),
    'count', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x))
  ) order by l.city), '[]'::jsonb)
  from public.launches l where l.status = 'pre' and public.served_city(l.city);
$$;

-- Trava: não dá para ligar bairros nem fazer a abertura oficial onde o site ainda recusa clientes.
-- Sem ela, os dias grátis das diaristas começariam a contar sem nenhum pedido chegar.
create or replace function public.block_unserved_launch()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if (new.status = 'aberto' or cardinality(new.pilot_neighborhoods) > 0) and not public.served_city(new.city) then
    raise exception 'pedidos_fechados';
  end if;
  return new;
end $$;
revoke all on function public.block_unserved_launch() from public, anon, authenticated;
drop trigger if exists block_unserved_launch on public.launches;
create trigger block_unserved_launch before insert or update on public.launches
  for each row execute function public.block_unserved_launch();

insert into public.launches (city_key, city, goal, founder_days, created_at) values
  ('cacapava', 'Caçapava', 10, 7, now()),
  ('sao jose dos campos', 'São José dos Campos', 10, 7, now() + interval '1 second'),
  ('campinas', 'Campinas', 10, 7, now() + interval '2 seconds')
on conflict (city_key) do nothing;
