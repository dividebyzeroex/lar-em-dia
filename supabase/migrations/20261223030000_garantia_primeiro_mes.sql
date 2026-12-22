-- Garantia do primeiro mês: se no primeiro mês pago nenhum pedido de faxina
-- chegar para a diarista (cidade dela, faxina que ela faz), devolvemos a mensalidade.
-- O webhook do Stripe marca a primeira fatura paga; /api/garantia confere todo dia.

alter table public.profiles add column guarantee_invoice text;
alter table public.profiles add column guarantee_start timestamptz;
alter table public.profiles add column guarantee_end timestamptz;
alter table public.profiles add column guarantee_status text
  check (guarantee_status in ('aguardando', 'recebeu_pedido', 'devolvido', 'erro'));
alter table public.profiles add column guarantee_done_at timestamptz;

-- Só o servidor mexe na garantia (mesma regra das colunas do plano).
create or replace function public.protect_guarantee_columns() returns trigger
language plpgsql as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(auth.jwt() ->> 'role', '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.guarantee_invoice := null;
    new.guarantee_start := null;
    new.guarantee_end := null;
    new.guarantee_status := null;
    new.guarantee_done_at := null;
  else
    new.guarantee_invoice := old.guarantee_invoice;
    new.guarantee_start := old.guarantee_start;
    new.guarantee_end := old.guarantee_end;
    new.guarantee_status := old.guarantee_status;
    new.guarantee_done_at := old.guarantee_done_at;
  end if;
  return new;
end $$;
create trigger profiles_protect_guarantee before insert or update on public.profiles
for each row execute function public.protect_guarantee_columns();

-- Pedidos que chegaram para ela num período.
create or replace function public.requests_for_pro(p public.profiles, p_from timestamptz, p_to timestamptz) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.booking_requests r
  where r.service_id is not null
    and r.created_at >= p_from and r.created_at < p_to
    and public.norm(r.city) = public.norm(p.city)
    and public.pro_does(p, r.service_id);
$$;
revoke all on function public.requests_for_pro(public.profiles, timestamptz, timestamptz) from public, anon, authenticated;

-- Garantias com o mês já encerrado e ainda sem resposta (para o servidor).
create or replace function public.guarantees_due() returns table (id uuid, invoice text, requests int)
language sql stable security definer set search_path = public as $$
  select p.id, p.guarantee_invoice, public.requests_for_pro(p, p.guarantee_start, p.guarantee_end)
  from public.profiles p
  where p.guarantee_status = 'aguardando' and p.guarantee_end < now();
$$;
revoke all on function public.guarantees_due() from public, anon, authenticated;
grant execute on function public.guarantees_due() to service_role;

-- A diarista vê como está a garantia dela.
create or replace function public.my_guarantee() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'status', p.guarantee_status,
    'end', p.guarantee_end,
    'requests', case when p.guarantee_start is null then 0 else public.requests_for_pro(p, p.guarantee_start, least(coalesce(p.guarantee_end, now()), now())) end
  )
  from public.profiles p where p.id = auth.uid();
$$;
revoke all on function public.my_guarantee() from public, anon;
grant execute on function public.my_guarantee() to authenticated;
