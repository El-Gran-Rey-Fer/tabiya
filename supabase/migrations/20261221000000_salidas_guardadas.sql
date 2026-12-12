-- Salidas del libro guardadas. Antes, my_games() (y con ella stats_summary, stats_progress, stats_games
-- y games_page) llamaba a game_exits(), que recalcula desde cero, contra el libro de hoy, dónde sale cada
-- partida del libro: unos 3 s en Estadísticas y 4 s en Inicio, y crece con los repertorios y las partidas.
-- Ahora el resultado se guarda por usuario (game_exit_cache) y solo se recalcula cuando cambia el libro
-- (book_state.version sube) o llegan partidas nuevas. El recálculo lo pide la app con refresh_game_exits().
-- Mientras tanto se enseña lo guardado y stats_summary avisa con "stale": true.
--
--   * game_exit_cache: una fila por partida con posiciones ya calculada. kind es null si la partida
--     no entra en ningún libro (se guarda igual para no recalcularla).
--   * book_state: version (sube con cada cambio del libro) y computed_version (la que se calculó).
--   * Triggers de SENTENCIA (no por fila: una importación mete miles de jugadas) en repertoire_moves,
--     repertoires (color y borrado) y repertoire_members: suben la versión de quien lo hace y de los
--     miembros afectados. Al actualizar jugadas, solo si cambia lo que define el libro (repertorio,
--     posiciones o SAN): marcar importante, la prioridad o reordenar no lo cambian.
--   * Triggers en game_positions y games (user_color): borran la salida guardada de la partida cuyas
--     posiciones o color cambian, para que el refresco incremental la recalcule.
--   * cached_exits(p_epd): mismo contrato que game_exits(), leyendo la caché.
--   * exits_stale(): true si el libro cambió o hay partidas con posiciones sin calcular.
--   * refresh_game_exits(p_limit): recalcula por TANDAS (como mucho p_limit partidas por llamada, para no
--     pasar del tiempo máximo de la API): si el libro cambió, vacía la caché y sigue; si no, solo las
--     partidas sin fila. Devuelve {computed, remaining, restart}; la app repite mientras quede trabajo.
--   * my_games() lee de la caché; stats_summary devuelve además "stale".
-- Solo añade y se puede repetir (if not exists, or replace, drop ... if exists).

create table if not exists public.game_exit_cache (
  game_id       uuid primary key references public.games on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  kind          text,
  ply           integer,
  epd           text,
  expected      text[],
  played        text,
  book_plies    integer,
  repertoire_id uuid,
  computed_at   timestamptz not null default now()
);
create index if not exists game_exit_cache_user_idx on public.game_exit_cache (user_id);

create table if not exists public.book_state (
  user_id          uuid primary key references auth.users on delete cascade,
  version          bigint not null default 0,
  computed_version bigint not null default 0
);

alter table public.game_exit_cache enable row level security;
alter table public.book_state enable row level security;

drop policy if exists "ver mis salidas" on public.game_exit_cache;
create policy "ver mis salidas" on public.game_exit_cache for select to authenticated using (user_id = auth.uid());
drop policy if exists "guardar mis salidas" on public.game_exit_cache;
-- Solo de partidas propias (no basta con poner el propio user_id).
create policy "guardar mis salidas" on public.game_exit_cache for insert to authenticated
  with check (user_id = auth.uid()
    and exists (select 1 from public.games g where g.id = public.game_exit_cache.game_id and g.user_id = auth.uid()));
drop policy if exists "borrar mis salidas" on public.game_exit_cache;
create policy "borrar mis salidas" on public.game_exit_cache for delete to authenticated using (user_id = auth.uid());

drop policy if exists "ver mi estado del libro" on public.book_state;
create policy "ver mi estado del libro" on public.book_state for select to authenticated using (user_id = auth.uid());
drop policy if exists "crear mi estado del libro" on public.book_state;
create policy "crear mi estado del libro" on public.book_state for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "actualizar mi estado del libro" on public.book_state;
create policy "actualizar mi estado del libro" on public.book_state for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.game_exit_cache, public.book_state from anon;
grant select, insert, delete on public.game_exit_cache to authenticated;
grant select, insert, update on public.book_state to authenticated;

-- Sube la versión del libro de unos usuarios (security definer: solo suma 1 a un contador, y puede
-- tocar la fila de otros miembros del mismo repertorio). Nadie puede llamarla desde la API.
create or replace function public.bump_book_version(p_users uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.book_state (user_id, version, computed_version)
  -- Solo usuarios que siguen existiendo (al borrar un usuario, sus triggers también llegan aquí) y siempre
  -- en el mismo orden, para que dos sentencias a la vez no se bloqueen la una a la otra.
  select distinct u, 1, 0 from unnest(p_users) u
   where u is not null and exists (select 1 from auth.users a where a.id = u)
   order by u
  on conflict (user_id) do update set version = public.book_state.version + 1;
$$;
revoke execute on function public.bump_book_version(uuid[]) from public, anon, authenticated;

-- Quién ve el libro de unos repertorios: quien hace el cambio y sus miembros.
create or replace function public.bump_book_of_repertoires(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  select public.bump_book_version(
    array[auth.uid()] || coalesce((select array_agg(distinct m.user_id) from public.repertoire_members m
                                    where m.repertoire_id = any (p_ids)), '{}'::uuid[]));
$$;
revoke execute on function public.bump_book_of_repertoires(uuid[]) from public, anon, authenticated;

-- Funciones de los triggers. Cada sentencia sube la versión una sola vez, sean 1 o 10 000 filas.
create or replace function public.trg_book_moves() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Una sentencia que no toca ninguna fila (también las del borrado en cascada) no cambia el libro.
  if exists (select 1 from changed) then
    perform public.bump_book_of_repertoires((select coalesce(array_agg(distinct c.repertoire_id), '{}'::uuid[]) from changed c));
  end if;
  return null;
end $$;
revoke execute on function public.trg_book_moves() from public, anon, authenticated;

-- Update de jugadas: solo cambia el libro si cambia repertorio, posiciones o SAN. Se compara el conjunto de
-- filas de antes y de después (sin depender de la clave): una jugada que pasa de un repertorio a otro avisa a los dos.
create or replace function public.trg_book_moves_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_reps uuid[];
begin
  select coalesce(array_agg(distinct d.repertoire_id), '{}'::uuid[]) into v_reps from (
    (select repertoire_id, from_epd, to_epd, san from changed except all select repertoire_id, from_epd, to_epd, san from old_changed)
    union all
    (select repertoire_id, from_epd, to_epd, san from old_changed except all select repertoire_id, from_epd, to_epd, san from changed)) d;
  if cardinality(v_reps) > 0 then
    perform public.bump_book_of_repertoires(v_reps);
  end if;
  return null;
end $$;
revoke execute on function public.trg_book_moves_update() from public, anon, authenticated;

create or replace function public.trg_book_repertoires() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Solo importa el cambio de color (un repertorio cambia de libro); renombrarlo no.
  if exists (select 1 from changed c join old_changed o on o.id = c.id where c.color is distinct from o.color) then
    perform public.bump_book_of_repertoires((select coalesce(array_agg(distinct c.id), '{}'::uuid[]) from changed c));
  end if;
  return null;
end $$;
revoke execute on function public.trg_book_repertoires() from public, anon, authenticated;

-- Antes de borrar un repertorio aún están sus miembros (después, el borrado en cascada se los lleva).
create or replace function public.trg_book_repertoire_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.bump_book_of_repertoires(array[old.id]);
  return old;
end $$;
revoke execute on function public.trg_book_repertoire_delete() from public, anon, authenticated;

create or replace function public.trg_book_members() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from changed) then
    perform public.bump_book_version((select coalesce(array_agg(distinct c.user_id), '{}'::uuid[]) from changed c));
  end if;
  return null;
end $$;
revoke execute on function public.trg_book_members() from public, anon, authenticated;

-- Un miembro cambia de usuario o de repertorio: avisa a los afectados (los de antes y los de después).
create or replace function public.trg_book_members_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_users uuid[];
begin
  select coalesce(array_agg(distinct d.user_id), '{}'::uuid[]) into v_users from (
    (select repertoire_id, user_id from changed except all select repertoire_id, user_id from old_changed)
    union all
    (select repertoire_id, user_id from old_changed except all select repertoire_id, user_id from changed)) d;
  if cardinality(v_users) > 0 then
    perform public.bump_book_version(v_users);
  end if;
  return null;
end $$;
revoke execute on function public.trg_book_members_update() from public, anon, authenticated;

-- Las posiciones o el color de una partida cambian: su salida guardada ya no vale. Se borra y exits_stale()
-- la ve como pendiente (el refresco incremental la recalcula).
create or replace function public.trg_exit_drop_positions() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.game_exit_cache c where c.game_id in (select game_id from changed);
  return null;
end $$;
revoke execute on function public.trg_exit_drop_positions() from public, anon, authenticated;

create or replace function public.trg_exit_drop_color() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.game_exit_cache c
   where c.game_id in (select n.id from changed n join old_changed o on o.id = n.id where n.user_color is distinct from o.user_color);
  return null;
end $$;
revoke execute on function public.trg_exit_drop_color() from public, anon, authenticated;

drop trigger if exists book_moves_insert on public.repertoire_moves;
create trigger book_moves_insert after insert on public.repertoire_moves
  referencing new table as changed for each statement execute function public.trg_book_moves();
drop trigger if exists book_moves_update on public.repertoire_moves;
create trigger book_moves_update after update on public.repertoire_moves
  referencing old table as old_changed new table as changed for each statement execute function public.trg_book_moves_update();
drop trigger if exists book_moves_delete on public.repertoire_moves;
create trigger book_moves_delete after delete on public.repertoire_moves
  referencing old table as changed for each statement execute function public.trg_book_moves();

drop trigger if exists book_repertoires_color on public.repertoires;
create trigger book_repertoires_color after update on public.repertoires
  referencing old table as old_changed new table as changed for each statement execute function public.trg_book_repertoires();
drop trigger if exists book_repertoires_delete on public.repertoires;
create trigger book_repertoires_delete before delete on public.repertoires
  for each row execute function public.trg_book_repertoire_delete();

drop trigger if exists book_members_insert on public.repertoire_members;
create trigger book_members_insert after insert on public.repertoire_members
  referencing new table as changed for each statement execute function public.trg_book_members();
drop trigger if exists book_members_delete on public.repertoire_members;
create trigger book_members_delete after delete on public.repertoire_members
  referencing old table as changed for each statement execute function public.trg_book_members();
-- Sin lista de columnas (Postgres no la admite con tablas de transición): la función compara y sale si no cambió nada.
drop trigger if exists book_members_update on public.repertoire_members;
create trigger book_members_update after update on public.repertoire_members
  referencing old table as old_changed new table as changed for each statement execute function public.trg_book_members_update();

drop trigger if exists exit_drop_positions_update on public.game_positions;
create trigger exit_drop_positions_update after update on public.game_positions
  referencing new table as changed for each statement execute function public.trg_exit_drop_positions();
drop trigger if exists exit_drop_positions_delete on public.game_positions;
create trigger exit_drop_positions_delete after delete on public.game_positions
  referencing old table as changed for each statement execute function public.trg_exit_drop_positions();
drop trigger if exists exit_drop_color on public.games;
create trigger exit_drop_color after update on public.games
  referencing old table as old_changed new table as changed for each statement execute function public.trg_exit_drop_color();

-- Las salidas guardadas, con el mismo contrato que game_exits(): solo partidas con libro (kind no es null).
-- p_epd: solo las filas cuya salida es esa posición.
create or replace function public.cached_exits(p_epd text default null)
returns table (
  game_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer, repertoire_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.game_id, c.kind, c.ply, c.epd, c.expected, c.played, c.book_plies, c.repertoire_id
    from public.game_exit_cache c
   where c.user_id = (select auth.uid()) and c.kind is not null
     and (p_epd is null or c.epd = p_epd);
$$;

-- ¿Lo guardado está al día? No si el libro cambió desde el último cálculo, o si hay partidas con
-- posiciones (y con color) sin fila en la caché.
create or replace function public.exits_stale()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.book_state b where b.user_id = (select auth.uid()) and b.computed_version < b.version)
      or exists (select 1 from public.games g
                  where g.user_id = (select auth.uid()) and g.user_color is not null
                    and exists (select 1 from public.game_positions p where p.game_id = g.id)
                    and not exists (select 1 from public.game_exit_cache c where c.game_id = g.id));
$$;

-- Recalcula las salidas guardadas por tandas. Si el libro cambió, vacía la caché del usuario y fija
-- computed_version a la versión leída al empezar, en la misma llamada; a partir de ahí es igual que el caso
-- incremental: calcula como mucho p_limit partidas con posiciones y sin fila. Devuelve
--   computed: partidas calculadas en esta llamada,
--   remaining: las que quedan por calcular (la app repite la llamada mientras sea > 0),
--   restart: true si el libro cambió durante la tanda (otro editor): lo calculado puede ser de un libro
--            anterior, la versión sigue por delante de computed_version y la siguiente llamada vacía y vuelve a empezar.
-- Todo en una transacción: quien lee mientras tanto ve lo anterior, nunca una caché a medias. Se puede repetir.
drop function if exists public.refresh_game_exits();
create or replace function public.refresh_game_exits(p_limit integer default 1500)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ver bigint;
  v_comp bigint;
  v_now bigint;
  v_ids uuid[];
  v_pending integer;
  v_n integer := 0;
  v_limit integer := greatest(1, coalesce(p_limit, 1500));
begin
  if v_uid is null then return jsonb_build_object('computed', 0, 'remaining', 0, 'restart', false); end if;
  -- Uno a la vez por usuario: el segundo espera y, al entrar, ya lo encuentra al día.
  perform pg_advisory_xact_lock(hashtextextended('game_exits:' || v_uid::text, 0));
  insert into public.book_state (user_id, version, computed_version) values (v_uid, 0, 0) on conflict (user_id) do nothing;
  select b.version, b.computed_version into v_ver, v_comp from public.book_state b where b.user_id = v_uid;

  if v_comp < v_ver then
    delete from public.game_exit_cache where user_id = v_uid;
    update public.book_state set computed_version = v_ver where user_id = v_uid and computed_version < v_ver;
  end if;

  select count(*) into v_pending
    from public.games g
   where g.user_id = v_uid and g.user_color is not null
     and exists (select 1 from public.game_positions p where p.game_id = g.id)
     and not exists (select 1 from public.game_exit_cache c where c.game_id = g.id);

  if v_pending > 0 then
    select array_agg(t.id) into v_ids from (
      select g.id
        from public.games g
       where g.user_id = v_uid and g.user_color is not null
         and exists (select 1 from public.game_positions p where p.game_id = g.id)
         and not exists (select 1 from public.game_exit_cache c where c.game_id = g.id)
       order by g.id
       limit v_limit) t;

    insert into public.game_exit_cache (game_id, user_id, kind, ply, epd, expected, played, book_plies, repertoire_id)
    select i.id, v_uid, d.kind, d.ply, d.epd, d.expected, d.played, d.book_plies, d.repertoire_id
      from unnest(v_ids) as i(id)
      left join public.game_exits(v_ids) d on d.game_id = i.id
    on conflict (game_id) do nothing;
    get diagnostics v_n = row_count;
  end if;

  select b.version into v_now from public.book_state b where b.user_id = v_uid;
  return jsonb_build_object('computed', v_n, 'remaining', greatest(v_pending - v_n, 0), 'restart', v_now > v_ver);
end;
$$;

-- Cada partida con su salida del libro (la guardada) y su resultado para ti. Solo las tuyas.
-- Mismas columnas que antes; lo único que cambia es de dónde sale la salida (la caché, no el cálculo).
create or replace function public.my_games()
returns table (
  id uuid, played_at date, played_ts timestamptz, speed text, user_color text, account text,
  opponent text, opponent_elo integer, result text, source text, source_id text,
  repertoire_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer,
  outcome text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select g.id, g.played_at, g.played_ts, g.speed, g.user_color, g.account, g.opponent, g.opponent_elo, g.result,
         g.source, g.source_id,
         d.repertoire_id, d.kind, d.ply, d.epd, d.expected, d.played, d.book_plies,
         case
           when g.result = '1/2-1/2' then 'draw'
           when g.result = '1-0' then case g.user_color when 'white' then 'win' when 'black' then 'loss' end
           when g.result = '0-1' then case g.user_color when 'black' then 'win' when 'white' then 'loss' end
         end
    from public.games g
    left join public.cached_exits() d on d.game_id = g.id
   where g.user_id = (select auth.uid());
$$;

-- stats_summary: idéntica a la de 20261217000000 (diez por sección) y con "stale" al final: true si lo
-- guardado no está al día (la app pide refresh_game_exits() y vuelve a leer).
create or replace function public.stats_summary(p_filters jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  -- Las partidas se calculan una sola vez (sin el filtro de temporada, que da las temporadas disponibles).
  with base as materialized (select * from public.stats_games(p_filters - 'season')),
  f as (select * from base where coalesce(p_filters->>'season', '') = '' or season::text = p_filters->>'season'),
  per_played as (
    -- Una fila por posición y jugada: lo que se jugó donde te sales, donde se sale el rival o donde se acaba tu libro.
    select kind, user_color, epd, played, min(ply) as ply, count(*) as games,
           (array_agg(repertoire_id order by repertoire_id))[1] as repertoire_id,
           count(*) filter (where outcome = 'win') as win, count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss, max(played_at) as last,
           (array_agg(coalesce(to_jsonb(expected), '[]'::jsonb) order by played_at desc nulls last))[1] as expected
      from f where kind in ('mine', 'gap', 'end') group by kind, user_color, epd, played
  ), opening_groups as (
    select user_color, (array_agg(repertoire_id order by repertoire_id))[1] as repertoire_id, epd, count(*) as games,
           count(*) filter (where outcome = 'win') as win,
           count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss,
           coalesce(sum(opponent_elo), 0) as elo_sum, count(opponent_elo) as elo_n,
           row_number() over (order by count(*) desc, user_color, epd) as rn
      from f where kind is not null group by user_color, epd
  ), spots as (
    -- Donde te sales tú o se acaba tu libro: una fila por posición, con lo jugado y cuántas veces.
    select kind, user_color, (array_agg(repertoire_id order by repertoire_id))[1] as repertoire_id, epd,
           min(ply) as ply, sum(games)::int as games, sum(win)::int as win,
           sum(draw)::int as draw, sum(loss)::int as loss, max(last) as last, (array_agg(expected order by last desc nulls last))[1] as expected,
           coalesce(jsonb_object_agg(played, games) filter (where played is not null), '{}'::jsonb) as played
      from per_played where kind in ('mine', 'end') group by kind, user_color, epd
    union all
    -- Donde se sale el rival: una fila por jugada suya, lo que te falta en el libro.
    select kind, user_color, repertoire_id, epd, ply, games::int, win::int, draw::int, loss::int, last, expected,
           case when played is null then '{}'::jsonb else jsonb_build_object(played, games) end
      from per_played where kind = 'gap'
  )
  select jsonb_build_object(
    'total', (select jsonb_build_object(
                'games', count(*), 'win', count(*) filter (where outcome = 'win'),
                'draw', count(*) filter (where outcome = 'draw'), 'loss', count(*) filter (where outcome = 'loss'),
                'elo', round(avg(opponent_elo)), 'elo_sum', coalesce(sum(opponent_elo), 0), 'elo_n', count(opponent_elo),
                'with_book', count(*) filter (where kind is not null),
                'mine', count(*) filter (where kind = 'mine'), 'gap', count(*) filter (where kind = 'gap'),
                'end', count(*) filter (where kind = 'end'), 'inside', count(*) filter (where kind = 'inside'),
                'book_plies', coalesce(sum(book_plies) filter (where kind is not null), 0)) from f),
    'byColor', (select coalesce(jsonb_agg(r order by r.key), '[]'::jsonb) from (
                 select user_color as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss
                   from f where user_color is not null group by user_color) r),
    'bySpeed', (select coalesce(jsonb_agg(r order by r.games desc), '[]'::jsonb) from (
                 select speed as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss
                   from f where speed is not null group by speed) r),
    'byRep', '[]'::jsonb,
    'mine', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'mine' order by games desc, last desc nulls last limit 10) r),
    'gaps', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'gap' order by games desc, last desc nulls last limit 10) r),
    'ends', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'end' order by games desc, last desc nulls last limit 10) r),
    -- Cuántas posiciones hay en cada lista (las listas llevan las 10 más repetidas).
    'counts', (select jsonb_build_object('mine', count(*) filter (where kind = 'mine'), 'gaps', count(*) filter (where kind = 'gap'),
                                         'ends', count(*) filter (where kind = 'end')) from spots),
    -- Para poner nombre a la apertura de cada partida (el nombre sale del árbol del repertorio, en la app).
    'openings', (select coalesce(jsonb_agg(to_jsonb(r) - 'rn'), '[]'::jsonb) from opening_groups r where rn <= 1500),
    'openings_other', (select jsonb_build_object('games', coalesce(sum(games), 0), 'win', coalesce(sum(win), 0), 'draw', coalesce(sum(draw), 0),
                              'loss', coalesce(sum(loss), 0), 'elo_sum', coalesce(sum(elo_sum), 0), 'elo_n', coalesce(sum(elo_n), 0))
                         from opening_groups where rn > 1500),
    'seasons', (select coalesce(jsonb_agg(distinct season order by season desc), '[]'::jsonb)
                  from base where season is not null)
  ) || jsonb_build_object('stale', public.exits_stale());
$$;

revoke execute on function public.cached_exits(text) from public, anon;
grant execute on function public.cached_exits(text) to authenticated;
revoke execute on function public.exits_stale() from public, anon;
grant execute on function public.exits_stale() to authenticated;
revoke execute on function public.refresh_game_exits(integer) from public, anon;
grant execute on function public.refresh_game_exits(integer) to authenticated;
revoke execute on function public.my_games() from public, anon;
grant execute on function public.my_games() to authenticated;
revoke execute on function public.stats_summary(jsonb) from public, anon;
grant execute on function public.stats_summary(jsonb) to authenticated;
