-- Estadísticas globales: evolución en el tiempo (gráficos como los de cada repertorio).
-- Por trimestre, temporada (septiembre a agosto, igual que en los repertorios) o año.
-- Respeta cuenta, ritmo y fuente; no el filtro de temporada, porque aquí se compara
-- precisamente a lo largo del tiempo. Solo lee, con tus permisos.

create function public.stats_progress(p_filters jsonb default '{}'::jsonb, p_period text default 'season')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with g as (
    select x.*, extract(year from x.played_at)::int as y, extract(month from x.played_at)::int as m
      from public.my_games() x
     where x.kind is not null and x.played_at is not null
       and (coalesce(p_filters->>'account', '') = '' or x.account = p_filters->>'account')
       and (coalesce(p_filters->>'speed', '') = '' or x.speed = p_filters->>'speed')
       and (coalesce(p_filters->>'source', '') = '' or x.source = p_filters->>'source')
  ), k as (
    select g.*,
           case p_period
             when 'year' then y::text
             when 'quarter' then y::text || '-' || ((m + 2) / 3)::text
             else (case when m >= 9 then y else y - 1 end)::text
           end as key
      from g
  )
  select coalesce(jsonb_agg(r order by r.key), '[]'::jsonb) from (
    select key,
           count(*) as games,
           round(100.0 * count(*) filter (where kind = 'mine') / count(*)) as mine_pct,
           round(avg(book_plies)::numeric / 2, 1) as book,
           round(100.0 * (count(*) filter (where outcome = 'win') + 0.5 * count(*) filter (where outcome = 'draw'))
                 / nullif(count(*) filter (where outcome is not null), 0)) as score
      from k group by key
  ) r;
$$;

revoke execute on function public.stats_progress(jsonb, text) from public, anon;
grant execute on function public.stats_progress(jsonb, text) to authenticated;

-- Que la API vea la función nada más crearla.
notify pgrst, 'reload schema';
