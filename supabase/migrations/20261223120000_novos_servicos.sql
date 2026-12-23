-- Novos tipos de serviço do universo da diarista e criação de tipos pelo painel.

insert into public.service_types (id, name, description, hours, min_price, icon, sort, active) values
  ('mudanca', 'Limpeza de mudança', 'Imóvel vazio, na entrada ou na saída: dentro dos armários, janelas e banheiros.', 8, 220, 'truck', 6, true),
  ('cozinhar', 'Cozinhar para a semana', 'Prepara as refeições e marmitas da semana na sua cozinha, com seus ingredientes.', 5, 150, 'pot', 7, true),
  ('organizar', 'Organização de armários', 'Arruma armários, closet e despensa: separa, dobra e deixa tudo no lugar.', 5, 160, 'boxes', 8, true),
  ('pos-festa', 'Limpeza pós-festa', 'Recolhe tudo, lava a louça e limpa a casa ou o salão depois da festa.', 6, 170, 'party', 9, true)
on conflict (id) do nothing;

-- Tipos com quantas diaristas ativas oferecem cada um: a cliente só vê o que alguém atende.
create or replace function public.public_service_types() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'description', t.description, 'hours', t.hours, 'min_price', t.min_price,
    'icon', t.icon, 'sort', t.sort, 'active', t.active,
    'pros', (select count(*) from public.profiles p where p.name <> '' and public.plan_active(p) and public.pro_does(p, t.id))
  ) order by t.sort, t.name), '[]'::jsonb)
  from public.service_types t;
$$;
grant execute on function public.public_service_types() to anon, authenticated;

create or replace function public.admin_create_service_type(
  p_name text, p_description text, p_hours int, p_min_price numeric, p_icon text
) returns text
language plpgsql security definer set search_path = public as $$
declare
  base text := trim(both '-' from regexp_replace(public.norm(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g'));
  new_id text;
  n int := 1;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 or char_length(p_name) > 40 then raise exception 'nome_invalido'; end if;
  if p_hours < 1 or p_hours > 12 then raise exception 'horas_invalidas'; end if;
  if p_min_price < 20 or p_min_price > 5000 then raise exception 'preco_invalido'; end if;
  if p_icon not in ('sparkles', 'brush', 'hammer', 'shirt', 'chef', 'truck', 'pot', 'boxes', 'party') then raise exception 'icone_invalido'; end if;
  base := left(nullif(base, ''), 24);
  if base is null then raise exception 'nome_invalido'; end if;
  new_id := base;
  while exists (select 1 from public.service_types where id = new_id) loop
    n := n + 1;
    new_id := base || '-' || n;
  end loop;
  insert into public.service_types (id, name, description, hours, min_price, icon, sort, active)
  values (new_id, trim(p_name), left(trim(coalesce(p_description, '')), 160), p_hours, round(p_min_price), p_icon,
          coalesce((select max(sort) from public.service_types), 0) + 1, true);
  return new_id;
end $$;
revoke all on function public.admin_create_service_type(text,text,int,numeric,text) from public, anon;
grant execute on function public.admin_create_service_type(text,text,int,numeric,text) to authenticated;
