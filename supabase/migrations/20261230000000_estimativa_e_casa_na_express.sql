-- Estimativa da página inicial: quanto as diaristas pediram de verdade por uma casa daquele tamanho.
-- Só totais, e só quando pelo menos 5 diaristas diferentes já deram preço. Sem isso, o site mostra "a partir de".
create or replace function public.price_guide() returns jsonb
language sql stable security definer set search_path = public as $$
  with offers as (
    select r.service_id as s, (r.details ->> 'bedrooms')::int as q, (r.details ->> 'bathrooms')::int as b, x.price as p, x.owner as o
    from public.bids x join public.booking_requests r on r.id = x.request_id
    where x.created_at > now() - interval '180 days' and coalesce(r.source, '') <> 'teste' and r.business_id is null
      and (r.details ->> 'bedrooms') ~ '^\d+$' and (r.details ->> 'bathrooms') ~ '^\d+$'
      -- O lance criado ao fechar a express já está na outra lista.
      and not exists (select 1 from public.express_searches e where e.request_id = r.id)
    union all
    select e.service_id, f.bedrooms, f.bathrooms, f.price, f.owner
    from public.express_offers f join public.express_searches e on e.id = f.search_id
    where f.created_at > now() - interval '180 days'),
  sizes as (
    select s, q, b, count(*) as n, percentile_cont(0.2) within group (order by p) as lo, percentile_cont(0.8) within group (order by p) as hi
    from offers group by s, q, b having count(distinct o) >= 5)
  select coalesce(jsonb_agg(jsonb_build_object('s', z.s, 'q', z.q, 'b', z.b,
    'lo', greatest(t.min_price, round(z.lo / 10) * 10), 'hi', greatest(t.min_price, round(z.hi / 10) * 10))), '[]'::jsonb)
  from sizes z join public.service_types t on t.id = z.s;
$$;
revoke all on function public.price_guide() from public;
grant execute on function public.price_guide() to anon, authenticated, service_role;

-- A casa entra na busca desde o começo: a diarista já dá o preço para o tamanho certo.
create or replace function public.express_begin(p_service text, p_neighborhood text, p_date date, p_phone text, p_email text, p_bedrooms integer, p_bathrooms integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if p_bedrooms is null or p_bathrooms is null or p_bedrooms not between 0 and 10 or p_bathrooms not between 1 and 8 then raise exception 'express_tamanho'; end if;
  r := public.express_begin(p_service, p_neighborhood, p_date, p_phone, p_email);
  update public.express_searches set bedrooms = p_bedrooms, bathrooms = p_bathrooms where id = (r ->> 'id')::uuid;
  return r;
end $$;
revoke all on function public.express_begin(text, text, date, text, text, integer, integer) from public;
grant execute on function public.express_begin(text, text, date, text, text, integer, integer) to anon, authenticated, service_role;
