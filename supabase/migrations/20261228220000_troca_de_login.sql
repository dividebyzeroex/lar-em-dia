-- Trocar o e-mail ou o celular de entrada.
-- E-mail novo: código de 6 números mandado para ele. Celular novo: a pessoa manda o código pelo WhatsApp
-- desse número e a equipe confirma no painel. Nos dois casos, só com o PIN atual.
-- Quem muda o login de fato é o servidor (/api/conta), pela API de contas do Supabase.
create table if not exists public.login_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('email', 'celular')),
  old_login text not null,
  new_login text not null,
  -- E-mail: só o resumo do código. Celular: o código aparece para a pessoa e para a equipe comparar.
  code_hash text,
  code text,
  tries int not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  done_at timestamptz,
  closed_at timestamptz,
  -- Quem da equipe confirmou ou trocou.
  by_admin uuid
);
create index if not exists login_changes_user on public.login_changes (user_id, created_at desc);
create index if not exists login_changes_new on public.login_changes (new_login, created_at desc);
alter table public.login_changes enable row level security;
revoke all on public.login_changes from anon, authenticated;

create table if not exists public.login_pin_fails (
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists login_pin_fails_user on public.login_pin_fails (user_id, created_at desc);
alter table public.login_pin_fails enable row level security;
revoke all on public.login_pin_fails from anon, authenticated;

create or replace function public.login_taken(p_login text, p_user uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from auth.users u where lower(u.email) = lower(p_login) and u.id <> p_user);
$$;

-- Devolve o motivo em vez de dar erro: assim o PIN errado fica contado.
create or replace function public.login_change_start(p_user uuid, p_pin text, p_kind text, p_new text, p_hash text, p_code text) returns jsonb
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  u auth.users%rowtype;
  v_new text := lower(trim(p_new));
  v public.login_changes;
begin
  select * into u from auth.users where id = p_user for update;
  if u.id is null then return jsonb_build_object('erro', 'sem_conta'); end if;
  if exists (select 1 from public.admins where user_id = p_user) then return jsonb_build_object('erro', 'equipe'); end if;
  if (select count(*) from public.login_pin_fails where user_id = p_user and created_at > now() - interval '1 hour') >= 5 then return jsonb_build_object('erro', 'espere'); end if;
  if u.encrypted_password is null or u.encrypted_password = '' or extensions.crypt(p_pin, u.encrypted_password) <> u.encrypted_password then
    delete from public.login_pin_fails where user_id = p_user and created_at < now() - interval '1 day';
    insert into public.login_pin_fails (user_id) values (p_user);
    return jsonb_build_object('erro', 'pin');
  end if;
  if lower(u.email) = v_new then return jsonb_build_object('erro', 'igual'); end if;
  if public.login_taken(v_new, p_user) then return jsonb_build_object('erro', 'ja_usado'); end if;
  if (select count(*) from public.login_changes where user_id = p_user and created_at > now() - interval '1 day') >= 5
     or (select count(*) from public.login_changes where new_login = v_new and created_at > now() - interval '1 day') >= 5 then return jsonb_build_object('erro', 'limite'); end if;
  update public.login_changes set closed_at = now() where user_id = p_user and done_at is null and closed_at is null;
  insert into public.login_changes (user_id, kind, old_login, new_login, code_hash, code, expires_at)
  values (p_user, p_kind, lower(u.email), v_new, case when p_kind = 'email' then p_hash end, case when p_kind = 'celular' then p_code end,
          now() + case when p_kind = 'email' then interval '30 minutes' else interval '2 days' end)
  returning * into v;
  return jsonb_build_object('id', v.id);
end $$;

-- Confere o código do e-mail. Cinco erros fecham o pedido.
create or replace function public.login_change_check(p_user uuid, p_id uuid, p_hash text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v public.login_changes;
begin
  select * into v from public.login_changes where id = p_id and user_id = p_user and kind = 'email' for update;
  if v.id is null or v.done_at is not null or v.closed_at is not null or v.expires_at < now() then return jsonb_build_object('erro', 'expirou'); end if;
  if v.code_hash is distinct from p_hash then
    update public.login_changes set tries = tries + 1, closed_at = case when tries + 1 >= 5 then now() end where id = v.id;
    return jsonb_build_object('erro', case when v.tries + 1 >= 5 then 'expirou' else 'codigo' end);
  end if;
  if public.login_taken(v.new_login, p_user) then return jsonb_build_object('erro', 'ja_usado'); end if;
  return jsonb_build_object('user', v.user_id, 'novo', v.new_login, 'antigo', v.old_login);
end $$;

-- A equipe: confirmar o celular pedido no app.
create or replace function public.login_change_approve(p_admin uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v public.login_changes;
begin
  if not exists (select 1 from public.admins where user_id = p_admin) then return jsonb_build_object('erro', 'sem_acesso'); end if;
  select * into v from public.login_changes where id = p_id and kind = 'celular' for update;
  if v.id is null or v.done_at is not null or v.closed_at is not null or v.expires_at < now() then return jsonb_build_object('erro', 'expirou'); end if;
  if public.login_taken(v.new_login, v.user_id) then return jsonb_build_object('erro', 'ja_usado'); end if;
  return jsonb_build_object('user', v.user_id, 'novo', v.new_login, 'antigo', v.old_login);
end $$;

-- A equipe: trocar por quem não consegue mais entrar, depois de conferir quem é.
create or replace function public.login_change_force(p_admin uuid, p_user uuid, p_kind text, p_new text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v public.login_changes;
  v_old text;
begin
  if not exists (select 1 from public.admins where user_id = p_admin) then return jsonb_build_object('erro', 'sem_acesso'); end if;
  if exists (select 1 from public.admins where user_id = p_user) then return jsonb_build_object('erro', 'equipe'); end if;
  select lower(email) into v_old from auth.users where id = p_user;
  if v_old is null then return jsonb_build_object('erro', 'sem_conta'); end if;
  if v_old = lower(trim(p_new)) then return jsonb_build_object('erro', 'igual'); end if;
  if public.login_taken(p_new, p_user) then return jsonb_build_object('erro', 'ja_usado'); end if;
  update public.login_changes set closed_at = now() where user_id = p_user and done_at is null and closed_at is null;
  insert into public.login_changes (user_id, kind, old_login, new_login, by_admin, expires_at) values (p_user, p_kind, v_old, lower(trim(p_new)), p_admin, now() + interval '5 minutes') returning * into v;
  return jsonb_build_object('id', v.id, 'user', v.user_id, 'novo', v.new_login, 'antigo', v.old_login);
end $$;

-- Depois que o login mudou de verdade. Quem não quer e-mail de divulgação continua sem receber.
create or replace function public.login_change_done(p_id uuid, p_admin uuid) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v public.login_changes;
begin
  update public.login_changes set done_at = now(), by_admin = coalesce(p_admin, by_admin), code = null, code_hash = null where id = p_id returning * into v;
  if v.kind = 'email' and exists (select 1 from public.email_optout where lower(email) = v.old_login) then
    insert into public.email_optout (email) values (v.new_login) on conflict do nothing;
  end if;
  delete from public.login_pin_fails where user_id = v.user_id;
end $$;

create or replace function public.login_change_close(p_by uuid, p_id uuid) returns void
language sql security definer set search_path to 'public' as $$
  update public.login_changes set closed_at = now()
  where id = p_id and done_at is null and closed_at is null and (user_id = p_by or exists (select 1 from public.admins where user_id = p_by));
$$;

-- O pedido em aberto da própria pessoa: o app pode fechar enquanto ela olha o e-mail ou o WhatsApp.
create or replace function public.my_login_change() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('id', id, 'kind', kind, 'login', new_login, 'code', code)
  from public.login_changes where user_id = auth.uid() and done_at is null and closed_at is null and expires_at > now() and by_admin is null
  order by created_at desc limit 1;
$$;

create or replace function public.admin_login_changes() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'old_login', l.old_login, 'new_login', l.new_login, 'code', l.code, 'created_at', l.created_at,
      'name', coalesce(nullif(p.name, ''), c.name, ''), 'phone', coalesce(nullif(p.phone, ''), c.phone, '')) order by l.created_at)
    from public.login_changes l
    left join public.profiles p on p.id = l.user_id
    left join public.client_accounts c on c.id = l.user_id
    where l.kind = 'celular' and l.code is not null and l.done_at is null and l.closed_at is null and l.expires_at > now()), '[]'::jsonb);
end $$;

-- Aviso no aparelho da equipe.
create or replace function public.admin_push_on_login_change() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if public.admin_push('pendencias', 'login', 'Troca de celular para confirmar',
       coalesce(nullif((select public.first_name(p.name) from public.profiles p where p.id = new.user_id), ''), 'Uma pessoa') || ' quer entrar com outro celular.',
       '/admin#pessoas/login', 'login-' || new.user_id) > 0 then perform public.push_kick(); end if;
  return null;
exception when others then
  raise warning 'admin_push_on_login_change: %', sqlerrm;
  return null;
end $$;
drop trigger if exists login_changes_admin_push on public.login_changes;
create trigger login_changes_admin_push after insert on public.login_changes
  for each row when (new.kind = 'celular' and new.code is not null) execute function public.admin_push_on_login_change();

revoke all on function public.login_taken(text, uuid), public.login_change_start(uuid, text, text, text, text, text), public.login_change_check(uuid, uuid, text),
  public.login_change_approve(uuid, uuid), public.login_change_force(uuid, uuid, text, text), public.login_change_done(uuid, uuid), public.login_change_close(uuid, uuid),
  public.my_login_change(), public.admin_login_changes(), public.admin_push_on_login_change() from public, anon, authenticated;
grant execute on function public.login_change_start(uuid, text, text, text, text, text), public.login_change_check(uuid, uuid, text), public.login_change_approve(uuid, uuid),
  public.login_change_force(uuid, uuid, text, text), public.login_change_done(uuid, uuid), public.login_change_close(uuid, uuid) to service_role;
grant execute on function public.my_login_change(), public.admin_login_changes() to authenticated;
