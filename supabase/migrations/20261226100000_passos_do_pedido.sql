-- Onde as pessoas param no pedido: só o total de cada passo por dia. Nada diz quem é a pessoa.

create table if not exists public.step_counts (
  day date not null default (now() at time zone 'America/Sao_Paulo')::date,
  step text not null,
  n integer not null default 0,
  primary key (day, step)
);
alter table public.step_counts enable row level security;
revoke all on public.step_counts from anon, authenticated;

create or replace function public.count_step(p_step text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Só os passos conhecidos: ninguém enche a tabela com outros nomes.
  if p_step is null or p_step not in (
    'inicial', 'tipo', 'detalhes', 'quando', 'dados', 'enviado',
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
revoke all on function public.count_step(text) from public;
grant execute on function public.count_step(text) to anon, authenticated;

create or replace function public.admin_steps(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (
    select jsonb_build_object(
      'since', (select min(day) from public.step_counts),
      'steps', coalesce(jsonb_object_agg(t.step, t.total), '{}'::jsonb)
    )
    from (
      select step, sum(n) as total
      from public.step_counts
      where day > (now() at time zone 'America/Sao_Paulo')::date - greatest(1, least(coalesce(p_days, 7), 365))
      group by step
    ) t
  );
end;
$$;
revoke all on function public.admin_steps(integer) from public, anon;
grant execute on function public.admin_steps(integer) to authenticated;
