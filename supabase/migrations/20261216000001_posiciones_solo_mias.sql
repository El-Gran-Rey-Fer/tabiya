-- Las posiciones solo se guardan para partidas propias. La política de la 20261216000000 solo
-- comprobaba user_id, así que se podían insertar posiciones en nombre de una partida ajena (con el
-- propio user_id). Ahora, además, la partida tiene que ser mía.
-- Solo añade (se vuelve a crear la política) y se puede repetir.

drop policy if exists "gestionar mis posiciones" on public.game_positions;
create policy "gestionar mis posiciones" on public.game_positions for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.games g where g.id = public.game_positions.game_id and g.user_id = auth.uid())
  );

notify pgrst, 'reload schema';
