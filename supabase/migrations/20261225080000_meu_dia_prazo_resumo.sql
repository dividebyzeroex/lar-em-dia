-- Operação de uma pessoa só: o prazo que aumenta sozinho, a tela "Meu dia" e o resumo das 8h.

-- ---------- Prazo ----------
-- Até quando dá para escolher: 23h59 da véspera, ou 10 minutos antes quando a faxina é hoje.
create or replace function public.request_last_call(r public.booking_requests) returns timestamptz
language sql stable set search_path = public as $$
  select case when r.same_day then (r.date + r.start_time::time) at time zone 'America/Sao_Paulo' - interval '10 minutes'
    else r.date::timestamp at time zone 'America/Sao_Paulo' - interval '1 minute' end;
$$;
revoke all on function public.request_last_call(public.booking_requests) from public, anon, authenticated;

-- Com proposta esperando: avisa o cliente antes do fim do prazo e, se ele não escolher, dá mais 24 horas.
create or replace function public.deadline_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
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

      if t not between time '08:00' and time '21:30' or r.same_day then continue; end if;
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
end $$;
revoke all on function public.deadline_tick(timestamptz) from public, anon, authenticated;

-- ---------- Meu dia ----------
-- As faxinas do Lustrei entre dois dias (só as que vieram de pedido).
create or replace function public.day_jobs(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', j.id, 'request_id', j.request_id, 'date', j.date, 'start_time', j.start_time, 'end_time', j.end_time,
    'service', coalesce(s.name, r.service, 'Faxina'), 'neighborhood', coalesce(nullif(j.neighborhood, ''), r.neighborhood, ''),
    'client_name', trim(j.client_name), 'client_phone', r.phone, 'client_path', '/pedido/' || r.id || '?t=' || r.client_token,
    'pro_name', trim(p.name), 'pro_phone', p.phone,
    'pro_ok', j.status in ('confirmada', 'paga'), 'client_ok', j.client_confirmed_at is not null,
    'address_ok', public.address_ok(j.address), 'arrived_at', j.arrived_at, 'done', j.status = 'paga' or j.client_report = 'feita', 'missed', j.status = 'falta'
  ) order by j.date, j.start_time, j.created_at), '[]'::jsonb)
  from public.jobs j
  join public.booking_requests r on r.id = j.request_id
  join public.profiles p on p.id = j.owner
  left join public.service_types s on s.id = r.service_id
  where j.date between p_from and p_to and j.status <> 'cancelada';
$$;
revoke all on function public.day_jobs(date, date) from public, anon, authenticated;

-- Pedidos que fecharam sem ninguém e cuja data ainda não passou.
create or replace function public.lost_requests() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'client_name', trim(r.name), 'client_phone', r.phone, 'client_path', '/pedido/' || r.id || '?t=' || r.client_token,
    'date', r.date, 'start_time', r.start_time, 'neighborhood', coalesce(r.neighborhood, ''), 'service', coalesce(s.name, r.service, 'Faxina'),
    'answers', (select count(*) from public.bids b where b.request_id = r.id and b.status = 'ativo')) order by r.date, r.start_time), '[]'::jsonb)
  from public.booking_requests r left join public.service_types s on s.id = r.service_id
  where r.status = 'aberto' and r.left_by is null and r.contact_state is distinct from 'parado' and r.expires_at <= now() and r.date > public.today_br();
$$;
revoke all on function public.lost_requests() from public, anon, authenticated;

create or replace function public.admin_day() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return jsonb_build_object(
    'today', public.today_br(),
    'jobs', public.day_jobs(public.today_br(), public.today_br() + 1),
    'next', (select jsonb_build_object('date', min(j.date), 'count', count(*)) from public.jobs j
      where j.request_id is not null and j.status in ('esperando', 'confirmada') and j.date > public.today_br() + 1),
    -- O que anda sozinho: ainda não precisa de ninguém.
    'waiting', (select count(*) from public.booking_requests r where public.request_is_open(r) and not exists (select 1 from public.ops_items() i where i.request_id = r.id)),
    'lost', public.lost_requests());
end $$;
revoke all on function public.admin_day() from public, anon;
grant execute on function public.admin_day() to authenticated;

-- ---------- Resumo das 8h ----------
create or replace function public.admin_digest(p_now timestamptz default now()) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  today date := (p_now at time zone 'America/Sao_Paulo')::date;
  from_at timestamptz := (today - 1)::timestamp at time zone 'America/Sao_Paulo';
  to_at timestamptz := today::timestamp at time zone 'America/Sao_Paulo';
  items jsonb;
begin
  if not public.automation_first('resumo', today::text) then return false; end if;
  select coalesce(jsonb_agg(jsonb_build_object('tipo', o.kind, 'cliente', trim(r.name), 'diarista', trim(p.name), 'bairro', coalesce(r.neighborhood, ''),
      'so_cliente', o.kind = 'sem_confirmacao' and j.status = 'confirmada',
      'data', coalesce(j.date, r.date), 'hora', left(coalesce(j.start_time, r.start_time), 5))
      order by o.urgent desc, coalesce(j.date, r.date), coalesce(j.start_time, r.start_time)), '[]'::jsonb) into items
  from public.ops_items(p_now) o
  join public.booking_requests r on r.id = o.request_id
  left join public.jobs j on j.id = o.job_id
  left join public.profiles p on p.id = coalesce(j.owner, r.direct_to, r.left_by);
  perform public.enqueue_email('admin_resumo', today::text, public.admin_inbox(), jsonb_build_object(
    'data', today,
    'itens', items,
    'fechados', (select coalesce(jsonb_agg(jsonb_build_object('cliente', x ->> 'client_name', 'data', x ->> 'date', 'bairro', x ->> 'neighborhood')), '[]'::jsonb)
                 from jsonb_array_elements(public.lost_requests()) x),
    -- Só o que o e-mail mostra: sem telefone nem link do cliente.
    'faxinas', (select coalesce(jsonb_agg(jsonb_build_object('data', x ->> 'date', 'hora', x ->> 'start_time', 'cliente', x ->> 'client_name', 'diarista', x ->> 'pro_name',
                  'bairro', x ->> 'neighborhood', 'confirmada', (x ->> 'pro_ok')::boolean) order by o), '[]'::jsonb)
                from jsonb_array_elements(public.day_jobs(today, today + 1)) with ordinality as v(x, o) where not (x ->> 'missed')::boolean),
    'ontem', jsonb_build_object(
      'pedidos', (select count(*) from public.booking_requests where created_at >= from_at and created_at < to_at),
      'propostas', (select count(*) from public.bids where created_at >= from_at and created_at < to_at),
      'marcadas', (select count(*) from public.jobs where request_id is not null and created_at >= from_at and created_at < to_at),
      'diaristas', (select count(*) from public.profiles where name <> '' and created_at >= from_at and created_at < to_at)),
    'emails_erro', (select count(*) from public.email_outbox where status = 'erro' and created_at >= p_now - interval '24 hours')));
  return true;
end $$;
revoke all on function public.admin_digest(timestamptz) from public, anon, authenticated;

select cron.schedule('lustrei-prazo', '*/5 * * * *', 'select public.deadline_tick()');
select cron.schedule('lustrei-resumo', '0 11 * * *', 'select public.admin_digest()');
