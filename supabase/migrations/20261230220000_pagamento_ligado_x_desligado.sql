-- Painel: compara os pedidos com o pagamento pelo app ligado e desligado.
-- 1) Guarda cada mudança das chaves do painel (só nome da chave, valor e hora).
create table if not exists public.setting_log (
  id bigint generated always as identity primary key,
  key text not null,
  value int not null,
  at timestamptz not null default now()
);
alter table public.setting_log enable row level security;
revoke all on public.setting_log from anon, authenticated;
create index if not exists setting_log_key_at on public.setting_log (key, at desc);

create or replace function public.log_setting() returns trigger
language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'UPDATE' then
    if new.value is not distinct from old.value then return new; end if;
  end if;
  insert into public.setting_log (key, value) values (new.key, new.value);
  return new;
end $f$;
revoke all on function public.log_setting() from public, anon, authenticated;
drop trigger if exists app_settings_log on public.app_settings;
create trigger app_settings_log after insert or update on public.app_settings for each row execute function public.log_setting();

-- O que já se sabe do passado: direto até a publicação da chave em 29/12 à noite (hora aproximada), e desligada uma hora depois.
insert into public.setting_log (key, value, at)
select v.key, v.value, v.at from (values ('pay_in_app', 0, timestamptz '2026-01-01 00:00+00'), ('pay_in_app', 1, timestamptz '2026-12-30 02:45+00'), ('pay_in_app', 0, timestamptz '2026-12-30 03:47:44+00')) v(key, value, at)
where not exists (select 1 from public.setting_log l where l.key = 'pay_in_app' and l.at < timestamptz '2026-12-30 04:00+00');
insert into public.setting_log (key, value, at)
select s.key, s.value, s.updated_at from public.app_settings s
where s.key = 'pay_in_app' and s.value <> (select l.value from public.setting_log l where l.key = 'pay_in_app' order by l.at desc, l.id desc limit 1);

-- 2) O quadro. Só o painel lê.
create or replace function public.admin_pay_compare() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $f$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (
    with base as (
      select r.created_at, public.request_is_open(r) as open,
        coalesce((select min(j.created_at) from public.jobs j where j.request_id = r.id), r.expires_at) as ended,
        exists (select 1 from public.bids b where b.request_id = r.id) as priced,
        (r.status = 'aceito' or exists (select 1 from public.jobs j where j.request_id = r.id)) as closed,
        (exists (select 1 from public.faxina_payments f where f.request_id = r.id) or exists (select 1 from public.faxina_payments_old f where f.request_id = r.id)) as opened,
        (exists (select 1 from public.faxina_payments f where f.request_id = r.id and f.paid_at is not null) or exists (select 1 from public.faxina_payments_old f where f.request_id = r.id and f.paid_at is not null)) as paid
      from public.booking_requests r
      where coalesce(r.source, '') <> 'teste' and r.business_id is null and r.plan_id is null
        and not exists (select 1 from public.express_searches e where e.request_id = r.id)
      union all
      select e.created_at, public.express_open(e), coalesce(e.ended_at, e.expires_at),
        exists (select 1 from public.express_offers o where o.search_id = e.id and o.status <> 'recusada'),
        e.request_id is not null,
        exists (select 1 from public.express_payments p where p.search_id = e.id),
        exists (select 1 from public.express_payments p where p.search_id = e.id and p.status <> 'pendente')
      from public.express_searches e
    ), marked as (
      select b.*,
        (select l.value from public.setting_log l where l.key = 'pay_in_app' and l.at <= b.created_at order by l.at desc, l.id desc limit 1) = 1 as was_on,
        exists (select 1 from public.setting_log l where l.key = 'pay_in_app' and l.at > b.created_at and l.at <= least(b.ended, now())) as mixed
      from base b
    ), side as (
      select g.side, count(m.*) filter (where not m.open) as requests, count(m.*) filter (where not m.open and m.priced) as priced,
        count(m.*) filter (where not m.open and m.closed) as closed, count(m.*) filter (where not m.open and m.opened) as opened,
        count(m.*) filter (where not m.open and m.paid) as paid, count(m.*) filter (where m.open) as waiting
      from (values (true), (false)) g(side) left join marked m on m.was_on = g.side and not m.mixed
      group by g.side
    )
    select jsonb_build_object(
      'on', (select to_jsonb(s) - 'side' from side s where s.side),
      'off', (select to_jsonb(s) - 'side' from side s where not s.side),
      'mixed', (select count(*) from marked m where m.mixed),
      'changes', coalesce((select jsonb_agg(jsonb_build_object('on', x.value = 1, 'at', x.at) order by x.at desc) from
        (select l.value, l.at from public.setting_log l where l.key = 'pay_in_app' and l.at > timestamptz '2026-02-01' order by l.at desc limit 10) x), '[]'::jsonb),
      'stopped', coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc) from (
        select f.id, public.first_name(r.name) as client, r.phone, r.date, f.price, f.method, f.created_at as at, public.request_is_open(r) as open, false as express
        from public.faxina_payments f join public.booking_requests r on r.id = f.request_id
        where f.status = 'pendente' and r.status <> 'aceito' and f.created_at < now() - interval '30 minutes' and f.created_at > now() - interval '60 days'
        union all
        select e.id, public.first_name(p.contact ->> 'name'), coalesce(p.contact ->> 'phone', e.phone), e.date, p.price, p.method, p.created_at, public.express_open(e), true
        from public.express_payments p join public.express_searches e on e.id = p.search_id
        where p.status = 'pendente' and e.request_id is null and p.created_at < now() - interval '30 minutes' and p.created_at > now() - interval '60 days'
        order by 7 desc limit 50) x), '[]'::jsonb)));
end $f$;
revoke all on function public.admin_pay_compare() from public, anon;
grant execute on function public.admin_pay_compare() to authenticated;
select 'Pronto' as resultado;
