-- Partidas como repaso, segunda versión de las reglas. Solo añade y se puede repetir.
-- Las partidas aplicadas con la versión 1 (rules = 1) perdieron repasos (se marcaban antes de subirlos y los
-- aciertos sin estudiar no contaban): vuelven a salir en games_to_review y se reprocesan una vez. Es seguro:
-- los ids de repaso son estables y la regla de fechas no pisa un repaso más reciente.

alter table public.game_review_applied add column if not exists rules smallint not null default 1;

drop policy if exists "actualizar mis partidas aplicadas" on public.game_review_applied;
create policy "actualizar mis partidas aplicadas" on public.game_review_applied for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid()
    and exists (select 1 from public.games g where g.id = public.game_review_applied.game_id and g.user_id = auth.uid()));
grant update on public.game_review_applied to authenticated;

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
                      where a.game_id = g.id and a.user_id = g.user_id and a.rules >= 2)
   order by coalesce(g.played_ts, g.played_at::timestamptz + interval '12 hours') asc nulls last, g.id
   limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;
revoke execute on function public.games_to_review(integer) from public, anon;
grant execute on function public.games_to_review(integer) to authenticated;
