-- Estadísticas v3, parte 1: cómo salen tus partidas del libro y cómo evoluciona.
--
--   * stats_exit_split(p_filters): por caso de salida, partidas y resultados.
--       'end'  = Llegas al final (kind 'end' o 'inside'), 'gap' = Se sale el rival (kind 'gap'),
--       'mine' = Te sales tú (kind 'mine'). Las partidas sin libro (kind null) no cuentan.
--       Mismos filtros que stats_summary (cuenta, ritmo, fuente, temporada y repertorio).
--       Devuelve siempre las tres filas, en este orden, aunque alguna sea cero.
--   * stats_progress (or replace): admite p_period 'month' (AAAA-MM) además de 'quarter', 'season' y
--       'year', y devuelve por periodo end_pct, gap_pct y mine_pct (sobre las partidas con libro),
--       sin quitar ninguno de los campos que ya tenía.
-- Solo añade o reemplaza funciones: se puede repetir. Lee con tus permisos (security invoker, auth.uid()
-- dentro de my_games()), así que cada uno ve solo sus partidas.

create or replace function public.stats_exit_split(p_filters jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with g as (
    select case x.kind when 'mine' then 'mine' when 'gap' then 'gap' when 'end' then 'end' when 'inside' then 'end' end as key,
           x.outcome
      from public.stats_games(p_filters) x
     where x.kind is not null
  ), c as (
    select key, count(*) as games,
           count(*) filter (where outcome = 'win') as win,
           count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss
      from g where key is not null group by key
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', k.key, 'games', coalesce(c.games, 0), 'win', coalesce(c.win, 0),
           'draw', coalesce(c.draw, 0), 'loss', coalesce(c.loss, 0)) order by k.ord), '[]'::jsonb)
    from (values ('end', 1), ('gap', 2), ('mine', 3)) as k(key, ord)
    left join c on c.key = k.key;
$$;

create or replace function public.stats_progress(p_filters jsonb default '{}'::jsonb, p_period text default 'season')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with g as (
    select x.*, extract(year from x.played_at)::int as y, extract(month from x.played_at)::int as m
      from public.stats_games(p_filters - 'season') x
     where x.kind is not null and x.played_at is not null
  ), k as (
    select g.*,
           case p_period
             when 'year' then y::text
             when 'month' then y::text || '-' || lpad(m::text, 2, '0')
             when 'quarter' then y::text || '-' || ((m + 2) / 3)::text
             else (case when m >= 7 then y else y - 1 end)::text
           end as key
      from g
  )
  select coalesce(jsonb_agg(r order by r.key), '[]'::jsonb) from (
    select key,
           count(*) as games,
           round(100.0 * count(*) filter (where kind = 'mine') / count(*)) as mine_pct,
           round(100.0 * count(*) filter (where kind = 'gap') / count(*)) as gap_pct,
           round(100.0 * count(*) filter (where kind in ('end', 'inside')) / count(*)) as end_pct,
           avg(book_plies)::numeric as book_plies,
           count(*) filter (where outcome = 'win') as win, count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss
      from k group by key
  ) r;
$$;

revoke execute on function public.stats_exit_split(jsonb) from public, anon;
grant execute on function public.stats_exit_split(jsonb) to authenticated;
revoke execute on function public.stats_progress(jsonb, text) from public, anon;
grant execute on function public.stats_progress(jsonb, text) to authenticated;
