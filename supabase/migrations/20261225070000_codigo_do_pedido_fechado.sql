-- O código do pedido (client_token) é a chave do cliente. A diarista contratada lê o pedido dela pela API,
-- mas só as colunas que o aplicativo usa: nunca o código. As funções do banco não mudam.
revoke select on public.booking_requests from public, anon, authenticated;
grant select (id, owner, name, phone, date, start_time, end_time, address, neighborhood, size, rooms, frequency, value, notes, service, status, created_at)
  on public.booking_requests to authenticated;
