-- Dias grátis de quem faz só serviços ainda desligados no painel (montador, jardineiro...): o relógio fica parado
-- até a equipe ligar o serviço. Ligou, os dias voltam a contar de onde pararam. Pedido do João, 29/12.

alter table public.profiles add column if not exists trial_paused_at timestamptz;

-- Esperando: em teste, sem plano pago, com algum serviço ligado e nenhum deles aberto para as clientes.
create or replace function public.pro_waits_service(p_services jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from jsonb_array_elements(coalesce(p_services, '[]'::jsonb)) s where coalesce((s ->> 'enabled')::boolean, true))
    and not exists (
      select 1 from jsonb_array_elements(coalesce(p_services, '[]'::jsonb)) s
      join public.service_types t on t.id = s ->> 'id'
      where coalesce((s ->> 'enabled')::boolean, true) and t.active);
$$;
revoke all on function public.pro_waits_service(jsonb) from public, anon, authenticated;

-- Roda por último (nome começa com zz): ninguém escolhe a pausa à mão, ela sai dos serviços.
create or replace function public.pause_trial_while_waiting() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  waiting boolean := new.plan_status = 'trial' and (new.paid_until is null or new.paid_until < current_date) and public.pro_waits_service(new.services);
begin
  if tg_op = 'INSERT' then
    new.trial_paused_at := case when waiting then now() end;
    return new;
  end if;
  new.trial_paused_at := old.trial_paused_at;
  if waiting and old.trial_paused_at is null then
    new.trial_paused_at := now();
  elsif not waiting and old.trial_paused_at is not null then
    -- Volta a contar de onde parou: o tempo parado entra no fim do teste.
    new.trial_ends_at := new.trial_ends_at + (now() - old.trial_paused_at);
    new.trial_paused_at := null;
  end if;
  return new;
end $$;
drop trigger if exists zz_pause_trial on public.profiles;
create trigger zz_pause_trial before insert or update on public.profiles for each row execute function public.pause_trial_while_waiting();

-- Com o teste parado, a conta segue ativa (não há pedido desses serviços para receber, mas ela conta como profissional).
create or replace function public.plan_active(p profiles)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select p.blocked_at is null and (
    (p.paid_until is not null and p.paid_until >= current_date)
    or (p.plan_status = 'trial' and p.trial_ends_at >= now())
    or (p.plan_status = 'trial' and p.trial_paused_at is not null)
    or (p.free_started_at is null and exists (select 1 from public.launches l where l.city_key = public.norm(p.city) and l.status = 'pre')));
$$;

-- Ligou ou desligou um serviço no painel: refaz a conta de quem faz esse serviço.
create or replace function public.admin_save_service_type(
  p_id text, p_name text, p_description text, p_hours int, p_min_price numeric, p_sort int, p_active boolean
) returns boolean
language plpgsql security definer set search_path = public as $$
declare was boolean;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 or char_length(p_name) > 40 then raise exception 'nome_invalido'; end if;
  if p_hours < 1 or p_hours > 12 then raise exception 'horas_invalidas'; end if;
  if p_min_price < 20 or p_min_price > 5000 then raise exception 'preco_invalido'; end if;
  if not p_active and (select count(*) from public.service_types where active and id <> p_id) = 0 then raise exception 'ultimo_tipo'; end if;
  select active into was from public.service_types where id = p_id;
  update public.service_types set
    name = trim(p_name), description = left(trim(coalesce(p_description, '')), 160), hours = p_hours,
    min_price = round(p_min_price), sort = coalesce(p_sort, sort), active = p_active
  where id = p_id;
  if not found then return false; end if;
  if was is distinct from p_active then
    update public.profiles p set trial_paused_at = p.trial_paused_at
    where p.plan_status = 'trial'
      and exists (select 1 from jsonb_array_elements(p.services) s where s ->> 'id' = p_id and coalesce((s ->> 'enabled')::boolean, true));
  end if;
  return true;
end $$;

-- Teste parado não recebe aviso de "acabando" nem "acabou".
create or replace function public.emails_diarios() returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare
  n int := 0;
  j record;
  p record;
  tomorrow date := public.today_br() + 1;
begin
  -- Véspera: lembra cliente e diarista.
  for j in
    select jobs.id, jobs.owner, jobs.request_id from public.jobs
    join public.booking_requests r on r.id = jobs.request_id
    where jobs.date = tomorrow and jobs.status in ('esperando', 'confirmada')
  loop
    perform public.enqueue_email('vespera_cliente', j.id::text, public.request_client_email(j.request_id), public.email_job_data(j.id));
    perform public.enqueue_email('vespera_diarista', j.id::text, public.user_email(j.owner), public.email_job_data(j.id));
    n := n + 1;
  end loop;

  -- Teste grátis: 3 dias antes de acabar e no dia em que acabou.
  for p in
    select id, name, trial_ends_at from public.profiles
    where plan_status = 'trial' and blocked_at is null and trial_ends_at is not null
      and trial_paused_at is null
      and (paid_until is null or paid_until < current_date)
      and (stripe_subscription_id is null or cancel_at is not null)
      and (free_started_at is not null or not exists (select 1 from public.launches l where l.city_key = public.norm(profiles.city) and l.status = 'pre'))
      and ((trial_ends_at at time zone 'America/Sao_Paulo')::date = public.today_br() + 3
           or (trial_ends_at at time zone 'America/Sao_Paulo')::date in (public.today_br(), public.today_br() - 1))
  loop
    if (p.trial_ends_at at time zone 'America/Sao_Paulo')::date = public.today_br() + 3 then
      perform public.enqueue_email('teste_acabando', p.id || ':' || p.trial_ends_at::date, public.user_email(p.id),
        jsonb_build_object('primeiro', public.first_name(p.name), 'teste_ate', p.trial_ends_at));
    elsif p.trial_ends_at < now() then
      perform public.enqueue_email('teste_acabou', p.id || ':' || p.trial_ends_at::date, public.user_email(p.id),
        jsonb_build_object('primeiro', public.first_name(p.name), 'teste_ate', p.trial_ends_at));
    end if;
    n := n + 1;
  end loop;
  return n;
end $function$;
