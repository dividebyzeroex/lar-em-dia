-- Auditoria de prontidão: fecha brechas e corrige avisos.

-- 1. Administrador é a CONTA, não o e-mail: sem confirmação de e-mail, qualquer pessoa
--    poderia criar conta com o e-mail de um administrador que ainda não tem (ou apagou a) conta.
alter table public.admins add column if not exists user_id uuid references auth.users (id) on delete cascade;
update public.admins a set user_id = u.id from auth.users u where lower(u.email) = a.email and a.user_id is null;

create or replace function public.admins_link_user()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  new.email := lower(trim(new.email));
  select id into new.user_id from auth.users where lower(email) = new.email;
  if new.user_id is null then raise exception 'sem_conta'; end if;
  return new;
end $$;
drop trigger if exists admins_link_user on public.admins;
create trigger admins_link_user before insert on public.admins for each row execute function public.admins_link_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select auth.uid() is not null and exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- 2. Apagar e recriar o próprio perfil dava teste grátis sem fim. A exclusão da conta é pelo servidor.
revoke delete on public.profiles from anon, authenticated;

-- 3. A diarista só liga uma faxina a um pedido que é dela (antes dava para prender o pedido de outra).
create or replace function public.protect_job_request()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then return new; end if;
  if tg_op = 'UPDATE' then
    new.request_id := old.request_id;
  elsif new.request_id is not null
    and not exists (select 1 from public.booking_requests r where r.id = new.request_id and r.owner = auth.uid()) then
    raise exception 'pedido_de_outra';
  end if;
  return new;
end $$;
drop trigger if exists jobs_protect_request on public.jobs;
create trigger jobs_protect_request before insert or update on public.jobs for each row execute function public.protect_job_request();

-- 4. Tabela que sobrou da primeira demonstração: ninguém mais lê nem escreve.
drop policy if exists "demo: qualquer um cria pedido de exemplo" on public.pedidos_demo;
drop policy if exists "demo: qualquer um lê pedidos de exemplo" on public.pedidos_demo;
revoke all on public.pedidos_demo from anon, authenticated;

-- 5. Garantia: devolução que falhou tenta de novo todo dia, por 30 dias.
create or replace function public.guarantees_due()
returns table (id uuid, invoice text, requests integer)
language sql stable security definer set search_path to 'public' as $$
  select p.id, p.guarantee_invoice, public.requests_for_pro(p, p.guarantee_start, p.guarantee_end)
  from public.profiles p
  where p.guarantee_end < now()
    and (p.guarantee_status = 'aguardando' or (p.guarantee_status = 'erro' and p.guarantee_end > now() - interval '30 days'));
$$;

-- 6. "Seu teste acabou, assine" não sai em cidade que ainda não abriu nem para quem já assinou no cartão.
create or replace function public.emails_diarios()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare
  n int := 0;
  j record;
  p record;
  tomorrow date := public.today_br() + 1;
begin
  -- Véspera: lembra cliente e diarista.
  for j in
    select jobs.id, jobs.owner, r.client_user from public.jobs
    join public.booking_requests r on r.id = jobs.request_id
    where jobs.date = tomorrow and jobs.status in ('esperando', 'confirmada')
  loop
    perform public.enqueue_email('vespera_cliente', j.id::text, public.user_email(j.client_user), public.email_job_data(j.id));
    perform public.enqueue_email('vespera_diarista', j.id::text, public.user_email(j.owner), public.email_job_data(j.id));
    n := n + 1;
  end loop;

  -- Teste grátis: 3 dias antes de acabar e no dia em que acabou.
  for p in
    select id, name, trial_ends_at from public.profiles
    where plan_status = 'trial' and blocked_at is null and trial_ends_at is not null
      and (paid_until is null or paid_until < current_date)
      and (stripe_subscription_id is null or cancel_at is not null)
      and not exists (select 1 from public.launches l where l.city_key = public.norm(profiles.city) and l.status = 'pre')
      and ((trial_ends_at at time zone 'America/Sao_Paulo')::date = public.today_br() + 3
           or (trial_ends_at at time zone 'America/Sao_Paulo')::date in (public.today_br(), public.today_br() - 1))
  loop
    if (p.trial_ends_at at time zone 'America/Sao_Paulo')::date = public.today_br() + 3 then
      perform public.enqueue_email('teste_acabando', p.id || ':' || p.trial_ends_at::date, public.user_email(p.id),
        jsonb_build_object('primeiro', public.first_name(p.name), 'teste_ate', p.trial_ends_at));
    elsif p.trial_ends_at < now() then
      perform public.enqueue_email('teste_acabou', p.id || ':' || p.trial_ends_at::date, public.user_email(p.id),
        jsonb_build_object('primeiro', public.first_name(p.name), 'teste_ate', p.trial_ends_at));
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
