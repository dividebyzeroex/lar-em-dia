-- Teste grátis de 7 dias para quem se cadastra a partir de 26/12/2026, 20h.
-- Quem entrou antes na fase de lançamento continua com os 30 dias prometidos.

create or replace function public.founder_days_for(p_created timestamptz, p_days integer) returns integer
language sql immutable set search_path to 'public' as $$
  select case when p_created < timestamptz '2026-12-26 20:00-03' then greatest(p_days, 30) else p_days end;
$$;
revoke all on function public.founder_days_for(timestamptz, integer) from public, anon, authenticated;

create or replace function public.launch_info(p profiles) returns jsonb
language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object(
    'city', l.city,
    'goal', l.goal,
    'founder_days', public.founder_days_for(p.created_at, l.founder_days),
    'pilot', to_jsonb(l.pilot_neighborhoods),
    'count', (select count(*) from public.profiles x where public.norm(x.city) = l.city_key and public.pro_complete(x)),
    'position', case when public.pro_complete(p) then (
      select count(*) from public.profiles x
      where public.norm(x.city) = l.city_key and public.pro_complete(x) and x.created_at <= p.created_at
    ) end
  )
  from public.launches l
  where l.city_key = public.norm(p.city) and l.status = 'pre' and p.free_started_at is null;
$function$;

create or replace function public.start_free_period(p_pro uuid) returns boolean
language plpgsql security definer set search_path to 'public' as $function$
declare
  p public.profiles;
  days int;
begin
  select public.founder_days_for(x.created_at, l.founder_days) into days from public.launches l join public.profiles x on l.city_key = public.norm(x.city)
    where x.id = p_pro and l.status = 'pre';
  if days is null then return false; end if;
  update public.profiles set free_started_at = now(), trial_ends_at = greatest(coalesce(trial_ends_at, now()), now() + make_interval(days => days))
    where id = p_pro and free_started_at is null and plan_status = 'trial' and (paid_until is null or paid_until < current_date)
    returning * into p;
  if not found then return false; end if;
  perform public.enqueue_email('gratis_comecou', p.id::text, public.user_email(p.id), jsonb_build_object(
    'primeiro', public.first_name(p.name), 'dias', days, 'teste_ate', p.trial_ends_at,
    -- Quem se cadastrou com a regra antiga recebe a explicação da mudança.
    'mudou', p.created_at < timestamptz '2026-12-24 12:00-03'));
  return true;
end $function$;

create or replace function public.admin_open_launch(p_city_key text) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare
  l public.launches;
  n_founders int;
  n_trials int;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into l from public.launches where city_key = p_city_key for update;
  if not found then raise exception 'nao_achei'; end if;
  if l.status = 'aberto' then raise exception 'ja_aberta'; end if;

  update public.launches set status = 'aberto', opened_at = now() where city_key = p_city_key;

  update public.profiles set founder = true
  where public.norm(city) = p_city_key and not founder;
  get diagnostics n_founders = row_count;

  -- Grátis conta a partir de hoje para quem ainda não paga.
  update public.profiles
  set trial_ends_at = greatest(coalesce(trial_ends_at, now()), now() + make_interval(days => public.founder_days_for(created_at, l.founder_days)))
  where public.norm(city) = p_city_key
    and free_started_at is null
    and plan_status = 'trial'
    and (paid_until is null or paid_until < current_date);
  get diagnostics n_trials = row_count;

  return jsonb_build_object('founders', n_founders, 'trials', n_trials, 'waitlist',
    (select count(*) from public.client_waitlist where city_key = p_city_key));
end $function$;

update public.launches set founder_days = 7 where city_key = 'sao paulo' and status = 'pre';
update public.app_settings set value = 7, updated_at = now() where key = 'trial_days';
