-- Errores del Inicio: las posiciones en las que te sales de tu repertorio en tus partidas, agrupadas por
-- posición y color. Lee las salidas ya guardadas (game_exit_cache): no recalcula nada.
--   * Las 3 que más se repiten (2 veces o más) desde p_since; repeated = true.
--   * Si no hay ninguna repetida, las 3 más recientes (aunque sean de antes de p_since); repeated = false.
-- No devuelve la jugada del repertorio: enseñarla sería chivarla.
-- Con los permisos de quien llama y solo sus partidas. Solo añade y se puede repetir.
create or replace function public.recent_mistakes(p_since timestamptz, p_limit integer default 3)
returns table (epd text, color text, played text, ply integer, times integer, last_at timestamptz, repertoire_id uuid, repeated boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with m as (
    select c.epd, g.user_color as color, c.played, c.ply, c.repertoire_id, coalesce(g.played_ts, g.played_at::timestamptz) as at
      from public.game_exit_cache c
      join public.games g on g.id = c.game_id
     where c.user_id = (select auth.uid()) and g.user_id = (select auth.uid())
       and c.kind = 'mine' and c.played is not null and g.user_color is not null
  ),
  repes as (
    select m.epd, m.color, count(*)::integer as times, max(m.at) as last_at
      from m where m.at >= p_since
     group by m.epd, m.color having count(*) >= 2
  ),
  ultimas as (
    select m.epd, m.color, count(*)::integer as times, max(m.at) as last_at
      from m where not exists (select 1 from repes)
     group by m.epd, m.color
  ),
  elegidas as (
    select u.*, u.repeated_ as repeated from (
      select r.*, true as repeated_ from repes r
      union all
      select l.*, false from ultimas l) u
     order by case when u.repeated_ then u.times else 0 end desc, u.last_at desc nulls last, u.epd
     limit greatest(1, least(coalesce(p_limit, 3), 20))
  ),
  jugada as (
    -- En cada posición, lo que más veces jugaste (a igualdad, lo último).
    select distinct on (t.epd, t.color) t.epd, t.color, t.played, t.ply, t.repertoire_id
      from (select m.epd, m.color, m.played, max(m.ply) as ply, count(*) as n, max(m.at) as at,
                   (array_agg(m.repertoire_id order by m.at desc nulls last))[1] as repertoire_id
              from m join elegidas e on e.epd = m.epd and e.color = m.color
             where not e.repeated or m.at >= p_since
             group by m.epd, m.color, m.played) t
     order by t.epd, t.color, t.n desc, t.at desc nulls last
  )
  select e.epd, e.color, j.played, j.ply, e.times, e.last_at, j.repertoire_id, e.repeated
    from elegidas e
    join jugada j on j.epd = e.epd and j.color = e.color
   order by case when e.repeated then e.times else 0 end desc, e.last_at desc nulls last, e.epd;
$$;
revoke execute on function public.recent_mistakes(timestamptz, integer) from public, anon;
grant execute on function public.recent_mistakes(timestamptz, integer) to authenticated;

notify pgrst, 'reload schema';
