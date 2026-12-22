-- Painel: lista de diaristas (faxinas e situação do plano) e pedidos por local.
-- Só quem está em public.admins consegue chamar.

create or replace function public.admin_pros() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select
        p.id,
        p.name,
        p.phone,
        u.email,
        p.city,
        p.slug,
        p.created_at,
        p.plan_status,
        p.trial_ends_at,
        p.paid_until,
        coalesce(p.source, case when p.referred_by is not null then 'indicacao' end, 'direto') as channel,
        case
          when p.name = '' then 'incompleto'
          when p.plan_status = 'overdue' then 'atrasada'
          when p.plan_status = 'canceled' and not (p.paid_until is not null and p.paid_until >= current_date) then 'cancelou'
          when p.paid_until is not null and p.paid_until >= current_date then 'pagante'
          when p.plan_status = 'trial' and p.trial_ends_at >= now() then 'teste'
          else 'teste_acabou'
        end as situation,
        (select count(*) from public.jobs j where j.owner = p.id and (j.status = 'paga' or (j.status = 'confirmada' and j.date < current_date))) as jobs_done,
        (select count(*) from public.jobs j where j.owner = p.id and j.request_id is not null and (j.status = 'paga' or (j.status = 'confirmada' and j.date < current_date))) as jobs_done_lustrei,
        (select count(*) from public.jobs j where j.owner = p.id and j.status in ('esperando', 'confirmada') and j.date >= current_date) as jobs_upcoming,
        (select coalesce(sum(j.value), 0) from public.jobs j where j.owner = p.id and j.status = 'paga') as received,
        (select count(*) from public.bids b where b.owner = p.id and b.created_at >= now() - interval '30 days') as answers_30d,
        (select max(b.created_at) from public.bids b where b.owner = p.id) as last_answer
      from public.profiles p
      left join auth.users u on u.id = p.id
    ) x
  ), '[]'::jsonb);
end $$;

revoke all on function public.admin_pros() from public, anon;
grant execute on function public.admin_pros() to authenticated;

-- Pedidos por cidade e bairro. p_days nulo = desde o início.
create or replace function public.admin_places(p_days int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  since timestamptz := case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => greatest(1, least(p_days, 3650))) end;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    with r as (
      select
        public.norm(r.city) as ck,
        coalesce(nullif(trim(r.city), ''), 'Sem cidade') as city,
        public.norm(r.neighborhood) as nk,
        coalesce(nullif(trim(r.neighborhood), ''), 'Sem bairro') as neighborhood,
        case
          when r.status = 'aceito' then 'fechado'
          when r.status = 'cancelado' then 'cancelado'
          when r.expires_at < now() then 'sem_escolha'
          else 'aberto'
        end as st
      from public.booking_requests r
      where r.service_id is not null and r.created_at >= since
    ),
    hoods as (
      select ck, nk, min(neighborhood) as neighborhood,
        count(*) as total,
        count(*) filter (where st = 'aberto') as abertos,
        count(*) filter (where st = 'fechado') as fechados,
        count(*) filter (where st in ('cancelado', 'sem_escolha')) as perdidos
      from r group by ck, nk
    ),
    cities as (
      select ck, min(city) as city,
        count(*) as total,
        count(*) filter (where st = 'aberto') as abertos,
        count(*) filter (where st = 'fechado') as fechados,
        count(*) filter (where st in ('cancelado', 'sem_escolha')) as perdidos
      from r group by ck
    )
    select jsonb_agg(jsonb_build_object(
      'city', c.city,
      'total', c.total,
      'abertos', c.abertos,
      'fechados', c.fechados,
      'perdidos', c.perdidos,
      'pros', (select count(*) from public.profiles p where p.name <> '' and public.norm(p.city) = c.ck and public.plan_active(p)),
      'neighborhoods', (
        select jsonb_agg(jsonb_build_object('name', h.neighborhood, 'total', h.total, 'abertos', h.abertos, 'fechados', h.fechados, 'perdidos', h.perdidos)
                         order by h.total desc, h.neighborhood)
        from hoods h where h.ck = c.ck)
    ) order by c.total desc, c.city)
    from cities c
  ), '[]'::jsonb);
end $$;

revoke all on function public.admin_places(int) from public, anon;
grant execute on function public.admin_places(int) to authenticated;
