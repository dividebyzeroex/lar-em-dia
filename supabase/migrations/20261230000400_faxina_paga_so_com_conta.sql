-- Faxina paga pelo app: só aparece para a diarista que já cadastrou onde recebe.
-- As outras seguem como hoje (Pix direto para a diarista), para não travar pedido nenhum.
create or replace function public.pay_ready(p_bid uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select public.setting_int('pay_in_app', 0) = 1 and exists (
    select 1 from public.bids b join public.pro_payout_accounts a on a.pro = b.owner and a.payouts_enabled
    where b.id = p_bid and b.status = 'ativo');
$$;
revoke all on function public.pay_ready(uuid) from public;
grant execute on function public.pay_ready(uuid) to anon, authenticated;
