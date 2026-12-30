-- Express de verdade: a busca começa só com o dia, a casa e o bairro. O WhatsApp vem enquanto ela espera.

create or replace function public.express_begin(p_service text, p_neighborhood text, p_date date, p_bedrooms integer, p_bathrooms integer)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r jsonb;
begin
  if p_bedrooms is null or p_bathrooms is null or p_bedrooms not between 0 and 10 or p_bathrooms not between 1 and 8 then raise exception 'express_tamanho'; end if;
  -- Os limites por aparelho e por hora ficam na busca de três dados.
  r := public.express_begin(p_service, p_neighborhood, p_date);
  update public.express_searches set bedrooms = p_bedrooms, bathrooms = p_bathrooms where id = (r ->> 'id')::uuid;
  return r;
end $$;
revoke all on function public.express_begin(text, text, date, integer, integer) from public;
grant execute on function public.express_begin(text, text, date, integer, integer) to anon, authenticated;

create or replace function public.express_reach(p_id uuid, p_token uuid, p_phone text)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare tel text := left(trim(coalesce(p_phone, '')), 20);
begin
  if not public.valid_mobile(tel) then raise exception 'telefone_invalido'; end if;
  if (select count(*) from public.express_searches where id <> p_id and created_at > now() - interval '24 hours' and public.digits(phone) = public.digits(tel)) >= 6 then raise exception 'express_muitas'; end if;
  update public.express_searches s set phone = tel where s.id = p_id and s.token = p_token and public.express_open(s);
  if not found then raise exception 'express_acabou'; end if;
  return true;
end $$;
revoke all on function public.express_reach(uuid, uuid, text) from public;
grant execute on function public.express_reach(uuid, uuid, text) to anon, authenticated;

-- Quem abriu uma tela e saiu sem nenhum gesto sai das contas do Ao vivo: costuma ser robô. Só nas telas em que os gestos são vistos.
create or replace function public.admin_visits(p_all boolean default false)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare day_start timestamptz := public.today_br()::timestamp at time zone 'America/Sao_Paulo';
begin
  if not public.is_admin() then raise exception 'sem_acesso'; end if;
  return (
    with today as (
      select v.*, row_number() over (order by v.started_at, v.id) as n,
        exists (select 1 from visit_steps s where s.visit_id = v.id and s.step not in ('area_diarista', 'area_conta')) as client,
        v.steps = 1 and v.gestures = 0 and v.last_step in ('inicial', 'express_abriu') and v.last_at < now() - interval '1 minute' as silent
      from visits v where v.started_at >= day_start
    ), shown as (select * from today where (p_all or client) and not silent)
    select jsonb_build_object(
      'now', now(),
      'total', (select count(*) from shown),
      'silent', (select count(*) from today where silent),
      'online', (select count(*) from shown where last_at > now() - interval '2 minutes'),
      'contact', (select count(*) from shown where reached_contact),
      'sent', (select count(*) from shown where sent),
      'visits', coalesce((select jsonb_agg(jsonb_build_object(
          'id', x.id, 'n', x.n, 'started', x.started_at, 'last', x.last_at, 'origin', x.origin, 'device', x.device,
          'contact', x.reached_contact, 'sent', x.sent,
          'steps', (select jsonb_agg(jsonb_build_object('s', s.step, 'at', s.at) order by s.id) from visit_steps s where s.visit_id = x.id and s.step not like 'm:%')) order by x.last_at desc)
        from (select * from shown order by last_at desc limit 40) x), '[]'::jsonb)));
end $$;

-- "Express sem resposta": só oferece falar com a cliente se ela deixou o WhatsApp.
do $do$
declare def text := pg_get_functiondef('public.visit_tick(timestamptz)'::regprocedure);
  old text := $q$' e nenhuma aceitou. Toque para falar com a cliente.'$q$;
  new text := $q$' e nenhuma aceitou. ' || case when s.phone is null then 'Ela não deixou contato.' else 'Toque para falar com a cliente.' end$q$;
begin
  if position('Ela não deixou contato.' in def) = 0 then
    if position(old in def) = 0 then raise exception 'visit_tick mudou'; end if;
    execute replace(def, old, new);
  end if;
end $do$;
