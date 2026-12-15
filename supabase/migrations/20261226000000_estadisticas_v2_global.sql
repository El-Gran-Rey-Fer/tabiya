-- Estadísticas v2, parte 1: evolución por mes y datos de las tarjetas por repertorio.
-- Solo añade y se puede repetir (or replace). No toca tablas.
--
--   * stats_progress admite p_period = 'month' (clave AAAA-MM). Los demás periodos (quarter, season,
--     year) siguen funcionando igual para las apps antiguas.
--   * stats_cards(p_filters): los números de una tarjeta (o de la cabecera) sobre las partidas que da
--     stats_games con el mismo filtro, incluido el filtro de repertorio (un solo libro por color: transponer
--     a otro repertorio propio no cuenta como salirse). Añade lo que stats_games no devuelve:
--       - own_ok: jugadas tuyas que estaban en el libro y acertaste (las de las medias jugadas en libro que
--         son tuyas: impares con blancas, pares con negras) y mine: veces que te saliste tú. Precisión en
--         libro = own_ok / (own_ok + mine).
--       - puntos esperados por el Elo (games.user_elo, E1): suma de 1 / (1 + 10^((Elo rival - tu Elo) / 400))
--         sobre las partidas con resultado y los dos Elo, junto con los puntos reales de esas mismas partidas.
--     La app la pide de una en una (por tandas pequeñas) para no pasar del tiempo máximo con muchas partidas.
--     Solo lee, con tus permisos (security invoker).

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
             when 'month' then y::text || '-' || lpad(m::text, 2, '0')
             when 'year' then y::text
             when 'quarter' then y::text || '-' || ((m + 2) / 3)::text
             else (case when m >= 7 then y else y - 1 end)::text
           end as key
      from g
  )
  select coalesce(jsonb_agg(r order by r.key), '[]'::jsonb) from (
    select key,
           count(*) as games,
           round(100.0 * count(*) filter (where kind = 'mine') / count(*)) as mine_pct,
           avg(book_plies)::numeric as book_plies,
           count(*) filter (where outcome = 'win') as win, count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss
      from k group by key
  ) r;
$$;

create or replace function public.stats_cards(p_filters jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with g as (
    select x.kind, x.user_color, x.outcome, x.book_plies, x.opponent_elo, ge.user_elo,
           case x.outcome when 'win' then 1.0 when 'draw' then 0.5 when 'loss' then 0.0 end as pts
      from public.stats_games(p_filters) x
      left join public.games ge on ge.id = x.id and ge.user_id = (select auth.uid())
  ), e as (
    select g.*,
           case when g.pts is not null and g.opponent_elo is not null and g.user_elo is not null
                then 1.0 / (1.0 + power(10.0, (g.opponent_elo - g.user_elo) / 400.0)) end as expected
      from g
  )
  select jsonb_build_object(
    'games', count(*),
    'win', count(*) filter (where outcome = 'win'),
    'draw', count(*) filter (where outcome = 'draw'),
    'loss', count(*) filter (where outcome = 'loss'),
    'with_book', count(*) filter (where kind is not null),
    'mine', count(*) filter (where kind = 'mine'),
    'end', count(*) filter (where kind = 'end'),
    'own_ok', coalesce(sum(case when kind is null then 0
                                when user_color = 'white' then (coalesce(book_plies, 0) + 1) / 2
                                else coalesce(book_plies, 0) / 2 end), 0),
    'elo_games', count(*) filter (where expected is not null),
    'elo_pts', coalesce(sum(pts) filter (where expected is not null), 0),
    'elo_exp', coalesce(round(sum(expected) filter (where expected is not null), 3), 0)
  ) from e;
$$;

revoke execute on function public.stats_progress(jsonb, text) from public, anon;
grant execute on function public.stats_progress(jsonb, text) to authenticated;
revoke execute on function public.stats_cards(jsonb) from public, anon;
grant execute on function public.stats_cards(jsonb) to authenticated;
