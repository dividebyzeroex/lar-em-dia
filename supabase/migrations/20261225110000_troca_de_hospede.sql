-- Troca de hóspede: limpeza entre um hóspede e outro, com hora limite, lista pronta e aviso "Imóvel pronto".

insert into public.service_types (id, name, description, hours, min_price, icon, sort, active) values
  ('troca-hospede', 'Troca de hóspede', 'Limpa o imóvel e troca a roupa de cama e as toalhas entre um hóspede e outro.', 4, 120, 'key', 10, true)
on conflict (id) do nothing;

-- Quando a diarista avisou que o imóvel está pronto.
alter table public.job_home add column if not exists ready_at timestamptz;

create or replace function public.pro_does(p public.profiles, p_service text) returns boolean
language sql stable set search_path to 'public' as $$
  select exists (
    select 1 from jsonb_array_elements(p.services) s
    where s ->> 'id' = p_service and coalesce((s ->> 'enabled')::boolean, true)
  ) or (
    -- Quem ainda não escolheu se faz troca de hóspede recebe, se já faz faxina rápida ou padrão. Desligou em Serviços, para.
    p_service = 'troca-hospede'
    and not exists (select 1 from jsonb_array_elements(p.services) s where s ->> 'id' = 'troca-hospede')
    and exists (select 1 from jsonb_array_elements(p.services) s where s ->> 'id' in ('rapida', 'padrao') and coalesce((s ->> 'enabled')::boolean, true))
  );
$$;

CREATE OR REPLACE FUNCTION public.check_new_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.valid_mobile(new.phone) then
    raise exception 'telefone_invalido';
  end if;
  if exists (select 1 from public.blocked_phones b where b.phone_key = public.phone_key_of(new.phone)) then
    raise exception 'telefone_bloqueado';
  end if;
  if new.service_id is not null and exists (select 1 from public.service_types t where t.id = new.service_id and not t.active) then
    raise exception 'servico_indisponivel';
  end if;
  -- Troca de hóspede precisa do imóvel cadastrado e da hora limite: só pela área de empresas (ou data de um plano dela).
  if new.service_id = 'troca-hospede' and new.plan_id is null and coalesce(current_setting('lustrei.negocio', true), '') <> '1' then
    raise exception 'troca_so_empresa';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.replace_today(p_request uuid, p_team boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  j public.jobs;
  v_start text;
  hours integer;
begin
  select * into r from public.booking_requests where id = p_request for update;
  if r.status = 'aberto' and r.same_day and public.request_is_open(r) then return r.start_time; end if;
  select * into j from public.jobs where request_id = r.id for update;
  if r.id is null or r.status <> 'aceito' or j.id is null then raise exception 'pedido_fechado'; end if;
  if j.arrived_at is not null then raise exception 'ja_chegou'; end if;
  v_start := public.replace_today_at(r, j, p_team);
  if v_start is null then
    if public.same_day_start(j.start_time) is null then raise exception 'tarde_para_hoje'; end if;
    raise exception 'espere_um_pouco';
  end if;
  if j.status <> 'falta' then
    perform public.enqueue_email('admin_desistencia', j.id || ':hoje', public.admin_inbox(),
      (public.email_job_data(j.id) - 'token') || jsonb_build_object('faltou', true, 'reaberto', true, 'avisada', true));
  end if;
  perform public.mark_no_show(j.id);
  hours := greatest(1, split_part(j.end_time, ':', 1)::int - split_part(j.start_time, ':', 1)::int);
  -- Troca de hóspede: a hora de entrar do próximo hóspede não muda.
  perform public.reopen_request(r.id, j.date, v_start, case when r.service_id = 'troca-hospede' and j.end_time::time >= v_start::time + interval '1 hour' then j.end_time else
    lpad(least(split_part(v_start, ':', 1)::int + hours, 23)::text, 2, '0') || ':' || split_part(v_start, ':', 2) end, j.owner);
  perform public.automation_first('cliente_avisada', r.id || ':' || extract(epoch from now())::bigint);
  perform public.push_kick();
  return v_start;
end $function$;

CREATE OR REPLACE FUNCTION public.email_request_data(p_request uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'request_id', r.id, 'token', r.client_token,
    'cliente', trim(r.name), 'cliente_primeiro', public.first_name(r.name),
    'servico', coalesce(t.name, r.service, 'Faxina'),
    'data', r.date, 'hora', r.start_time, 'fim', r.end_time,
    'bairro', coalesce(r.neighborhood, ''), 'cidade', coalesce(r.city, ''),
    'direto', r.direct_to is not null, 'whatsapp', coalesce(r.phone, ''),
    'empresa', r.business_id is not null, 'troca', coalesce(r.service_id = 'troca-hospede', false),
    'lugar', coalesce((select l.name from public.business_places l where l.id = r.place_id), ''))
  from public.booking_requests r
  left join public.service_types t on t.id = r.service_id
  where r.id = p_request;
$function$;

-- A assinatura mudou (hora limite e lista). Quem está com o site antigo aberto continua pedindo: os campos novos são opcionais.
drop function if exists public.business_request(uuid, date, text, text, text, integer);
CREATE OR REPLACE FUNCTION public.business_request(p_place uuid, p_date date, p_start text, p_service text, p_notes text, p_fee integer, p_end text default null, p_items jsonb default null)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b public.business_accounts;
  l public.business_places;
  v jsonb;
  fee integer;
  rooms integer;
  halls integer;
  turn boolean := p_service = 'troca-hospede';
begin
  select * into b from public.business_accounts where id = auth.uid() for update;
  if not found then raise exception 'sem_empresa'; end if;
  if b.blocked_at is not null then raise exception 'empresa_bloqueada'; end if;
  select * into l from public.business_places where id = p_place and business_id = b.id and removed_at is null;
  if not found then raise exception 'local_nao_encontrado'; end if;
  -- Troca de hóspede: a hora do fim é o limite para o imóvel ficar pronto.
  if turn and (coalesce(p_end, '') !~ '^([01][0-9]|2[0-2]):(00|30)$' or coalesce(p_start, '') !~ '^[0-2][0-9]:[0-5][0-9]$' or p_end::time < p_start::time + interval '2 hours') then
    raise exception 'hora_pronto';
  end if;
  fee := case when public.business_free_used(b.id, true) < public.setting_int('biz_gratis', 1) then 0 else public.business_rate(b) end;
  if fee > 0 and p_fee is distinct from fee then raise exception 'taxa_mudou'; end if;
  halls := coalesce((l.details ->> 'bedrooms')::int, 0) + coalesce((l.details ->> 'living_rooms')::int, 0);
  rooms := greatest(1, halls + coalesce((l.details ->> 'bathrooms')::int, 1));
  perform set_config('lustrei.negocio', '1', true);
  v := public.create_open_request(b.contact_name, b.phone, 'São Paulo', l.neighborhood, l.address, p_date, p_start, p_service,
    case when halls <= 2 then 'Pequena' when halls <= 4 then 'Média' else 'Grande' end, rooms, 'Só uma vez',
    left('Local: ' || case b.kind when 'temporada' then 'imóvel de temporada' when 'imobiliaria' then 'imóvel de imobiliária' else 'escritório, consultório ou loja' end
      || case when l.notes <> '' then E'\nSobre o local: ' || regexp_replace(l.notes, '\s+', ' ', 'g') else '' end
      || case when trim(coalesce(p_notes, '')) <> '' then E'\nRecado: ' || regexp_replace(trim(p_notes), '\s+', ' ', 'g') else '' end, 500),
    l.details);
  perform set_config('lustrei.negocio', '', true);
  update public.booking_requests set business_id = b.id, place_id = l.id, client_user = b.id, home_id = l.home_id,
    end_time = case when turn then p_end else end_time end where id = (v ->> 'id')::uuid;
  -- Imóvel ainda sem lista de tarefas: começa com a lista pronta. Quem já escreveu a sua fica com a sua.
  if turn and p_items is not null then
    update public.homes set items = public.clean_home_items(p_items), photos_ok = true, updated_at = now()
    where id = l.home_id and jsonb_array_length(items) = 0;
  end if;
  if fee > 0 then insert into public.request_fees (request_id, kind, amount) values ((v ->> 'id')::uuid, case when b.kind = 'imobiliaria' then 'imobiliaria' else 'empresa' end, fee); end if;
  return v;
end $function$;
revoke all on function public.business_request(uuid, date, text, text, text, integer, text, jsonb) from public, anon;
grant execute on function public.business_request(uuid, date, text, text, text, integer, text, jsonb) to authenticated;

/* Marca o imóvel como pronto e avisa quem pediu, uma vez só. */
create or replace function public.turn_ready(p_job uuid) returns timestamptz
language plpgsql security definer set search_path to 'public' as $$
declare
  j public.jobs;
  w public.job_home;
  d jsonb;
begin
  select * into j from public.jobs where id = p_job;
  insert into public.job_home (job_id, items)
    select j.id, coalesce(h.items, '[]'::jsonb) from public.booking_requests r left join public.homes h on h.id = r.home_id where r.id = j.request_id
  on conflict (job_id) do nothing;
  select * into w from public.job_home where job_id = j.id for update;
  if w.ready_at is not null then return w.ready_at; end if;
  update public.job_home set ready_at = now(), updated_at = now() where job_id = j.id returning * into w;
  d := public.email_job_data(j.id);
  perform public.enqueue_email('imovel_pronto', j.id::text, public.request_client_email(j.request_id), d || jsonb_build_object(
    'pronto', to_char(w.ready_at at time zone 'America/Sao_Paulo', 'HH24:MI'), 'recado', w.note,
    'faltam', greatest(0, jsonb_array_length(w.items) - jsonb_array_length(w.done))));
  perform public.push_queue('combinado', null, j.request_id, 'Imóvel pronto' || case when d ->> 'lugar' <> '' then ': ' || (d ->> 'lugar') else '' end,
    coalesce(nullif(d ->> 'diarista_primeiro', ''), 'A diarista') || ' terminou às ' || to_char(w.ready_at at time zone 'America/Sao_Paulo', 'HH24:MI') || '. Toque para ver a lista.',
    '/pedido/' || j.request_id, 'pronto-' || j.id);
  perform public.push_kick();
  return w.ready_at;
end $$;
revoke all on function public.turn_ready(uuid) from public, anon, authenticated;

/* Botão "Imóvel pronto" da diarista. */
create or replace function public.home_ready(p_job uuid) returns timestamptz
language plpgsql security definer set search_path to 'public' as $$
declare j public.jobs;
begin
  select * into j from public.jobs where id = p_job and owner = auth.uid() and request_id is not null and status in ('esperando', 'confirmada', 'paga');
  if not found or not exists (select 1 from public.booking_requests r where r.id = j.request_id and r.service_id = 'troca-hospede') then raise exception 'nao_encontrado'; end if;
  if j.date not between public.today_br() - 1 and public.today_br() then raise exception 'faxina_fechada'; end if;
  return public.turn_ready(j.id);
end $$;
revoke all on function public.home_ready(uuid) from public, anon;
grant execute on function public.home_ready(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.home_client(p_id uuid, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  h public.homes;
  j public.jobs;
  w public.job_home;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into h from public.homes where id = r.home_id;
  select * into j from public.jobs where request_id = r.id;
  select * into w from public.job_home where job_id = j.id;
  return jsonb_build_object('items', coalesce(h.items, '[]'::jsonb), 'care', coalesce(h.care, '[]'::jsonb), 'access', coalesce(h.access, ''), 'photos_ok', coalesce(h.photos_ok, false),
    'saved', h.id is not null, 'turn', r.service_id = 'troca-hospede', 'ready_at', w.ready_at,
    'day_items', w.items, 'done', coalesce(w.done, '[]'::jsonb), 'note', coalesce(w.note, ''),
    'photos', (select count(*) from public.job_photos x where x.job_id = j.id));
end $function$;

CREATE OR REPLACE FUNCTION public.home_pro(p_job uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  j public.jobs;
  h public.homes;
  w public.job_home;
  turn boolean;
begin
  select * into j from public.jobs where id = p_job and owner = auth.uid() and request_id is not null and status in ('esperando', 'confirmada', 'paga');
  if not found then return null; end if;
  select x.* into h from public.homes x join public.booking_requests r on r.home_id = x.id where r.id = j.request_id;
  select * into w from public.job_home where job_id = j.id;
  turn := coalesce((select r.service_id = 'troca-hospede' from public.booking_requests r where r.id = j.request_id), false);
  if h.id is null and w.job_id is null and not turn then return null; end if;
  return jsonb_build_object('items', coalesce(w.items, h.items, '[]'::jsonb), 'care', coalesce(h.care, '[]'::jsonb),
    'access', case when j.status <> 'paga' and j.date between public.today_br() and public.today_br() + 1 then coalesce(h.access, '') else '' end,
    'access_later', coalesce(h.access, '') <> '' and j.date > public.today_br() + 1,
    'photos_ok', coalesce(h.photos_ok, false), 'done', coalesce(w.done, '[]'::jsonb), 'note', coalesce(w.note, ''),
    'photos', (select count(*) from public.job_photos x where x.job_id = j.id),
    'turn', turn, 'ready_at', w.ready_at,
    'can_mark', j.date between public.today_br() - 1 and public.today_br());
end $function$;

CREATE OR REPLACE FUNCTION public.home_mark(p_job uuid, p_done jsonb, p_note text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  j public.jobs;
  v_items jsonb;
  v_done jsonb;
begin
  select * into j from public.jobs where id = p_job and owner = auth.uid() and request_id is not null and status in ('esperando', 'confirmada', 'paga');
  if not found then raise exception 'nao_encontrado'; end if;
  if j.date not between public.today_br() - 1 and public.today_br() then raise exception 'faxina_fechada'; end if;
  -- A lista do dia fica como estava quando ela começou.
  insert into public.job_home (job_id, items)
    select j.id, h.items from public.booking_requests r join public.homes h on h.id = r.home_id where r.id = j.request_id
  on conflict (job_id) do nothing;
  select items into v_items from public.job_home where job_id = j.id for update;
  if v_items is null then raise exception 'nao_encontrado'; end if;
  select coalesce(jsonb_agg(i ->> 'id'), '[]'::jsonb) into v_done from jsonb_array_elements(v_items) i
    where jsonb_typeof(p_done) = 'array' and p_done ? (i ->> 'id');
  update public.job_home set done = v_done, note = left(trim(coalesce(p_note, '')), 300), updated_at = now() where job_id = j.id;
  if jsonb_array_length(v_done) = jsonb_array_length(v_items) and jsonb_array_length(v_items) > 0
    and exists (select 1 from public.booking_requests r where r.id = j.request_id and r.service_id = 'troca-hospede') then
    perform public.turn_ready(j.id);
  elsif jsonb_array_length(v_done) = jsonb_array_length(v_items) and jsonb_array_length(v_items) > 0 and public.automation_first('combinado_pronto', j.id::text) then
    perform public.push_queue('combinado', null, j.request_id, 'Tudo do combinado ficou pronto', 'Toque para ver o que foi feito em cada cômodo.', '/pedido/' || j.request_id, 'pronto-' || j.id);
    perform public.push_kick();
  end if;
  return true;
end $function$;
