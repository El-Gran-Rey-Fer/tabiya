-- Partidas como repaso, quinta versión de las reglas: el fallo en partida cuenta en el historial aunque la tarjeta sea nueva o la partida anterior a su último repaso (salidas del libro incluidas).
-- Las partidas aplicadas con rules < 5 vuelven a salir y se reprocesan una vez. Seguro: los ids de repaso son estables (sin duplicados) y el servidor no pisa una tarjeta más reciente. Solo sustituye funciones, se puede repetir.

create or replace function public.games_to_review(p_limit integer default 50)
returns table (game_id uuid, user_color text, speed text, played timestamptz, epds text[], sans text[])
language sql
stable
security invoker
set search_path = ''
as $$
  select g.id, g.user_color, g.speed,
         coalesce(g.played_ts, g.played_at::timestamptz + interval '12 hours'),
         p.epds, p.sans
    from public.games g
    join public.game_positions p on p.game_id = g.id
   where g.user_id = (select auth.uid())
     and g.user_color is not null
     and not exists (select 1 from public.game_review_applied a
                      where a.game_id = g.id and a.user_id = g.user_id and a.rules >= 5)
   order by coalesce(g.played_ts, g.played_at::timestamptz + interval '12 hours') asc nulls last, g.id
   limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;
revoke execute on function public.games_to_review(integer) from public, anon;
grant execute on function public.games_to_review(integer) to authenticated;

create or replace function public.games_review_pending_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
    from public.games g
   where g.user_id = (select auth.uid())
     and g.user_color is not null
     and exists (select 1 from public.game_positions p where p.game_id = g.id)
     and not exists (select 1 from public.game_review_applied a
                      where a.game_id = g.id and a.user_id = g.user_id and a.rules >= 5);
$$;
revoke execute on function public.games_review_pending_count() from public, anon;
grant execute on function public.games_review_pending_count() to authenticated;

notify pgrst, 'reload schema';
