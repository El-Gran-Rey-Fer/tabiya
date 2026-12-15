-- Partidas como repaso (ajuste games_count_as_review). Solo añade y se puede repetir.
--
-- game_review_applied: qué partidas ya se han aplicado como repaso, para no repetir al volver a encender
-- el ajuste. Los fallos en partida se cuentan aparte de los del estudio sin columnas nuevas: son filas de
-- review_log con source = 'game' y grade = 'again' (move_cards.failures solo cuenta los del estudio).

create table if not exists public.game_review_applied (
  game_id    uuid not null references public.games on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  applied_at timestamptz not null default now(),
  primary key (game_id, user_id)
);
create index if not exists game_review_applied_user_idx on public.game_review_applied (user_id);

alter table public.game_review_applied enable row level security;

drop policy if exists "ver mis partidas aplicadas" on public.game_review_applied;
create policy "ver mis partidas aplicadas" on public.game_review_applied for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "marcar mis partidas aplicadas" on public.game_review_applied;
-- Solo de partidas propias (no basta con poner el propio user_id).
create policy "marcar mis partidas aplicadas" on public.game_review_applied for insert to authenticated
  with check (user_id = auth.uid()
    and exists (select 1 from public.games g where g.id = public.game_review_applied.game_id and g.user_id = auth.uid()));
drop policy if exists "borrar mis partidas aplicadas" on public.game_review_applied;
create policy "borrar mis partidas aplicadas" on public.game_review_applied for delete to authenticated
  using (user_id = auth.uid());

revoke all on public.game_review_applied from anon;
grant select, insert, delete on public.game_review_applied to authenticated;

-- Las siguientes partidas por aplicar, de la más antigua a la más nueva, con sus posiciones (las que aún
-- no tienen posiciones se saltan: el relleno de la app las crea). security invoker: solo ves las tuyas.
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
     and not exists (select 1 from public.game_review_applied a where a.game_id = g.id and a.user_id = g.user_id)
   order by coalesce(g.played_ts, g.played_at::timestamptz + interval '12 hours') asc nulls last, g.id
   limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;
revoke execute on function public.games_to_review(integer) from public, anon;
grant execute on function public.games_to_review(integer) to authenticated;
