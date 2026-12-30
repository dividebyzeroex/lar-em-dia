-- Ao vivo: os gestos dentro de cada tela (toques, rolagem, campos, erros, sair e voltar).
-- Só códigos desta lista entram; nenhum texto escrito ou escolhido pela pessoa chega aqui. Apagados junto com a visita, em 7 dias.
alter table public.visits add column if not exists gestures integer not null default 0;

create or replace function public.gesture_ok(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p in ('m:vazio', 'm:filtro', 'm:rolou', 'm:rolou_meio', 'm:rolou_fim', 'm:saiu_aba', 'm:voltou_aba', 'm:erro_aviso')
    or (split_part(p, '_', 1) in ('m:foco', 'm:metade', 'm:branco', 'm:erro', 'campo')
      and substr(p, strpos(p, '_') + 1) in ('nome', 'whatsapp', 'email', 'endereco', 'cep', 'bairro', 'cidade', 'numero', 'complemento', 'recado', 'outro'))
    or (p like 'm:bt\_%' and substr(p, 6) in ('quartos', 'banheiros', 'ver_perfil', 'corrigiu_email', 'pedir_todas', 'pedir_para', 'pedir_precos', 'chamar', 'fechar_com', 'pagar_pix', 'pagar_cartao', 'avisar', 'esperar', 'pedido_normal', 'escolher_dia', 'confirmar_dia', 'ir_express', 'comparar', 'mudar', 'cancelar', 'voltar', 'dia_hoje', 'dia_amanha', 'dia_outro', 'horario', 'menor_preco', 'ver_mais', 'sem_numero', 'entrar', 'sou_diarista', 'termos', 'logo', 'duvida', 'whatsapp', 'bairro_lista', 'tipo_faxina', 'resposta', 'servico', 'outro_link', 'outro_botao'))
$$;
revoke all on function public.gesture_ok(text) from public, anon, authenticated;

create or replace function public.track_micro(p_visit uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.visits;
  n integer;
begin
  if p_visit is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 40 then return; end if;
  if (select count(*) from public.visit_steps where at > now() - interval '1 minute') >= 900 then return; end if;
  -- Gesto não cria visita: ela nasce na primeira tela.
  select * into v from public.visits where id = p_visit for update;
  if not found or v.gestures >= 500 then return; end if;
  insert into public.visit_steps (visit_id, at, step)
  select p_visit,
    greatest(v.started_at, now() - make_interval(secs => case when jsonb_typeof(x -> 'ago') = 'number' then least(greatest((x ->> 'ago')::numeric, 0), 60000) / 1000.0 else 0 end::double precision)),
    x ->> 's'
  from jsonb_array_elements(p_items) with ordinality i(x, o)
  where jsonb_typeof(x) = 'object' and public.gesture_ok(x ->> 's') order by o;
  get diagnostics n = row_count;
  if n = 0 then return; end if;
  update public.visits set last_at = now(), gestures = gestures + n where id = p_visit;
  begin
    perform realtime.send('{"tipo":"gesto"}'::jsonb, 'visita', 'painel', true);
  exception when others then null;
  end;
end $$;
revoke all on function public.track_micro(uuid, jsonb) from public;
grant execute on function public.track_micro(uuid, jsonb) to anon, authenticated, service_role;

-- Duas telas novas da express (dia e fechamento) e o limite por minuto com espaço para os gestos.
create or replace function public.track_visit(p_visit uuid, p_step text, p_origin text, p_device text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.visits;
begin
  -- Só passos, origens e aparelhos conhecidos: ninguém grava texto livre aqui.
  if p_visit is null or p_step is null or p_step not in (
    'inicial', 'pagina', 'area_diarista', 'area_empresa', 'area_conta', 'pedido_aberto',
    'tipo', 'detalhes', 'quando', 'dados', 'enviado', 'livres_escolheu', 'livres_todas',
    'express_abriu', 'express_dia', 'express_contato', 'express_fechar', 'express_chamou', 'express_aceitou', 'express_ninguem', 'express_fechou',
    'pergunta_lugar', 'pergunta_casa', 'pergunta_estado', 'pergunta_azulejo', 'pergunta_produtos', 'pergunta_bichos',
    'pergunta_obra', 'pergunta_entulho', 'pergunta_roupa', 'pergunta_ferro', 'pergunta_vazio', 'pergunta_luz',
    'pergunta_pessoas', 'pergunta_refeicoes', 'pergunta_potes', 'pergunta_organizar', 'pergunta_tamanho',
    'pergunta_festa', 'pergunta_convidados', 'pergunta_mais',
    -- Quem ficou com a página aberta de antes ainda manda os campos por aqui.
    'campo_nome', 'campo_whatsapp', 'campo_email', 'campo_endereco', 'campo_cep'
  ) then return; end if;
  if p_origin is null or p_origin not in ('google', 'redes', 'whatsapp', 'muse', 'link', 'outro', 'direto') then return; end if;
  if p_device is null or p_device not in ('celular', 'computador') then return; end if;
  -- Freios contra abuso: por minuto, por dia e por visita.
  if (select count(*) from public.visit_steps where at > now() - interval '1 minute') >= 900 then return; end if;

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

-- A lista leva só as telas e os campos; os gestos vêm quando uma visita é aberta.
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
          'steps', (select jsonb_agg(jsonb_build_object('s', s.step, 'at', s.at) order by s.id) from visit_steps s where s.visit_id = x.id and s.step not like 'm:%')) order by x.last_at desc)
        from (select * from shown order by last_at desc limit 40) x), '[]'::jsonb)));
end $$;

create or replace function public.admin_visit(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (select jsonb_build_object('now', now(), 'last', v.last_at, 'contact', v.reached_contact, 'sent', v.sent,
      'steps', (select jsonb_agg(jsonb_build_object('s', s.step, 'at', s.at) order by s.id) from visit_steps s where s.visit_id = v.id))
    from visits v where v.id = p_id);
end $$;
revoke all on function public.admin_visit(uuid) from public, anon;
grant execute on function public.admin_visit(uuid) to authenticated, service_role;
