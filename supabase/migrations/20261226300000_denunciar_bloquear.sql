-- Denunciar e bloquear pessoas. O bloqueio vale entre uma diarista e uma cliente (pelo celular do pedido
-- ou pela conta) ou entre duas diaristas. A denúncia vai para o painel e para o e-mail da equipe.
set search_path to public, extensions;

create table if not exists public.person_blocks (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  -- A diarista do par. Quando é diarista com diarista, é quem bloqueou.
  pro_id uuid not null references public.profiles (id) on delete cascade,
  by_side text not null check (by_side in ('diarista', 'cliente')),
  phone_key text,
  -- Sem ligação com a conta: apagar a conta não pode desfazer o bloqueio que a diarista fez.
  client_user uuid,
  -- Pedido em que a cliente bloqueou. Só por ele (ou pela conta) ela vê e desfaz: o celular sozinho não prova quem é.
  request_id uuid references public.booking_requests (id) on delete set null,
  other_pro uuid references public.profiles (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 80),
  check (phone_key is not null or client_user is not null or other_pro is not null)
);
create index if not exists person_blocks_pro on public.person_blocks (pro_id);
create index if not exists person_blocks_other on public.person_blocks (other_pro) where other_pro is not null;
create index if not exists person_blocks_user on public.person_blocks (client_user) where client_user is not null;
create index if not exists person_blocks_request on public.person_blocks (request_id) where request_id is not null;
create index if not exists person_blocks_phone on public.person_blocks (phone_key) where phone_key is not null;
alter table public.person_blocks enable row level security;
revoke all on public.person_blocks from anon, authenticated;

create table if not exists public.person_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  reporter_side text not null check (reporter_side in ('diarista', 'cliente', 'visitante')),
  reporter_key text not null default '',
  reporter_name text not null default '',
  reporter_phone text not null default '',
  target_side text not null check (target_side in ('diarista', 'cliente')),
  target_pro uuid references public.profiles (id) on delete set null,
  target_name text not null default '',
  target_phone text not null default '',
  request_id uuid references public.booking_requests (id) on delete set null,
  reason text not null check (reason in ('ofensa', 'assedio', 'discriminacao', 'golpe', 'conteudo', 'outro')),
  note text not null default '' check (char_length(note) <= 500),
  solved_at timestamptz,
  outcome text not null default '' check (char_length(outcome) <= 200)
);
create index if not exists person_reports_open on public.person_reports (created_at desc) where solved_at is null;
create index if not exists person_reports_key on public.person_reports (reporter_key, created_at);
create index if not exists person_reports_target on public.person_reports (target_pro) where target_pro is not null;
create index if not exists person_reports_request on public.person_reports (request_id) where request_id is not null;
alter table public.person_reports enable row level security;
revoke all on public.person_reports from anon, authenticated;

-- ---------- Quem está bloqueado ----------

create or replace function public.is_blocked(p_pro uuid, p_phone text, p_user uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.person_blocks k
    where k.pro_id = p_pro and k.other_pro is null
      and ((k.phone_key is not null and k.phone_key = public.phone_key(p_phone)) or (k.client_user is not null and k.client_user = p_user)));
$$;

create or replace function public.pros_blocked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.person_blocks k where (k.pro_id = p_a and k.other_pro = p_b) or (k.pro_id = p_b and k.other_pro = p_a));
$$;

-- Ver e responder pedidos: a trava entra nas duas funções que decidem quem vê o quê.
create or replace function public.request_visible_to(r public.booking_requests, p public.profiles)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select (not public.request_group_only(r) or public.in_building_group(p.id, r.partner_id))
    and not public.is_blocked(p.id, r.phone, r.client_user);
$$;

create or replace function public.request_invited(p_request uuid, p_profile uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select (exists (select 1 from public.request_nudges n where n.request_id = p_request and n.profile_id = p_profile)
      or exists (select 1 from public.request_mails m where m.request_id = p_request and m.profile_id = p_profile))
    and not exists (select 1 from public.booking_requests r where r.id = p_request and public.is_blocked(p_profile, r.phone, r.client_user));
$$;

-- Rede de segurança para os outros caminhos (painel, pedido direto, diarista fixa, passar para amiga).
create or replace function public.guard_blocked_bid()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status <> 'ativo' or not exists (select 1 from public.booking_requests r where r.id = new.request_id and public.is_blocked(new.owner, r.phone, r.client_user)) then
    return new;
  end if;
  if tg_op = 'INSERT' then raise exception 'pessoas_bloqueadas'; end if;
  new.status := 'retirado';
  return new;
end $$;
drop trigger if exists bids_blocked on public.bids;
create trigger bids_blocked before insert or update of status on public.bids for each row execute function public.guard_blocked_bid();

create or replace function public.guard_blocked_direct()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.direct_to is not null and (tg_op = 'INSERT' or new.direct_to is distinct from old.direct_to)
     and public.is_blocked(new.direct_to, new.phone, new.client_user) then
    raise exception 'diarista_indisponivel';
  end if;
  return new;
end $$;
drop trigger if exists requests_blocked_direct on public.booking_requests;
create trigger requests_blocked_direct before insert or update of direct_to on public.booking_requests for each row execute function public.guard_blocked_direct();

create or replace function public.guard_blocked_fixed()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.is_blocked(new.owner, new.phone, new.client_user) then raise exception 'diarista_indisponivel'; end if;
  return new;
end $$;
drop trigger if exists fixed_blocked on public.fixed_plans;
create trigger fixed_blocked before insert on public.fixed_plans for each row execute function public.guard_blocked_fixed();

create or replace function public.guard_blocked_transfer()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.pros_blocked(new.from_pro, new.to_pro) or exists (
    select 1 from public.jobs j left join public.booking_requests r on r.id = j.request_id
    where j.id = new.job_id and public.is_blocked(new.to_pro, coalesce(nullif(j.client_phone, ''), r.phone), r.client_user)) then
    raise exception 'amiga_indisponivel';
  end if;
  return new;
end $$;
drop trigger if exists transfers_blocked on public.job_transfers;
create trigger transfers_blocked before insert on public.job_transfers for each row execute function public.guard_blocked_transfer();

create or replace function public.guard_blocked_friend()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if public.pros_blocked(new.requester, new.addressee) then raise exception 'amiga_nao_encontrada'; end if;
  return new;
end $$;
drop trigger if exists friends_blocked on public.pro_friends;
create trigger friends_blocked before insert on public.pro_friends for each row execute function public.guard_blocked_friend();

-- ---------- Bloquear ----------

create or replace function public.block_pair(p_pro uuid, p_phone text, p_user uuid, p_side text, p_name text, p_request uuid default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  k text := nullif(public.phone_key(p_phone), '');
  f record;
begin
  if char_length(coalesce(k, '')) < 8 then k := null; end if;
  if k is null and p_user is null then raise exception 'bloqueio_sem_celular'; end if;
  perform pg_advisory_xact_lock(hashtext('bloqueio:' || p_pro));
  if not exists (select 1 from public.person_blocks b where b.pro_id = p_pro and b.by_side = p_side and b.other_pro is null
                 and b.phone_key is not distinct from k and b.client_user is not distinct from p_user
                 and (p_side = 'diarista' or b.request_id is not distinct from p_request)) then
    insert into public.person_blocks (pro_id, by_side, phone_key, client_user, name, request_id)
    values (p_pro, p_side, k, p_user, left(trim(coalesce(p_name, '')), 80), case when p_side = 'cliente' then p_request end);
  end if;
  -- Preços ainda sem resposta saem da tela da cliente, e o pedido direto fica livre para abrir a todas.
  update public.bids b set status = 'retirado', updated_at = now()
    from public.booking_requests r
    where b.request_id = r.id and b.owner = p_pro and b.status = 'ativo' and r.status = 'aberto'
      and public.is_blocked(p_pro, r.phone, r.client_user);
  update public.booking_requests r set direct_declined_at = now()
    where r.direct_to = p_pro and r.status = 'aberto' and r.direct_declined_at is null and public.is_blocked(p_pro, r.phone, r.client_user);
  -- A combinação de diarista fixa também acaba. Faxina avulsa já marcada continua até alguém cancelar.
  for f in select x.id from public.fixed_plans x where x.owner = p_pro and x.status in ('convite', 'ativa') and public.is_blocked(p_pro, x.phone, x.client_user) loop
    perform public.fixed_end(f.id, p_side);
  end loop;
end $$;

create or replace function public.block_pro_pair(p_other uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare me uuid := auth.uid();
begin
  if not exists (select 1 from public.person_blocks where pro_id = me and other_pro = p_other) then
    insert into public.person_blocks (pro_id, by_side, other_pro, name)
    select me, 'diarista', o.id, left(o.name, 80) from public.profiles o where o.id = p_other;
  end if;
  delete from public.pro_friends where (requester = me and addressee = p_other) or (requester = p_other and addressee = me);
  update public.job_transfers set status = 'cancelada', answered_at = now()
    where status = 'pendente' and ((from_pro = me and to_pro = p_other) or (from_pro = p_other and to_pro = me));
end $$;

-- ---------- Denunciar ----------

create or replace function public.save_report(p_side text, p_key text, p_name text, p_phone text, p_target_side text, p_target_pro uuid,
  p_target_name text, p_target_phone text, p_request uuid, p_reason text, p_note text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v uuid; a record; who text;
begin
  if coalesce(p_reason, '') not in ('ofensa', 'assedio', 'discriminacao', 'golpe', 'conteudo', 'outro') then raise exception 'denuncia_motivo'; end if;
  perform pg_advisory_xact_lock(hashtext('denuncia:' || p_key));
  if (select count(*) from public.person_reports where reporter_key = p_key and created_at > now() - interval '1 day') >= 10 then raise exception 'denuncia_limite'; end if;
  if p_side = 'visitante' and (select count(*) from public.person_reports where reporter_side = 'visitante' and created_at > now() - interval '1 day') >= 60 then raise exception 'denuncia_limite'; end if;
  insert into public.person_reports (reporter_side, reporter_key, reporter_name, reporter_phone, target_side, target_pro, target_name, target_phone, request_id, reason, note)
  values (p_side, p_key, coalesce(trim(p_name), ''), coalesce(p_phone, ''), p_target_side, p_target_pro, coalesce(trim(p_target_name), ''), coalesce(p_target_phone, ''),
          p_request, p_reason, left(trim(coalesce(p_note, '')), 500))
  returning id into v;
  who := public.first_name(coalesce(nullif(trim(p_target_name), ''), 'uma pessoa'));
  perform public.enqueue_email('admin_denuncia', v::text, public.admin_inbox(), jsonb_build_object('denunciada', coalesce(trim(p_target_name), ''), 'lado', p_target_side,
    'quem', coalesce(trim(p_name), ''), 'quem_lado', p_side, 'motivo', p_reason, 'relato', left(trim(coalesce(p_note, '')), 500)));
  for a in select user_id from public.admins where user_id is not null loop
    perform public.push_queue('denuncia', a.user_id, null, 'Nova denúncia sobre ' || who, 'Toque para ler e decidir.', '/admin#dia', 'denuncia-' || v);
  end loop;
  perform public.push_kick();
end $$;

-- Cliente, com o link do pedido: sobre uma diarista que respondeu, foi escolhida ou recebeu o pedido direto.
create or replace function public.client_flag_pro(p_id uuid, p_token uuid, p_slug text, p_reason text, p_note text, p_block boolean)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare r public.booking_requests; p public.profiles;
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token;
  if not found then raise exception 'nao_encontrado'; end if;
  select * into p from public.profiles where slug = lower(p_slug) and name <> '';
  if not found or not (r.owner is not distinct from p.id or r.direct_to is not distinct from p.id
     or exists (select 1 from public.bids b where b.request_id = r.id and b.owner = p.id)
     or exists (select 1 from public.jobs j where j.request_id = r.id and j.owner = p.id)) then raise exception 'nao_encontrado'; end if;
  if p_reason is null and not coalesce(p_block, false) then raise exception 'denuncia_motivo'; end if;
  if p_reason is not null then
    perform public.save_report('cliente', 'tel:' || public.phone_key(r.phone), r.name, r.phone, 'diarista', p.id, p.name, p.phone, r.id, p_reason, p_note);
  end if;
  if p_block then perform public.block_pair(p.id, r.phone, r.client_user, 'cliente', public.first_name(p.name), r.id); end if;
  return true;
end $$;

-- Diarista: sobre a cliente de um pedido, de uma faxina ou da lista dela, ou sobre outra diarista (amiga).
create or replace function public.pro_flag(p_kind text, p_ref uuid, p_reason text, p_note text, p_block boolean)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare
  me public.profiles;
  r public.booking_requests;
  o public.profiles;
  c_name text;
  c_phone text;
begin
  select * into me from public.profiles where id = auth.uid() and name <> '';
  if not found then raise exception 'sem_perfil'; end if;
  if p_reason is null and not coalesce(p_block, false) then raise exception 'denuncia_motivo'; end if;
  if p_kind = 'amiga' then
    select * into o from public.profiles where id = p_ref and id <> me.id;
    if not found or not (exists (select 1 from public.pro_friends f where (f.requester = me.id and f.addressee = o.id) or (f.requester = o.id and f.addressee = me.id))) then
      raise exception 'nao_encontrado';
    end if;
    if p_reason is not null then
      perform public.save_report('diarista', 'pro:' || me.id, me.name, me.phone, 'diarista', o.id, o.name, o.phone, null, p_reason, p_note);
    end if;
    if p_block then perform public.block_pro_pair(o.id); end if;
    return true;
  end if;
  if p_kind = 'pedido' then
    select * into r from public.booking_requests where id = p_ref;
    -- Só pedido que ela vê na lista ou em que já respondeu. Quem já bloqueou também pode denunciar.
    if not found or not (
      exists (select 1 from public.bids b where b.request_id = r.id and b.owner = me.id)
      or r.direct_to is not distinct from me.id
      or exists (select 1 from public.jobs j where j.request_id = r.id and j.owner = me.id)
      or (r.created_at > now() - interval '40 days' and r.direct_to is null and public.pro_covers(me, r.city) and (not public.request_group_only(r) or public.in_building_group(me.id, r.partner_id)))
    ) then raise exception 'nao_encontrado'; end if;
    c_name := r.name; c_phone := r.phone;
  elsif p_kind = 'faxina' then
    select j.client_name, j.client_phone into c_name, c_phone from public.jobs j where j.id = p_ref and j.owner = me.id;
    if not found then raise exception 'nao_encontrado'; end if;
    select b.* into r from public.booking_requests b join public.jobs j on j.request_id = b.id where j.id = p_ref;
  elsif p_kind = 'cliente' then
    select c.name, c.phone into c_name, c_phone from public.clients c where c.id = p_ref and c.owner = me.id;
    if not found then raise exception 'nao_encontrado'; end if;
  else
    raise exception 'nao_encontrado';
  end if;
  if p_reason is not null then
    perform public.save_report('diarista', 'pro:' || me.id, me.name, me.phone, 'cliente', null, c_name, c_phone, r.id, p_reason, p_note);
  end if;
  if p_block then perform public.block_pair(me.id, c_phone, r.client_user, 'diarista', public.first_name(c_name)); end if;
  return true;
end $$;

-- Página pública da diarista: qualquer pessoa denuncia; para bloquear, precisa ter conta.
create or replace function public.page_flag_pro(p_slug text, p_reason text, p_note text, p_block boolean)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare p public.profiles; me public.profiles; c public.client_accounts;
begin
  select * into p from public.profiles where slug = lower(p_slug) and name <> '';
  if not found then raise exception 'nao_encontrado'; end if;
  if p_reason is null and not coalesce(p_block, false) then raise exception 'denuncia_motivo'; end if;
  if p_block and (auth.uid() is null or auth.uid() = p.id) then raise exception 'bloqueio_sem_conta'; end if;
  if auth.uid() is not null then
    select * into me from public.profiles where id = auth.uid() and name <> '';
    select * into c from public.client_accounts where id = auth.uid();
  end if;
  if p_reason is not null then
    -- Sem conta não dá para saber quem é: o limite do dia é por perfil denunciado.
    perform public.save_report(case when me.id is not null then 'diarista' when auth.uid() is not null then 'cliente' else 'visitante' end,
      case when auth.uid() is not null then 'conta:' || auth.uid() else 'pagina:' || p.id end,
      coalesce(me.name, c.name, ''), coalesce(me.phone, c.phone, ''), 'diarista', p.id, p.name, p.phone, null, p_reason, p_note);
  end if;
  if p_block then
    if me.id is not null then perform public.block_pro_pair(p.id);
    else perform public.block_pair(p.id, null, auth.uid(), 'cliente', public.first_name(p.name)); end if;
  end if;
  return true;
end $$;

-- ---------- Ver e desfazer bloqueios ----------

create or replace function public.my_blocks(p_id uuid default null, p_token uuid default null)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare r public.booking_requests;
begin
  if p_id is not null then
    select * into r from public.booking_requests where id = p_id and client_token = p_token;
    if not found then raise exception 'nao_encontrado'; end if;
  elsif auth.uid() is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'kind', case when k.by_side = 'cliente' or k.other_pro is not null then 'diarista' else 'cliente' end, 'created_at', k.created_at) order by k.created_at desc)
    from public.person_blocks k
    where case when p_id is not null then k.by_side = 'cliente' and k.request_id = r.id
               else (k.by_side = 'diarista' and k.pro_id = auth.uid()) or (k.by_side = 'cliente' and (k.client_user = auth.uid()
        or exists (select 1 from public.booking_requests q where q.id = k.request_id and q.client_user = auth.uid()))) end
  ), '[]'::jsonb);
end $$;

create or replace function public.unblock_person(p_block uuid, p_id uuid default null, p_token uuid default null)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare r public.booking_requests;
begin
  if p_id is not null then
    select * into r from public.booking_requests where id = p_id and client_token = p_token;
    if not found then raise exception 'nao_encontrado'; end if;
    delete from public.person_blocks k where k.id = p_block and k.by_side = 'cliente' and k.request_id = r.id;
  else
    delete from public.person_blocks k where k.id = p_block
      and ((k.by_side = 'diarista' and k.pro_id = auth.uid()) or (k.by_side = 'cliente' and (k.client_user = auth.uid()
        or exists (select 1 from public.booking_requests q where q.id = k.request_id and q.client_user = auth.uid()))));
  end if;
  return found;
end $$;

-- ---------- Painel ----------

create or replace function public.admin_reports(p_solved boolean default false)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select d.id, d.created_at, d.reporter_side, d.reporter_name, d.reporter_phone, d.target_side, d.target_pro, d.target_name, d.target_phone, d.reason, d.note, d.solved_at, d.outcome,
      p.slug as target_slug, p.blocked_at is not null as target_suspended,
      d.target_side = 'cliente' and exists (select 1 from public.blocked_phones b where b.phone_key = public.phone_key_of(d.target_phone)) as target_phone_blocked,
      (select count(*) from public.person_reports o where o.id <> d.id and (o.target_pro = d.target_pro
         or (d.target_side = 'cliente' and o.target_side = 'cliente' and public.phone_key(d.target_phone) <> '' and public.phone_key(o.target_phone) = public.phone_key(d.target_phone)))) as others,
      case when r.id is not null then '/pedido/' || r.id || '?t=' || r.client_token end as request_path
    from public.person_reports d
    left join public.profiles p on p.id = d.target_pro
    left join public.booking_requests r on r.id = d.request_id
    where (d.solved_at is not null) = coalesce(p_solved, false)
    order by d.created_at desc limit 80) x), '[]'::jsonb);
end $$;

create or replace function public.admin_report_done(p_id uuid, p_outcome text)
returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  update public.person_reports set solved_at = now(), outcome = left(trim(coalesce(p_outcome, '')), 200) where id = p_id and solved_at is null;
  return found;
end $$;

-- ---------- Aviso de dia livre: quem bloqueou (ou foi bloqueada) não recebe ----------

CREATE OR REPLACE FUNCTION public.free_day_tell(p_date date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p public.profiles; w public.free_watch; n integer := 0; t time := (now() at time zone 'America/Sao_Paulo')::time;
begin
  select * into p from public.profiles where id = auth.uid() and name <> '' for update;
  if p.id is null or coalesce(p.slug, '') = '' then raise exception 'sem_perfil'; end if;
  if not public.plan_active(p) then raise exception 'plano_pausado'; end if;
  if p_date is null or p_date <= public.today_br() or p_date > public.today_br() + 7 then raise exception 'dia_livre_invalido'; end if;
  if exists (select 1 from public.free_days where owner = p.id and date = p_date and told > 0) then raise exception 'dia_ja_avisado'; end if;
  if not public.pro_free_on(p, p_date) or exists (select 1 from public.jobs j where j.owner = p.id and j.date = p_date and j.status in ('esperando', 'confirmada')) then
    raise exception 'dia_com_faxina';
  end if;
  if (select count(*) from public.free_days where owner = p.id and told > 0 and created_at > now() - interval '7 days') >= 3 then raise exception 'muitos_dias_livres'; end if;
  -- Ninguém avisado não conta: ela pode tentar de novo mais tarde.
  insert into public.free_days (owner, date) values (p.id, p_date) on conflict (owner, date) do update set created_at = now();
  for w in
    select f.* from public.free_watch f
    where f.is_on and (f.last_sent is null or f.last_sent < now() - interval '3 days')
      and public.pro_serves(p, f.city, f.neighborhood)
      and f.email is distinct from public.user_email(p.id)
      and not exists (select 1 from public.email_optout o where o.email = f.email)
      and not exists (
        select 1 from public.person_blocks k join public.booking_requests x on (x.client_user = k.client_user or public.phone_key(x.phone) = k.phone_key)
        where k.pro_id = p.id and k.other_pro is null and lower(public.request_client_email(x.id)) = f.email)
      -- Quem já tem faxina ou pedido aberto para o dia não precisa do aviso.
      and not exists (
        select 1 from public.booking_requests r left join public.jobs j on j.request_id = r.id
        where r.date = p_date and lower(public.request_client_email(r.id)) = f.email
          and (r.status = 'aberto' or j.status in ('esperando', 'confirmada')))
    -- Primeiro quem já teve faxina com ela, depois quem está há mais tempo sem aviso.
    order by exists (select 1 from public.jobs j where j.owner = p.id and j.status = 'paga' and j.request_id is not null
      and lower(public.request_client_email(j.request_id)) = f.email) desc, f.last_sent nulls first, f.on_at
    limit 40
  loop
    update public.free_watch set last_sent = now() where email = w.email;
    perform public.enqueue_email('dia_livre', p.id || ':' || p_date, w.email, jsonb_build_object('primeiro', w.name, 'diarista', public.first_name(p.name),
      'slug', p.slug, 'data', p_date, 'bairro', w.neighborhood, 'codigo', w.code));
    if w.request_id is not null and t between time '08:00' and time '21:30' then
      perform public.push_queue('dia_livre', null, w.request_id, public.first_name(p.name) || ' está livre ' || public.day_text(p_date),
        'Atende o seu bairro. Toque para pedir a faxina.', '/pedir?diarista=' || p.slug || '&dia=' || p_date, 'livre-' || p.id);
    end if;
    n := n + 1;
  end loop;
  update public.free_days set told = n where owner = p.id and date = p_date;
  if n > 0 then perform public.push_kick(); end if;
  return n;
end $function$;

revoke all on function public.guard_blocked_bid() from public, anon, authenticated;
revoke all on function public.guard_blocked_direct() from public, anon, authenticated;
revoke all on function public.guard_blocked_fixed() from public, anon, authenticated;
revoke all on function public.guard_blocked_transfer() from public, anon, authenticated;
revoke all on function public.guard_blocked_friend() from public, anon, authenticated;
revoke all on function public.is_blocked(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.pros_blocked(uuid, uuid) from public, anon, authenticated;
revoke all on function public.block_pair(uuid, text, uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.block_pro_pair(uuid) from public, anon, authenticated;
revoke all on function public.save_report(text, text, text, text, text, uuid, text, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.client_flag_pro(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.client_flag_pro(uuid, uuid, text, text, text, boolean) to anon, authenticated;
revoke all on function public.page_flag_pro(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.page_flag_pro(text, text, text, boolean) to anon, authenticated;
revoke all on function public.my_blocks(uuid, uuid) from public, anon, authenticated;
grant execute on function public.my_blocks(uuid, uuid) to anon, authenticated;
revoke all on function public.unblock_person(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.unblock_person(uuid, uuid, uuid) to anon, authenticated;
revoke all on function public.pro_flag(text, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.pro_flag(text, uuid, text, text, boolean) to authenticated;
revoke all on function public.admin_reports(boolean) from public, anon, authenticated;
grant execute on function public.admin_reports(boolean) to authenticated;
revoke all on function public.admin_report_done(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_report_done(uuid, text) to authenticated;

-- Denúncia fica guardada por 1 ano, para reconhecer quem repete. Depois some.
select cron.schedule('lustrei-denuncias', '17 6 * * *', $$delete from public.person_reports where created_at < now() - interval '1 year'$$);
