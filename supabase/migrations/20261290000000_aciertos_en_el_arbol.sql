-- Aciertos en el árbol: las últimas 10 veces (estudio y partidas) de cada jugada tuya de un repertorio.
-- Mismo criterio que "has llegado X veces" (move_review_totals_for): acierto = nota distinta de 'again',
-- las partidas solo si p_games y si su ritmo cuenta, y el to_epd antiguo vacío se deduce del libro.
-- Devuelve jsonb (una sola fila, sin el tope de 1.000 de la API): [{epd, to, r: [1,0,...]}], lo último primero.
-- Solo lectura, solo añade y se puede repetir. security invoker: solo ves lo tuyo (RLS).
create or replace function public.repertoire_recent_hits(p_repertoire uuid, p_games boolean default true)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mine as (
    select distinct m.from_epd
      from public.repertoire_moves m
     where m.repertoire_id = p_repertoire and m.ours
  ),
  r as (
    select l.epd, coalesce(l.to_epd, u.to_epd) as to_epd, l.grade, l.reviewed_at
      from mine
      join public.review_log l on l.user_id = (select auth.uid()) and l.epd = mine.from_epd
      left join lateral (
        select min(m.to_epd) as to_epd
          from public.repertoire_moves m
         where l.to_epd is null
           and l.source <> 'game'
           and m.repertoire_id = l.repertoire_id
           and m.from_epd = l.epd
           and m.ours
        having count(distinct m.to_epd) = 1
      ) u on true
     where l.source <> 'game'
        or (p_games and (l.game_speed is null or l.game_speed = any(public.counted_game_speeds())))
  ),
  n as (
    select r.epd, r.to_epd, r.grade, r.reviewed_at,
           row_number() over (partition by r.epd, r.to_epd order by r.reviewed_at desc) as i
      from r
     where r.to_epd is not null
  ),
  moves as (
    select n.epd, n.to_epd,
           jsonb_agg(case when n.grade = 'again' then 0 else 1 end order by n.i) as results
      from n
     where n.i <= 10
     group by n.epd, n.to_epd
  )
  select coalesce(jsonb_agg(jsonb_build_object('epd', epd, 'to', to_epd, 'r', results)), '[]'::jsonb) from moves;
$$;
revoke execute on function public.repertoire_recent_hits(uuid, boolean) from public, anon;
grant execute on function public.repertoire_recent_hits(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
