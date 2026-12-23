-- O administrador cadastra a diarista que tem dificuldade com o app.
-- Quem não tem e-mail entra com o celular: por dentro, o login é <celular>@lustrei.local (nunca recebe e-mail).

create or replace function public.new_pin() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  pin text;
begin
  -- 6 números, sem repetir tudo nem ser sequência.
  loop
    pin := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when pin !~ '^(\d)\1{5}$' and position(pin in '0123456789012345') = 0 and position(pin in '9876543210987654') = 0;
  end loop;
  return pin;
end $$;
revoke all on function public.new_pin() from public, anon, authenticated;

/* Celular ou e-mail digitado vira o e-mail de login. Vazio quando não é nenhum dos dois. */
create or replace function public.login_email(p_login text) returns text
language sql immutable set search_path = public as $$
  select case
    when v ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then v
    when v !~ '[@a-z]' and d ~ '^\d{10,11}$' then d || '@lustrei.local'
    when v !~ '[@a-z]' and d ~ '^55\d{10,11}$' then substr(d, 3) || '@lustrei.local'
  end
  from (select lower(trim(coalesce(p_login, ''))) v, regexp_replace(coalesce(p_login, ''), '\D', '', 'g') d) x;
$$;

create table if not exists public.admin_registrations (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  admin_id uuid references auth.users (id) on delete set null,
  used_existing boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists admin_registrations_admin on public.admin_registrations (admin_id);
alter table public.admin_registrations enable row level security;
revoke all on public.admin_registrations from anon, authenticated;

create or replace function public.admin_create_pro(p_data jsonb, p_use_existing boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_data ->> 'name', '')), '\s+', ' ', 'g');
  v_phone text := trim(coalesce(p_data ->> 'phone', ''));
  v_email text := lower(trim(coalesce(p_data ->> 'email', '')));
  v_city text := trim(coalesce(p_data ->> 'city', ''));
  v_rate numeric := round((p_data ->> 'daily_rate')::numeric, 2);
  v_pix text := trim(coalesce(p_data ->> 'pix_key', ''));
  v_pix_type text := coalesce(nullif(p_data ->> 'pix_key_type', ''), 'celular');
  v_base text := coalesce(p_data ->> 'slug', '');
  v_slug text;
  v_hoods text[];
  v_extra text[];
  v_login text;
  v_pin text := public.new_pin();
  v_user auth.users%rowtype;
  v_id uuid;
  n int := 1;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  if (p_data ->> 'consent') is distinct from 'true' then raise exception 'sem_autorizacao'; end if;
  if char_length(v_name) not between 2 and 80 then raise exception 'pro_nome_invalido'; end if;
  if public.login_email(v_phone) is null or v_phone ~ '@' then raise exception 'telefone_invalido'; end if;
  if v_email <> '' and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_email like '%@lustrei.local') then raise exception 'email_invalido'; end if;
  if char_length(v_city) < 2 then raise exception 'pro_sem_cidade'; end if;
  select coalesce(array_agg(x), '{}') into v_hoods from jsonb_array_elements_text(coalesce(p_data -> 'neighborhoods', '[]')) x;
  select coalesce(array_agg(x), '{}') into v_extra from jsonb_array_elements_text(coalesce(p_data -> 'extra_cities', '[]')) x;
  if cardinality(v_hoods) not between 1 and 150 then raise exception 'pro_sem_bairro'; end if;
  if v_rate is null or v_rate > 2000 or v_rate < coalesce((select min_price from public.service_types where id = 'padrao'), 0) then
    raise exception 'pro_valor_invalido';
  end if;
  if jsonb_typeof(p_data -> 'services') is distinct from 'array' or jsonb_array_length(p_data -> 'services') = 0 then raise exception 'pro_sem_servico'; end if;
  if v_pix_type not in ('cpf', 'celular', 'email', 'aleatoria') or char_length(v_pix) > 100 then raise exception 'pro_pix_invalido'; end if;
  if v_base !~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' then raise exception 'pro_nome_invalido'; end if;

  if exists (select 1 from public.profiles p where p.name <> '' and public.phone_key(p.phone) = public.phone_key(v_phone)) then
    raise exception 'celular_ja_cadastrado';
  end if;

  v_login := case when v_email <> '' then v_email else public.login_email(v_phone) end;
  select * into v_user from auth.users where lower(email) = v_login limit 1;

  if v_user.id is not null then
    if exists (select 1 from public.profiles where id = v_user.id and name <> '') then raise exception 'email_ja_cadastrado'; end if;
    if exists (select 1 from public.admins where user_id = v_user.id) then raise exception 'email_de_admin'; end if;
    -- Criou a conta e parou no meio: completa a mesma conta, se o administrador confirmar.
    if not p_use_existing then raise exception 'conta_sem_cadastro'; end if;
    v_id := v_user.id;
    update auth.users
       set encrypted_password = extensions.crypt(v_pin, extensions.gen_salt('bf')),
           raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('pin_provisorio', true),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = v_id;
    -- Quem estava logado com o PIN antigo sai.
    delete from auth.sessions where user_id = v_id;
  else
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                            created_at, updated_at, confirmation_token, recovery_token, email_change, email_change_token_new)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_login, extensions.crypt(v_pin, extensions.gen_salt('bf')), now(),
            jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
            jsonb_build_object('sub', v_id, 'email', v_login, 'email_verified', true, 'phone_verified', false, 'pin_provisorio', true),
            now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text, 'email',
            jsonb_build_object('sub', v_id, 'email', v_login, 'email_verified', true, 'phone_verified', false), now(), now());
  end if;

  v_slug := v_base;
  while exists (select 1 from public.profiles where lower(slug) = v_slug and id <> v_id) loop
    n := n + 1;
    v_slug := rtrim(left(v_base, 36), '-') || '-' || n;
  end loop;

  insert into public.profiles (id, name, phone, slug, city, neighborhoods, extra_cities, daily_rate, services, pix_key, pix_key_type, pix_city, source, trial_ends_at)
  values (v_id, v_name, v_phone, v_slug, v_city, v_hoods, v_extra, v_rate, p_data -> 'services', v_pix, v_pix_type, left(v_city, 40), 'painel',
          now() + make_interval(days => public.setting_int('trial_days', 14)))
  on conflict (id) do update
    set name = excluded.name, phone = excluded.phone, slug = excluded.slug, city = excluded.city, neighborhoods = excluded.neighborhoods,
        extra_cities = excluded.extra_cities, daily_rate = excluded.daily_rate, services = excluded.services, pix_key = excluded.pix_key,
        pix_key_type = excluded.pix_key_type, pix_city = excluded.pix_city, source = coalesce(profiles.source, excluded.source), updated_at = now();

  insert into public.admin_registrations (profile_id, admin_id, used_existing) values (v_id, auth.uid(), v_user.id is not null)
  on conflict (profile_id) do nothing;

  return jsonb_build_object('id', v_id, 'pin', v_pin, 'email', v_login, 'who', 'diarista', 'name', v_name, 'phone', v_phone, 'slug', v_slug);
end $$;
revoke all on function public.admin_create_pro(jsonb, boolean) from public, anon;
grant execute on function public.admin_create_pro(jsonb, boolean) to authenticated;

-- PIN provisório: aceita também o celular (de quem entra com ele, ou do perfil da diarista).
create or replace function public.admin_reset_pin(p_email text) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  target auth.users%rowtype;
  login text := public.login_email(p_email);
  pin text := public.new_pin();
  who text;
  person text;
  phone text;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into target from auth.users where lower(email) = login limit 1;
  if target.id is null and login like '%@lustrei.local'
     and (select count(*) from public.profiles p where public.phone_key(p.phone) = public.phone_key(p_email)) = 1 then
    select u.* into target from auth.users u join public.profiles p on p.id = u.id where public.phone_key(p.phone) = public.phone_key(p_email);
  end if;
  if target.id is null then raise exception 'nao_achei'; end if;

  update auth.users
     set encrypted_password = extensions.crypt(pin, extensions.gen_salt('bf')),
         raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('pin_provisorio', true),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = target.id;

  select 'diarista', p.name, p.phone into who, person, phone from public.profiles p where p.id = target.id;
  if who is null then
    select 'cliente', c.name, c.phone into who, person, phone from public.client_accounts c where c.id = target.id;
  end if;

  return jsonb_build_object('pin', pin, 'email', target.email, 'who', coalesce(who, 'conta'), 'name', coalesce(person, ''), 'phone', coalesce(phone, ''));
end $$;
revoke all on function public.admin_reset_pin(text) from public, anon;
grant execute on function public.admin_reset_pin(text) to authenticated;
