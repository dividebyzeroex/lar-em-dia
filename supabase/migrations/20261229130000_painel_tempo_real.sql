-- Painel em tempo real só para o que não pode esperar:
-- cliente nova, diarista nova e pedido novo (chega sem proposta) ou proposta nova.
-- O banco manda só um sinal, sem nenhum dado da pessoa, num canal privado "painel".
-- Só administrador consegue ouvir esse canal. Ao ouvir, o painel busca os números como sempre,
-- pelas funções admin_* que já conferem se é administrador.

create or replace function public.painel_sinal() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Um sinal que falha nunca pode impedir o cadastro ou o pedido.
  begin
    perform realtime.send(jsonb_build_object('tipo', tg_argv[0]), 'novidade', 'painel', true);
  exception when others then null;
  end;
  return null;
end $$;
revoke all on function public.painel_sinal() from public, anon, authenticated;

drop trigger if exists painel_cliente_nova on public.client_accounts;
create trigger painel_cliente_nova after insert on public.client_accounts
  for each row execute function public.painel_sinal('cliente_nova');

drop trigger if exists painel_diarista_nova on public.profiles;
create trigger painel_diarista_nova after insert on public.profiles
  for each row execute function public.painel_sinal('diarista_nova');

drop trigger if exists painel_pedido_novo on public.booking_requests;
create trigger painel_pedido_novo after insert on public.booking_requests
  for each row execute function public.painel_sinal('pedido_novo');

-- Proposta nova: o pedido sai de "sem proposta" na hora.
drop trigger if exists painel_proposta on public.bids;
create trigger painel_proposta after insert on public.bids
  for each row execute function public.painel_sinal('proposta');

-- Quem pode ouvir o canal "painel": só administrador logado.
drop policy if exists "painel tempo real so admin" on realtime.messages;
create policy "painel tempo real so admin" on realtime.messages
  for select to authenticated
  using (realtime.topic() = 'painel' and public.is_admin());
