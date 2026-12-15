-- Cuántas partidas faltan por aplicar como repaso (misma condición que games_to_review). Solo añade y se puede repetir.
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
                      where a.game_id = g.id and a.user_id = g.user_id and a.rules >= 2);
$$;
revoke execute on function public.games_review_pending_count() from public, anon;
grant execute on function public.games_review_pending_count() to authenticated;
