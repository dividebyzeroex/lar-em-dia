-- Fase 2 das parcerias: página dos moradores (lustrei.com.br/c/<código>).
-- O condomínio (ou imobiliária, administradora...) liga a página, informa bairro e endereço,
-- e divulga para os moradores. A página mostra as diaristas que atendem o bairro, com as
-- indicadas pelo próprio parceiro primeiro. Pedidos feitos por ela ficam marcados com o parceiro
-- (o parceiro vê só a contagem).

alter table public.partners add column if not exists residents_enabled boolean not null default false;
alter table public.partners add column if not exists neighborhood text not null default '' check (char_length(neighborhood) <= 60);
alter table public.partners add column if not exists street text not null default '' check (char_length(street) <= 120);

alter table public.booking_requests add column if not exists partner_id uuid references public.partners(id) on delete set null;
create index if not exists booking_requests_partner_idx on public.booking_requests (partner_id) where partner_id is not null;

-- O parceiro configura a página dos moradores.
create or replace function public.partner_set_residents(p_enabled boolean, p_city text, p_neighborhood text, p_street text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pa public.partners;
  c text := public.canon_city(coalesce(p_city, ''));
  n text;
begin
  select * into pa from public.partners where user_id = auth.uid() for update;
  if not found then raise exception 'parceiro_sem_login'; end if;
  n := public.canon_neighborhood(c, coalesce(p_neighborhood, ''));
  if p_enabled and (char_length(c) < 2 or char_length(coalesce(n, '')) < 2) then raise exception 'parceiro_bairro_obrigatorio'; end if;
  -- Cidade com lista de bairros: só vale um bairro da lista (senão ninguém dá match).
  if p_enabled and exists (select 1 from public.neighborhoods where city_key = public.norm(c) and status = 'ok')
     and not exists (select 1 from public.neighborhoods where city_key = public.norm(c) and status = 'ok' and public.norm(name) = public.norm(n)) then
    raise exception 'parceiro_bairro_obrigatorio';
  end if;
  update public.partners
  set residents_enabled = coalesce(p_enabled, false), city = c, neighborhood = coalesce(n, ''), street = left(trim(coalesce(p_street, '')), 120)
  where id = pa.id;
  return jsonb_build_object('ok', true, 'neighborhood', n);
end $$;
grant execute on function public.partner_set_residents(boolean, text, text, text) to authenticated;

-- Página pública dos moradores.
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
        order by 2 desc, 3 desc nulls last, 4 desc
        limit 30
      ) s
    ), '[]'::jsonb)
  );
end $$;
grant execute on function public.partner_residents(text) to anon, authenticated;

-- Quem pediu pela página dos moradores marca o pedido (só com o token, uma vez, na primeira hora).
create or replace function public.set_request_partner(p_id uuid, p_token uuid, p_code text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  pid uuid;
begin
  select id into pid from public.partners
  where code = lower(trim(coalesce(p_code, ''))) and status = 'aprovado' and residents_enabled;
  if pid is null then return false; end if;
  update public.booking_requests set partner_id = pid
  where id = p_id and client_token = p_token and partner_id is null and created_at > now() - interval '1 hour';
  return found;
end $$;
revoke all on function public.set_request_partner(uuid, uuid, text) from public;
grant execute on function public.set_request_partner(uuid, uuid, text) to anon, authenticated;

-- Painel do parceiro: inclui a página dos moradores e a contagem de pedidos.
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
      'pros', (select count(*) from public.profiles p where p.name <> '' and public.plan_active(p) and pa.neighborhood <> '' and public.pro_serves(p, pa.city, pa.neighborhood))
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

-- Painel do Lustrei: mostra também a página dos moradores.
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
