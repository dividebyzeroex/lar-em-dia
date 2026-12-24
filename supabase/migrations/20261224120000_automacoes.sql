-- Automações da operação:
-- 1. "Precisa de você": o que está parado, para o painel, e um e-mail para a equipe quando é urgente.
-- 2. Confirmação e endereço: lembra de novo às 20h da véspera e às 6h30 do dia.
-- 3. Orçamentos: lembra a cliente que ainda não escolheu e chama de novo as diaristas que não responderam.
-- Tudo roda em automation_tick(), a cada 5 minutos. Cada passo sai uma vez só (automation_log).

create table if not exists public.automation_log (
  kind text not null,
  ref text not null,
  created_at timestamptz not null default now(),
  primary key (kind, ref)
);
alter table public.automation_log enable row level security;
revoke all on public.automation_log from public, anon, authenticated;

-- Avisos no celular criados pelo banco. O site busca (push_claim) e envia.
create table if not exists public.push_outbox (
  id bigint generated always as identity primary key,
  kind text not null,
  profile_id uuid references public.profiles (id) on delete cascade,
  request_id uuid references public.booking_requests (id) on delete cascade,
  title text not null,
  body text not null,
  url text not null,
  tag text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists push_outbox_pending on public.push_outbox (created_at) where sent_at is null;
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from public, anon, authenticated;

create or replace function public.push_claim(p_limit integer default 50) returns setof public.push_outbox
language sql security definer set search_path = public as $$
  update public.push_outbox o set sent_at = now()
  where o.id in (
    select id from public.push_outbox
    where sent_at is null and created_at > now() - interval '2 hours'
    order by id limit greatest(1, least(p_limit, 100))
    for update skip locked
  )
  returning o.*;
$$;
revoke all on function public.push_claim(integer) from public, anon, authenticated;
grant execute on function public.push_claim(integer) to service_role;

-- Marca o passo. Falso: já tinha sido feito.
create or replace function public.automation_first(p_kind text, p_ref text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.automation_log (kind, ref) values (p_kind, p_ref) on conflict do nothing;
  return found;
end $$;
revoke all on function public.automation_first(text, text) from public, anon, authenticated;

create or replace function public.day_text(p_date date) returns text
language sql immutable set search_path = public as $$
  select (array['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'])[extract(dow from p_date)::int + 1] || ', ' || to_char(p_date, 'DD/MM');
$$;

-- O que está parado agora. "round" muda quando o pedido é reaberto ou o dia chega, para avisar de novo.
create or replace function public.ops_items(p_now timestamptz default now())
returns table (kind text, request_id uuid, job_id uuid, round text, since timestamptz, answers integer, urgent boolean)
language sql stable security definer set search_path = public as $$
  with t as (select p_now at time zone 'America/Sao_Paulo' as loc),
  open_requests as (
    select r.id, r.date, r.direct_opened_at, coalesce(r.direct_opened_at, r.created_at) as opened,
           coalesce(extract(epoch from r.direct_opened_at)::bigint, 0)::text as round,
           (select count(*)::int from public.bids b where b.request_id = r.id and b.status = 'ativo') as answers,
           (select min(b.created_at) from public.bids b where b.request_id = r.id and b.status = 'ativo') as first_answer
    from public.booking_requests r
    where public.request_is_open(r)
  ),
  next_jobs as (
    select j.*, t.loc, (j.date + j.start_time::time) as starts
    from public.jobs j cross join t
    where j.request_id is not null and j.status in ('esperando', 'confirmada') and j.arrived_at is null
      and j.date >= t.loc::date and (j.date + j.start_time::time) > t.loc
  )
  select 'sem_resposta', o.id, null::uuid, o.round, o.opened, 0, o.opened <= p_now - interval '90 minutes'
  from open_requests o where o.answers = 0 and o.opened <= p_now - interval '20 minutes'
  union all
  select 'sem_escolha', o.id, null, o.round, greatest(o.first_answer, o.opened), o.answers,
         greatest(o.first_answer, o.opened) <= p_now - interval '4 hours'
         or (o.date = t.loc::date + 1 and greatest(o.first_answer, o.opened) <= p_now - interval '90 minutes')
  from open_requests o cross join t where o.answers > 0 and greatest(o.first_answer, o.opened) <= p_now - interval '30 minutes'
  union all
  select 'sem_endereco', j.request_id, j.id, j.id::text, j.created_at, 0,
         (j.date <= j.loc::date + 1 and j.created_at <= p_now - interval '30 minutes') or j.created_at <= p_now - interval '1 day'
  from next_jobs j where not public.address_ok(j.address)
  union all
  -- A diarista avisou no app que não vai e a cliente ficou sem ninguém.
  select 'desistiu', j.request_id, j.id, j.id || ':' || j.owner, j.created_at, 0, true
  from public.jobs j cross join t join public.booking_requests r on r.id = j.request_id
  where j.status = 'falta' and r.status = 'aceito' and j.client_report is null and (j.date + j.start_time::time) > t.loc
  union all
  select 'sem_confirmacao', j.request_id, j.id, j.id || ':' || j.owner || ':' || case when j.date = j.loc::date then 'dia' else 'vespera' end, j.created_at, 0,
         j.status = 'esperando' and j.loc::time >= case when j.date = j.loc::date then time '07:00' else time '21:00' end
           and j.created_at <= p_now - interval '40 minutes'
  from next_jobs j
  where (j.status = 'esperando' or j.client_confirmed_at is null)
    and (j.date = j.loc::date or (j.date = j.loc::date + 1 and j.loc::time >= time '18:00'));
$$;
revoke all on function public.ops_items(timestamptz) from public, anon, authenticated;

-- A lista do painel, com os contatos e o link de cada uma.
create or replace function public.admin_pending() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(x order by x.urgent desc, x.date, x.start_time, x.since) from (
      select i.kind, i.request_id, i.job_id, i.since, i.answers, i.urgent,
             trim(r.name) as client_name, r.phone as client_phone,
             '/pedido/' || r.id || '?t=' || r.client_token as client_path,
             trim(p.name) as pro_name, p.phone as pro_phone,
             r.direct_to is not null as direct, r.direct_to is not null and r.direct_declined_at is not null as declined,
             coalesce(s.name, r.service, 'Faxina') as service,
             coalesce(r.neighborhood, '') as neighborhood, coalesce(r.city, '') as city, coalesce(j.address, r.address, '') as address,
             coalesce(j.date, r.date) as date, coalesce(j.start_time, r.start_time) as start_time,
             j.status = 'confirmada' as pro_ok, j.client_confirmed_at is not null as client_ok
      from public.ops_items() i
      join public.booking_requests r on r.id = i.request_id
      left join public.jobs j on j.id = i.job_id
      left join public.profiles p on p.id = coalesce(j.owner, r.direct_to)
      left join public.service_types s on s.id = r.service_id
    ) x), '[]'::jsonb);
end $$;
revoke all on function public.admin_pending() from public, anon;
grant execute on function public.admin_pending() to authenticated;

-- Confirmou por WhatsApp ou telefone: a equipe marca por ela.
create or replace function public.admin_confirm_job(p_job uuid, p_who text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  j public.jobs;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_who is null or p_who not in ('diarista', 'cliente') then raise exception 'invalido'; end if;
  select * into j from public.jobs where id = p_job and request_id is not null for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if j.status not in ('esperando', 'confirmada') or j.date < public.today_br() then raise exception 'faxina_fechada'; end if;
  if p_who = 'diarista' then
    update public.jobs set status = 'confirmada' where id = j.id and status = 'esperando';
  else
    perform set_config('lustrei.client_answer', '1', true);
    update public.jobs set client_confirmed_at = coalesce(client_confirmed_at, now()) where id = j.id;
    perform set_config('lustrei.client_answer', '', true);
  end if;
  return true;
end $$;
revoke all on function public.admin_confirm_job(uuid, text) from public, anon;
grant execute on function public.admin_confirm_job(uuid, text) to authenticated;

create or replace function public.push_queue(p_kind text, p_profile uuid, p_request uuid, p_title text, p_body text, p_url text, p_tag text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_profile is not null then
    if not exists (select 1 from public.push_subscriptions s where s.profile_id = p_profile) then return; end if;
  elsif not exists (select 1 from public.push_watch w where w.request_id = p_request) then return; end if;
  insert into public.push_outbox (kind, profile_id, request_id, title, body, url, tag)
  values (p_kind, p_profile, p_request, p_title, p_body, p_url, p_tag);
end $$;
revoke all on function public.push_queue(text, uuid, uuid, text, text, text, text) from public, anon, authenticated;

create or replace function public.automation_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public, extensions as $$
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
          'A faxina na casa de ' || public.first_name(j.client_name) || ' ainda está sem a sua confirmação. Toque para confirmar.', '/diarista/faxina/' || j.id, 'vespera-' || j.id);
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
        perform public.push_queue('confirma', null, j.request_id, place || ': você vai estar em casa?',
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
end $$;
revoke all on function public.automation_tick(timestamptz) from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'lustrei-automacoes';
select cron.schedule('lustrei-automacoes', '*/5 * * * *', 'select public.automation_tick()');

-- O app da diarista grava a faxina inteira. Com a tela aberta há um tempo, ele devolvia o endereço e o telefone
-- antigos por cima dos que a cliente ou a equipe acabaram de corrigir. Em faxina do Lustrei, quem manda é o pedido.
create or replace function public.keep_request_data() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and old.request_id is not null then
    new.address := old.address;
    new.client_phone := old.client_phone;
    if old.status = 'confirmada' and new.status = 'esperando' then new.status := old.status; end if;
  end if;
  return new;
end $$;
drop trigger if exists jobs_aa_keep_request_data on public.jobs;
create trigger jobs_aa_keep_request_data before update on public.jobs
for each row execute function public.keep_request_data();
