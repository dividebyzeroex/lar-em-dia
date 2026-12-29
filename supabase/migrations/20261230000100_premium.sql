-- Faxina premium: diaristas para casas de alto padrão. Nasce desligada no painel.
-- Para entrar, a diarista pede pelo app e a equipe confere: identidade, atestado de antecedentes, referências de casas
-- de alto padrão e a experiência que ela marcou. Como no selo de identidade, nenhuma imagem ou número de documento é guardado.
-- A taxa de entrada é cobrada à parte; aqui só fica a data em que a equipe marcou como paga.

insert into public.service_types (id, name, description, hours, min_price, icon, sort, active) values
  ('premium', 'Faxina premium', 'Diarista com antecedentes conferidos e experiência em casas de alto padrão.', 8, 420, 'gem', 19, false)
on conflict (id) do nothing;

create table if not exists public.premium_requests (
  owner uuid primary key references public.profiles (id) on delete cascade,
  requested_at timestamptz not null default now(),
  experience text[] not null default '{}',
  years text not null default '' check (char_length(years) <= 30),
  note text not null default '' check (char_length(note) <= 300),
  certificate_at timestamptz,
  fee_paid_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references auth.users (id) on delete set null,
  refused_at timestamptz,
  refused_reason text not null default '' check (char_length(refused_reason) <= 200)
);
alter table public.premium_requests enable row level security;
revoke all on public.premium_requests from anon, authenticated;

create or replace function public.premium_ok(p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.premium_requests r where r.owner = p_owner and r.approved_at is not null and r.refused_at is null);
$$;
revoke all on function public.premium_ok(uuid) from public, anon, authenticated;

-- Só quem a equipe aprovou recebe pedido premium, mesmo que ligue o serviço.
create or replace function public.pro_does(p public.profiles, p_service text) returns boolean
language sql stable set search_path to 'public' as $$
  select ((
    exists (
      select 1 from jsonb_array_elements(p.services) s
      where s ->> 'id' = p_service and coalesce((s ->> 'enabled')::boolean, true)
    ) or (
      -- Quem ainda não escolheu se faz troca de hóspede recebe, se já faz faxina rápida ou padrão. Desligou em Serviços, para.
      p_service = 'troca-hospede'
      and not exists (select 1 from jsonb_array_elements(p.services) s where s ->> 'id' = 'troca-hospede')
      and exists (select 1 from jsonb_array_elements(p.services) s where s ->> 'id' in ('rapida', 'padrao') and coalesce((s ->> 'enabled')::boolean, true))
    )
  ) and (p_service <> 'premium' or public.premium_ok(p.id)));
$$;

-- A diarista: como está o pedido dela e o que já foi conferido.
create or replace function public.my_premium() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'requested_at', r.requested_at,
    'experience', coalesce(to_jsonb(r.experience), '[]'::jsonb),
    'years', coalesce(r.years, ''),
    'certificate_at', r.certificate_at,
    'fee_paid_at', r.fee_paid_at,
    'approved_at', case when r.refused_at is null then r.approved_at end,
    'refused_at', r.refused_at,
    'refused_reason', coalesce(r.refused_reason, ''),
    'identity_at', public.identity_at(p),
    'references', (select count(*) from public.references_sent s where s.owner = p.id and s.status = 'publicada'))
  from public.profiles p left join public.premium_requests r on r.owner = p.id
  where p.id = auth.uid();
$$;

create or replace function public.request_premium(p_experience text[], p_years text, p_note text default '') returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and trim(p.name) <> '' and p.blocked_at is null) then raise exception 'sem_acesso'; end if;
  if coalesce(array_length(p_experience, 1), 0) = 0 or array_length(p_experience, 1) > 8 then raise exception 'premium_experiencia'; end if;
  if char_length(trim(coalesce(p_years, ''))) = 0 then raise exception 'premium_experiencia'; end if;
  insert into public.premium_requests (owner, experience, years, note)
  values (auth.uid(), p_experience, left(trim(p_years), 30), left(trim(coalesce(p_note, '')), 300))
  on conflict (owner) do update set
    experience = excluded.experience, years = excluded.years, note = excluded.note,
    -- Recusada que pede de novo volta para a fila.
    requested_at = case when premium_requests.refused_at is not null then now() else premium_requests.requested_at end,
    refused_at = null, refused_reason = '';
  return true;
end $$;
revoke all on function public.my_premium(), public.request_premium(text[], text, text) from public, anon;
grant execute on function public.my_premium(), public.request_premium(text[], text, text) to authenticated;

-- Painel: quem pediu, o que falta conferir.
create or replace function public.admin_premium() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'phone', p.phone, 'slug', p.slug,
      'requested_at', r.requested_at, 'experience', to_jsonb(r.experience), 'years', r.years, 'note', r.note,
      'identity_at', public.identity_at(p),
      'references', (select count(*) from public.references_sent s where s.owner = p.id and s.status = 'publicada'),
      'rating', (select round(avg(rating), 1) from public.reviews where owner = p.id),
      'certificate_at', r.certificate_at, 'fee_paid_at', r.fee_paid_at,
      'approved_at', r.approved_at, 'refused_at', r.refused_at, 'refused_reason', r.refused_reason)
      order by r.approved_at is not null, r.refused_at is not null, r.requested_at)
    from public.premium_requests r join public.profiles p on p.id = r.owner), '[]'::jsonb);
end $$;

-- O que a equipe marca: atestado conferido, taxa paga, aprovar ou recusar.
create or replace function public.admin_premium_set(p_id uuid, p_what text, p_on boolean, p_reason text default '') returns boolean
language plpgsql security definer set search_path = public as $$
declare r public.premium_requests;
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  select * into r from public.premium_requests where owner = p_id for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if p_what = 'atestado' then
    update public.premium_requests set certificate_at = case when p_on then now() end where owner = p_id;
  elsif p_what = 'taxa' then
    update public.premium_requests set fee_paid_at = case when p_on then now() end where owner = p_id;
  elsif p_what = 'aprovar' then
    if p_on then
      -- Aprovar pede identidade e atestado conferidos.
      if r.certificate_at is null or not exists (select 1 from public.profiles p where p.id = p_id and public.identity_at(p) is not null) then
        raise exception 'premium_falta_conferir';
      end if;
      update public.premium_requests set approved_at = now(), approved_by = auth.uid(), refused_at = null, refused_reason = '' where owner = p_id;
    else
      update public.premium_requests set approved_at = null, approved_by = null where owner = p_id;
    end if;
  elsif p_what = 'recusar' then
    update public.premium_requests set refused_at = case when p_on then now() end, refused_reason = left(trim(coalesce(p_reason, '')), 200),
      approved_at = case when p_on then null else approved_at end where owner = p_id;
  else
    raise exception 'nao_encontrado';
  end if;
  return true;
end $$;
revoke all on function public.admin_premium(), public.admin_premium_set(uuid, text, boolean, text) from public, anon;
grant execute on function public.admin_premium(), public.admin_premium_set(uuid, text, boolean, text) to authenticated;

-- O selo Premium vai junto com a nota, em todo lugar que mostra a diarista. Igual ao que está no banco em 29/12 (com a foto), mais o premium.
create or replace function public.pro_card(p public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', split_part(p.name, ' ', 1),
    'full_name', p.name,
    'slug', p.slug,
    'photo', public.pro_photo(p.id),
    'neighborhoods', p.neighborhoods,
    'extra_cities', p.extra_cities,
    'rating', (select round(avg(rating), 1) from public.reviews where owner = p.id),
    'review_count', (select count(*) from public.reviews where owner = p.id),
    'jobs_done', (select count(*) from public.jobs where owner = p.id and status = 'paga'),
    'since', p.created_at,
    'founder', p.founder,
    'identity_at', public.identity_at(p),
    'premium', public.premium_ok(p.id),
    'references', (select count(*) from public.references_sent where owner = p.id and status = 'publicada'),
    'last_review', (select quote from public.reviews where owner = p.id and quote <> '' order by created_at desc limit 1)
  );
$$;

