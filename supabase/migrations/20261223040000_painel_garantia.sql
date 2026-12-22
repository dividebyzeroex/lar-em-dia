-- Painel: mostra a garantia do primeiro mês de cada diarista.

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
        p.guarantee_status,
        p.guarantee_end,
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
