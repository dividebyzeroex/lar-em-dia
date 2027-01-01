-- Express só com WhatsApp: a diarista aceita sem dar preço, e a proposta grava 0 (a combinar).
-- 1. price_guide: o zero não entra na faixa de preço mostrada às clientes.
-- 2. visit_tick: o aviso para a equipe diz "valor a combinar" em vez de "por R$ 0,00".
-- Só estas duas linhas mudam; o resto é igual ao que está no banco. Quem pode chamar cada função continua igual.

CREATE OR REPLACE FUNCTION public.price_guide()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    where f.created_at > now() - interval '180 days' and e.reservation_id is null
      -- Preço 0 = a combinar (express só com WhatsApp): não é preço, fica fora da conta.
      and f.price > 0),
  sizes as (
    select s, q, b, count(*) as n, percentile_cont(0.2) within group (order by p) as lo, percentile_cont(0.8) within group (order by p) as hi
    from offers group by s, q, b having count(distinct o) >= 5)
  select coalesce(jsonb_agg(jsonb_build_object('s', z.s, 'q', z.q, 'b', z.b,
    'lo', greatest(t.min_price, round(z.lo / 10) * 10), 'hi', greatest(t.min_price, round(z.hi / 10) * 10))), '[]'::jsonb)
  from sizes z join public.service_types t on t.id = z.s;
$function$;

CREATE OR REPLACE FUNCTION public.visit_tick(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  loc timestamp := p_now at time zone 'America/Sao_Paulo';
  v record;
  s record;
  filled text;
  sent integer := 0;
begin
  delete from visits where last_at < p_now - interval '7 days';
  -- De madrugada o celular não toca.
  if loc::time not between time '07:00' and time '22:00' then return 0; end if;

  -- 1. Chegou aos dados do pedido, não enviou e está parada há 5 minutos.
  for v in update visits x set alerted_at = p_now
    where x.reached_contact and not x.sent and x.alerted_at is null
      and x.last_at between p_now - interval '30 minutes' and p_now - interval '5 minutes' returning x.*
  loop
    select string_agg(f.label, ', ' order by f.o) into filled
    from (values (1, 'campo_nome', 'nome'), (2, 'campo_whatsapp', 'WhatsApp'), (3, 'campo_email', 'e-mail'), (4, 'campo_endereco', 'endereço')) f(o, step, label)
    where exists (select 1 from visit_steps t where t.visit_id = v.id and t.step = f.step);
    sent := sent + public.admin_push('visita_parada', 'admin_visita_parada', 'Alguém parou nos dados do pedido',
      case when filled is null then 'Não preencheu nenhum campo.' else 'Preencheu: ' || filled || '.' end || ' Sem mexer há 5 minutos.',
      '/admin#dia/aovivo', 'visita-' || v.id);
  end loop;

  -- 2. Chamou na express e ninguém aceitou: 10 minutos para hoje, 2 horas para outro dia.
  for s in update express_searches e set team_alerted_at = p_now
    where e.status = 'buscando' and e.expires_at > p_now and e.team_alerted_at is null and e.reservation_id is null
      and e.created_at <= p_now - case when e.date = loc::date then interval '10 minutes' else interval '2 hours' end
      and not exists (select 1 from express_offers o where o.search_id = e.id and o.status <> 'recusada') returning e.*
  loop
    sent := sent + public.admin_push('express_sozinha', 'admin_express_sozinha', 'Express sem resposta em ' || s.neighborhood,
      cardinality(s.called) || case when cardinality(s.called) = 1 then ' diarista chamada' else ' diaristas chamadas' end || ' e nenhuma aceitou. ' || case when s.phone is null then 'Ela não deixou contato.' else 'Toque para falar com a cliente.' end,
      '/admin#operar/express', 'express-sozinha-' || s.id);
  end loop;

  -- 3. Uma diarista aceitou há 5 minutos e a cliente não voltou para ver.
  for s in update express_searches e set accept_alerted_at = p_now
    where e.status = 'buscando' and e.expires_at > p_now and e.accept_alerted_at is null and e.reservation_id is null and e.phone is not null
      and exists (select 1 from express_offers o where o.search_id = e.id and o.status = 'ativa' and public.express_fresh(o) and o.updated_at <= p_now - interval '5 minutes' and o.updated_at > e.seen_at)
    returning e.*, (select count(*) from express_offers o where o.search_id = e.id and o.status = 'ativa' and public.express_fresh(o)) as n,
      (select min(coalesce((public.express_app_price(e, o.price, o.owner) ->> 'pix')::numeric, o.price)) from express_offers o where o.search_id = e.id and o.status = 'ativa' and public.express_fresh(o)) as low,
      (select public.first_name(p.name) from express_offers o join profiles p on p.id = o.owner where o.search_id = e.id and o.status = 'ativa' and public.express_fresh(o) order by o.price limit 1) as first
  loop
    sent := sent + public.admin_push('express_aceite', 'admin_express_aceite',
      case when s.n = 1 then s.first || ' aceitou' else s.n || ' diaristas aceitaram' end || ' e a cliente não voltou',
      s.neighborhood || ', ' || public.express_when(s.date) || ', ' ||
      -- Preço 0 = a combinar (express só com WhatsApp).
      case when coalesce(s.low, 0) <= 0 then 'valor a combinar' else case when s.n = 1 then 'por R$ ' else 'a partir de R$ ' end || replace(trim(to_char(s.low, 'FM999990.00')), '.', ',') end || '. Toque para chamar no WhatsApp.',
      '/admin#operar/express', 'express-aceite-' || s.id);
  end loop;

  if sent > 0 then perform public.push_kick(); end if;
  return sent;
end $function$;
