-- A jornada mostra a origem já de 29/12, quando o caminho começou a ser gravado (à tarde).
-- Naquele dia, "antes" fica só com o que as visitas gravadas não explicam.
do $do$
declare def text := pg_get_functiondef('public.admin_journey(integer)'::regprocedure);
begin
  if def not like '%2026-12-29''; -- caminho%' then
    def := replace(def, 'exact_from date := date ''2026-12-30'';', 'exact_from date := date ''2026-12-29''; -- caminho gravado');
    def := replace(def, '(select step, sum(n) n from public.step_counts where day >= first_day and day < exact_from group by step) x)',
      $x$(select c.step, greatest(0, sum(c.n) - coalesce((select sum(j.n) from public.journey_counts j where j.day = exact_from and first_day <= exact_from
            and right(j.path, char_length(c.step) + 1) = '>' || c.step), 0)) n
        from public.step_counts c where c.day >= first_day and c.day <= exact_from group by c.step) x)$x$);
    if def not like '%caminho gravado%' or def not like '%j.path%' then raise exception 'admin_journey mudou: confira a migração'; end if;
    execute def;
  end if;
end $do$;
