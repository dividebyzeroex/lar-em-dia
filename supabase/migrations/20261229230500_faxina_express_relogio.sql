-- Liga o relógio dos avisos da express (o site com os e-mails novos já está no ar) e fecha a busca sem contato.
-- Quem já recebeu o e-mail da primeira proposta não recebe de novo.
update public.express_offers o set told_at = o.updated_at
where o.told_at is null and exists (select 1 from public.email_outbox m join public.profiles p on p.id = o.owner
  where m.kind = 'express_aceite' and m.ref = o.search_id::text and m.data ->> 'diarista' = public.first_name(p.name));
select cron.schedule('lustrei-express', '* * * * *', 'select public.express_tick()');
revoke all on function public.express_begin(text, text, date), public.express_start(text, text) from public, anon, authenticated;
