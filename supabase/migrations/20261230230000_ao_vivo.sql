-- Ao vivo: os passos de cada visita, sem dizer quem é a pessoa. O número da visita nasce no navegador e some ao fechar a aba.
-- Nunca entra o que ela escreveu, só que o campo foi preenchido. Apagado depois de 7 dias (os totais por dia continuam).
create table if not exists public.visits (
  id uuid primary key,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  origin text not null,
  device text not null,
  last_step text not null default '',
  steps integer not null default 0,
  reached_contact boolean not null default false,
  sent boolean not null default false,
  alerted_at timestamptz
);
create index if not exists visits_last on public.visits (last_at);
create index if not exists visits_started on public.visits (started_at);
create table if not exists public.visit_steps (
  id bigint generated always as identity primary key,
  visit_id uuid not null references public.visits (id) on delete cascade,
  at timestamptz not null default now(),
  step text not null
);
create index if not exists visit_steps_visit on public.visit_steps (visit_id, id);
create index if not exists visit_steps_at on public.visit_steps (at);
alter table public.visits enable row level security;
alter table public.visit_steps enable row level security;
revoke all on public.visits, public.visit_steps from public, anon, authenticated;

create or replace function public.track_visit(p_visit uuid, p_step text, p_origin text, p_device text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.visits;
begin
  -- Só passos, origens e aparelhos conhecidos: ninguém grava texto livre aqui.
  if p_visit is null or p_step is null or p_step not in (
    'inicial', 'pagina', 'area_diarista', 'area_empresa', 'area_conta', 'pedido_aberto',
    'tipo', 'detalhes', 'quando', 'dados', 'enviado', 'livres_escolheu', 'livres_todas',
    'express_abriu', 'express_contato', 'express_chamou', 'express_aceitou', 'express_ninguem', 'express_fechou',
    'pergunta_lugar', 'pergunta_casa', 'pergunta_estado', 'pergunta_azulejo', 'pergunta_produtos', 'pergunta_bichos',
    'pergunta_obra', 'pergunta_entulho', 'pergunta_roupa', 'pergunta_ferro', 'pergunta_vazio', 'pergunta_luz',
    'pergunta_pessoas', 'pergunta_refeicoes', 'pergunta_potes', 'pergunta_organizar', 'pergunta_tamanho',
    'pergunta_festa', 'pergunta_convidados', 'pergunta_mais',
    'campo_nome', 'campo_whatsapp', 'campo_email', 'campo_endereco', 'campo_cep'
  ) then return; end if;
  if p_origin is null or p_origin not in ('google', 'redes', 'whatsapp', 'muse', 'link', 'outro', 'direto') then return; end if;
  if p_device is null or p_device not in ('celular', 'computador') then return; end if;
  -- Freios contra abuso: por minuto, por dia e por visita.
  if (select count(*) from public.visit_steps where at > now() - interval '1 minute') >= 300 then return; end if;

  select * into v from public.visits where id = p_visit for update;
  if not found then
    if (select count(*) from public.visits where started_at > now() - interval '24 hours') >= 3000 then return; end if;
    insert into public.visits (id, origin, device) values (p_visit, p_origin, p_device) on conflict (id) do nothing;
    select * into v from public.visits where id = p_visit for update;
  end if;
  if v.steps >= 150 or v.last_step = p_step then return; end if;
  insert into public.visit_steps (visit_id, step) values (p_visit, p_step);
  update public.visits set last_at = now(), last_step = p_step, steps = steps + 1,
    reached_contact = reached_contact or p_step = 'dados', sent = sent or p_step = 'enviado' where id = p_visit;
  -- O sinal não leva dado nenhum; o painel busca pela função de administrador.
  begin
    perform realtime.send('{"tipo":"visita"}'::jsonb, 'visita', 'painel', true);
  exception when others then null;
  end;
end $$;
revoke all on function public.track_visit(uuid, text, text, text) from public;
grant execute on function public.track_visit(uuid, text, text, text) to anon, authenticated, service_role;

-- As visitas do dia para o painel. p_all = false esconde quem só abriu a área das diaristas ou o login.
create or replace function public.admin_visits(p_all boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare day_start timestamptz := public.today_br()::timestamp at time zone 'America/Sao_Paulo';
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (
    with today as (
      select v.*, row_number() over (order by v.started_at, v.id) as n,
        exists (select 1 from visit_steps s where s.visit_id = v.id and s.step not in ('area_diarista', 'area_conta')) as client
      from visits v where v.started_at >= day_start
    ), shown as (select * from today where p_all or client)
    select jsonb_build_object(
      'now', now(),
      'total', (select count(*) from shown),
      'online', (select count(*) from shown where last_at > now() - interval '2 minutes'),
      'contact', (select count(*) from shown where reached_contact),
      'sent', (select count(*) from shown where sent),
      'visits', coalesce((select jsonb_agg(jsonb_build_object(
          'id', x.id, 'n', x.n, 'started', x.started_at, 'last', x.last_at, 'origin', x.origin, 'device', x.device,
          'contact', x.reached_contact, 'sent', x.sent,
          'steps', (select jsonb_agg(jsonb_build_object('s', s.step, 'at', s.at) order by s.id) from visit_steps s where s.visit_id = x.id)) order by x.last_at desc)
        from (select * from shown order by last_at desc limit 40) x), '[]'::jsonb)));
end $$;
revoke all on function public.admin_visits(boolean) from public, anon;
grant execute on function public.admin_visits(boolean) to authenticated, service_role;

-- Dois avisos novos no celular, cada um com o seu liga e desliga. Quem já recebe avisos começa com os dois ligados.
alter table public.push_subscriptions alter column admin_topics set default '{clientes,pendencias,diaristas,parceiros,resumo,visita_parada,express_sozinha}';
update public.push_subscriptions set admin_topics = admin_topics || '{visita_parada,express_sozinha}'::text[]
where admin_id is not null and not admin_topics && '{visita_parada,express_sozinha}'::text[];
alter table public.express_searches add column if not exists team_alerted_at timestamptz;

create or replace function public.visit_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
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
    where e.status = 'buscando' and e.expires_at > p_now and e.team_alerted_at is null
      and e.created_at <= p_now - case when e.date = loc::date then interval '10 minutes' else interval '2 hours' end
      and not exists (select 1 from express_offers o where o.search_id = e.id and o.status <> 'recusada') returning e.*
  loop
    sent := sent + public.admin_push('express_sozinha', 'admin_express_sozinha', 'Express sem resposta em ' || s.neighborhood,
      cardinality(s.called) || case when cardinality(s.called) = 1 then ' diarista chamada' else ' diaristas chamadas' end || ' e nenhuma aceitou. Toque para falar com a cliente.',
      '/admin#operar/express', 'express-sozinha-' || s.id);
  end loop;

  if sent > 0 then perform public.push_kick(); end if;
  return sent;
end $$;
revoke all on function public.visit_tick(timestamptz) from public, anon, authenticated;
select cron.schedule('lustrei-ao-vivo', '* * * * *', 'select public.visit_tick()');
