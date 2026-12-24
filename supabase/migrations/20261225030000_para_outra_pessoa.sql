-- Faxina para outra pessoa: quem pede e paga não é quem recebe a diarista (pais, avós, um parente).
-- O pedido continua sendo de quem pediu; quem recebe aparece só para a diarista escolhida.

alter table public.booking_requests add column if not exists receiver_name text not null default '' check (char_length(receiver_name) <= 40);
alter table public.booking_requests add column if not exists receiver_phone text not null default '' check (char_length(receiver_phone) <= 20);
alter table public.jobs add column if not exists receiver_name text not null default '';
alter table public.jobs add column if not exists receiver_phone text not null default '';

/* A faxina marcada leva quem recebe; as datas da diarista fixa também. */
create or replace function public.copy_receiver() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'jobs' then
    if new.request_id is not null then
      select r.receiver_name, r.receiver_phone into new.receiver_name, new.receiver_phone from public.booking_requests r where r.id = new.request_id;
    end if;
    new.receiver_name := coalesce(new.receiver_name, '');
    new.receiver_phone := coalesce(new.receiver_phone, '');
  elsif new.plan_id is not null and new.receiver_name = '' then
    select r.receiver_name, r.receiver_phone into new.receiver_name, new.receiver_phone
    from public.fixed_plans f join public.booking_requests r on r.id = f.origin_request where f.id = new.plan_id;
    new.receiver_name := coalesce(new.receiver_name, '');
    new.receiver_phone := coalesce(new.receiver_phone, '');
  end if;
  return new;
end $$;
drop trigger if exists jobs_copy_receiver on public.jobs;
create trigger jobs_copy_receiver before insert on public.jobs for each row execute function public.copy_receiver();
drop trigger if exists requests_copy_receiver on public.booking_requests;
create trigger requests_copy_receiver before insert on public.booking_requests for each row execute function public.copy_receiver();

/* De quem é a casa deste combinado: vazio quando é a de quem pede. */
create or replace function public.home_receiver(p_home uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select public.norm(r.receiver_name) from public.booking_requests r where r.home_id = p_home order by r.created_at desc limit 1), '');
$$;

/* Quem vai receber a diarista. Nome vazio: a faxina volta a ser para quem pediu. */
create or replace function public.request_set_receiver(p_id uuid, p_token uuid, p_name text, p_phone text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  j public.jobs;
  f public.fixed_plans;
  v_name text := left(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40);
  v_phone text := left(trim(coalesce(p_phone, '')), 20);
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if r.status not in ('aberto', 'aceito') or r.date < public.today_br() then raise exception 'pedido_fechado'; end if;
  if v_name = '' then v_phone := '';
  elsif char_length(v_name) < 2 then raise exception 'nome_invalido';
  elsif v_phone <> '' and char_length(public.digits(v_phone)) not between 10 and 11 then raise exception 'telefone_invalido';
  end if;
  if r.receiver_name = v_name and r.receiver_phone = v_phone then return true; end if;

  -- Diarista fixa: vale para as próximas datas também.
  select * into f from public.fixed_of(r.id);
  update public.booking_requests set receiver_name = v_name, receiver_phone = v_phone
    where id = r.id or id = f.origin_request or (plan_id = f.id and date >= public.today_br() and status in ('aberto', 'aceito'));
  -- O combinado de uma casa não vale para a outra.
  if public.norm(r.receiver_name) <> public.norm(v_name) and r.home_id is not null
    and exists (select 1 from public.booking_requests x where x.home_id = r.home_id and x.id <> r.id and public.norm(x.receiver_name) <> public.norm(v_name)) then
    update public.booking_requests set home_id = (
      select h.id from public.homes h where r.client_user is not null and h.client_user = r.client_user and h.id <> r.home_id
        and public.norm(h.neighborhood) = public.norm(r.neighborhood) and public.home_receiver(h.id) = public.norm(v_name) order by h.updated_at desc limit 1)
    where id = r.id;
  end if;
  for j in select x.* from public.jobs x join public.booking_requests q on q.id = x.request_id
    where (q.id = r.id or q.plan_id = f.id) and x.status in ('esperando', 'confirmada') and x.date >= public.today_br() loop
    update public.jobs set receiver_name = v_name, receiver_phone = v_phone where id = j.id;
    if j.request_id = r.id then
      perform public.push_queue('recebe', j.owner, r.id, case when v_name = '' then public.first_name(j.client_name) || ' vai receber você' else v_name || ' vai receber você' end,
        'Mudou quem recebe na faxina de ' || public.day_text(j.date) || '. Toque para ver.', '/diarista/faxina/' || j.id, 'recebe-' || j.id);
      perform public.push_kick();
    end if;
  end loop;
  return true;
end $$;

/* Quem pediu está longe: fica sabendo quando a diarista chega e quando termina. */
create or replace function public.receiver_arrived() returns trigger
language plpgsql security definer set search_path = public as $$
declare pro text;
begin
  -- Se foi quem pediu que marcou a chegada, já sabe.
  if new.receiver_name <> '' and new.request_id is not null and new.arrived_at is not null and old.arrived_at is null and new.date = public.today_br()
    and auth.uid() is not null and not exists (select 1 from public.booking_requests r where r.id = new.request_id and r.client_user = auth.uid())
    and public.automation_first('longe_chegou', new.id::text) then
    pro := coalesce(nullif(public.first_name((select name from public.profiles where id = new.owner)), ''), 'A diarista');
    perform public.enqueue_email('longe_chegou', new.id::text, public.request_client_email(new.request_id), public.email_job_data(new.id) || jsonb_build_object('chegou', public.clock_br(new.arrived_at)));
    perform public.push_queue('longe', null, new.request_id, pro || ' chegou na casa de ' || new.receiver_name, 'Às ' || public.clock_br(new.arrived_at) || '. Avisamos você quando a faxina terminar.', '/pedido/' || new.request_id, 'longe-' || new.id);
    perform public.push_kick();
  end if;
  return null;
exception when others then
  raise warning 'receiver_arrived %: %', new.id, sqlerrm;
  return null;
end $$;
drop trigger if exists jobs_receiver_arrived on public.jobs;
create trigger jobs_receiver_arrived after update of arrived_at on public.jobs for each row execute function public.receiver_arrived();

create or replace function public.job_done(p_job uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare j public.jobs; pro text;
begin
  select * into j from public.jobs where id = p_job and owner = auth.uid() and request_id is not null;
  if not found then raise exception 'nao_encontrado'; end if;
  if j.receiver_name = '' or j.arrived_at is null or j.status not in ('esperando', 'confirmada') or j.date not between public.today_br() - 1 and public.today_br() then return false; end if;
  if not public.automation_first('longe_terminou', j.id::text) then return false; end if;
  pro := coalesce(nullif(public.first_name((select name from public.profiles where id = j.owner)), ''), 'A diarista');
  perform public.enqueue_email('longe_terminou', j.id::text, public.request_client_email(j.request_id), public.email_job_data(j.id));
  perform public.push_queue('longe', null, j.request_id, 'Faxina pronta na casa de ' || j.receiver_name, pro || ' terminou. Toque para ver e pagar pelo Pix.', '/pedido/' || j.request_id, 'longe-' || j.id);
  perform public.push_kick();
  return true;
end $$;

-- A partir daqui, funções que já existiam e passam a conhecer quem recebe.

create or replace function public.request_status(p_id uuid, p_token uuid)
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
    'contact_deadline', r.contact_deadline,
    -- Pedido guardado que ficou sem dia: ela escolhe outro na mesma tela.
    'pick_day', v_status = 'expirado' and r.left_at is not null,
    'left_pro', case when r.status = 'aberto' and r.left_at is not null
                     then (select public.first_name(lp.name) from public.profiles lp where lp.id = r.left_by) end
  );
end $function$;

create or replace function public.email_job_data(p_job uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(public.email_request_data(j.request_id), '{}'::jsonb) || jsonb_build_object(
    'job_id', j.id,
    'cliente', trim(j.client_name), 'cliente_primeiro', public.first_name(j.client_name),
    'diarista', trim(p.name), 'diarista_primeiro', public.first_name(p.name), 'slug', p.slug,
    'servico', coalesce(j.service, 'Faxina'),
    'data', j.date, 'hora', j.start_time, 'fim', j.end_time,
    'bairro', coalesce(j.neighborhood, ''), 'endereco', coalesce(j.address, ''),
    'valor', j.value,
    'recebe', coalesce(j.receiver_name, ''), 'recebe_fone', coalesce(j.receiver_phone, ''),
    'combinado', exists (select 1 from public.booking_requests q join public.homes h on h.id = q.home_id where q.id = j.request_id and jsonb_array_length(h.items) > 0))
  from public.jobs j
  join public.profiles p on p.id = j.owner
  where j.id = p_job;
$function$;

create or replace function public.apply_request_address(p_request uuid, p_address text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.booking_requests;
  j public.jobs;
  v text := left(trim(regexp_replace(coalesce(p_address, ''), '\s+', ' ', 'g')), 200);
begin
  select * into r from public.booking_requests where id = p_request for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if r.status not in ('aberto', 'aceito') or r.date < public.today_br() then raise exception 'pedido_fechado'; end if;
  if not public.address_ok(v) then raise exception 'endereco_incompleto'; end if;
  update public.booking_requests set address = v where id = r.id;
  update public.client_accounts set address = v where id = r.client_user and coalesce(address, '') = '' and r.receiver_name = '';
  -- Faxina já marcada: entra na agenda da diarista, e ela é avisada.
  for j in select * from public.jobs where request_id = r.id and status in ('esperando', 'confirmada') and coalesce(address, '') <> v loop
    update public.jobs set address = v where id = j.id;
    update public.clients set address = v
      where id = j.client_id and owner = j.owner and coalesce(address, '') in ('', coalesce(j.address, ''));
    if (select count(*) from public.email_outbox where kind = 'endereco_diarista' and ref like j.id || ':%') < 5 then
      perform public.enqueue_email('endereco_diarista', j.id || ':' || md5(v), public.user_email(j.owner), public.email_job_data(j.id));
    end if;
  end loop;
end $function$;

create or replace function public.home_carry(p_id uuid, p_token uuid, p_from jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v uuid;
begin
  select h.id into v
  from jsonb_to_recordset(case when jsonb_typeof(p_from) = 'array' then p_from else '[]'::jsonb end) as i(id uuid, token uuid)
  join public.booking_requests o on o.id = i.id and o.client_token = i.token
  join public.homes h on h.id = o.home_id
  join public.booking_requests r on r.id = p_id and r.client_token = p_token and public.norm(r.neighborhood) = public.norm(o.neighborhood)
    and public.norm(r.receiver_name) = public.norm(o.receiver_name)
  order by h.updated_at desc limit 1;
  if v is null then return false; end if;
  update public.booking_requests set home_id = v where id = p_id and home_id is null;
  return found;
end $function$;

create or replace function public.link_request_to_client()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  new.client_user := case
    when auth.uid() is not null and exists (select 1 from public.client_accounts where id = auth.uid()) then auth.uid()
    else null
  end;
  if new.client_user is not null and new.home_id is null then
    new.home_id := (select h.id from public.homes h where h.client_user = new.client_user and public.norm(h.neighborhood) = public.norm(new.neighborhood)
                      and public.home_receiver(h.id) = public.norm(new.receiver_name)
                    order by h.updated_at desc limit 1);
  end if;
  return new;
end $function$;

create or replace function public.automation_tick(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  loc timestamp := p_now at time zone 'America/Sao_Paulo';
  t time := loc::time;
  today date := loc::date;
  i record;
  j record;
  r public.booking_requests;
  pro uuid;
  mail text;
  slot text;
  step integer;
  d jsonb;
  place text;
  urgent jsonb := '[]'::jsonb;
  n integer := 0;
begin
  -- Orçamentos: cliente que ainda não escolheu (30 min e 3 h) e segunda chamada das diaristas (1 h).
  if t between time '08:00' and time '21:30' then
    for i in select * from public.ops_items(p_now) o where o.kind in ('sem_escolha', 'sem_resposta') loop
      begin
        select * into r from public.booking_requests where id = i.request_id;
        d := public.email_request_data(r.id);
        place := case when coalesce(r.neighborhood, '') <> '' then r.neighborhood || ', ' else '' end || public.day_text(r.date);
        if i.kind = 'sem_escolha' then
          step := case
            when not exists (select 1 from public.automation_log l where l.kind = 'escolha' and l.ref = r.id || ':' || i.round || ':1') then 1
            when i.since <= p_now - interval '3 hours'
              and exists (select 1 from public.automation_log l where l.kind = 'escolha' and l.ref = r.id || ':' || i.round || ':1' and l.created_at <= p_now - interval '2 hours') then 2
            else 0 end;
          if step > 0 and public.automation_first('escolha', r.id || ':' || i.round || ':' || step) then
            perform public.enqueue_email('lembrete_escolha', r.id || ':' || i.round || ':' || step, public.request_client_email(r.id), d || jsonb_build_object('vez', step));
            perform public.push_queue('escolha', null, r.id,
              case when step = 1 then 'Já tem diarista para a sua faxina' else 'Falta escolher a diarista' end,
              case when step = 1 then 'Toque para ver o preço e as avaliações e escolher.' else 'Sua faxina só fica marcada quando você escolhe. Toque para ver.' end,
              '/pedido/' || r.id, 'resposta-' || r.id);
            n := n + 1;
          end if;
        elsif i.since <= p_now - interval '1 hour' and r.direct_declined_at is null
          and public.automation_first('chamada', r.id || ':' || i.round) then
          if r.direct_to is not null then
            perform public.enqueue_email('direto_lembrete', r.id::text, public.user_email(r.direct_to),
              (d - 'token') || jsonb_build_object('diarista_primeiro', (select public.first_name(name) from public.profiles where id = r.direct_to)));
            perform public.push_queue('chamada', r.direct_to, r.id, public.first_name(r.name) || ' espera a sua resposta',
              place || '. Toque para responder ou avisar que não pode.', '/diarista/pedido/' || r.id, 'pedido-' || r.id);
          else
            for pro in
              select x from unnest(public.push_targets_for_request(r.id, 0)) x
              where not exists (select 1 from public.bids b where b.request_id = r.id and b.owner = x)
            loop
              if exists (select 1 from public.push_subscriptions s where s.profile_id = pro) then
                -- No máximo 3 segundas chamadas por dia no celular de cada uma.
                if (select count(*) from public.push_outbox o where o.kind = 'chamada' and o.profile_id = pro and o.created_at > now() - interval '24 hours') < 3 then
                  perform public.push_queue('chamada', pro, r.id, 'Ainda dá tempo de responder', 'Faxina: ' || place || '. Toque para mandar o seu preço.', '/diarista/pedido/' || r.id, 'pedido-' || r.id);
                end if;
              else
                mail := public.user_email(pro);
                if mail is not null and (select count(*) from public.email_outbox o where o.kind in ('pedido_novo', 'pedido_lembrete') and o.to_email = mail and o.created_at > now() - interval '24 hours') < 6 then
                  perform public.enqueue_email('pedido_lembrete', r.id || ':' || i.round, mail,
                    (d - 'token' - 'cliente' - 'cliente_primeiro') || jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = pro)));
                end if;
              end if;
            end loop;
          end if;
          n := n + 1;
        end if;
      exception when others then
        raise warning '[automacao] % %: %', i.kind, i.request_id, sqlerrm;
      end;
    end loop;
  end if;

  -- Faxina marcada: confirmação e endereço, às 20h da véspera e às 6h30 do dia.
  for j in
    select jobs.*, (jobs.date + jobs.start_time::time) as starts from public.jobs
    where jobs.request_id is not null and jobs.status in ('esperando', 'confirmada') and jobs.arrived_at is null
      and jobs.date >= today and (jobs.date + jobs.start_time::time) > loc
  loop
    begin
      slot := case
        when j.date = today and t >= time '06:30' then 'dia'
        when j.date = today + 1 and t >= time '20:00' and t < time '22:00' and j.created_at <= p_now - interval '10 minutes' then 'vespera'
      end;
      d := public.email_job_data(j.id) || jsonb_build_object('quando', slot);
      place := case when j.date = today then 'Hoje' else 'Amanhã' end || ' às ' || left(j.start_time, 5);

      if slot is not null and j.status = 'esperando' and public.automation_first('confirma_diarista', j.id || ':' || j.owner || ':' || slot) then
        perform public.enqueue_email('confirma_diarista', j.id || ':' || slot, public.user_email(j.owner), d - 'token');
        perform public.push_queue('confirma', j.owner, j.request_id, place || ': você vai?',
          'A faxina na casa de ' || coalesce(nullif(j.receiver_name, ''), public.first_name(j.client_name)) || ' ainda está sem a sua confirmação. Toque para confirmar.', '/diarista/faxina/' || j.id, 'vespera-' || j.id);
        n := n + 1;
      end if;

      if not public.address_ok(j.address) then
        if slot is null and j.date > today and t between time '08:00' and time '21:30' and not (j.date = today + 1 and t >= time '19:00')
          and j.created_at <= p_now - interval '15 minutes' then slot := 'marcada'; end if;
        if slot is not null and public.automation_first('endereco', j.id || ':' || slot) then
          perform public.enqueue_email('falta_endereco', j.id || ':' || slot, public.request_client_email(j.request_id), d);
          perform public.push_queue('endereco', null, j.request_id, 'Falta o endereço da sua faxina',
            public.first_name((select name from public.profiles where id = j.owner)) || ' precisa dele para chegar. Toque e escreva a rua e o número.', '/pedido/' || j.request_id, 'vespera-cliente-' || j.id);
          n := n + 1;
        end if;
      elsif slot is not null and j.client_confirmed_at is null
        and (slot = 'vespera' or j.start_time::time < time '09:30' or t >= time '08:00')
        and public.automation_first('confirma_cliente', j.id || ':' || slot) then
        perform public.enqueue_email('confirma_cliente', j.id || ':' || slot, public.request_client_email(j.request_id), d);
        perform public.push_queue('confirma', null, j.request_id, place || ': ' || coalesce(nullif(j.receiver_name, ''), 'você') || ' vai estar em casa?',
          public.first_name((select name from public.profiles where id = j.owner)) || ' espera a sua confirmação. Leva um segundo.', '/pedido/' || j.request_id, 'vespera-cliente-' || j.id);
        n := n + 1;
      end if;
    exception when others then
      raise warning '[automacao] faxina %: %', j.id, sqlerrm;
    end;
  end loop;

  -- Ninguém resolveu: um e-mail só para a equipe, com tudo que ficou urgente agora.
  if t between time '06:30' and time '22:00' then
    for i in
      select o.*, r2.name as client_name, r2.neighborhood, coalesce(jb.date, r2.date) as on_date, coalesce(jb.start_time, r2.start_time) as at_time, p.name as pro_name
      from public.ops_items(p_now) o
      join public.booking_requests r2 on r2.id = o.request_id
      left join public.jobs jb on jb.id = o.job_id
      left join public.profiles p on p.id = coalesce(jb.owner, r2.direct_to)
      where o.urgent
        -- De manhã, primeiro o sistema tenta (8h); a equipe só é chamada meia hora depois.
        and (o.kind not in ('sem_resposta', 'sem_escolha') or t >= time '08:30')
      order by coalesce(jb.date, r2.date), coalesce(jb.start_time, r2.start_time)
    loop
      if public.automation_first('alerta', i.kind || ':' || i.request_id || ':' || i.round) then
        urgent := urgent || jsonb_build_object('tipo', i.kind, 'cliente', trim(i.client_name), 'diarista', trim(i.pro_name),
          'bairro', coalesce(i.neighborhood, ''), 'data', i.on_date, 'hora', left(i.at_time, 5));
      end if;
    end loop;
    if jsonb_array_length(urgent) > 0 then
      perform public.enqueue_email('admin_precisa_voce', gen_random_uuid()::text, public.admin_inbox(), jsonb_build_object('itens', urgent));
      n := n + 1;
    end if;
  end if;

  if exists (select 1 from public.push_outbox o where o.sent_at is null and o.created_at > now() - interval '2 hours') then
    begin
      perform net.http_post(
        url := 'https://lustrei.com.br/api/push',
        body := jsonb_build_object('action', 'notify', 'kind', 'fila'),
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-lustrei-hook', (select value ->> 'token' from public.app_secrets where name = 'email_hook')),
        timeout_milliseconds := 30000);
    exception when others then
      raise warning '[automacao] fila: %', sqlerrm;
    end;
  end if;

  delete from public.push_outbox where created_at < now() - interval '60 days';
  delete from public.automation_log where created_at < now() - interval '120 days';
  return n;
end $function$;

create or replace function public.arrival_tick(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  j record;
  r public.booking_requests;
  d jsonb;
  pro text;
  n integer := 0;
begin
  for j in
    select x.*, p_now - (x.date + x.start_time::time) at time zone 'America/Sao_Paulo' as late
    from public.jobs x
    where x.request_id is not null and x.status in ('esperando', 'confirmada') and x.arrived_at is null and x.contact_until is null
      and x.client_report is null and x.date = (p_now at time zone 'America/Sao_Paulo')::date
      and p_now - (x.date + x.start_time::time) at time zone 'America/Sao_Paulo' between interval '5 minutes' and interval '2 hours'
      and x.created_at <= p_now - interval '10 minutes'
  loop
    begin
      d := public.email_job_data(j.id);
      if j.eta_at is null and j.client_waiting_at is null and public.automation_first('atraso_diarista', j.id || ':' || j.owner) then
        perform public.enqueue_email('atraso_diarista', j.id || ':1', public.user_email(j.owner), (d - 'token' - 'whatsapp') || jsonb_build_object('vez', 1));
        perform public.push_queue('atraso', j.owner, j.request_id, 'Já chegou na casa de ' || coalesce(nullif(j.receiver_name, ''), public.first_name(j.client_name)) || '?',
          'Toque em "Cheguei". Se vai atrasar, avise por lá a que horas chega.', '/diarista/faxina/' || j.id, 'atraso-' || j.id);
        n := n + 1;
      end if;
      if j.late >= interval '15 minutes' and j.client_waiting_at is null and (j.eta_at is null or j.eta_at <= p_now - interval '5 minutes')
        and public.automation_first('atraso_cliente', j.id || ':' || j.owner) then
        pro := coalesce(nullif(public.first_name((select name from public.profiles where id = j.owner)), ''), 'A diarista');
        perform public.enqueue_email('atraso_cliente', j.id || ':' || j.owner, public.request_client_email(j.request_id), d);
        perform public.push_queue('atraso', null, j.request_id, pro || ' já chegou?',
          'Toque para responder. Se não chegou, a gente ajuda a resolver.', '/pedido/' || j.request_id, 'atraso-cliente-' || j.id);
        n := n + 1;
      end if;
    exception when others then
      raise warning '[chegada] faxina %: %', j.id, sqlerrm;
    end;
  end loop;

  -- Chamamos outra para hoje e não deu certo: a cliente fica sabendo e escolhe outro dia.
  for r in
    select * from public.booking_requests b
    where b.same_day and b.status = 'aberto' and b.date = (p_now at time zone 'America/Sao_Paulo')::date and b.expires_at <= p_now
  loop
    if public.automation_first('hoje_acabou', public.request_round(r)) then
      perform public.enqueue_email('hoje_sem_diarista', public.request_round(r), public.request_client_email(r.id), public.email_request_data(r.id));
      perform public.push_queue('atraso', null, r.id, 'Não conseguimos uma diarista para hoje', 'Seu pedido está guardado. Toque para escolher outro dia.', '/pedido/' || r.id, 'desistencia-' || r.id);
      n := n + 1;
    end if;
  end loop;
  if n > 0 then perform public.push_kick(); end if;
  return n;
end $function$;

create or replace function public.admin_requests(p_filter text, p_query text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare qn text := public.norm(coalesce(p_query, ''));
        qd text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select r.id, r.created_at, r.name, r.phone, r.city, r.neighborhood, coalesce(r.address, '') as address, r.date, r.start_time, r.service, r.status, r.receiver_name, r.receiver_phone,
             public.request_is_open(r) as is_open, coalesce(r.source, '') as source,
             (select count(*) from public.bids b where b.request_id = r.id and b.status in ('ativo', 'aceito')) as answers,
             (select p.name from public.profiles p where p.id = r.direct_to) as direct_pro,
             (select p.name from public.bids b join public.profiles p on p.id = b.owner where b.id = r.accepted_bid) as chosen_pro,
             r.value,
             (select j.status from public.jobs j where j.request_id = r.id order by j.created_at desc limit 1) as job_status,
             (select j.client_report from public.jobs j where j.request_id = r.id order by j.created_at desc limit 1) as client_report
      from public.booking_requests r
      where (coalesce(p_filter, 'todos') <> 'abertos' or public.request_is_open(r))
        and (qn = '' or public.norm(r.name) like '%' || qn || '%' or public.norm(r.city) like '%' || qn || '%'
             or public.norm(r.neighborhood) like '%' || qn || '%' or (length(qd) >= 4 and regexp_replace(r.phone, '\D', '', 'g') like '%' || qd || '%'))
      order by r.created_at desc
      limit 60
    ) x
  ), '[]'::jsonb);
end $function$;

revoke all on function public.copy_receiver(), public.home_receiver(uuid), public.receiver_arrived(), public.request_set_receiver(uuid, uuid, text, text), public.job_done(uuid) from public, anon, authenticated;
grant execute on function public.request_set_receiver(uuid, uuid, text, text) to anon, authenticated;
grant execute on function public.job_done(uuid) to authenticated;
