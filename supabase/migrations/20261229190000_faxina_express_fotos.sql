-- Faxina express: a tela mostra a foto de perfil de cada diarista (a mesma da lista pública).
create or replace function public.express_info(p_neighborhood text default '') returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'on', public.setting_int('express', 0) = 1,
    'padrao', cardinality(public.express_slots('padrao')) > 0,
    'pesada', cardinality(public.express_slots('pesada')) > 0,
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(x.name), 'slug', x.slug, 'photo', public.pro_photo(x.id)))
      from (select id, name, slug from public.express_pros('padrao', left(p_neighborhood, 60)) order by md5(id::text || now()::text) limit 9) x), '[]'::jsonb));
$$;

create or replace function public.express_status(p_id uuid, p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.express_searches;
begin
  select * into s from public.express_searches where id = p_id and token = p_token;
  if not found then return null; end if;
  return jsonb_build_object(
    'status', case when s.status = 'buscando' and not public.express_open(s) then 'acabou' else s.status end,
    'service_id', s.service_id, 'neighborhood', s.neighborhood, 'bedrooms', s.bedrooms, 'bathrooms', s.bathrooms,
    'created_at', s.created_at, 'called', cardinality(s.called),
    'pros', coalesce((select jsonb_agg(jsonb_build_object('name', public.first_name(p.name), 'slug', p.slug, 'photo', public.pro_photo(p.id)))
      from (select id, name, slug from public.profiles where id = any (s.called) order by md5(id::text || s.id::text) limit 9) p), '[]'::jsonb),
    'offers', case when public.express_open(s) then coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'price', o.price, 'arrive', o.arrive, 'status', o.status,
          'bedrooms', o.bedrooms, 'bathrooms', o.bathrooms, 'pro', public.pro_card(p)) order by o.created_at)
      from public.express_offers o join public.profiles p on p.id = o.owner
      where o.search_id = s.id and public.express_fresh(o) and public.plan_active(p)), '[]'::jsonb) else '[]'::jsonb end);
end $$;
