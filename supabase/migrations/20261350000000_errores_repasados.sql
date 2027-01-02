-- Errores del Inicio, contando lo que ya has arreglado. Como recent_mistakes, y además:
--   * Arreglado = en esa posición has acertado estudiando DESPUÉS de la última vez que fallaste en partida.
--   * Si lo arreglaste hoy (desde p_day_start, la medianoche del usuario) sigue en su sitio, con hit_at.
--   * Si fue antes de hoy ya no sale, y su hueco lo ocupa el siguiente.
-- Función nueva: la antigua la usa la versión publicada y no se toca. Solo añade y se puede repetir.
create or replace function public.recent_mistakes_v2(p_since timestamptz, p_day_start timestamptz, p_limit integer default 3)
returns table (epd text, color text, played text, ply integer, times integer, last_at timestamptz, repertoire_id uuid, repeated boolean, hit_at timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$
  with todas as (
    select c.epd, g.user_color as color, c.played, c.ply, c.repertoire_id, coalesce(g.played_ts, g.played_at::timestamptz) as at
      from public.game_exit_cache c
      join public.games g on g.id = c.game_id
     where c.user_id = (select auth.uid()) and g.user_id = (select auth.uid())
       and c.kind = 'mine' and c.played is not null and g.user_color is not null
  ),
  -- El primer acierto estudiando posterior al último fallo de cada posición.
  aciertos as materialized (
    select f.epd, f.color, min(v.reviewed_at) as hit_at
      from (select t.epd, t.color, max(t.at) as fail_at from todas t group by t.epd, t.color) f
      join public.review_log v on v.user_id = (select auth.uid()) and v.epd = f.epd
       and v.source <> 'game' and v.grade <> 'again' and v.reviewed_at > f.fail_at
     group by f.epd, f.color
  ),
  m as (
    select t.* from todas t
     where not exists (select 1 from aciertos a where a.epd = t.epd and a.color = t.color and a.hit_at < p_day_start)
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
  select e.epd, e.color, j.played, j.ply, e.times, e.last_at, j.repertoire_id, e.repeated, a.hit_at
    from elegidas e
    join jugada j on j.epd = e.epd and j.color = e.color
    left join aciertos a on a.epd = e.epd and a.color = e.color
   order by case when e.repeated then e.times else 0 end desc, e.last_at desc nulls last, e.epd;
$$;
revoke execute on function public.recent_mistakes_v2(timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.recent_mistakes_v2(timestamptz, timestamptz, integer) to authenticated;

notify pgrst, 'reload schema';
