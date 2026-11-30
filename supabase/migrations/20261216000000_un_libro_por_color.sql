-- Un solo libro por color. Hasta ahora cada partida se comparaba con UN repertorio (el que la
-- seguía más jugadas) y su salida se guardaba al importar (game_deviations). Ahora de cada
-- partida se guardan una vez sus posiciones (game_positions) y las salidas del libro se calculan
-- aquí, en SQL, siempre contra el libro de hoy: si cambias un repertorio, las estadísticas
-- cambian solas, sin reimportar.
--
-- El libro de un color B es el conjunto de posiciones (EPD) que aparecen como origen o destino
-- de alguna jugada de tus repertorios de ese color (los que ves, con RLS). Una partida con
-- user_color c tiene n jugadas y n + 1 posiciones: epds[1] es la inicial y epds[k + 1] la
-- posición tras la jugada k (sans[k] es su SAN).
--   * Entrada: la primera posición de la partida que está en B(c). Si no hay, la partida no
--     tiene fila (sin libro).
--   * Salida: la primera posición j después de la entrada que NO está en B(c). Se sale con la
--     jugada j - 1, jugada desde epds[j - 1]. Llegar a una posición del libro por otro camino
--     (una transposición) no es salir: se mira la posición, no la jugada.
--   * book_plies: con salida, j - 1 - entrada; sin salida, n - (entrada - 1). Si es 0, la
--     partida no tiene fila (como hoy, "sin repertorio").
--   * kind: sin salida, 'inside' (ply = n, epd = la posición final). Con salida, ply = j - 1,
--     epd = epds[j - 1] y played = sans[j - 1]; 'end' si esa posición no tiene jugadas en el
--     libro de ese color; si las tiene, 'mine' cuando mueve user_color y 'gap' si mueve el rival.
--     expected (mine y gap) son las jugadas del libro de ese color desde esa posición, sin
--     repetir y ordenadas.
--   * repertoire_id es solo una pista (para dar nombre a la apertura y abrir el árbol): el de
--     menor id entre los repertorios de ese color que contienen la posición de la fila.
--
-- Filtrar por un repertorio R es quedarse con las filas cuya posición (la de la salida, o la
-- final si la partida acaba dentro del libro) está en R y cuyo color es el de R (el mismo EPD
-- puede estar en el libro de los dos colores y no se mezclan). Las estadísticas se agrupan por
-- posición y color, no por repertorio. game_deviations se queda sin usar (no se borra).
--
-- Solo añade y se puede repetir (if not exists, or replace, drop policy if exists): en staging
-- se marcan como no aplicadas las migraciones de otras ramas y vuelven a ejecutarse.

-- Las posiciones de cada partida, calculadas una vez (la app las rellena desde el PGN).
create table if not exists public.game_positions (
  game_id    uuid primary key references public.games on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  epds       text[] not null,
  sans       text[] not null,
  created_at timestamptz not null default now(),
  check (cardinality(epds) = cardinality(sans) + 1)
);
create index if not exists game_positions_user_idx on public.game_positions (user_id);

alter table public.game_positions enable row level security;
-- Las mismas reglas que game_deviations: las mías, o las de un alumno que me ha dado permiso (solo lectura).
drop policy if exists "ver posiciones" on public.game_positions;
create policy "ver posiciones" on public.game_positions for select to authenticated
  using (public.can_see_games_of(user_id));
drop policy if exists "gestionar mis posiciones" on public.game_positions;
-- Solo se guardan posiciones de partidas propias (no basta con poner el propio user_id).
create policy "gestionar mis posiciones" on public.game_positions for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.games g where g.id = public.game_positions.game_id and g.user_id = auth.uid())
  );
grant select, insert, update, delete on public.game_positions to authenticated;

-- Dónde se sale cada partida mía del libro de su color (una fila por partida con libro).
-- p_game_ids: solo esas partidas. p_epd: solo las partidas que pasan por esa posición, y solo
-- las filas cuya salida es esa posición (para "con qué fallas").
-- El libro se arma una sola vez (de paso, por posición: las jugadas que tiene y el repertorio de
-- menor id) y cada partida se cruza con él de una pasada. El planificador no tiene estadísticas del
-- libro (sale de un group by) y elegiría bucles anidados (minutos con 10 000 partidas), así que esta
-- consulta va con hash joins, como uncovered_summary (y sin JIT, que con los bucles apagados el coste
-- estimado se dispara y compilaría la consulta, cientos de ms).
create or replace function public.game_exits(p_game_ids uuid[] default null, p_epd text default null)
returns table (
  game_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer, repertoire_id uuid
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_nestloop text := current_setting('enable_nestloop');
  v_jit text := current_setting('jit');
begin
  perform set_config('enable_nestloop', 'off', true);
  perform set_config('jit', 'off', true);
  return query
  with g as materialized (
    select gp.game_id, gm.user_color as color, gp.epds, gp.sans, cardinality(gp.sans) as n
      from public.game_positions gp
      join public.games gm on gm.id = gp.game_id
     where gm.user_id = (select auth.uid()) and gm.user_color is not null
       and (p_game_ids is null or gp.game_id = any (p_game_ids))
       and (p_epd is null or gp.epds @> array[p_epd])
  ), book as materialized (
    -- Una fila por posición y color del libro: sus jugadas (con repetidas) y el repertorio de menor id.
    select r.color, e.epd,
           array_agg(m.san) filter (where e.is_from) as sans,
           min(m.repertoire_id::text)::uuid as hint
      from public.repertoire_moves m
      join public.repertoires r on r.id = m.repertoire_id
     cross join lateral (values (m.from_epd, true), (m.to_epd, false)) e(epd, is_from)
     group by r.color, e.epd
  ), win1 as (
    -- Primera pasada, solo con las 30 primeras posiciones (casi todas las partidas se salen antes):
    -- la entrada (primera posición en el libro) y las posiciones fuera de él.
    select g.game_id,
           min(t.i) filter (where b.epd is not null)::integer as e,
           array_agg(t.i::integer) filter (where b.epd is null) as outs
      from g
     cross join lateral unnest(g.epds[1:30]) with ordinality as t(epd, i)
      left join book b on b.color = g.color and b.epd = t.epd
     group by g.game_id
  ), res1 as (
    -- j = primera posición fuera del libro después de la entrada (null si no hay).
    select w.game_id, w.e, (select min(x) from unnest(w.outs) x where x > w.e) as j from win1 w
  ), rest as materialized (
    -- Las que no se resolvieron en la primera pasada.
    select g.game_id, g.color, g.epds
      from g join res1 r on r.game_id = g.game_id
     where r.e is null or r.j is null
  ), win2 as (
    -- Segunda pasada, con la partida entera.
    select g.game_id,
           min(t.i) filter (where b.epd is not null)::integer as e,
           array_agg(t.i::integer) filter (where b.epd is null) as outs
      from rest g
     cross join lateral unnest(g.epds) with ordinality as t(epd, i)
      left join book b on b.color = g.color and b.epd = t.epd
     group by g.game_id
  ), res2 as (
    select w.game_id, w.e, (select min(x) from unnest(w.outs) x where x > w.e) as j from win2 w
  ), cut as materialized (
    select g.*, r.e, r.j
      from g
      join (select game_id, e, j from res1 where e is not null and j is not null
            union all
            select game_id, e, j from res2 where e is not null) r on r.game_id = g.game_id
  ), kept as (
    select c.game_id, c.color, c.j is null as inside,
           case when c.j is null then c.n else c.j - 1 end as ply,
           case when c.j is null then c.epds[c.n + 1] else c.epds[c.j - 1] end as epd,
           case when c.j is null then null else c.sans[c.j - 1] end as played,
           case when c.j is null then c.n + 1 - c.e else c.j - 1 - c.e end as bp
      from cut c
  ), exits as (
    select w.*, bk.hint,
           case when w.inside then '{}'::text[]
                else coalesce((select array_agg(d.s order by d.s collate "C")
                                 from (select distinct u as s from unnest(bk.sans) u) d), '{}'::text[]) end as expected
      from kept w
      join book bk on bk.color = w.color and bk.epd = w.epd
     where w.bp > 0 and (p_epd is null or w.epd = p_epd)
  )
  select x.game_id,
         case when x.inside then 'inside'
              when cardinality(x.expected) = 0 then 'end'
              when split_part(x.epd, ' ', 2) = case x.color when 'white' then 'w' else 'b' end then 'mine'
              else 'gap' end,
         x.ply, x.epd, x.expected, x.played, x.bp, x.hint
    from exits x;
  perform set_config('enable_nestloop', v_nestloop, true);
  perform set_config('jit', v_jit, true);
  return;
end;
$$;

-- Cada partida con su salida del libro (la de hoy) y su resultado para ti. Solo las tuyas.
-- Mismas columnas que antes; lo que cambia es de dónde sale la desviación.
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
    left join public.game_exits() d on d.game_id = g.id
   where g.user_id = (select auth.uid());
$$;

-- Una página de la lista, con los filtros de la pantalla Partidas. p_filters:
-- account, speed, year ('2025'), rep (id de repertorio, o '-' = sin libro), result
-- (win/draw/loss), kind (mine/gap/end/inside), since (fecha ISO). Con un repertorio entran las
-- partidas cuya posición de salida está en él. Devuelve {total, sum: {win, draw, loss, mine, gap,
-- end, inside}, rows: [...]}.
create or replace function public.games_page(p_filters jsonb default '{}'::jsonb, p_offset integer default 0, p_limit integer default 100)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with f as (
    select * from public.my_games() g
     where (coalesce(p_filters->>'account', '') = '' or g.account = p_filters->>'account')
       and (coalesce(p_filters->>'speed', '') = '' or g.speed = p_filters->>'speed')
       and (coalesce(p_filters->>'year', '') = '' or to_char(g.played_at, 'YYYY') = p_filters->>'year')
       and (coalesce(p_filters->>'rep', '') = ''
            or (p_filters->>'rep' = '-' and g.repertoire_id is null)
            or (g.epd is not null
                and exists (select 1 from public.repertoires r where r.color = g.user_color
                                and r.id = case when p_filters->>'rep' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                                then (p_filters->>'rep')::uuid end)
                and g.epd in (select m.from_epd from public.repertoire_moves m
                               where m.repertoire_id = case when p_filters->>'rep' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                                            then (p_filters->>'rep')::uuid end
                              union
                              select m.to_epd from public.repertoire_moves m
                               where m.repertoire_id = case when p_filters->>'rep' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                                            then (p_filters->>'rep')::uuid end)))
       and (coalesce(p_filters->>'result', '') = '' or g.outcome = p_filters->>'result')
       and (coalesce(p_filters->>'kind', '') = '' or g.kind = p_filters->>'kind')
       and (p_filters->>'since' is null
            or coalesce(g.played_ts, g.played_at::timestamptz) >= (p_filters->>'since')::timestamptz)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'sum', (select jsonb_build_object(
              'win', count(*) filter (where outcome = 'win'),
              'draw', count(*) filter (where outcome = 'draw'),
              'loss', count(*) filter (where outcome = 'loss'),
              'mine', count(*) filter (where kind = 'mine'),
              'gap', count(*) filter (where kind = 'gap'),
              'end', count(*) filter (where kind = 'end'),
              'inside', count(*) filter (where kind = 'inside')) from f),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.played_at desc nulls last, p.id)
        from (select * from f order by played_at desc nulls last, id
               limit least(greatest(p_limit, 1), 20000) offset greatest(p_offset, 0)) p
    ), '[]'::jsonb)
  );
$$;

-- Las partidas que cuentan, con el filtro aplicado y su temporada. El filtro de repertorio deja
-- las partidas cuya posición de salida (o final, si acaban dentro del libro) está en él.
create or replace function public.stats_games(p_filters jsonb default '{}'::jsonb)
returns table (
  id uuid, played_at date, speed text, user_color text, account text, opponent_elo integer, source text,
  repertoire_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer,
  outcome text, season integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.id, x.played_at, x.speed, x.user_color, x.account, x.opponent_elo, x.source,
         x.repertoire_id, x.kind, x.ply, x.epd, x.expected, x.played, x.book_plies, x.outcome, x.season
    from (
      select g.*,
             case when g.played_at is null then null
                  when extract(month from g.played_at) >= 7 then extract(year from g.played_at)::int
                  else extract(year from g.played_at)::int - 1 end as season
        from public.my_games() g
    ) x
   where (coalesce(p_filters->>'account', '') = '' or x.account = p_filters->>'account')
     and (coalesce(p_filters->>'speed', '') = '' or x.speed = p_filters->>'speed')
     and (coalesce(p_filters->>'source', '') = '' or x.source = p_filters->>'source')
     and (coalesce(p_filters->>'repertoire', '') = '' or (x.epd is not null
          and exists (select 1 from public.repertoires r where r.color = x.user_color
                          and r.id = case when p_filters->>'repertoire' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                          then (p_filters->>'repertoire')::uuid end)
          and x.epd in (select m.from_epd from public.repertoire_moves m
                         where m.repertoire_id = case when p_filters->>'repertoire' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                                      then (p_filters->>'repertoire')::uuid end
                        union
                        select m.to_epd from public.repertoire_moves m
                         where m.repertoire_id = case when p_filters->>'repertoire' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                                      then (p_filters->>'repertoire')::uuid end)))
     and (coalesce(p_filters->>'season', '') = '' or x.season::text = p_filters->>'season');
$$;

-- Todo lo que enseña la pantalla, menos la evolución y el estudio. Se agrupa por posición y color
-- (no por repertorio); repertoire_id es la pista para nombrar la apertura y orientar el tablero.
-- byRep ya no se usa: se devuelve vacío para que una app antigua no se rompa.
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
    'mine', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'mine' order by games desc, last desc nulls last limit 100) r),
    'gaps', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'gap' order by games desc, last desc nulls last limit 100) r),
    'ends', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'end' order by games desc, last desc nulls last limit 100) r),
    -- Cuántas posiciones hay en cada lista (las listas llevan las 100 más repetidas).
    'counts', (select jsonb_build_object('mine', count(*) filter (where kind = 'mine'), 'gaps', count(*) filter (where kind = 'gap'),
                                         'ends', count(*) filter (where kind = 'end')) from spots),
    -- Para poner nombre a la apertura de cada partida (el nombre sale del árbol del repertorio, en la app).
    'openings', (select coalesce(jsonb_agg(to_jsonb(r) - 'rn'), '[]'::jsonb) from opening_groups r where rn <= 1500),
    'openings_other', (select jsonb_build_object('games', coalesce(sum(games), 0), 'win', coalesce(sum(win), 0), 'draw', coalesce(sum(draw), 0),
                              'loss', coalesce(sum(loss), 0), 'elo_sum', coalesce(sum(elo_sum), 0), 'elo_n', coalesce(sum(elo_n), 0))
                         from opening_groups where rn > 1500),
    'seasons', (select coalesce(jsonb_agg(distinct season order by season desc), '[]'::jsonb)
                  from base where season is not null)
  );
$$;

-- Para el relleno desde la app: tus partidas que aún no tienen posiciones guardadas.
create or replace function public.games_missing_positions(p_limit integer default 200)
returns table (id uuid, pgn text)
language sql
stable
security invoker
set search_path = ''
as $$
  select g.id, g.pgn
    from public.games g
   where g.user_id = (select auth.uid())
     and not exists (select 1 from public.game_positions p where p.game_id = g.id)
   order by g.id
   limit least(greatest(p_limit, 1), 500);
$$;

create or replace function public.games_missing_count()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  select count(*)::integer
    from public.games g
   where g.user_id = (select auth.uid())
     and not exists (select 1 from public.game_positions p where p.game_id = g.id);
$$;

revoke execute on function public.game_exits(uuid[], text) from public, anon;
grant execute on function public.game_exits(uuid[], text) to authenticated;
revoke execute on function public.my_games() from public, anon;
grant execute on function public.my_games() to authenticated;
revoke execute on function public.games_page(jsonb, integer, integer) from public, anon;
grant execute on function public.games_page(jsonb, integer, integer) to authenticated;
revoke execute on function public.stats_games(jsonb) from public, anon;
grant execute on function public.stats_games(jsonb) to authenticated;
revoke execute on function public.stats_summary(jsonb) from public, anon;
grant execute on function public.stats_summary(jsonb) to authenticated;
revoke execute on function public.games_missing_positions(integer) from public, anon;
grant execute on function public.games_missing_positions(integer) to authenticated;
revoke execute on function public.games_missing_count() from public, anon;
grant execute on function public.games_missing_count() to authenticated;

-- Que la API vea las funciones nada más crearlas.
notify pgrst, 'reload schema';
