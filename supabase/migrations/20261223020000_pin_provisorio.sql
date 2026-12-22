-- "Esqueci meu PIN" pelo WhatsApp: o administrador cria um PIN provisório
-- e a pessoa troca por um PIN dela logo depois de entrar.

create or replace function public.admin_reset_pin(p_email text) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  target auth.users%rowtype;
  pin text;
  who text;
  person text;
  phone text;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into target from auth.users where lower(email) = lower(trim(coalesce(p_email, ''))) limit 1;
  if target.id is null then raise exception 'nao_achei'; end if;

  -- PIN de 6 números sem repetir tudo nem ser sequência.
  loop
    pin := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when pin !~ '^(\d)\1{5}$' and position(pin in '0123456789012345') = 0 and position(pin in '9876543210987654') = 0;
  end loop;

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
