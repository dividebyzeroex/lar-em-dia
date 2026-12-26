-- Sem taxa para hoje ou amanhã, e "O Lustrei escolhe por mim": a cliente diz até quanto paga
-- e o sistema escolhe entre as diaristas que cabem no valor. Ela tem um tempo para trocar.

update public.request_fees set status = 'dispensada' where status = 'pendente' and kind = 'urgente';
update public.app_settings set value = 0, updated_at = now() where key = 'fee_urgente';

-- Fica fora de booking_requests: a diarista não pode saber até quanto a cliente paga.
create table public.request_auto (
  request_id uuid primary key references public.booking_requests(id) on delete cascade,
  max_price numeric(10,2) not null,
  state text not null default 'ligado' check (state in ('ligado', 'escolhida', 'sem_valor', 'desligado', 'feito')),
  bid_id uuid references public.bids(id) on delete set null,
  price numeric(10,2),
  picked_at timestamptz,
  confirm_at timestamptz,
  changes integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index request_auto_live on public.request_auto (state) where state in ('ligado', 'escolhida', 'sem_valor');
create index request_auto_bid on public.request_auto (bid_id);
alter table public.request_auto enable row level security;
revoke all on public.request_auto from public, anon, authenticated;
grant select, insert, update, delete on public.request_auto to service_role;

/** O sistema está cuidando da escolha? Enquanto sim, ninguém pede para a cliente escolher. */
create function public.auto_on(p_request uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.request_auto a where a.request_id = p_request and a.state in ('ligado', 'escolhida'));
$$;

create function public.auto_check(p_service text, p_address text, p_max numeric) returns void
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if p_max is null or p_max > 5000 or p_max < (select t.min_price from public.service_types t where t.id = p_service) then raise exception 'valor_invalido'; end if;
  if not public.address_ok(p_address) then raise exception 'endereco_incompleto'; end if;
end $$;

/** Preços que ainda valem, com as mesmas regras de accept_bid, na ordem da escolha automática. */
create function public.auto_bids(r public.booking_requests)
returns table (bid_id uuid, price numeric, place bigint)
language sql stable security definer set search_path to 'public' as $$
  select b.id, b.price, row_number() over (order by
    -- Nota: quem tem poucas avaliações fica perto de 4,5, que é também a de quem ainda não tem nenhuma.
    round((coalesce(v.total, 0) + 4.5 * 3) / (coalesce(v.n, 0) + 3), 1) desc,
    case when w.n >= 10 then 2 when w.n >= 3 then 1 else 0 end desc,
    b.price, b.created_at)
  from public.bids b
  join public.profiles p on p.id = b.owner
  cross join lateral (select sum(x.rating)::numeric as total, count(*) as n from public.reviews x where x.owner = p.id) v
  cross join lateral (select count(*) as n from public.jobs j where j.owner = p.id and j.status = 'paga') w
  where b.request_id = r.id and b.status = 'ativo' and public.plan_active(p)
    and (public.pro_free_on(p, r.date) or public.invited_bid_stands(b, r.date))
    and public.client_week_count(p.id, r.phone, null, r.date, null) < public.max_per_client_week();
$$;

/** Quando o sistema escolhe: 1 hora depois do primeiro preço (hoje e amanhã) ou 6 horas. Menos, se o dia está perto. */
create function public.auto_pick_at(r public.booking_requests) returns timestamptz
language sql stable security definer set search_path to 'public' as $$
  select f.at + greatest(interval '5 minutes', least(
    case when r.date <= public.today_br() + 1 then interval '1 hour' else interval '6 hours' end,
    (public.request_last_call(r) - f.at) / 4))
  from (select greatest(min(b.created_at), r.direct_opened_at) as at from public.bids b where b.request_id = r.id and b.status = 'ativo') f
  where f.at is not null;
$$;

/** Um passo da escolha automática de um pedido. */
create function public.auto_step(p_request uuid, p_now timestamptz, p_here boolean) returns text
language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
  a public.request_auto;
  t time := (p_now at time zone 'America/Sao_Paulo')::time;
  last_call timestamptz;
  pick record;
  pro public.profiles;
  lowest numeric;
  again boolean := false;
  d jsonb;
begin
  select * into r from public.booking_requests where id = p_request for update;
  select * into a from public.request_auto where request_id = p_request for update;
  if r.id is null or a.request_id is null or a.state not in ('ligado', 'escolhida', 'sem_valor')
    or not public.request_is_open(r) or r.contact_state is not distinct from 'parado' then return 'nada'; end if;
  last_call := public.request_last_call(r);

  if a.state = 'escolhida' then
    -- A diarista saiu, subiu o preço ou não pode mais: escolhe outra.
    if not exists (select 1 from public.auto_bids(r) x where x.bid_id = a.bid_id and x.price <= a.price) then
      again := true;
    elsif a.confirm_at > p_now then
      return 'espera';
    else
      select p.* into pro from public.bids b join public.profiles p on p.id = b.owner where b.id = a.bid_id;
      begin
        perform public.accept_bid(r.id, r.client_token, a.bid_id);
        perform public.push_queue('escolhida', pro.id, r.id, 'Você foi escolhida!',
          'Faxina ' || public.day_text(r.date) || ' às ' || left(r.start_time, 5) || case when coalesce(r.neighborhood, '') <> '' then ', ' || r.neighborhood else '' end || '. Já está na sua agenda.',
          '/diarista', 'escolhida-' || r.id);
        perform public.push_queue('marcada', null, r.id, 'Faxina marcada com ' || public.first_name(pro.name),
          'Toque para ver o contato e combinar.', '/pedido/' || r.id, 'resposta-' || r.id);
        return 'feito';
      exception when others then
        raise warning '[escolha] % não fechou: %', r.id, sqlerrm;
        again := true;
      end;
    end if;
    update public.request_auto set state = 'ligado', bid_id = null, price = null, confirm_at = null, updated_at = now() where request_id = r.id;
  end if;

  -- O tempo de esperar mais preços vale só para a primeira escolha.
  if not again and a.state = 'ligado' and coalesce(public.auto_pick_at(r), 'infinity') > p_now then return 'espera'; end if;
  -- De noite só escolhe se a faxina está perto ou se a cliente está com a tela aberta.
  if not p_here and r.date > public.today_br() + 1 and t not between time '08:00' and time '20:30' then return 'noite'; end if;

  select x.* into pick from public.auto_bids(r) x where x.price <= a.max_price order by x.place limit 1;
  d := public.email_request_data(r.id) || jsonb_build_object('maximo', a.max_price);

  if pick.bid_id is null then
    select min(x.price) into lowest from public.auto_bids(r) x;
    if lowest is null then
      update public.request_auto set state = 'ligado', updated_at = now() where request_id = r.id and state <> 'ligado';
      return 'espera';
    end if;
    if a.state = 'sem_valor' then return 'sem_valor'; end if;
    update public.request_auto set state = 'sem_valor', bid_id = null, price = null, confirm_at = null, updated_at = now() where request_id = r.id;
    if public.automation_first('auto_sem_valor', public.request_round(r) || ':' || a.max_price) then
      -- Conta como o primeiro lembrete de escolher: o próximo vem só daqui a algumas horas.
      perform public.automation_first('escolha', r.id || ':' || coalesce(extract(epoch from r.direct_opened_at)::bigint, 0) || ':1');
      perform public.enqueue_email('auto_sem_valor', public.request_round(r) || ':' || a.max_price, public.request_client_email(r.id), d || jsonb_build_object('menor', lowest));
      perform public.push_queue('auto', null, r.id, 'Nenhum preço coube no seu valor',
        'O menor é R$ ' || replace(replace(lowest::numeric(10,2)::text, '.00', ''), '.', ',') || '. Toque para aumentar o valor ou escolher.', '/pedido/' || r.id, 'resposta-' || r.id);
    end if;
    return 'sem_valor';
  end if;

  update public.request_auto set state = 'escolhida', bid_id = pick.bid_id, price = pick.price, picked_at = p_now, updated_at = now(),
    confirm_at = greatest(p_now, least(p_now + greatest(interval '5 minutes', least(interval '1 hour', (last_call - p_now) / 4)), last_call - interval '5 minutes'))
  where request_id = r.id returning * into a;
  -- O pedido não pode fechar antes da hora de confirmar.
  update public.booking_requests set expires_at = greatest(expires_at, least(last_call, a.confirm_at + interval '10 minutes')) where id = r.id;
  select p.* into pro from public.bids b join public.profiles p on p.id = b.owner where b.id = a.bid_id;
  perform public.enqueue_email('auto_escolhida', r.id || ':' || extract(epoch from p_now)::bigint, public.request_client_email(r.id),
    d || jsonb_build_object('diarista', trim(pro.name), 'diarista_primeiro', public.first_name(pro.name), 'preco', a.price, 'ate', a.confirm_at, 'outra', again));
  perform public.push_queue('auto', null, r.id, 'Escolhemos ' || public.first_name(pro.name) || ' para a sua faxina',
    'R$ ' || replace(replace(a.price::text, '.00', ''), '.', ',') || '. Se quiser trocar, toque até as ' || to_char(a.confirm_at at time zone 'America/Sao_Paulo', 'HH24:MI') || '.', '/pedido/' || r.id, 'resposta-' || r.id);
  return 'escolhida';
end $$;

create function public.auto_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare
  x uuid;
  n integer := 0;
begin
  for x in
    select a.request_id from public.request_auto a join public.booking_requests r on r.id = a.request_id
    where a.state in ('ligado', 'escolhida', 'sem_valor') and r.status = 'aberto' and r.expires_at > now()
      and exists (select 1 from public.bids b where b.request_id = r.id)
    order by a.confirm_at nulls last
  loop
    begin
      if public.auto_step(x, p_now, false) in ('escolhida', 'sem_valor', 'feito') then n := n + 1; end if;
    exception when others then
      raise warning '[escolha] %: %', x, sqlerrm;
    end;
  end loop;
  if n > 0 then perform public.push_kick(); end if;
  return n;
end $$;

/** A cliente liga, muda o valor ou (sem valor) volta a escolher ela mesma. */
create function public.request_auto_set(p_id uuid, p_token uuid, p_max numeric) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare
  r public.booking_requests;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if not public.request_is_open(r) then raise exception 'pedido_fechado'; end if;
  if p_max is null then
    update public.request_auto set state = 'desligado', bid_id = null, price = null, confirm_at = null, updated_at = now() where request_id = r.id;
    return true;
  end if;
  if r.direct_to is not null or r.business_id is not null then raise exception 'automatico_indisponivel'; end if;
  perform public.auto_check(r.service_id, r.address, p_max);
  if (select a.changes from public.request_auto a where a.request_id = r.id) >= 15 then raise exception 'muitas_trocas'; end if;
  insert into public.request_auto as a (request_id, max_price) values (r.id, p_max)
  on conflict (request_id) do update set max_price = excluded.max_price, changes = a.changes + 1, updated_at = now(),
    -- Quem já foi escolhida e cabe no valor novo continua escolhida.
    state = case when a.state = 'escolhida' and a.price <= excluded.max_price then 'escolhida' else 'ligado' end,
    bid_id = case when a.state = 'escolhida' and a.price <= excluded.max_price then a.bid_id end,
    price = case when a.state = 'escolhida' and a.price <= excluded.max_price then a.price end,
    confirm_at = case when a.state = 'escolhida' and a.price <= excluded.max_price then a.confirm_at end;
  if public.auto_step(r.id, now(), true) in ('escolhida', 'sem_valor') then perform public.push_kick(); end if;
  return true;
end $$;

/** Pedido fechado ou cancelado: a escolha automática termina. Se ele reabrir, a cliente decide de novo. */
create function public.auto_close() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  update public.request_auto set state = 'feito', updated_at = now() where request_id = new.id and state <> 'desligado';
  return null;
end $$;
create trigger requests_auto_close after update of status on public.booking_requests
  for each row when (new.status <> 'aberto' and old.status = 'aberto') execute function public.auto_close();

revoke all on function public.auto_on(uuid), public.auto_check(text, text, numeric), public.auto_bids(public.booking_requests), public.auto_pick_at(public.booking_requests),
  public.auto_step(uuid, timestamptz, boolean), public.auto_tick(timestamptz), public.auto_close() from public, anon, authenticated;
revoke all on function public.request_auto_set(uuid, uuid, numeric) from public;
grant execute on function public.request_auto_set(uuid, uuid, numeric) to anon, authenticated, service_role;

-- ---------- Pedido novo: sem taxa, e a escolha automática já entra junto ----------

drop function public.create_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, integer);

CREATE OR REPLACE FUNCTION public.create_open_request(p_name text, p_phone text, p_city text, p_neighborhood text, p_address text, p_date date, p_start text, p_service text, p_size text, p_rooms integer, p_frequency text, p_notes text, p_details jsonb DEFAULT '{}'::jsonb, p_fee integer DEFAULT NULL::integer, p_auto numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.service_types;
  phone_digits text := public.digits(p_phone);
  start_hour int;
  new_row public.booking_requests;
  today date := public.today_br();
  -- Empresa ou equipe: pode ter mais pedidos abertos.
  team boolean := coalesce(current_setting('lustrei.negocio', true), '') = '1';
begin
  select * into t from public.service_types where id = p_service;
  if not found then raise exception 'servico_indisponivel'; end if;
  if p_date is null or p_date < today or p_date > today + 30 then raise exception 'dia_indisponivel'; end if;
  if p_start !~ '^\d{2}:\d{2}$' then raise exception 'hora_invalida'; end if;
  start_hour := split_part(p_start, ':', 1)::int;
  if start_hour < 6 or start_hour > 16 then raise exception 'hora_invalida'; end if;
  if p_date = today and (p_date + p_start::time) at time zone 'America/Sao_Paulo' < now() + interval '60 minutes' then raise exception 'cedo_para_hoje'; end if;
  -- p_fee ficou só para o site antigo que ainda está aberto: não cobra nada.
  if p_auto is not null then perform public.auto_check(t.id, p_address, p_auto); end if;
  if char_length(phone_digits) not between 10 and 13 then raise exception 'telefone_invalido'; end if;
  if char_length(trim(coalesce(p_city, ''))) < 2 then raise exception 'cidade_invalida'; end if;
  if (select count(*) from public.booking_requests where status = 'aberto' and expires_at > now() and public.digits(phone) = phone_digits) >= (case when team then 30 else 3 end) then
    raise exception 'limite';
  end if;
  if (select count(*) from public.booking_requests where created_at > now() - interval '1 hour') >= 300 then
    raise exception 'limite';
  end if;

  insert into public.booking_requests (owner, name, phone, city, neighborhood, address, date, start_time, end_time, service_id, size, rooms, frequency, notes, value, status, expires_at, details, same_day)
  values (
    null, left(trim(p_name), 80), left(trim(p_phone), 20), left(trim(p_city), 60), left(trim(coalesce(p_neighborhood, '')), 60),
    left(trim(coalesce(p_address, '')), 200), p_date, p_start,
    lpad(least(start_hour + t.hours, 23)::text, 2, '0') || ':' || split_part(p_start, ':', 2),
    t.id, left(coalesce(p_size, 'Média'), 20), greatest(1, least(coalesce(p_rooms, 3), 20)),
    left(coalesce(p_frequency, 'Só uma vez'), 30), left(coalesce(p_notes, ''), 500), null, 'aberto',
    case when p_date = today then (p_date + p_start::time) at time zone 'America/Sao_Paulo' - interval '10 minutes'
      else least(now() + interval '24 hours', p_date::timestamp at time zone 'America/Sao_Paulo') end,
    public.clean_details(p_details), p_date = today
  )
  returning * into new_row;
  if p_auto is not null then insert into public.request_auto (request_id, max_price) values (new_row.id, p_auto); end if;
  return jsonb_build_object('id', new_row.id, 'token', new_row.client_token);
end $function$;

revoke all on function public.create_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, integer, numeric) from public;
grant execute on function public.create_open_request(text, text, text, text, text, date, text, text, text, integer, text, text, jsonb, integer, numeric) to anon, authenticated, service_role;

-- ---------- A cliente vê a escolha; ninguém pede para ela escolher enquanto o sistema cuida ----------

CREATE OR REPLACE FUNCTION public.request_status(p_id uuid, p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  t public.service_types;
  p public.profiles;
  j public.jobs;
  v_status text;
  d public.profiles;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then return null; end if;
  select * into t from public.service_types where id = r.service_id;
  v_status := case when r.status = 'aberto' and not public.request_is_open(r) then 'expirado' else r.status end;
  if r.direct_to is not null then
    select * into d from public.profiles where id = r.direct_to;
  end if;
  if r.owner is not null then
    select * into p from public.profiles where id = r.owner;
    select * into j from public.jobs where request_id = r.id;
  end if;
  return jsonb_build_object(
    'status', v_status,
    'date', coalesce(j.date, r.date),
    'start_time', coalesce(j.start_time, r.start_time),
    'end_time', coalesce(j.end_time, r.end_time),
    'value', coalesce(j.value, r.value),
    'service_id', r.service_id,
    'service', t.name,
    'min_price', t.min_price,
    'size', r.size, 'rooms', r.rooms, 'frequency', r.frequency,
    'city', r.city, 'address', r.address, 'neighborhood', r.neighborhood, 'notes', r.notes, 'details', r.details,
    'name', r.name, 'phone', r.phone,
    'receiver', r.receiver_name, 'receiver_phone', r.receiver_phone,
    'expires_at', r.expires_at,
    'bids', case when v_status = 'aberto' then coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'price', b.price, 'message', b.message, 'created_at', b.created_at, 'pro', public.pro_card(bp))
                       order by b.price, b.created_at)
      from public.bids b join public.profiles bp on bp.id = b.owner
      where b.request_id = r.id and b.status = 'ativo' and public.plan_active(bp)
    ), '[]'::jsonb) else '[]'::jsonb end,
    'pro', case when p.id is not null then public.pro_card(p) else null end,
    'pro_name', coalesce(p.name, ''),
    'pro_phone', coalesce(p.phone, ''),
    'pix_key', coalesce(p.pix_key, ''),
    'pix_key_type', coalesce(p.pix_key_type, 'celular'),
    'pix_city', coalesce(p.pix_city, ''),
    'job_status', j.status,
    'colleague', j.colleague,
    'passed_by', (select split_part(fp.name, ' ', 1) from public.job_transfers x join public.profiles fp on fp.id = x.from_pro
                  where x.job_id = j.id and x.status = 'aceita' order by x.answered_at desc limit 1),
    'reviewed', exists (select 1 from public.reviews where request_id = r.id),
    'client_confirmed', j.client_confirmed_at is not null,
    'pro_confirmed', j.status = 'confirmada' or j.status = 'paga' or j.arrived_at is not null,
    'client_report', j.client_report,
    'direct_pro', case when d.id is not null then public.pro_card(d) else null end,
    'arrived_at', j.arrived_at,
    'waiting_at', j.client_waiting_at,
    'eta_at', j.eta_at,
    'today_at', case when j.id is not null then public.replace_today_at(r, j) end,
    'same_day', r.same_day,
    'direct_declined', r.direct_declined_at is not null,
    'contact_state', r.contact_state,
    'fee', (select jsonb_build_object('kind', f.kind, 'amount', f.amount, 'status', f.status, 'started', f.session_id is not null) from public.request_fees f where f.request_id = r.id and f.status <> 'dispensada' and not public.fee_waived(r.id)),
    'waived_fee', (select f.amount from public.request_fees f where f.request_id = r.id and public.fee_waived(r.id)),
    'business', r.business_id is not null,
    'place', coalesce((select l.name from public.business_places l where l.id = r.place_id), ''),
    'contact_deadline', r.contact_deadline,
    -- Pedido guardado que ficou sem dia: ela escolhe outro na mesma tela.
    'pick_day', v_status = 'expirado' and r.left_at is not null,
    'left_pro', case when r.status = 'aberto' and r.left_at is not null
                     then (select public.first_name(lp.name) from public.profiles lp where lp.id = r.left_by) end
  ) || jsonb_build_object('auto', case when v_status = 'aberto' then (
    select jsonb_build_object('state', a.state, 'max', a.max_price, 'bid', a.bid_id, 'confirm_at', a.confirm_at, 'pick_at', public.auto_pick_at(r))
    from public.request_auto a where a.request_id = r.id and a.state in ('ligado', 'escolhida', 'sem_valor')) end);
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
    'automatico', public.auto_on(r.id),
    'lugar', coalesce((select l.name from public.business_places l where l.id = r.place_id), ''))
  from public.booking_requests r
  left join public.service_types t on t.id = r.service_id
  where r.id = p_request;
$function$;

CREATE OR REPLACE FUNCTION public.email_on_bid()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
begin
  select * into r from public.booking_requests where id = new.request_id;
  if r.status = 'aberto' and new.status = 'ativo' and not public.auto_on(r.id)
     and not exists (select 1 from public.bids b where b.request_id = new.request_id and b.id <> new.id and b.status = 'ativo') then
    perform public.enqueue_email('primeira_resposta', public.request_round(r), public.request_client_email(r.id), public.email_request_data(r.id));
  end if;
  return new;
exception when others then
  raise warning 'email_on_bid: %', sqlerrm;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.deadline_tick(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  loc timestamp := p_now at time zone 'America/Sao_Paulo';
  t time := loc::time;
  r public.booking_requests;
  round text;
  mark text;
  limit_at timestamptz;
  final boolean;
  times int;
  answers int;
  first_answer timestamptz;
  d jsonb;
  n integer := 0;
begin
  for r in
    select b.* from public.booking_requests b
    where b.status = 'aberto' and b.contact_state is distinct from 'parado'
      -- Quem passou do prazo há pouco (o relógio falhou uma volta) ainda entra.
      and b.expires_at > p_now - interval '2 hours'
      and (b.date > loc::date or (b.same_day and b.date = loc::date))
      and exists (select 1 from public.bids x where x.request_id = b.id and x.status = 'ativo')
    order by b.expires_at
    for update of b skip locked
  loop
    begin
      limit_at := public.request_last_call(r);
      round := public.request_round(r);
      select count(*), min(x.created_at) into answers, first_answer from public.bids x where x.request_id = r.id and x.status = 'ativo';

      -- Prazo no fim: mais 24 horas, sem passar da véspera.
      if r.expires_at <= p_now + interval '10 minutes' and limit_at > r.expires_at and limit_at > p_now + interval '10 minutes' then
        if public.automation_first('prorrogado', round || ':' || extract(epoch from r.expires_at)::bigint) then
          update public.booking_requests set expires_at = least(limit_at, p_now + interval '24 hours') where id = r.id returning * into r;
          n := n + 1;
        end if;
      end if;
      if r.expires_at <= p_now then continue; end if;

      if t not between time '08:00' and time '21:30' or r.same_day or public.auto_on(r.id) then continue; end if;
      select count(*) into times from public.automation_log l where l.kind = 'prorrogado' and l.ref like round || ':%';
      mark := round || ':' || extract(epoch from r.expires_at)::bigint;
      final := r.expires_at >= limit_at;
      d := public.email_request_data(r.id) || jsonb_build_object('propostas', answers, 'prazo', r.expires_at, 'final', final);

      -- Só na primeira vez: conta que o prazo aumentou.
      if times = 1 and public.automation_first('prazo_maior', round) then
        perform public.enqueue_email('prazo_maior', round, public.request_client_email(r.id), d);
        perform public.push_queue('prazo', null, r.id, 'Você tem mais tempo para escolher',
          case when answers = 1 then '1 diarista ainda espera' else answers || ' diaristas ainda esperam' end || ' a sua resposta. Toque para ver.', '/pedido/' || r.id, 'resposta-' || r.id);
        n := n + 1;

      -- Perto do fim (4 horas antes; à tarde, para o que vence de noite ou cedo). Nos dois primeiros prazos e no último.
      elsif (r.expires_at <= p_now + interval '4 hours'
             or (t >= time '18:00' and r.expires_at <= (loc::date + 1 + time '12:00') at time zone 'America/Sao_Paulo'))
        and (final or times < 2)
        and greatest(first_answer, r.direct_opened_at) <= p_now - interval '90 minutes'
        and not exists (select 1 from public.automation_log l where l.created_at > p_now - interval '90 minutes'
          and ((l.kind = 'escolha' and l.ref like r.id || ':%') or (l.kind = 'prazo_maior' and l.ref = round)))
        and public.automation_first('prazo_fim', mark) then
        perform public.enqueue_email('prazo_acabando', mark, public.request_client_email(r.id), d);
        perform public.push_queue('prazo', null, r.id, case when final then 'Último aviso: escolha a diarista' else 'O prazo para escolher está acabando' end,
          'Sua faxina de ' || public.day_text(r.date) || ' só fica marcada quando você escolhe.', '/pedido/' || r.id, 'resposta-' || r.id);
        n := n + 1;
      end if;
    exception when others then
      raise warning '[prazo] %: %', r.id, sqlerrm;
    end;
  end loop;
  if n > 0 then perform public.push_kick(); end if;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.ops_items(p_now timestamp with time zone DEFAULT now())
 RETURNS TABLE(kind text, request_id uuid, job_id uuid, round text, since timestamp with time zone, answers integer, urgent boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with t as (select p_now at time zone 'America/Sao_Paulo' as loc),
  open_requests as (
    select r.id, r.date, r.same_day, r.direct_opened_at, coalesce(r.direct_opened_at, r.created_at) as opened,
           coalesce(extract(epoch from r.direct_opened_at)::bigint, 0)::text as round,
           (select count(*)::int from public.bids b where b.request_id = r.id and b.status = 'ativo') as answers,
           (select min(b.created_at) from public.bids b where b.request_id = r.id and b.status = 'ativo') as first_answer
    from public.booking_requests r
    where public.request_is_open(r)
  ),
  next_jobs as (
    select j.*, t.loc, (j.date + j.start_time::time) as starts
    from public.jobs j cross join t
    where j.request_id is not null and j.status in ('esperando', 'confirmada') and j.arrived_at is null and j.contact_until is null
      and j.date >= t.loc::date and (j.date + j.start_time::time) > t.loc
  )
  select 'sem_resposta', o.id, null::uuid, o.round, o.opened, 0, o.opened <= p_now - case when o.same_day then interval '20 minutes' else interval '90 minutes' end
  from open_requests o where o.answers = 0 and o.opened <= p_now - case when o.same_day then interval '10 minutes' else interval '20 minutes' end
  union all
  select 'sem_escolha', o.id, null, o.round, greatest(o.first_answer, o.opened), o.answers,
         greatest(o.first_answer, o.opened) <= p_now - case when o.same_day then interval '20 minutes' else interval '4 hours' end
         or (o.date = t.loc::date + 1 and greatest(o.first_answer, o.opened) <= p_now - interval '90 minutes')
  from open_requests o cross join t where o.answers > 0 and not public.auto_on(o.id) and greatest(o.first_answer, o.opened) <= p_now - case when o.same_day then interval '10 minutes' else interval '30 minutes' end
  union all
  select 'sem_endereco', j.request_id, j.id, j.id::text, j.created_at, 0,
         (j.date <= j.loc::date + 1 and j.created_at <= p_now - interval '30 minutes') or j.created_at <= p_now - interval '1 day'
  from next_jobs j where not public.address_ok(j.address)
  union all
  -- A diarista avisou no app que não vai e a cliente ficou sem ninguém.
  select 'desistiu', j.request_id, j.id, j.id || ':' || j.owner, j.created_at, 0, true
  from public.jobs j cross join t join public.booking_requests r on r.id = j.request_id
  where j.status = 'falta' and r.status = 'aceito' and j.client_report is null and j.date >= t.loc::date
  union all
  -- O pedido foi reaberto, o prazo acabou e ninguém assumiu.
  select 'desistiu', r.id, null, extract(epoch from r.direct_opened_at)::bigint::text, r.left_at, 0, true
  from public.booking_requests r cross join t
  where r.status = 'aberto' and r.left_by is not null and not public.request_is_open(r) and r.date >= t.loc::date
  union all
  -- Reaberto, mas a cliente não tem e-mail nem aviso no celular: alguém precisa contar para ela.
  select 'avisar_cliente', r.id, null, extract(epoch from r.direct_opened_at)::bigint::text, r.left_at, 0, true
  from public.booking_requests r
  where r.left_at is not null and public.request_is_open(r) and not public.client_reachable(r.id)
    and not exists (select 1 from public.automation_log l where l.kind = 'cliente_avisada' and l.ref = r.id || ':' || extract(epoch from r.direct_opened_at)::bigint)
  union all
  -- A faxina já começou e ninguém marcou a chegada.
  select 'atrasada', j.request_id, j.id, j.id || ':' || j.owner, coalesce(j.client_waiting_at, (j.date + j.start_time::time) at time zone 'America/Sao_Paulo'), 0,
         j.client_waiting_at is not null or j.loc >= j.starts + interval '30 minutes' or not public.client_reachable(j.request_id)
  from (select x.*, t.loc, (x.date + x.start_time::time) as starts from public.jobs x cross join t
        where x.request_id is not null and x.status in ('esperando', 'confirmada') and x.arrived_at is null and x.contact_until is null
          and x.client_report is null and x.date = t.loc::date) j
  where j.loc >= j.starts + interval '15 minutes' and j.loc < j.date + j.end_time::time
  union all
  select 'sem_confirmacao', j.request_id, j.id, j.id || ':' || j.owner || ':' || case when j.date = j.loc::date then 'dia' else 'vespera' end, j.created_at, 0,
         j.status = 'esperando' and j.loc::time >= case when j.date = j.loc::date then time '07:00' else time '21:00' end
           and j.created_at <= p_now - interval '40 minutes'
  from next_jobs j
  where (j.status = 'esperando' or j.client_confirmed_at is null)
    and (j.date = j.loc::date or (j.date = j.loc::date + 1 and j.loc::time >= time '18:00'));
$function$;


select cron.schedule('lustrei-escolha', '*/2 * * * *', 'select public.auto_tick()');
