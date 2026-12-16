-- Estadísticas v3: "Para estudiar". stats_top_leaks(p_filters, p_limit) devuelve las fugas que más puntos te
-- cuestan: posiciones de salida del libro (epd y jugada) que se repiten.
--   * 'mine' = te sales tú del libro; 'gap' = se sale el rival y hay hueco en tu libro.
--     'end', 'inside' y las partidas sin libro (kind null) no son fuga y no cuentan.
--   * Puntos perdidos = partidas - puntos obtenidos (victoria 1, tablas medio punto), es decir derrotas + tablas / 2.
--   * Una fuga necesita al menos 3 partidas y costar puntos (perdidos > 0): así no salen casos sueltos ni una
--     salida del rival que se repite pero te sale bien.
--   * Orden: puntos perdidos (de más a menos), luego partidas.
-- Lee de stats_games (con la caché game_exit_cache), sin recalcular partidas. Mismos filtros que stats_summary.
-- Solo añade una función: se puede repetir. Security invoker: auth.uid() dentro de my_games(), cada uno ve lo suyo.

create or replace function public.stats_top_leaks(p_filters jsonb default '{}'::jsonb, p_limit integer default 3)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with g as (
    select x.kind, x.user_color, x.epd, x.played, x.ply, x.expected, x.outcome,
           x.repertoire_id, x.played_at
      from public.stats_games(p_filters) x
     where x.kind in ('mine', 'gap') and x.epd is not null
  ), f as (
    select kind, user_color, epd, played,
           min(ply) as ply,
           (array_agg(repertoire_id order by repertoire_id))[1] as repertoire_id,
           (array_agg(coalesce(to_jsonb(expected), '[]'::jsonb) order by played_at desc nulls last))[1] as expected,
           count(*) as games,
           count(*) filter (where outcome = 'win') as win,
           count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss
      from g group by kind, user_color, epd, played
  ), r as (
    select f.*, f.loss + f.draw / 2.0 as lost from f
     where f.games >= 3 and f.loss + f.draw / 2.0 > 0
     order by lost desc, f.games desc, f.epd, f.played
     limit greatest(coalesce(p_limit, 3), 0)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', r.kind, 'user_color', r.user_color, 'epd', r.epd, 'san', r.played, 'ply', r.ply,
           'repertoire_id', r.repertoire_id, 'expected', r.expected, 'games', r.games,
           'win', r.win, 'draw', r.draw, 'loss', r.loss, 'lost', r.lost
         ) order by r.lost desc, r.games desc, r.epd, r.played), '[]'::jsonb)
    from r;
$$;

revoke execute on function public.stats_top_leaks(jsonb, integer) from public, anon;
grant execute on function public.stats_top_leaks(jsonb, integer) to authenticated;

notify pgrst, 'reload schema';
