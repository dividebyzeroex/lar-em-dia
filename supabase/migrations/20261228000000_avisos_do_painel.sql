-- Painel no celular: a equipe recebe no aparelho o mesmo que já recebe por e-mail (admin_*).
-- Cada aparelho escolhe os assuntos. Ajuda na faxina e denúncia chegam sempre.

alter table public.push_subscriptions
  add column if not exists admin_id uuid references auth.users (id) on delete cascade,
  add column if not exists admin_topics text[] not null default '{clientes,pendencias,diaristas,parceiros,resumo}';
create index if not exists push_subscriptions_admin on public.push_subscriptions (admin_id) where admin_id is not null;

alter table public.push_outbox
  add column if not exists admin_id uuid references auth.users (id) on delete cascade,
  add column if not exists topic text;

-- Põe na fila, uma linha por administrador que ligou os avisos.
create or replace function public.admin_push(p_topic text, p_kind text, p_title text, p_body text, p_url text, p_tag text)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  insert into public.push_outbox (kind, admin_id, topic, title, body, url, tag)
  select p_kind, a.user_id, p_topic, left(p_title, 120), left(p_body, 240), p_url, p_tag
  from public.admins a
  where exists (select 1 from public.push_subscriptions s
                where s.admin_id = a.user_id and (p_topic = 'seguranca' or p_topic = any (s.admin_topics)));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.admin_push(text, text, text, text, text, text) from public, anon, authenticated;

-- "Moema, segunda, 28/12": só o que existir.
create or replace function public.admin_push_text(d jsonb) returns text
language plpgsql stable set search_path to 'public' as $$
declare c text := coalesce(nullif(public.first_name(d ->> 'cliente'), ''), 'a cliente'); p text := coalesce(nullif(public.first_name(d ->> 'diarista'), ''), 'a diarista');
begin
  return case d ->> 'tipo'
    when 'sem_resposta' then 'Nenhuma diarista respondeu para ' || c
    when 'sem_escolha' then c || ' ainda não escolheu a diarista'
    when 'sem_endereco' then 'Falta o endereço de ' || c
    when 'desistiu' then c || ' está sem diarista'
    when 'avisar_cliente' then 'Conte para ' || c || ' que a diarista não vai mais'
    when 'atrasada' then 'Ninguém marcou a chegada de ' || p || ' na casa de ' || c
    when 'sem_confirmacao' then 'Falta ' || p || ' confirmar a faxina de ' || c
    else 'Pendência de ' || c end;
end $$;
revoke all on function public.admin_push_text(jsonb) from public, anon, authenticated;

-- Todo e-mail para a equipe vira também aviso no celular. Sem telefone nem endereço: aparece na tela bloqueada.
create or replace function public.admin_push_on_email()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  d jsonb := new.data;
  client text := coalesce(nullif(public.first_name(d ->> 'cliente'), ''), 'a cliente');
  pro text := coalesce(nullif(public.first_name(d ->> 'diarista'), ''), 'Diarista');
  -- Conta criada pelo e-mail ainda não tem nome de verdade.
  person text := case when coalesce(d ->> 'nome', '') like '%@%' then '' else trim(coalesce(d ->> 'nome', '')) end;
  place text := coalesce(nullif(d ->> 'bairro', ''), d ->> 'cidade', '');
  topic text := 'pendencias';
  title text;
  body text := '';
  url text := '/admin#dia';
  n integer;
begin
  -- Estes dois já saem na hora por push_queue, com a chamada certa.
  if new.kind in ('admin_ajuda', 'admin_denuncia') then return null; end if;

  if new.kind in ('admin_novo_cliente', 'admin_novo_pedido') then
    topic := 'clientes';
    url := '/admin#operar';
    title := case when new.kind = 'admin_novo_cliente' then 'Cliente nova pediu faxina' else 'Novo pedido de faxina' end
      || case when client <> 'a cliente' then ': ' || client else '' end;
    n := coalesce((d ->> 'diaristas')::integer, 0);
    body := concat_ws(', ', nullif(place, ''), public.day_text((d ->> 'data')::date)) || '. '
      || case when (d ->> 'direto') = 'true' then 'Pedido direto para uma diarista.'
              when n = 0 then 'Nenhuma diarista atende: veja agora.'
              when n = 1 then '1 diarista pode atender.' else n || ' diaristas podem atender.' end;
  elsif new.kind = 'admin_nova_cliente' then
    topic := 'clientes';
    url := '/admin#pessoas/clientes';
    title := 'Nova cliente cadastrada';
    body := concat_ws(', ', nullif(person, ''), nullif(place, ''));
  elsif new.kind = 'admin_nova_diarista' then
    topic := 'diaristas';
    url := '/admin#pessoas/diaristas';
    title := 'Nova diarista cadastrada';
    body := concat_ws(', ', nullif(person, ''), nullif(place, ''));
  elsif new.kind = 'admin_precisa_voce' then
    n := jsonb_array_length(coalesce(d -> 'itens', '[]'::jsonb));
    title := case when n = 1 then 'Precisa de você' else n || ' pendências precisam de você' end;
    select string_agg(public.admin_push_text(x), '. ') into body from (select x from jsonb_array_elements(d -> 'itens') with ordinality v(x, o) order by o limit 3) s;
    if n > 3 then body := body || '. E mais ' || (n - 3); end if;
  elsif new.kind = 'admin_desistencia' then
    title := pro || case when (d ->> 'faltou') = 'true' then ' não chegou na casa de ' else ' desistiu da faxina de ' end || client;
    body := case when (d ->> 'reaberto') = 'true' then 'O pedido reabriu e outras diaristas estão sendo chamadas.' else 'Toque para resolver com ' || client || '.' end;
  elsif new.kind = 'admin_recado_ia' then
    title := case when (d ->> 'teste') = 'true' then '[Teste] ' else '' end || case when (d ->> 'urgente') = 'true' then 'Urgente no WhatsApp' else 'Recado do WhatsApp' end
      || case when person <> '' then ': ' || public.first_name(person) else '' end;
    -- O resumo pode trazer telefone ou endereço: só no painel.
    body := 'Toque para ler e responder.';
  elsif new.kind = 'admin_referencia' then
    url := '/admin#pessoas/referencias';
    title := 'Referência para conferir';
    body := 'De ' || pro || '. Só aparece no perfil depois que você publicar.';
  elsif new.kind in ('admin_taxa_erro', 'admin_garantia_erro') then
    url := case when new.kind = 'admin_taxa_erro' then '/admin#crescer/empresas' else '/admin#pessoas/diaristas' end;
    title := 'Uma devolução não passou';
    body := 'O sistema tenta de novo. Toque para ver.';
  elsif new.kind in ('admin_novo_parceiro', 'admin_nova_empresa', 'admin_empresa_pagou') then
    topic := 'parceiros';
    url := case when new.kind = 'admin_novo_parceiro' then '/admin#crescer/parceiros' else '/admin#crescer/empresas' end;
    title := case new.kind when 'admin_novo_parceiro' then 'Empresa parceira para aprovar' when 'admin_nova_empresa' then 'Empresa nova cadastrada' else 'Uma empresa assinou' end;
    body := coalesce(d ->> 'empresa', '');
  elsif new.kind = 'admin_resumo' then
    topic := 'resumo';
    n := jsonb_array_length(coalesce(d -> 'itens', '[]'::jsonb));
    title := 'Bom dia! ' || case when n = 0 then 'Nada depende de você agora' when n = 1 then '1 coisa precisa de você' else n || ' coisas precisam de você' end;
    n := (select count(*) from jsonb_array_elements(coalesce(d -> 'faxinas', '[]'::jsonb)) x where x ->> 'data' = d ->> 'data');
    body := case when n = 0 then 'Nenhuma faxina hoje' when n = 1 then '1 faxina hoje' else n || ' faxinas hoje' end
      || '. Ontem: ' || coalesce(d #>> '{ontem,pedidos}', '0') || ' pedidos e ' || coalesce(d #>> '{ontem,diaristas}', '0') || ' diaristas novas.';
  else
    title := 'Novidade no Lustrei';
    body := 'Toque para abrir o painel.';
  end if;

  if public.admin_push(topic, new.kind, title, coalesce(nullif(body, ''), 'Toque para ver.'), url, new.kind || ':' || new.ref) > 0 then perform public.push_kick(); end if;
  return null;
exception when others then
  -- O aviso nunca pode atrapalhar o pedido, o cadastro ou o e-mail.
  raise warning 'admin_push_on_email %: %', new.kind, sqlerrm;
  return null;
end $$;
revoke all on function public.admin_push_on_email() from public, anon, authenticated;
drop trigger if exists email_outbox_admin_push on public.email_outbox;
create trigger email_outbox_admin_push after insert on public.email_outbox
  for each row when (new.kind like 'admin\_%') execute function public.admin_push_on_email();

-- Diarista pediu o selo: hoje só aparece no painel, sem e-mail.
create or replace function public.admin_push_on_identity()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.requested_at is null or (tg_op = 'UPDATE' and new.requested_at is not distinct from old.requested_at) then return null; end if;
  if public.admin_push('pendencias', 'selo', 'Selo de identidade para conferir',
       coalesce(nullif((select public.first_name(p.name) from public.profiles p where p.id = new.owner), ''), 'Uma diarista') || ' pediu o selo.',
       '/admin#pessoas/identidade', 'selo-' || new.owner) > 0 then perform public.push_kick(); end if;
  return null;
exception when others then
  raise warning 'admin_push_on_identity: %', sqlerrm;
  return null;
end $$;
revoke all on function public.admin_push_on_identity() from public, anon, authenticated;
drop trigger if exists identity_checks_admin_push on public.identity_checks;
create trigger identity_checks_admin_push after insert or update of requested_at on public.identity_checks
  for each row execute function public.admin_push_on_identity();

-- Ajuda e denúncia: vão para os aparelhos do painel. Sem nenhum ligado, continuam indo para a conta de diarista, como antes.
create or replace function public.push_queue(p_kind text, p_profile uuid, p_request uuid, p_title text, p_body text, p_url text, p_tag text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_profile is not null and p_url like '/admin%' and exists (select 1 from public.push_subscriptions s where s.admin_id = p_profile) then
    insert into public.push_outbox (kind, admin_id, topic, title, body, url, tag) values (p_kind, p_profile, 'seguranca', p_title, p_body, p_url, p_tag);
    return;
  end if;
  if p_profile is not null then
    if not exists (select 1 from public.push_subscriptions s where s.profile_id = p_profile) then return; end if;
  elsif not exists (select 1 from public.push_watch w where w.request_id = p_request) then return; end if;
  insert into public.push_outbox (kind, profile_id, request_id, title, body, url, tag)
  values (p_kind, p_profile, p_request, p_title, p_body, p_url, p_tag);
end $$;

-- Número no ícone do app: o mesmo de "Meu dia" no menu.
create or replace function public.admin_badge() returns integer
language sql stable security definer set search_path to 'public' as $$
  select (select count(*) from public.ops_items() i join public.booking_requests r on r.id = i.request_id)::integer
       + (select count(*) from public.team_alerts where done_at is null)::integer;
$$;
revoke all on function public.admin_badge() from public, anon, authenticated;
grant execute on function public.admin_badge() to service_role;
