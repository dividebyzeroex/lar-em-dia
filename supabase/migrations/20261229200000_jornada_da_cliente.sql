-- Jornada da cliente: o caminho de cada visita, só em totais por dia ("google>inicial>tipo" = 12).
-- Nada diz quem é a pessoa. Quem saiu em cada ponto é o total do caminho menos o dos que continuaram.
create table if not exists public.journey_counts (
  day date not null default (now() at time zone 'America/Sao_Paulo')::date,
  path text not null check (char_length(path) <= 300),
  n integer not null default 0,
  primary key (day, path)
);
alter table public.journey_counts enable row level security;
revoke all on public.journey_counts from public, anon, authenticated;

create or replace function public.count_journey(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  parts text[] := string_to_array(p_path, '>');
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_path is null or char_length(p_path) > 300 or coalesce(array_length(parts, 1), 0) not between 2 and 16 then return; end if;
  -- Só origens e passos conhecidos, sem repetir.
  if parts[1] not in ('google', 'redes', 'whatsapp', 'muse', 'link', 'outro', 'direto') then return; end if;
  if exists (select 1 from unnest(parts[2:]) s where s not in ('inicial', 'pagina', 'area_diarista', 'area_empresa', 'area_conta',
      'tipo', 'detalhes', 'quando', 'dados', 'enviado', 'express_abriu', 'express_chamou', 'express_aceitou', 'express_fechou')) then return; end if;
  if (select count(distinct s) from unnest(parts) s) <> array_length(parts, 1) then return; end if;
  update public.journey_counts set n = least(n + 1, 1000000) where day = today and path = p_path;
  if found then return; end if;
  if (select count(*) from public.journey_counts where day = today) >= 600 then return; end if;
  insert into public.journey_counts as j (day, path, n) values (today, p_path, 1)
  on conflict (day, path) do update set n = j.n + 1;
end $$;
revoke all on function public.count_journey(text) from public;
grant execute on function public.count_journey(text) to anon, authenticated, service_role;

-- Tudo que o diagrama do painel precisa. Até 29/12/2026 só havia o total de cada tela ("antes").
create or replace function public.admin_journey(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  today date := public.today_br();
  exact_from date := date '2026-12-30';
  first_day date := greatest(today - greatest(1, least(coalesce(p_days, 7), 365)) + 1, (select min(day) from public.step_counts));
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object(
    'since', first_day, 'exact_from', exact_from,
    'paths', coalesce((select jsonb_agg(jsonb_build_object('path', x.path, 'n', x.n)) from
      (select path, sum(n) n from public.journey_counts where day >= greatest(first_day, exact_from) group by path) x), '[]'::jsonb),
    'before', coalesce((select jsonb_object_agg(x.step, x.n) from
      (select step, sum(n) n from public.step_counts where day >= first_day and day < exact_from group by step) x), '{}'::jsonb),
    -- O que aconteceu depois do pedido vem dos pedidos de verdade, não das visitas.
    'requests', (select jsonb_build_object(
        'sent', count(*), 'priced', count(*) filter (where q.priced or q.chosen), 'chosen', count(*) filter (where q.chosen),
        'done', count(*) filter (where q.done), 'coming', count(*) filter (where q.coming),
        'open_unpriced', count(*) filter (where q.open and not q.priced), 'open_priced', count(*) filter (where q.open and q.priced))
      from (select r.status = 'aceito' as chosen, public.request_is_open(r) as open,
          exists (select 1 from public.bids b where b.request_id = r.id) as priced,
          exists (select 1 from public.jobs j where j.request_id = r.id and (j.status = 'paga' or j.client_report = 'feita')) as done,
          exists (select 1 from public.jobs j where j.request_id = r.id and j.status in ('esperando', 'confirmada') and j.client_report is null and j.date >= today) as coming
        from public.booking_requests r
        where (r.created_at at time zone 'America/Sao_Paulo')::date >= first_day and coalesce(r.source, '') <> 'teste' and r.business_id is null and r.plan_id is null
          and not exists (select 1 from public.express_searches e where e.request_id = r.id)) q),
    'express_jobs', (select jsonb_build_object('closed', count(*),
        'done', count(*) filter (where exists (select 1 from public.jobs j where j.request_id = e.request_id and (j.status = 'paga' or j.client_report = 'feita'))),
        'coming', count(*) filter (where exists (select 1 from public.jobs j where j.request_id = e.request_id and j.status in ('esperando', 'confirmada') and j.client_report is null and j.date >= today)))
      from public.express_searches e where e.request_id is not null and (e.created_at at time zone 'America/Sao_Paulo')::date >= first_day),
    'express', jsonb_build_object(
      'on', public.setting_int('express', 0) = 1,
      'searches', (select count(*) from public.express_searches where (created_at at time zone 'America/Sao_Paulo')::date >= first_day),
      'accepted', (select count(distinct o.search_id) from public.express_offers o join public.express_searches e on e.id = o.search_id
                   where o.status <> 'recusada' and (e.created_at at time zone 'America/Sao_Paulo')::date >= first_day),
      'closed', (select count(*) from public.express_searches where request_id is not null and (created_at at time zone 'America/Sao_Paulo')::date >= first_day),
      'home', (select coalesce(sum(n), 0) from public.step_counts where step = 'inicial' and day >= greatest(first_day, date '2026-12-29')),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'opened', d.opened, 'called', d.called) order by d.day) from
        (select g::date as day, coalesce((select n from public.step_counts where day = g::date and step = 'express_abriu'), 0) as opened,
            coalesce((select n from public.step_counts where day = g::date and step = 'express_chamou'), 0) as called
         from generate_series(greatest(first_day, date '2026-12-29', today - 29), today, interval '1 day') g) d), '[]'::jsonb)));
end $$;
revoke all on function public.admin_journey(integer) from public, anon;
grant execute on function public.admin_journey(integer) to authenticated, service_role;

do $do$
declare steps text := pg_get_functiondef('public.count_step(text)'::regprocedure);
begin
  if position('area_diarista' in steps) = 0 then
    steps := replace(steps, '''express_abriu'',', '''pagina'', ''area_diarista'', ''area_empresa'', ''area_conta'', ''express_abriu'',');
    if position('area_diarista' in steps) = 0 then raise exception 'count_step mudou: confira a migração'; end if;
    execute steps;
  end if;
end $do$;
