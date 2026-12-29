-- Pedido expresso: a cliente conta depois de escolher a diarista o que não muda o preço
-- (lugar, bichos, ferro e tábua, água e luz, potes, onde foi a festa). Só acrescenta linhas
-- novas às observações do pedido e da faxina marcada; o preço não muda.
create or replace function public.request_add_details(p_id uuid, p_token uuid, p_lines text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r public.booking_requests;
  v text := left(trim(regexp_replace(coalesce(p_lines, ''), E'[\\r\\t]+', ' ', 'g')), 300);
  line text;
  extra text := '';
begin
  select * into r from public.booking_requests where id = p_id and client_token = p_token for update;
  if not found then raise exception 'nao_encontrado'; end if;
  if r.status not in ('aberto', 'aceito') or r.date < public.today_br() then raise exception 'pedido_fechado'; end if;
  foreach line in array string_to_array(v, E'\n') loop
    line := trim(line);
    if line <> '' and position(line in coalesce(r.notes, '')) = 0 then
      extra := extra || E'\n' || line;
    end if;
  end loop;
  if extra = '' then return true; end if;
  update public.booking_requests set notes = left(trim(coalesce(notes, '') || extra), 500) where id = r.id;
  update public.jobs set notes = left(trim(coalesce(notes, '') || extra), 500)
    where request_id = r.id and status in ('esperando', 'confirmada');
  return true;
end $$;
revoke all on function public.request_add_details(uuid, uuid, text) from public;
grant execute on function public.request_add_details(uuid, uuid, text) to anon, authenticated, service_role;
