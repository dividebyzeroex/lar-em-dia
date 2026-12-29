-- Serviços além da faxina: montagem, jardinagem, pintura, elétrica, encanamento, pequenos reparos,
-- sofá e colchão e passeio com cachorro. Todos nascem desligados: o painel liga um por vez.
-- O app mostra o serviço ligado à cliente mesmo sem profissional, e o profissional já pode se cadastrar com ele desligado.
-- Passar roupa, cozinhar e pós-obra já existiam (grupo da faxina).

insert into public.service_types (id, name, description, hours, min_price, icon, sort, active) values
  ('montagem', 'Montagem de móveis', 'Monta guarda-roupa, cama, rack e outros móveis.', 3, 120, 'drill', 11, false),
  ('jardinagem', 'Jardinagem', 'Corta a grama, poda e tira o mato do jardim.', 4, 200, 'sprout', 12, false),
  ('pintura', 'Pintura', 'Pinta paredes e teto. O preço é de um dia de trabalho.', 8, 320, 'roller', 13, false),
  ('eletrica', 'Eletricista', 'Tomada, chuveiro, luminária, ventilador e disjuntor.', 2, 150, 'plug', 14, false),
  ('encanador', 'Encanador', 'Vazamento, torneira, descarga e pia entupida.', 2, 150, 'droplets', 15, false),
  ('reparos', 'Marido de aluguel', 'Quadro, prateleira, cortina, suporte de TV e pequenos consertos.', 3, 150, 'wrench', 16, false),
  ('sofa-colchao', 'Limpeza de sofá e colchão', 'Lava sofá, colchão e cadeiras com máquina, na sua casa.', 3, 150, 'sofa', 17, false),
  ('passeio-caes', 'Passeio com cachorro', 'Busca, passeia uma hora perto de casa e traz de volta.', 1, 40, 'dog', 18, false)
on conflict (id) do nothing;

-- Ícones novos também para os serviços criados no painel.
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
  if p_icon not in ('sparkles', 'brush', 'hammer', 'shirt', 'chef', 'truck', 'pot', 'boxes', 'party', 'drill', 'sprout', 'roller', 'plug', 'droplets', 'wrench', 'sofa', 'dog', 'gem') then raise exception 'icone_invalido'; end if;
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
