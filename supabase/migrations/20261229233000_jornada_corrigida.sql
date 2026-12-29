-- Jornada da cliente: a tela de contato da express entra no caminho, e o painel recebe quantas propostas chegaram
-- e quantas buscas ainda estão abertas (para não contar como perda o que está em andamento).
do $do$
declare def text;
begin
  def := pg_get_functiondef('public.count_journey(text)'::regprocedure);
  if def not like '%express_contato%' then
    def := replace(def, '''express_abriu'', ''express_chamou''', '''express_abriu'', ''express_contato'', ''express_chamou''');
    if def not like '%express_contato%' then raise exception 'count_journey mudou: confira a migração'; end if;
    execute def;
  end if;
  def := pg_get_functiondef('public.admin_journey(integer)'::regprocedure);
  if def not like '%open_offers%' then
    def := replace(def, '''closed'', (select count(*) from public.express_searches where request_id is not null', $x$'offers', (select count(*) from public.express_offers o join public.express_searches e on e.id = o.search_id
                 where o.status <> 'recusada' and (e.created_at at time zone 'America/Sao_Paulo')::date >= first_day),
      'open_offers', (select count(*) from public.express_searches e where public.express_open(e) and (e.created_at at time zone 'America/Sao_Paulo')::date >= first_day
                 and exists (select 1 from public.express_offers o where o.search_id = e.id and public.express_fresh(o))),
      'open_called', (select count(*) from public.express_searches e where public.express_open(e) and (e.created_at at time zone 'America/Sao_Paulo')::date >= first_day
                 and not exists (select 1 from public.express_offers o where o.search_id = e.id and o.status <> 'recusada')),
      'closed', (select count(*) from public.express_searches where request_id is not null$x$);
    if def not like '%open_offers%' then raise exception 'admin_journey mudou: confira a migração'; end if;
    execute def;
  end if;
end $do$;
