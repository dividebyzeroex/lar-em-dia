-- Segurança da diarista: uma pessoa de confiança acompanha as faxinas do dia por um link particular
-- (bairro, horário, chegou, saiu bem) e recebe e-mail se quiser. Botão de ajuda durante a faxina.

create table if not exists public.trusted_contacts (
  owner uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique default lower(replace(gen_random_uuid()::text, '-', '')),
  name text not null check (char_length(name) between 2 and 40),
  phone text not null check (char_length(phone) between 10 and 20),
  -- Quem escreve o e-mail é a própria pessoa, na página do link. Vazio: sem e-mail.
  email text not null default '' check (char_length(email) <= 120),
  email_changes integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.trusted_contacts enable row level security;
revoke all on public.trusted_contacts from public, anon, authenticated;

create table if not exists public.job_safety (
  job_id uuid primary key references public.jobs (id) on delete cascade,
  owner uuid not null references public.profiles (id) on delete cascade,
  left_at timestamptz,
  asked_at timestamptz,
  help_at timestamptz,
  help_ok_at timestamptz,
  help_ok_by text check (help_ok_by in ('diarista', 'equipe'))
);
create index if not exists job_safety_owner_idx on public.job_safety (owner);
create index if not exists job_safety_help_idx on public.job_safety (help_at) where help_at is not null and help_ok_at is null;
alter table public.job_safety enable row level security;
revoke all on public.job_safety from public, anon, authenticated;

/* Hora de Brasília, como "8:05". */
create or replace function public.clock_br(p timestamptz) returns text
language sql stable set search_path = public as $$ select to_char(p at time zone 'America/Sao_Paulo', 'FMHH24:MI') $$;

/* E-mail para a pessoa de confiança, se ela ligou os avisos. O endereço só vai no pedido de ajuda. */
create or replace function public.safety_mail(p_kind text, p_ref text, p_job uuid, p_extra jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare j public.jobs; c public.trusted_contacts; p public.profiles;
begin
  select * into j from public.jobs where id = p_job;
  select * into c from public.trusted_contacts where owner = j.owner;
  if c.owner is null or c.email = '' then return; end if;
  select * into p from public.profiles where id = j.owner;
  perform public.enqueue_email(p_kind, p_ref, c.email, jsonb_build_object('primeiro', public.first_name(c.name), 'diarista', public.first_name(p.name),
    'telefone', p.phone, 'bairro', coalesce(j.neighborhood, ''), 'inicio', j.start_time, 'fim', j.end_time, 'codigo', c.code) || p_extra);
end $$;

/* Diarista: a pessoa dela e a situação das faxinas de hoje e de ontem. */
create or replace function public.my_safety() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'contact', (select jsonb_build_object('name', name, 'phone', phone, 'code', code, 'email_on', email <> '') from public.trusted_contacts where owner = auth.uid()),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('job_id', s.job_id, 'left_at', s.left_at, 'help_at', case when s.help_ok_at is null then s.help_at end))
      from public.job_safety s join public.jobs j on j.id = s.job_id and j.owner = auth.uid() where s.owner = auth.uid() and j.date >= public.today_br() - 1), '[]'::jsonb));
$$;

create or replace function public.safety_set_contact(p_name text, p_phone text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_name text := left(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40); me public.profiles;
begin
  select * into me from public.profiles where id = auth.uid() and name <> '';
  if me.id is null then raise exception 'sem_acesso'; end if;
  if char_length(v_name) < 2 then raise exception 'confianca_nome'; end if;
  if char_length(public.digits(coalesce(p_phone, ''))) not in (11, 13) or char_length(trim(p_phone)) > 20 then raise exception 'telefone_invalido'; end if;
  if public.phone_key(p_phone) = public.phone_key(me.phone) then raise exception 'confianca_propria'; end if;
  -- Outra pessoa: o link antigo deixa de valer.
  delete from public.trusted_contacts where owner = me.id and public.phone_key(phone) <> public.phone_key(p_phone);
  insert into public.trusted_contacts (owner, name, phone) values (me.id, v_name, trim(p_phone))
  on conflict (owner) do update set name = excluded.name, phone = excluded.phone;
  return public.my_safety();
end $$;

create or replace function public.safety_remove_contact() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from public.trusted_contacts where owner = auth.uid();
  return found;
end $$;

/* A faxina é dela e é de hoje (ou virou a noite)? */
create or replace function public.safety_job(p_job uuid) returns public.jobs
language plpgsql stable security definer set search_path = public as $$
declare j public.jobs;
begin
  select * into j from public.jobs where id = p_job and owner = auth.uid();
  if not found then raise exception 'nao_encontrado'; end if;
  if j.date not between public.today_br() - 1 and public.today_br() or j.status in ('cancelada', 'falta') then raise exception 'faxina_fechada'; end if;
  return j;
end $$;

create or replace function public.safety_left(p_job uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j public.jobs := public.safety_job(p_job); s public.job_safety;
begin
  if j.arrived_at is null and j.status <> 'paga' then raise exception 'ainda_cedo'; end if;
  insert into public.job_safety as x (job_id, owner, left_at) values (j.id, j.owner, now())
  on conflict (job_id) do update set owner = excluded.owner, left_at = coalesce(x.left_at, excluded.left_at),
    help_ok_at = case when x.help_at is not null then coalesce(x.help_ok_at, now()) end, help_ok_by = case when x.help_at is not null then coalesce(x.help_ok_by, 'diarista') end
  returning * into s;
  perform public.safety_mail('seguranca_saiu', j.id::text, j.id, jsonb_build_object('hora', public.clock_br(s.left_at)));
  return public.my_safety();
end $$;

/* Pedido de ajuda: avisa a pessoa de confiança e a equipe na hora. */
create or replace function public.safety_help(p_job uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j public.jobs := public.safety_job(p_job); s public.job_safety; p public.profiles; v_ref text; a record;
begin
  perform pg_advisory_xact_lock(hashtext('ajuda:' || j.id));
  select * into s from public.job_safety where job_id = j.id;
  -- Já pediu há pouco e segue aberto: não repete os avisos.
  if s.help_at is not null and s.help_ok_at is null and s.help_at > now() - interval '5 minutes' then return public.my_safety(); end if;
  insert into public.job_safety (job_id, owner, help_at) values (j.id, j.owner, now())
  on conflict (job_id) do update set owner = excluded.owner, help_at = excluded.help_at, help_ok_at = null, help_ok_by = null;
  select * into p from public.profiles where id = j.owner;
  v_ref := j.id || ':' || floor(extract(epoch from now()))::bigint;
  perform public.safety_mail('seguranca_ajuda', v_ref, j.id, jsonb_build_object('hora', public.clock_br(now()), 'endereco', coalesce(j.address, '')));
  perform public.enqueue_email('admin_ajuda', v_ref, public.admin_inbox(), jsonb_build_object('diarista', p.name, 'telefone', p.phone, 'cliente', j.client_name,
    'telefone_cliente', j.client_phone, 'endereco', concat_ws(', ', nullif(j.address, ''), nullif(j.neighborhood, '')), 'hora', public.clock_br(now())));
  for a in select user_id from public.admins where user_id is not null loop
    perform public.push_queue('ajuda', a.user_id, null, public.first_name(p.name) || ' pediu ajuda', 'Faxina em ' || coalesce(nullif(j.neighborhood, ''), 'São Paulo') || '. Ligue agora.', '/admin#operar', 'ajuda-' || v_ref);
  end loop;
  perform public.push_kick();
  return public.my_safety();
end $$;

create or replace function public.safety_close(p_job uuid, p_by text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.job_safety;
begin
  update public.job_safety set help_ok_at = now(), help_ok_by = p_by where job_id = p_job and help_at is not null and help_ok_at is null returning * into s;
  if not found then return; end if;
  perform public.safety_mail('seguranca_tudo_bem', s.job_id || ':' || floor(extract(epoch from s.help_at))::bigint, s.job_id, jsonb_build_object('hora', public.clock_br(now()), 'por', p_by));
end $$;

create or replace function public.safety_ok(p_job uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare j public.jobs := public.safety_job(p_job);
begin
  perform public.safety_close(j.id, 'diarista');
  return public.my_safety();
end $$;

/* Página da pessoa de confiança. Só as faxinas de hoje, sem o nome da cliente.
   O endereço aparece apenas enquanto há um pedido de ajuda aberto. */
create or replace function public.safety_page(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('pro', public.first_name(p.name), 'phone', p.phone, 'name', public.first_name(c.name), 'email_on', c.email <> '',
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('neighborhood', coalesce(j.neighborhood, ''), 'start', j.start_time, 'end', j.end_time, 'arrived_at', j.arrived_at, 'left_at', s.left_at,
        'help_at', case when s.help_ok_at is null then s.help_at end, 'address', case when s.help_at is not null and s.help_ok_at is null then coalesce(j.address, '') end,
        'paid', j.status = 'paga',
        'late', j.arrived_at is null and j.status <> 'paga' and now() > ((j.date + j.start_time::time) at time zone 'America/Sao_Paulo') + interval '30 minutes') order by j.date, j.start_time)
      from public.jobs j left join public.job_safety s on s.job_id = j.id and s.owner = j.owner
      where j.owner = p.id and j.status not in ('cancelada', 'falta')
        and (j.date = public.today_br() or (j.date = public.today_br() - 1 and s.help_at is not null and s.help_ok_at is null))), '[]'::jsonb))
  from public.trusted_contacts c join public.profiles p on p.id = c.owner where c.code = lower(trim(coalesce(p_code, '')));
$$;

/* A pessoa liga (escrevendo o e-mail dela) ou desliga (vazio) os avisos. */
create or replace function public.safety_email(p_code text, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.trusted_contacts; v text := lower(trim(coalesce(p_email, ''))); p public.profiles;
begin
  select * into c from public.trusted_contacts where code = lower(trim(coalesce(p_code, ''))) for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if v = '' then update public.trusted_contacts set email = '' where owner = c.owner; return true; end if;
  if char_length(v) > 120 or v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalido'; end if;
  if v = c.email then return true; end if;
  if c.email_changes >= 8 then raise exception 'confianca_limite'; end if;
  update public.trusted_contacts set email = v, email_changes = email_changes + 1 where owner = c.owner;
  select * into p from public.profiles where id = c.owner;
  perform public.enqueue_email('seguranca_ligada', c.code, v, jsonb_build_object('primeiro', public.first_name(c.name), 'diarista', public.first_name(p.name), 'codigo', c.code));
  return true;
end $$;

/* Chegou: conta para a pessoa de confiança, quem quer que tenha marcado. */
create or replace function public.safety_arrived() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.arrived_at is not null and old.arrived_at is null and new.date = public.today_br() then
    perform public.safety_mail('seguranca_chegou', new.id::text, new.id, jsonb_build_object('hora', public.clock_br(new.arrived_at)));
  end if;
  return null;
exception when others then
  raise warning 'safety_arrived %: %', new.id, sqlerrm;
  return null;
end $$;
drop trigger if exists jobs_safety_arrived on public.jobs;
create trigger jobs_safety_arrived after update of arrived_at on public.jobs for each row execute function public.safety_arrived();

/* Uma hora depois do fim previsto sem marcar a saída: pergunta à diarista.
   Mais uma hora sem resposta: conta para a pessoa de confiança. */
create or replace function public.safety_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select j.id, j.owner, j.request_id, c.name, s.asked_at
    from public.jobs j join public.trusted_contacts c on c.owner = j.owner left join public.job_safety s on s.job_id = j.id
    where j.date >= (p_now at time zone 'America/Sao_Paulo')::date - 1 and j.arrived_at is not null and j.status in ('esperando', 'confirmada')
      and s.left_at is null and (s.help_at is null or s.help_ok_at is not null)
      and p_now >= ((j.date + j.end_time::time) at time zone 'America/Sao_Paulo') + interval '1 hour'
      and p_now <= ((j.date + j.end_time::time) at time zone 'America/Sao_Paulo') + interval '6 hours'
  loop
    begin
      if r.asked_at is null then
        insert into public.job_safety (job_id, owner, asked_at) values (r.id, r.owner, p_now) on conflict (job_id) do update set asked_at = excluded.asked_at;
        perform public.push_queue('saida', r.owner, null, 'Já saiu bem da faxina?', 'Toque para avisar ' || public.first_name(r.name) || ' que está tudo bem.', '/diarista/faxina/' || r.id, 'saida-' || r.id);
        perform public.enqueue_email('seguranca_pergunta', r.id::text, public.user_email(r.owner),
          jsonb_build_object('primeiro', (select public.first_name(name) from public.profiles where id = r.owner), 'confianca', public.first_name(r.name), 'faxina', r.id));
        n := n + 1;
      elsif r.asked_at < p_now - interval '55 minutes' and public.automation_first('sem_saida', r.id::text) then
        perform public.safety_mail('seguranca_sem_saida', r.id::text, r.id);
        n := n + 1;
      end if;
    exception when others then
      raise warning 'safety_tick %: %', r.id, sqlerrm;
    end;
  end loop;
  if n > 0 then perform public.push_kick(); end if;
  return n;
end $$;

/* Equipe: pedidos de ajuda abertos. */
create or replace function public.admin_safety() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('job_id', j.id, 'help_at', s.help_at, 'pro_name', p.name, 'pro_phone', p.phone, 'client_name', j.client_name, 'client_phone', j.client_phone,
      'address', concat_ws(', ', nullif(j.address, ''), nullif(j.neighborhood, '')), 'trusted_name', c.name, 'trusted_phone', c.phone) order by s.help_at desc)
    from public.job_safety s join public.jobs j on j.id = s.job_id join public.profiles p on p.id = s.owner left join public.trusted_contacts c on c.owner = s.owner
    where s.help_at is not null and s.help_ok_at is null), '[]'::jsonb);
end $$;

create or replace function public.admin_safety_ok(p_job uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  perform public.safety_close(p_job, 'equipe');
  return true;
end $$;

revoke all on function public.clock_br(timestamptz), public.safety_mail(text, text, uuid, jsonb), public.my_safety(), public.safety_set_contact(text, text), public.safety_remove_contact(), public.safety_job(uuid),
  public.safety_left(uuid), public.safety_help(uuid), public.safety_close(uuid, text), public.safety_ok(uuid), public.safety_page(text), public.safety_email(text, text), public.safety_arrived(),
  public.safety_tick(timestamptz), public.admin_safety(), public.admin_safety_ok(uuid) from public, anon, authenticated;
grant execute on function public.my_safety(), public.safety_set_contact(text, text), public.safety_remove_contact(), public.safety_left(uuid), public.safety_help(uuid), public.safety_ok(uuid),
  public.admin_safety(), public.admin_safety_ok(uuid) to authenticated;
grant execute on function public.safety_page(text), public.safety_email(text, text) to anon, authenticated;

select cron.schedule('lustrei-seguranca', '*/5 * * * *', $$select public.safety_tick()$$);
