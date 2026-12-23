-- O Lustrei atende só a cidade de São Paulo: cadastros e pedidos novos de outras cidades são recusados.
-- Quem já estava cadastrado em outra cidade continua com a conta e pode editar o resto do perfil.

create or replace function public.served_city(p_city text)
returns boolean language sql stable set search_path to 'public' as $$
  select public.norm(public.canon_city(coalesce(p_city, ''))) = 'sao paulo';
$$;

create or replace function public.block_unserved_city()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  -- Cadastro ainda sem cidade: a cidade vem no passo seguinte.
  if public.norm(coalesce(new.city, '')) = '' and tg_table_name <> 'booking_requests' then return new; end if;
  if public.served_city(new.city) then return new; end if;
  if tg_op = 'UPDATE' then
    if public.norm(new.city) = public.norm(old.city) then return new; end if;
  elsif tg_table_name = 'profiles' then
    -- O app salva o perfil com "upsert", que passa por aqui mesmo quando a conta já existe.
    if exists (select 1 from public.profiles p where p.id = new.id and public.norm(p.city) = public.norm(new.city)) then return new; end if;
  end if;
  raise exception 'cidade_fechada';
end $$;

revoke all on function public.block_unserved_city() from public, anon, authenticated;

-- "ab_": depois de aa_canon_place, que acerta o nome da cidade, e antes dos avisos por e-mail.
drop trigger if exists ab_served_city on public.profiles;
create trigger ab_served_city before insert or update of city on public.profiles
  for each row execute function public.block_unserved_city();

drop trigger if exists ab_served_city on public.partners;
create trigger ab_served_city before insert or update of city on public.partners
  for each row execute function public.block_unserved_city();

drop trigger if exists ab_served_city on public.booking_requests;
create trigger ab_served_city before insert on public.booking_requests
  for each row execute function public.block_unserved_city();
