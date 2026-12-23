-- Fase 3a das parcerias: grupo de diaristas do prédio.
-- Cada parceiro com página dos moradores tem vagas (padrão 4). A diarista que atende o bairro
-- entra sozinha se houver vaga (ninguém do prédio aprova). Só a equipe do Lustrei remove
-- (faltas, problemas relatados) e muda o número de vagas. Cada diarista entra em até 5 prédios.

alter table public.partners add column if not exists group_slots int not null default 4 check (group_slots between 0 and 30);

create table if not exists public.building_pros (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  left_reason text check (left_reason in ('saiu', 'removida', 'plano')),
  removed_note text not null default ''
);
create unique index if not exists building_pros_active on public.building_pros (partner_id, profile_id) where left_at is null;
create index if not exists building_pros_profile on public.building_pros (profile_id) where left_at is null;
alter table public.building_pros enable row level security;

-- Próximos dias livres da diarista (dias de trabalho com horário sem faxina marcada), até 14 dias.
create or replace function public.pro_free_days(p public.profiles, p_days int default 14) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(to_char(d, 'YYYY-MM-DD') order by d), '[]'::jsonb)
  from (
    select d::date as d
    from generate_series((now() at time zone 'America/Sao_Paulo')::date + 1, (now() at time zone 'America/Sao_Paulo')::date + p_days, interval '1 day') d
    where extract(dow from d)::int = any (coalesce(p.work_days, '{}'))
      and (select count(*) from public.jobs j where j.owner = p.id and j.date = d::date and j.status <> 'cancelada')
          < greatest(jsonb_array_length(coalesce(p.slots, '[]'::jsonb)), 1)
    order by d
    limit 6
  ) s;
$$;

-- Prédios com vagas que a diarista pode ver (no bairro/cidade que ela atende).
create or replace function public.pro_buildings() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me public.profiles;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found then raise exception 'sem_perfil'; end if;
  return jsonb_build_object(
    'mine', (select count(*) from public.building_pros where profile_id = me.id and left_at is null),
    'max', 5,
    'active', public.plan_active(me),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pa.id, 'name', pa.company_name, 'kind', pa.kind, 'city', pa.city, 'neighborhood', pa.neighborhood,
        'street', case when m.id is not null then pa.street else '' end,
        'code', pa.code,
        'slots', pa.group_slots,
        'taken', (select count(*) from public.building_pros b where b.partner_id = pa.id and b.left_at is null),
        'member', m.id is not null,
        'requests', (select count(*) from public.booking_requests r where r.partner_id = pa.id and r.created_at > now() - interval '30 days')
      ) order by (m.id is not null) desc, pa.company_name)
      from public.partners pa
      left join public.building_pros m on m.partner_id = pa.id and m.profile_id = me.id and m.left_at is null
      where pa.status = 'aprovado' and pa.residents_enabled and pa.neighborhood <> ''
        and (m.id is not null or public.pro_serves(me, pa.city, pa.neighborhood))
    ), '[]'::jsonb)
  );
end $$;
grant execute on function public.pro_buildings() to authenticated;

create or replace function public.pro_join_building(p_partner uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  pa public.partners;
  taken int;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found or me.name = '' then raise exception 'sem_perfil'; end if;
  if not public.plan_active(me) then raise exception 'predio_plano_inativo'; end if;
  select * into pa from public.partners where id = p_partner for update;  -- trava para duas não pegarem a mesma vaga
  if not found or pa.status <> 'aprovado' or not pa.residents_enabled then raise exception 'predio_nao_encontrado'; end if;
  if exists (select 1 from public.building_pros where partner_id = pa.id and profile_id = me.id and left_at is null) then
    return jsonb_build_object('ok', true, 'already', true);
  end if;
  if not public.pro_serves(me, pa.city, pa.neighborhood) then raise exception 'predio_fora_da_area'; end if;
  if (select count(*) from public.building_pros where profile_id = me.id and left_at is null) >= 5 then raise exception 'predio_limite'; end if;
  if exists (select 1 from public.building_pros where partner_id = pa.id and profile_id = me.id and left_reason = 'removida') then
    raise exception 'predio_removida';
  end if;
  select count(*) into taken from public.building_pros where partner_id = pa.id and left_at is null;
  if taken >= pa.group_slots then raise exception 'predio_sem_vaga'; end if;
  insert into public.building_pros (partner_id, profile_id) values (pa.id, me.id);
  if pa.email <> '' then
    perform public.enqueue_email('parceiro_diarista_no_predio', pa.id::text || ':' || me.id::text, pa.email,
      jsonb_build_object('empresa', pa.company_name, 'contato', public.first_name(pa.contact_name), 'diarista', public.first_name(me.name),
                         'vagas', pa.group_slots - taken - 1, 'codigo', pa.code));
  end if;
  return jsonb_build_object('ok', true, 'street', pa.street);
end $$;
grant execute on function public.pro_join_building(uuid) to authenticated;

create or replace function public.pro_leave_building(p_partner uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.building_pros set left_at = now(), left_reason = 'saiu'
  where partner_id = p_partner and profile_id = auth.uid() and left_at is null;
end $$;
grant execute on function public.pro_leave_building(uuid) to authenticated;

-- Equipe do Lustrei: remove uma diarista do grupo (ela não volta sozinha para esse prédio) e muda as vagas.
create or replace function public.admin_building_remove(p_partner uuid, p_profile uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.building_pros set left_at = now(), left_reason = 'removida', removed_note = left(coalesce(p_note, ''), 300)
  where partner_id = p_partner and profile_id = p_profile and left_at is null;
  if not found then raise exception 'predio_nao_encontrado'; end if;
end $$;

create or replace function public.admin_building_slots(p_partner uuid, p_slots int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if p_slots < 0 or p_slots > 30 then raise exception 'predio_vagas_invalidas'; end if;
  update public.partners set group_slots = p_slots where id = p_partner;
  if not found then raise exception 'parceiro_nao_encontrado'; end if;
end $$;

-- Equipe do Lustrei: libera de novo uma diarista removida de um prédio.
create or replace function public.admin_building_allow(p_partner uuid, p_profile uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.building_pros set left_reason = 'saiu' where partner_id = p_partner and profile_id = p_profile and left_reason = 'removida';
end $$;

revoke all on function public.admin_building_remove(uuid, uuid, text) from public, anon;
revoke all on function public.admin_building_slots(uuid, int) from public, anon;
revoke all on function public.admin_building_allow(uuid, uuid) from public, anon;
grant execute on function public.admin_building_remove(uuid, uuid, text) to authenticated;
grant execute on function public.admin_building_slots(uuid, int) to authenticated;
grant execute on function public.admin_building_allow(uuid, uuid) to authenticated;

-- Plano vencido há mais de 7 dias: a vaga é liberada (todo dia, junto com as comissões).
create or replace function public.building_release_inactive() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.building_pros b set left_at = now(), left_reason = 'plano'
  from public.profiles p
  where b.profile_id = p.id and b.left_at is null and not public.plan_active(p)
    and coalesce(p.paid_until::timestamptz, p.trial_ends_at, p.created_at) < now() - interval '7 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.building_release_inactive() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'lustrei-predios-vagas';
select cron.schedule('lustrei-predios-vagas', '23 11 * * *', 'select public.building_release_inactive()');

-- Página dos moradores: diaristas do prédio (com dias livres), depois as do bairro.
create or replace function public.partner_residents(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pa public.partners;
begin
  select * into pa from public.partners
  where code = lower(trim(coalesce(p_code, ''))) and status = 'aprovado' and residents_enabled;
  if not found then return null; end if;
  return jsonb_build_object(
    'code', pa.code, 'name', pa.company_name, 'kind', pa.kind, 'city', pa.city, 'neighborhood', pa.neighborhood, 'street', pa.street,
    'slots', pa.group_slots,
    'group', coalesce((
      select jsonb_agg(public.pro_card(p) || jsonb_build_object('from_partner', p.partner_id = pa.id, 'free_days', public.pro_free_days(p)) order by b.joined_at)
      from public.building_pros b join public.profiles p on p.id = b.profile_id
      where b.partner_id = pa.id and b.left_at is null and public.plan_active(p)
    ), '[]'::jsonb),
    'pros', coalesce((
      select jsonb_agg(card order by mine desc, rating desc nulls last, jobs desc, since)
      from (
        select public.pro_card(p) || jsonb_build_object('from_partner', p.partner_id = pa.id) as card,
               (p.partner_id = pa.id) as mine,
               (select avg(rating) from public.reviews r where r.owner = p.id) as rating,
               (select count(*) from public.jobs j where j.owner = p.id and j.status = 'paga') as jobs,
               p.created_at as since
        from public.profiles p
        where p.name <> '' and p.slug is not null and public.plan_active(p)
          and public.pro_serves(p, pa.city, pa.neighborhood)
          and not exists (select 1 from public.building_pros b where b.partner_id = pa.id and b.profile_id = p.id and b.left_at is null)
        order by 2 desc, 3 desc nulls last, 4 desc
        limit 30
      ) s
    ), '[]'::jsonb)
  );
end $$;

-- Painel do parceiro: mostra quem está no grupo do prédio (só o primeiro nome).
create or replace function public.partner_me() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pa public.partners;
begin
  select * into pa from public.partners where user_id = auth.uid();
  if not found then return null; end if;
  return jsonb_build_object(
    'id', pa.id, 'code', pa.code, 'kind', pa.kind, 'company_name', pa.company_name, 'contact_name', pa.contact_name,
    'cnpj', pa.cnpj, 'phone', pa.phone, 'email', pa.email, 'city', pa.city, 'pix_key', pa.pix_key,
    'status', pa.status, 'rate', pa.rate, 'rate_after10', pa.rate_after10, 'created_at', pa.created_at,
    'residents_enabled', pa.residents_enabled, 'neighborhood', pa.neighborhood, 'street', pa.street,
    'plan_price', public.setting_int('plan_price', 59),
    'residents', jsonb_build_object(
      'requests', (select count(*) from public.booking_requests where partner_id = pa.id),
      'booked', (select count(*) from public.booking_requests r where r.partner_id = pa.id and r.status = 'aceito'),
      'pros', (select count(*) from public.profiles p where p.name <> '' and public.plan_active(p) and pa.neighborhood <> '' and public.pro_serves(p, pa.city, pa.neighborhood)),
      'slots', pa.group_slots,
      'group', coalesce((select jsonb_agg(split_part(p.name, ' ', 1) order by b.joined_at)
                         from public.building_pros b join public.profiles p on p.id = b.profile_id
                         where b.partner_id = pa.id and b.left_at is null), '[]'::jsonb)
    ),
    'pros', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(split_part(p.name, ' ', 1), ''), 'Cadastro em andamento'),
        'since', p.partner_at,
        'stage', public.partner_pro_stage(p, c),
        'amount', c.amount,
        'release_at', c.release_at
      ) order by p.partner_at desc)
      from public.profiles p left join public.partner_commissions c on c.profile_id = p.id
      where p.partner_id = pa.id), '[]'::jsonb),
    'totals', jsonb_build_object(
      'aguardando', (select count(*) from public.partner_commissions where partner_id = pa.id and status = 'aguardando'),
      'liberado', coalesce((select sum(amount) from public.partner_commissions where partner_id = pa.id and status = 'liberada'), 0),
      'pago', coalesce((select sum(amount) from public.partner_payouts where partner_id = pa.id), 0),
      'pagantes', (select count(*) from public.partner_commissions where partner_id = pa.id and status in ('liberada', 'paga'))
    ),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'paid_at', paid_at) order by paid_at desc)
                         from public.partner_payouts where partner_id = pa.id), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_partners() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', pa.id, 'code', pa.code, 'kind', pa.kind, 'company_name', pa.company_name, 'cnpj', pa.cnpj,
      'contact_name', pa.contact_name, 'phone', pa.phone, 'email', pa.email, 'city', pa.city, 'pix_key', pa.pix_key,
      'status', pa.status, 'rate', pa.rate, 'rate_after10', pa.rate_after10, 'notes', pa.notes,
      'created_at', pa.created_at, 'approved_at', pa.approved_at,
      'residents_enabled', pa.residents_enabled, 'neighborhood', pa.neighborhood,
      'slots', pa.group_slots,
      'group', coalesce((select jsonb_agg(jsonb_build_object('profile_id', p.id, 'name', p.name, 'slug', p.slug, 'phone', p.phone, 'joined_at', b.joined_at) order by b.joined_at)
                         from public.building_pros b join public.profiles p on p.id = b.profile_id
                         where b.partner_id = pa.id and b.left_at is null), '[]'::jsonb),
      'removed', coalesce((select jsonb_agg(jsonb_build_object('profile_id', p.id, 'name', p.name, 'note', b.removed_note, 'at', b.left_at) order by b.left_at desc)
                         from public.building_pros b join public.profiles p on p.id = b.profile_id
                         where b.partner_id = pa.id and b.left_reason = 'removida'), '[]'::jsonb),
      'resident_requests', (select count(*) from public.booking_requests r where r.partner_id = pa.id),
      'pros', (select count(*) from public.profiles p where p.partner_id = pa.id),
      'paying', (select count(*) from public.partner_commissions c where c.partner_id = pa.id and c.status in ('aguardando', 'liberada', 'paga')),
      'waiting', (select count(*) from public.partner_commissions c where c.partner_id = pa.id and c.status = 'aguardando'),
      'to_pay', coalesce((select sum(amount) from public.partner_commissions c where c.partner_id = pa.id and c.status = 'liberada'), 0),
      'paid', coalesce((select sum(amount) from public.partner_payouts o where o.partner_id = pa.id), 0),
      'list', coalesce((
        select jsonb_agg(jsonb_build_object('name', p.name, 'slug', p.slug, 'since', p.partner_at, 'stage', public.partner_pro_stage(p, c), 'amount', c.amount, 'reason', c.cancel_reason) order by p.partner_at desc)
        from public.profiles p left join public.partner_commissions c on c.profile_id = p.id where p.partner_id = pa.id), '[]'::jsonb)
    ) order by (pa.status = 'pendente') desc, pa.created_at desc)
    from public.partners pa), '[]'::jsonb);
end $$;
