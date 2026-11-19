-- Paso 3: tus partidas.

-- Cuentas y nombres con los que juegas: usuarios de Lichess y nombres que
-- aparecen en tus PGN ("Barbas, Fernando"). Sirven para saber qué partidas
-- son tuyas y con qué color jugaste. Cada usuario tiene las suyas.
create table public.player_accounts (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  kind        text not null check (kind in ('lichess', 'name')),
  value       text not null,
  synced_at   timestamptz, -- Lichess: hasta cuándo se han descargado partidas
  created_at  timestamptz not null default now(),
  primary key (user_id, kind, value)
);
alter table public.player_accounts enable row level security;
create policy "mis cuentas" on public.player_accounts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.player_accounts to authenticated;

-- Con qué cuenta o nombre se jugó la partida, y hora exacta (Lichess) para
-- ordenarla con los repasos.
alter table public.games add column account text;
alter table public.games add column played_ts timestamptz;
create index on public.games (user_id, played_at);

-- Desviaciones: también "la partida acabó dentro del libro", y cuántas
-- jugadas siguió el libro antes de salir.
alter table public.game_deviations drop constraint game_deviations_kind_check;
alter table public.game_deviations add constraint game_deviations_kind_check
  check (kind in ('mine', 'gap', 'end', 'inside'));
alter table public.game_deviations add column book_plies integer not null default 0;
