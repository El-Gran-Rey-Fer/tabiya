-- Aciertos y fallos por jugada, separados por origen, para la ficha de posición. Solo lectura.
-- Estudio = review, learn y drill. Partidas = game. Se cuenta en review_log (no se resta de successes).
-- Las filas sin to_epd (anteriores a esa columna) no se pueden atribuir a una jugada y no cuentan.
-- security invoker: solo ves lo tuyo.
create or replace function public.move_review_totals()
returns table (epd text, to_epd text, study_ok integer, study_fail integer, game_ok integer, game_fail integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.epd, l.to_epd,
         (count(*) filter (where l.source <> 'game' and l.grade <> 'again'))::integer,
         (count(*) filter (where l.source <> 'game' and l.grade = 'again'))::integer,
         (count(*) filter (where l.source = 'game' and l.grade <> 'again'))::integer,
         (count(*) filter (where l.source = 'game' and l.grade = 'again'))::integer
    from public.review_log l
   where l.user_id = (select auth.uid())
     and l.to_epd is not null
   group by l.epd, l.to_epd;
$$;
revoke execute on function public.move_review_totals() from public, anon;
grant execute on function public.move_review_totals() to authenticated;
