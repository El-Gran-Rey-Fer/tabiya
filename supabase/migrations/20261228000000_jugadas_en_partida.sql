-- Resultados de tus partidas reales por jugada de tu libro (aciertos y fallos). Solo lectura.
-- Salen de review_log (source = 'game'); un fallo es grade = 'again'. security invoker: solo ves los tuyos.
drop function if exists public.game_played_moves(uuid);

create or replace function public.game_move_results(p_repertoire uuid)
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
     and l.repertoire_id = p_repertoire
     and l.source = 'game'
     and l.to_epd is not null
   group by l.epd, l.to_epd;
$$;
revoke execute on function public.game_move_results(uuid) from public, anon;
grant execute on function public.game_move_results(uuid) to authenticated;
