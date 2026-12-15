-- Resultados de tus partidas por jugada, de todos tus repertorios juntos. Solo lectura.
-- Las tarjetas son comunes a todos tus repertorios, así que sus aciertos también: una partida aplicada
-- a un repertorio cuenta en la misma jugada de los demás. security invoker: solo ves los tuyos.
create or replace function public.game_move_totals()
returns table (epd text, to_epd text, ok integer, fail integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.epd, l.to_epd,
         (count(*) filter (where l.grade <> 'again'))::integer,
         (count(*) filter (where l.grade = 'again'))::integer
    from public.review_log l
   where l.user_id = (select auth.uid())
     and l.source = 'game'
     and l.to_epd is not null
   group by l.epd, l.to_epd;
$$;
revoke execute on function public.game_move_totals() from public, anon;
grant execute on function public.game_move_totals() to authenticated;
