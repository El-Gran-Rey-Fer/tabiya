-- Aciertos y fallos por jugada, separados por origen, para la ficha de posición. Solo lectura.
-- Estudio = review, learn y drill. Partidas = game. Se cuenta en review_log (no se resta de successes).
-- Los repasos de estudio antiguos sin to_epd (anteriores a esa columna) se atribuyen a la jugada tuya de ese
-- repertorio desde esa posición, solo si es la única que tienes ahí. Las filas game sin to_epd nunca cuentan.
-- security invoker: solo ves lo tuyo.
create or replace function public.move_review_totals()
returns table (epd text, to_epd text, study_ok integer, study_fail integer, game_ok integer, game_fail integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with r as (
    select l.epd,
           coalesce(l.to_epd, u.to_epd) as to_epd,
           l.source, l.grade
      from public.review_log l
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
     where l.user_id = (select auth.uid())
  )
  select r.epd, r.to_epd,
         (count(*) filter (where r.source <> 'game' and r.grade <> 'again'))::integer,
         (count(*) filter (where r.source <> 'game' and r.grade = 'again'))::integer,
         (count(*) filter (where r.source = 'game' and r.grade <> 'again'))::integer,
         (count(*) filter (where r.source = 'game' and r.grade = 'again'))::integer
    from r
   where r.to_epd is not null
   group by r.epd, r.to_epd;
$$;
revoke execute on function public.move_review_totals() from public, anon;
grant execute on function public.move_review_totals() to authenticated;
