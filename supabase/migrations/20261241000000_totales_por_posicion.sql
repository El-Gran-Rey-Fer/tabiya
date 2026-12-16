-- La ficha de posición pedía el listado entero de totales (2.341 filas por usuario) y la API corta a 1.000
-- filas por petición, con orden no fijo: faltaban jugadas (1.e4 salía 0/0). Estas funciones devuelven solo
-- lo de UNA posición, así que nunca se acercan al tope. Solo añade. security invoker: solo ves lo tuyo.

-- Mismos totales que move_review_totals(), pero solo las jugadas que salen de la posición pedida.
create or replace function public.move_review_totals_for(p_epd text)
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
       and l.epd = p_epd
  )
  select r.epd, r.to_epd,
         (count(*) filter (where r.source <> 'game' and r.grade <> 'again'))::integer,
         (count(*) filter (where r.source <> 'game' and r.grade = 'again'))::integer,
         (count(*) filter (where r.source = 'game' and r.grade <> 'again'))::integer,
         (count(*) filter (where r.source = 'game' and r.grade = 'again'))::integer
    from r
   where r.to_epd is not null
   group by r.epd, r.to_epd
   order by r.to_epd;
$$;
revoke execute on function public.move_review_totals_for(text) from public, anon;
grant execute on function public.move_review_totals_for(text) to authenticated;

-- Con qué jugaste cuando te saliste tú de esa posición, ya contado en el servidor (antes se traían las
-- partidas una a una y con 1.000 filas se cortaba). Una fila por jugada distinta.
create or replace function public.mine_exit_counts_for(p_epd text)
returns table (played text, n integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.played, count(*)::integer
    from public.game_exits(null, p_epd) x
   where x.kind = 'mine' and x.played is not null
   group by x.played
   order by count(*) desc, x.played;
$$;
revoke execute on function public.mine_exit_counts_for(text) from public, anon;
grant execute on function public.mine_exit_counts_for(text) to authenticated;

notify pgrst, 'reload schema';
