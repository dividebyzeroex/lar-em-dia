-- Página inicial: diaristas com o dia livre na agenda e o preço delas, antes de a cliente preencher o pedido.
-- Primeiro nome, nota, faxinas, referências e preço inicial. Nada de telefone, sobrenome ou endereço.
create or replace function public.free_pros(p_service text, p_date date default null, p_neighborhood text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t public.service_types;
  today date := public.today_br();
  v_day date := p_date;
  v_hood text := nullif(trim(coalesce(p_neighborhood, '')), '');
begin
  select * into t from public.service_types where id = p_service and active and id <> 'troca-hospede';
  if not found then return null; end if;
  if v_day is not null and (v_day <= today or v_day > today + 21) then return null; end if;
  -- Sem dia escolhido: o primeiro com alguém livre, a partir de amanhã.
  if v_day is null then
    select d::date into v_day from generate_series(today + 1, today + 21, interval '1 day') d
    where exists (select 1 from public.profiles p where trim(p.name) <> '' and p.slug is not null and public.plan_active(p)
      and public.pro_covers(p, 'São Paulo') and public.pro_does(p, t.id) and public.pro_free_on(p, d::date)
      and (v_hood is null or public.pro_serves(p, 'São Paulo', v_hood)))
    order by d limit 1;
  end if;
  return (
    with free as (
      select p.*, greatest(t.min_price, coalesce((select nullif(s ->> 'price', '')::numeric from jsonb_array_elements(p.services) s where s ->> 'id' = t.id limit 1), t.min_price)) as price,
        (select round(avg(v.rating), 1) from public.reviews v where v.owner = p.id) as rating,
        (select count(*) from public.reviews v where v.owner = p.id) as review_count,
        (select count(*) from public.jobs j where j.owner = p.id and j.status = 'paga') as jobs_done
      from public.profiles p
      where v_day is not null and trim(p.name) <> '' and p.slug is not null and public.plan_active(p)
        and public.pro_covers(p, 'São Paulo') and public.pro_does(p, t.id) and public.pro_free_on(p, v_day)
        and (v_hood is null or public.pro_serves(p, 'São Paulo', v_hood))
    )
    select jsonb_build_object('date', v_day, 'total', count(*), 'from', min(f.price),
      'pros', coalesce((select jsonb_agg(card order by ord) from (
        select jsonb_build_object('name', public.first_name(x.name), 'slug', x.slug, 'price', x.price, 'rating', x.rating, 'review_count', x.review_count,
                 'jobs_done', x.jobs_done, 'founder', x.founder,
                 'references', (select count(*) from public.references_sent r where r.owner = x.id and r.status = 'publicada')) as card,
               -- Nota, faxinas e, no empate, uma ordem que muda todo dia: todas aparecem.
               row_number() over (order by x.rating desc nulls last, x.jobs_done desc, md5(x.id::text || today::text)) as ord
        from free x order by ord limit 40) c), '[]'::jsonb))
    from free f);
end $$;
revoke all on function public.free_pros(text, date, text) from public;
grant execute on function public.free_pros(text, date, text) to anon, authenticated;

create or replace function public.count_step(p_step text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Só os passos conhecidos: ninguém enche a tabela com outros nomes.
  if p_step is null or p_step not in (
    'inicial', 'tipo', 'detalhes', 'quando', 'dados', 'enviado', 'livres_escolheu', 'livres_todas',
    'pergunta_lugar', 'pergunta_casa', 'pergunta_estado', 'pergunta_azulejo', 'pergunta_produtos', 'pergunta_bichos',
    'pergunta_obra', 'pergunta_entulho', 'pergunta_roupa', 'pergunta_ferro', 'pergunta_vazio', 'pergunta_luz',
    'pergunta_pessoas', 'pergunta_refeicoes', 'pergunta_potes', 'pergunta_organizar', 'pergunta_tamanho',
    'pergunta_festa', 'pergunta_convidados', 'pergunta_mais'
  ) then
    return;
  end if;
  insert into public.step_counts as c (day, step, n)
  values ((now() at time zone 'America/Sao_Paulo')::date, p_step, 1)
  on conflict (day, step) do update set n = least(c.n + 1, 1000000);
end;
$$;
