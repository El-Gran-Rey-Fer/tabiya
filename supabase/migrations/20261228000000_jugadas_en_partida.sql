-- Jugadas de tu libro que han salido acertadas en tus partidas reales (contador de rama). Solo lectura.
-- Salen de review_log (source = 'game'); un fallo (grade = 'again') no cuenta. security invoker: solo ves las tuyas.
create or replace function public.game_played_moves(p_repertoire uuid)
returns table (epd text, to_epd text, games integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.epd, l.to_epd, count(*)::integer
    from public.review_log l
   where l.user_id = (select auth.uid())
     and l.repertoire_id = p_repertoire
     and l.source = 'game'
     and l.grade <> 'again'
     and l.to_epd is not null
   group by l.epd, l.to_epd;
$$;
revoke execute on function public.game_played_moves(uuid) from public, anon;
grant execute on function public.game_played_moves(uuid) to authenticated;
