-- Prueba del cálculo de Estadísticas y de "un solo libro por color" (migraciones 20261214, 20261215,
-- 20261216 y 20261216000001), sobre un PostgreSQL de verdad. Solo se simula lo mínimo (auth.uid(), roles,
-- auth.users, games, repertoires, repertoire_moves, can_see_games_of...); las migraciones son las
-- reales, cargadas en orden. Corre en cada PR (workflow Pruebas, job "sql"). Si algo no se
-- cumple, el job falla y dice cuál.
-- Uso: psql -d pruebas_estadisticas -v ON_ERROR_STOP=1 -v m0=<migración 20261201> -v m1=<20261214> -v m2=<20261215> -v m3=<20261216> -v m4=<20261216000001> -v m5=<20261221> -f tools/pruebas-estadisticas.sql

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create schema auth;
create table auth.users (id uuid primary key);
-- El usuario sale de la variable tests.uid (como el JWT en Supabase); sin ella, el usuario de las pruebas.
create function auth.uid() returns uuid language sql stable as
$$ select coalesce(nullif(current_setting('tests.uid', true), ''), '00000000-0000-0000-0000-00000000000f')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000f'), ('00000000-0000-0000-0000-00000000000e');

create table public.repertoires (id uuid primary key, color text, owner_id uuid references auth.users on delete cascade);
create table public.repertoire_moves (
  repertoire_id uuid not null references public.repertoires on delete cascade, from_epd text, to_epd text, san text, ours boolean, priority smallint not null default 0, comment text);
create table public.repertoire_members (repertoire_id uuid not null references public.repertoires on delete cascade, user_id uuid not null references auth.users on delete cascade, role text, primary key (repertoire_id, user_id));
create table public.explorer_cache (epd text not null, bucket text not null, data jsonb not null, primary key (epd, bucket));
create table public.move_cards (user_id uuid, epd text, to_epd text, fsrs jsonb, successes int, failures int);
create table public.review_log (user_id uuid, repertoire_id uuid, grade text, reviewed_at timestamptz);

create table public.games (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
  pgn text not null default '', played_at date, played_ts timestamptz, speed text, user_color text, account text,
  opponent text, opponent_elo integer, result text, source text, source_id text
);
create table public.game_deviations (
  game_id uuid, repertoire_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer);
create table public.game_access_grants (student_id uuid, viewer_id uuid, revoked_at timestamptz);
create function public.can_see_games_of(student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select student = auth.uid() or exists (
    select 1 from public.game_access_grants
    where student_id = student and viewer_id = auth.uid() and revoked_at is null)
$$;
grant execute on function public.can_see_games_of(uuid) to authenticated;
alter table public.games enable row level security;
create policy "ver partidas" on public.games for select to authenticated using (public.can_see_games_of(user_id));
create policy "gestionar mis partidas" on public.games for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- repertoires y repertoire_moves sin RLS en el montaje (su regla real, ser miembro, depende de más tablas).
grant select on public.repertoire_members, public.repertoires, public.repertoire_moves, public.explorer_cache, public.game_access_grants to authenticated;
grant select, insert, update, delete on public.games to authenticated;
grant usage on schema public to authenticated;

\i :m0
\i :m1
-- Repetir las migraciones no debe fallar (en staging se vuelven a ejecutar).
\i :m1
\i :m2
\i :m2
\i :m3
\i :m3
\i :m4
\i :m4

-- Los resultados de los select de preparación no se imprimen; los errores sí.
\o /dev/null

-- Cada partida con el camino de sus posiciones. p_epds[1] es la inicial; hay una jugada menos que posiciones.
create temp table sc (name text primary key, id uuid);
create function pg_temp.addgame(p_name text, p_played_at date, p_speed text, p_color text, p_account text, p_elo int, p_source text,
                                p_result text, p_epds text[], p_sans text[]) returns uuid
language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.games (id, played_at, speed, user_color, account, opponent_elo, source, result)
    values (v, p_played_at, p_speed, p_color, p_account, p_elo, p_source, p_result);
  if p_epds is not null then insert into public.game_positions (game_id, epds, sans) values (v, p_epds, p_sans); end if;
  insert into sc values (p_name, v);
  return v;
end $$;

-- Dos repertorios: R1 (blancas) y R2 (negras). Posiciones con nombres inventados, con el campo de turno real.
--   R1: S -e4-> a1 -e5-> a2 -Nf3-> a3 -Nc6-> a4 -Bb5-> a5 -a6-> a6 -Ba4-> a7 -Nf6-> a8 (a4 tiene también d4)
--   R2 (negras): S -e4-> c1 -e5-> c2 -Nf3-> c3 -Nc6-> c4 -Bb5-> c5 -a6-> c6 -Ba4-> c7
insert into public.repertoires values
  ('00000000-0000-0000-0000-0000000000a1', 'white'), ('00000000-0000-0000-0000-0000000000a2', 'black');
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values
  ('00000000-0000-0000-0000-0000000000a1', 'S w', 'a1 b', 'e4', true), ('00000000-0000-0000-0000-0000000000a1', 'a1 b', 'a2 w', 'e5', false),
  ('00000000-0000-0000-0000-0000000000a1', 'a2 w', 'a3 b', 'Nf3', true), ('00000000-0000-0000-0000-0000000000a1', 'a3 b', 'a4 w', 'Nc6', false),
  ('00000000-0000-0000-0000-0000000000a1', 'a4 w', 'a5 b', 'Bb5', true), ('00000000-0000-0000-0000-0000000000a1', 'a5 b', 'a6 w', 'a6', false),
  ('00000000-0000-0000-0000-0000000000a1', 'a6 w', 'a7 b', 'Ba4', true), ('00000000-0000-0000-0000-0000000000a1', 'a7 b', 'a8 w', 'Nf6', false),
  ('00000000-0000-0000-0000-0000000000a1', 'a4 w', 'd5 b', 'd4', true),
  ('00000000-0000-0000-0000-0000000000a2', 'S w', 'c1 b', 'e4', false), ('00000000-0000-0000-0000-0000000000a2', 'c1 b', 'c2 w', 'e5', true),
  ('00000000-0000-0000-0000-0000000000a2', 'c2 w', 'c3 b', 'Nf3', false), ('00000000-0000-0000-0000-0000000000a2', 'c3 b', 'c4 w', 'Nc6', true),
  ('00000000-0000-0000-0000-0000000000a2', 'c4 w', 'c5 b', 'Bb5', false), ('00000000-0000-0000-0000-0000000000a2', 'c5 b', 'c6 w', 'a6', true),
  ('00000000-0000-0000-0000-0000000000a2', 'c6 w', 'c7 b', 'Ba4', false);

-- Nueve partidas. g1 es de la temporada 2024-25 (30 de junio) y g2 de la 2025-26 (1 de julio).
--   g1-g3: te sales tú en a4 (jugada 5), con 4 jugadas de libro. g4-g6: se sale el rival en c6 (jugada 7), 6 de libro.
--   g7: acaba tu libro en a8 (jugada 9, 8 de libro). g8: acaba dentro del libro (7 jugadas). g9: 1.a3, sin libro (0 de libro).
select pg_temp.addgame('g1', '2025-06-30', 'blitz', 'white', 'A', 1500, 'lichess', '1-0', array['S w','a1 b','a2 w','a3 b','a4 w','x5 b'], array['e4','e5','Nf3','Nc6','Bc4']);
select pg_temp.addgame('g2', '2025-07-01', 'blitz', 'white', 'A', 1600, 'lichess', '0-1', array['S w','a1 b','a2 w','a3 b','a4 w','x5 b'], array['e4','e5','Nf3','Nc6','Bc4']);
select pg_temp.addgame('g3', '2025-07-02', 'rapid', 'white', 'B', 1700, 'pgn',     '1/2-1/2', array['S w','a1 b','a2 w','a3 b','a4 w','x5 b'], array['e4','e5','Nf3','Nc6','Nc3']);
select pg_temp.addgame('g4', '2025-08-01', 'blitz', 'black', 'A', 1400, 'lichess', '0-1', array['S w','c1 b','c2 w','c3 b','c4 w','c5 b','c6 w','z8 b'], array['e4','e5','Nf3','Nc6','Bb5','a6','Bxc6']);
select pg_temp.addgame('g5', '2025-08-02', 'blitz', 'black', 'A', 1450, 'lichess', '0-1', array['S w','c1 b','c2 w','c3 b','c4 w','c5 b','c6 w','z8 b'], array['e4','e5','Nf3','Nc6','Bb5','a6','Bc4']);
select pg_temp.addgame('g6', '2025-08-03', 'blitz', 'black', 'A', 1500, 'lichess', '1-0', array['S w','c1 b','c2 w','c3 b','c4 w','c5 b','c6 w','z8 b'], array['e4','e5','Nf3','Nc6','Bb5','a6','Bxc6']);
select pg_temp.addgame('g7', '2026-01-10', 'blitz', 'white', 'A', 1800, 'lichess', '1-0', array['S w','a1 b','a2 w','a3 b','a4 w','a5 b','a6 w','a7 b','a8 w','x9 b'], array['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6','a3']);
select pg_temp.addgame('g8', '2026-01-11', 'blitz', 'white', 'A', 1900, 'lichess', '1/2-1/2', array['S w','a1 b','a2 w','a3 b','a4 w','a5 b','a6 w','a7 b'], array['e4','e5','Nf3','Nc6','Bb5','a6','Ba4']);
select pg_temp.addgame('g9', '2026-01-12', 'bullet', 'white', 'A', 1000, 'lichess', '0-1', array['S w','y1 b'], array['a3']);

create function pg_temp.sj(p_filters text) returns jsonb language sql as $$ select public.stats_summary(p_filters::jsonb) $$;

-- Totales y filtros (cuenta, ritmo, fuente, temporada de julio a junio, repertorio).
do $$ declare t jsonb := pg_temp.sj('{}')->'total'; begin
  assert (t->>'games')::int = 9 and (t->>'win')::int = 4 and (t->>'draw')::int = 2 and (t->>'loss')::int = 3, 'totales y resultados';
  assert (t->>'with_book')::int = 8, 'partidas con repertorio (la que sale en la primera jugada no tiene)';
  assert (t->>'mine')::int = 3 and (t->>'gap')::int = 3 and (t->>'end')::int = 1 and (t->>'inside')::int = 1, 'cuántas veces te sales, se sale el rival...';
  assert (t->>'book_plies')::int = 45, 'medias jugadas en el libro, solo de partidas con repertorio';
  assert (pg_temp.sj('{"account":"B"}')->'total'->>'games')::int = 1, 'filtro de cuenta';
  assert (pg_temp.sj('{"speed":"rapid"}')->'total'->>'games')::int = 1, 'filtro de ritmo';
  assert (pg_temp.sj('{"source":"pgn"}')->'total'->>'games')::int = 1, 'filtro de fuente';
  assert (pg_temp.sj('{"season":"2024"}')->'total'->>'games')::int = 1, 'la temporada 2024-25 acaba el 30 de junio';
  assert (pg_temp.sj('{"season":"2025"}')->'total'->>'games')::int = 8, 'la temporada 2025-26 empieza el 1 de julio';
  assert (pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000a2"}')->'total'->>'games')::int = 3, 'filtro de repertorio: las partidas que salen en una posición suya';
  assert (pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000a1"}')->'total'->>'games')::int = 5, 'filtro de repertorio de blancas';
  assert (pg_temp.sj('{"speed":"blitz","repertoire":"00000000-0000-0000-0000-0000000000a1"}')->'total'->>'games')::int = 4, 'filtros juntos';
  assert (pg_temp.sj('{"repertoire":"no-es-un-uuid"}')->'total'->>'games')::int = 0, 'un repertorio que no es un id no rompe: no hay partidas';
  assert (pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000ff"}')->'total'->>'games')::int = 0, 'un repertorio que no existe: no hay partidas';
  assert (pg_temp.sj('{"speed":""}')->'total'->>'games')::int = 9, 'un filtro vacío no filtra';
  assert pg_temp.sj('{"season":"2024"}')->'seasons' = '[2025, 2024]'::jsonb, 'las temporadas disponibles no dependen del filtro de temporada';
end $$;

-- Donde te sales, donde se sale el rival, donde acaba tu libro.
do $$ declare s jsonb := pg_temp.sj('{}'); begin
  assert jsonb_array_length(s->'mine') = 1 and (s->'mine'->0->>'games')::int = 3, 'donde te sales: una fila por posición';
  assert s->'mine'->0->'played' = '{"Bc4": 2, "Nc3": 1}'::jsonb, 'lo que jugaste y cuántas veces';
  assert s->'mine'->0->'expected' = '["Bb5", "d4"]'::jsonb, 'lo que dice el libro de hoy, sin repetir y ordenado';
  assert s->'mine'->0->>'repertoire_id' = '00000000-0000-0000-0000-0000000000a1' and s->'mine'->0->>'user_color' = 'white', 'pista de repertorio y color';
  assert jsonb_array_length(s->'gaps') = 2, 'donde se sale el rival: una fila por jugada suya';
  assert s->'gaps'->0->'played' = '{"Bxc6": 2}'::jsonb and (s->'gaps'->0->>'games')::int = 2 and (s->'gaps'->0->>'win')::int = 1 and (s->'gaps'->0->>'loss')::int = 1, 'la jugada del rival más repetida va primero';
  assert s->'gaps'->0->'expected' = '["Ba4"]'::jsonb and s->'gaps'->0->>'repertoire_id' = '00000000-0000-0000-0000-0000000000a2', 'lo que tenías en el libro';
  assert jsonb_array_length(s->'ends') = 1 and s->'ends'->0->'played' = '{"a3": 1}'::jsonb, 'donde acaba tu preparación';
  assert jsonb_array_length(s->'openings') = 4 and (s->'openings'->0->>'games')::int = 3, 'partidas por posición de salida, para nombrar la apertura';
  assert (select count(*) from jsonb_array_elements(s->'byColor') c where c->>'key' = 'white' and (c->>'games')::int = 6) = 1, 'por color';
  assert jsonb_array_length(s->'bySpeed') = 3, 'por ritmo';
  assert s->'byRep' = '[]'::jsonb, 'byRep ya no se usa: vacío (una app antigua lo tolera)';
  assert jsonb_array_length(pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000a2"}')->'mine') = 0, 'con un repertorio solo salen sus cosas';
end $$;

-- Las listas de posiciones llevan las más repetidas y dicen cuántas hay; las aperturas que no caben
-- se cuentan juntas para que los totales cuadren.
do $$ declare s jsonb := pg_temp.sj('{}'); begin
  assert (s->'counts'->>'mine')::int = 1 and (s->'counts'->>'gaps')::int = 2 and (s->'counts'->>'ends')::int = 1, 'cuántas posiciones hay en cada lista';
  assert (s->'openings_other'->>'games')::int = 0, 'sin aperturas de más';
end $$;
-- 1600 partidas más, cada una con su posición de salida (120 te sales tú, el resto acaba dentro del libro).
with n as (select i, gen_random_uuid() as id from generate_series(1, 1600) i),
  a as (insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours)
        select '00000000-0000-0000-0000-0000000000a1', 'S w', 'masivo_p' || i || ' b', 'm1', true from n returning 1),
  b as (insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours)
        select '00000000-0000-0000-0000-0000000000a1', 'masivo_p' || i || ' b', 'masivo_q' || i || ' w', 'm2', false from n returning 1),
  c as (insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours)
        select '00000000-0000-0000-0000-0000000000a1', 'masivo_q' || i || ' w', 'masivo_r' || i || ' b', 'm3', true from n where i <= 120 returning 1),
  g as (insert into public.games (id, played_at, speed, user_color, account, opponent_elo, source, result)
        select id, '2026-02-01', 'blitz', 'white', 'masivo', 1500, 'lichess', '1-0' from n returning 1)
insert into public.game_positions (game_id, epds, sans)
select id,
       case when i <= 120 then array['S w', 'masivo_p' || i || ' b', 'masivo_q' || i || ' w', 'masivo_x' || i || ' b']
            else array['S w', 'masivo_p' || i || ' b', 'masivo_q' || i || ' w'] end,
       case when i <= 120 then array['m1', 'm2', 'zz'] else array['m1', 'm2'] end
  from n;
do $$ declare s jsonb := pg_temp.sj('{}'); begin
  assert jsonb_array_length(s->'mine') = 100 and (s->'counts'->>'mine')::int = 121, 'la lista lleva 100 y dice que hay 121';
  assert jsonb_array_length(s->'openings') = 1500, 'las aperturas llevan las 1500 con más partidas';
  assert (s->'openings_other'->>'games')::int = 104, 'el resto se cuenta junto: 1604 posiciones menos las 1500 que caben';
  assert (s->'total'->>'games')::int = 1609 and (select sum((o->>'games')::int) from jsonb_array_elements(s->'openings') o) + (s->'openings_other'->>'games')::int = 1608, 'los totales cuadran';
end $$;
delete from public.games where account = 'masivo';
delete from public.repertoire_moves where from_epd like 'masivo%' or to_epd like 'masivo%';

-- Evolución en el tiempo.
do $$ declare p jsonb; begin
  p := public.stats_progress('{}', 'year');
  assert jsonb_array_length(p) = 2 and p->0->>'key' = '2025' and (p->0->>'games')::int = 6 and (p->0->>'mine_pct')::int = 50, 'por año';
  p := public.stats_progress('{}', 'quarter');
  assert jsonb_array_length(p) = 3 and p->0->>'key' = '2025-2' and p->1->>'key' = '2025-3' and p->2->>'key' = '2026-1', 'por trimestre';
  p := public.stats_progress('{}', 'season');
  assert jsonb_array_length(p) = 2 and p->0->>'key' = '2024' and (p->1->>'games')::int = 7, 'por temporada, de julio a junio';
  assert jsonb_array_length(public.stats_progress('{}', 'lo que sea')) = 2, 'un periodo desconocido cuenta como temporada';
  assert jsonb_array_length(public.stats_progress('{"season":"2024"}', 'season')) = 2, 'la evolución no lleva el filtro de temporada';
  assert jsonb_array_length(public.stats_progress('{"repertoire":"00000000-0000-0000-0000-0000000000a2"}', 'season')) = 1, 'la evolución sí lleva el de repertorio';
end $$;

-- Tu estudio.
insert into public.repertoire_moves values
  ('00000000-0000-0000-0000-0000000000a1', 'p1', 'p2', 'e4', true), ('00000000-0000-0000-0000-0000000000a1', 'p3', 'p4', 'Nf3', true),
  ('00000000-0000-0000-0000-0000000000a2', 'p7', 'p8', 'e5', true), ('00000000-0000-0000-0000-0000000000a2', 'p9', 'p10', 'd5', false);
insert into public.move_cards values
  ('00000000-0000-0000-0000-00000000000f', 'p1', 'p2', '{"state": 2, "scheduled_days": 10}', 5, 3),
  ('00000000-0000-0000-0000-00000000000f', 'p3', 'p4', '{"state": 1, "scheduled_days": 0}', 2, 2),
  ('00000000-0000-0000-0000-00000000000f', 'p5', 'p6', '{"state": 0, "scheduled_days": 0}', 0, 0),
  ('00000000-0000-0000-0000-00000000000f', 'p7', 'p8', '{"state": 2, "scheduled_days": 2}', 3, 1);
insert into public.review_log values
  ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000000a1', 'again', now()),
  ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000000a1', 'good', now()),
  ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000000a2', 'good', now()),
  ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-0000000000a1', 'good', now() - interval '20 weeks');
do $$ declare s jsonb := public.study_summary('{}'); r jsonb := public.study_summary('{"repertoire":"00000000-0000-0000-0000-0000000000a1"}'); begin
  assert (s->>'learned')::int = 1 and (s->>'learning')::int = 2, 'aprendidas y aprendiendo';
  assert (select sum((w->>'reviews')::int) from jsonb_array_elements(s->'weeks') w) = 3, 'repasos de las últimas 12 semanas';
  assert jsonb_array_length(s->'hardest') = 3 and s->'hardest'->0->>'san' = 'Nf3' and s->'hardest'->1->>'san' = 'e4', 'las que más te cuestan, por % de fallos';
  assert s->'hardest'->0->>'color' = 'white', 'con el color del repertorio';
  assert jsonb_array_length(r->'hardest') = 2 and (select sum((w->>'reviews')::int) from jsonb_array_elements(r->'weeks') w) = 2, 'con un repertorio, solo lo suyo';
  assert (r->>'learning')::int = 1, 'aprendiendo, solo de ese repertorio';
end $$;



-- ---------------------------------------------------------------------------------------------
-- Un solo libro por color (migración 20261216). Se vacía todo y se arman tres repertorios de
-- blancas (W1, W2, W3) y dos de negras (K1 ahora, K2 después). Cuatro caballos y Vienesa:
--   W1: S -e4-> A -e5-> B -Nf3-> C -Nc6-> D -Nc3-> E -Nf6-> F -Bb5-> G -Bb4-> H   (H no tiene jugadas)
--   W2: la misma hasta F, y F -Bc4-> J -Nxe4-> K
--   W3: S -e4-> A -e5-> B -Nc3-> P -Nc6-> Q -Bb5-> R                              (Q -Nf3-> E no está: transposición)
--   K1 (negras): S -e4-> A -c5-> M -Nf3-> N -d6-> O                              (A también está en el libro de las blancas)
-- Los nombres acaban en el turno: 'F w' = mueven blancas.
-- ---------------------------------------------------------------------------------------------
delete from public.games;
delete from public.repertoires;
delete from sc;
insert into public.repertoires values
  ('00000000-0000-0000-0000-0000000000e1', 'white'), ('00000000-0000-0000-0000-0000000000e2', 'white'),
  ('00000000-0000-0000-0000-0000000000e3', 'white'), ('00000000-0000-0000-0000-0000000000e4', 'black');
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values
  ('00000000-0000-0000-0000-0000000000e1', 'S w', 'A b', 'e4', true), ('00000000-0000-0000-0000-0000000000e1', 'A b', 'B w', 'e5', false),
  ('00000000-0000-0000-0000-0000000000e1', 'B w', 'C b', 'Nf3', true), ('00000000-0000-0000-0000-0000000000e1', 'C b', 'D w', 'Nc6', false),
  ('00000000-0000-0000-0000-0000000000e1', 'D w', 'E b', 'Nc3', true), ('00000000-0000-0000-0000-0000000000e1', 'E b', 'F w', 'Nf6', false),
  ('00000000-0000-0000-0000-0000000000e1', 'F w', 'G b', 'Bb5', true), ('00000000-0000-0000-0000-0000000000e1', 'G b', 'H w', 'Bb4', false),
  ('00000000-0000-0000-0000-0000000000e2', 'S w', 'A b', 'e4', true), ('00000000-0000-0000-0000-0000000000e2', 'A b', 'B w', 'e5', false),
  ('00000000-0000-0000-0000-0000000000e2', 'B w', 'C b', 'Nf3', true), ('00000000-0000-0000-0000-0000000000e2', 'C b', 'D w', 'Nc6', false),
  ('00000000-0000-0000-0000-0000000000e2', 'D w', 'E b', 'Nc3', true), ('00000000-0000-0000-0000-0000000000e2', 'E b', 'F w', 'Nf6', false),
  ('00000000-0000-0000-0000-0000000000e2', 'F w', 'J b', 'Bc4', true), ('00000000-0000-0000-0000-0000000000e2', 'J b', 'K w', 'Nxe4', false),
  ('00000000-0000-0000-0000-0000000000e3', 'S w', 'A b', 'e4', true), ('00000000-0000-0000-0000-0000000000e3', 'A b', 'B w', 'e5', false),
  ('00000000-0000-0000-0000-0000000000e3', 'B w', 'P b', 'Nc3', true), ('00000000-0000-0000-0000-0000000000e3', 'P b', 'Q w', 'Nc6', false),
  ('00000000-0000-0000-0000-0000000000e3', 'Q w', 'R b', 'Bb5', true),
  ('00000000-0000-0000-0000-0000000000e4', 'S w', 'A b', 'e4', false), ('00000000-0000-0000-0000-0000000000e4', 'A b', 'M w', 'c5', true),
  ('00000000-0000-0000-0000-0000000000e4', 'M w', 'N b', 'Nf3', false), ('00000000-0000-0000-0000-0000000000e4', 'N b', 'O w', 'd6', true);

-- Blancas.
select pg_temp.addgame('T1', '2026-03-01', 'blitz', 'white', 'T', 1500, 'lichess', '1-0',
  array['S w','A b','B w','P b','Q w','E b','F w','G b','X w'], array['e4','e5','Nc3','Nc6','Nf3','Nf6','Bb5','Nd4']);
select pg_temp.addgame('T2', '2026-03-02', 'blitz', 'white', 'T', 1500, 'lichess', '1-0',
  array['S w','A b','B w','P b','Q w','E b','F w'], array['e4','e5','Nc3','Nc6','Nf3','Nf6']);
select pg_temp.addgame('END', '2026-03-03', 'blitz', 'white', 'T', 1500, 'lichess', '1-0',
  array['S w','A b','B w','C b','D w','E b','F w','G b','H w','Y b'], array['e4','e5','Nf3','Nc6','Nc3','Nf6','Bb5','Bb4','Nd5']);
select pg_temp.addgame('MINE', '2026-03-04', 'blitz', 'white', 'T', 1500, 'lichess', '0-1',
  array['S w','A b','B w','C b','D w','E b','F w','Z b'], array['e4','e5','Nf3','Nc6','Nc3','Nf6','Bd3']);
select pg_temp.addgame('W2B', '2026-03-05', 'blitz', 'white', 'T', 1500, 'lichess', '1/2-1/2',
  array['S w','A b','B w','C b','D w','E b','F w','J b','Y w'], array['e4','e5','Nf3','Nc6','Nc3','Nf6','Bc4','Bc5']);
select pg_temp.addgame('W3', '2026-03-06', 'blitz', 'white', 'T', 1500, 'lichess', '1-0',
  array['S w','A b','B w','P b','Q w','R b','Y w'], array['e4','e5','Nc3','Nc6','Bb5','a6']);
select pg_temp.addgame('RET', '2026-03-07', 'blitz', 'white', 'T', 1500, 'lichess', '1-0',
  array['S w','A b','B w','Xa b','F w'], array['e4','e5','Nh3','Nf6']);
select pg_temp.addgame('BK4', '2026-03-08', 'blitz', 'white', 'T', 1500, 'lichess', '1-0',
  array['S w','A b','M w'], array['e4','c5']);
-- Negras.
select pg_temp.addgame('BK1', '2026-03-09', 'blitz', 'black', 'T', 1500, 'lichess', '1-0',
  array['S w','A b','B w'], array['e4','e5']);
select pg_temp.addgame('BK2', '2026-03-10', 'blitz', 'black', 'T', 1500, 'lichess', '0-1',
  array['S w','A b','M w','N b','O w','Y6 b'], array['e4','c5','Nf3','d6','d4']);
select pg_temp.addgame('BK3', '2026-03-11', 'blitz', 'black', 'T', 1500, 'lichess', '0-1',
  array['S w','A b','M w','Y4 b'], array['e4','c5','Bc4']);
-- Sin fila: 1.a3 (0 jugadas de libro), sin posiciones guardadas, sin color, y sin ninguna posición del libro.
select pg_temp.addgame('NOB', '2026-03-12', 'blitz', 'white', 'T', 1500, 'lichess', '1-0', array['S w','X1 b'], array['a3']);
select pg_temp.addgame('NOPOS', '2026-03-13', 'blitz', 'white', 'T', 1500, 'lichess', '1-0', null, null);
select pg_temp.addgame('NOCOLOR', '2026-03-14', 'blitz', null, 'T', 1500, 'lichess', '1-0', array['S w','A b','B w'], array['e4','e5']);
select pg_temp.addgame('NOBOOK', '2026-03-15', 'blitz', 'white', 'T', 1500, 'lichess', '1-0', array['U1 w','U2 b'], array['x']);

-- Comprueba la fila de una partida; kind null = sin fila.
create function pg_temp.chk(p_name text, p_kind text, p_ply int, p_epd text, p_expected text[], p_played text, p_bp int, p_rep text) returns void
language plpgsql as $$
declare r record; v uuid := (select id from sc where name = p_name);
begin
  select * into r from public.game_exits() where game_id = v;
  if p_kind is null then
    if found then raise exception '% no debería tener fila y tiene %', p_name, r.kind; end if;
    return;
  end if;
  if not found then raise exception '% debería tener fila', p_name; end if;
  if r.kind is distinct from p_kind or r.ply is distinct from p_ply or r.epd is distinct from p_epd or r.expected is distinct from p_expected
     or r.played is distinct from p_played or r.book_plies is distinct from p_bp or r.repertoire_id::text is distinct from p_rep then
    raise exception '%: salió % ply % epd % expected % played % book_plies % rep %', p_name, r.kind, r.ply, r.epd, r.expected, r.played, r.book_plies, r.repertoire_id;
  end if;
end $$;

-- Transposición: Nc3 Nc6 y luego Nf3 llega a E (la de Cuatro caballos) por otro camino. No es salir:
-- se mira la posición. Se sale más tarde (G, el rival se sale con Nd4) o la partida acaba dentro.
select pg_temp.chk('T1', 'gap', 8, 'G b', array['Bb4'], 'Nd4', 7, '00000000-0000-0000-0000-0000000000e1');
select pg_temp.chk('T2', 'inside', 6, 'F w', '{}', null, 6, '00000000-0000-0000-0000-0000000000e1');
-- Posición del libro sin jugadas: acaba tu libro ('end').
select pg_temp.chk('END', 'end', 9, 'H w', '{}', 'Nd5', 8, '00000000-0000-0000-0000-0000000000e1');
-- Dos repertorios con jugadas distintas en F (Bb5 y Bc4): valen las dos y expected las lleva juntas, ordenadas.
select pg_temp.chk('MINE', 'mine', 7, 'F w', array['Bb5', 'Bc4'], 'Bd3', 6, '00000000-0000-0000-0000-0000000000e1');
-- Seguir la rama de W2 desde la posición común F: sale en J (rival), solo de W2.
select pg_temp.chk('W2B', 'gap', 8, 'J b', array['Nxe4'], 'Bc5', 7, '00000000-0000-0000-0000-0000000000e2');
select pg_temp.chk('W3', 'end', 6, 'R b', '{}', 'a6', 5, '00000000-0000-0000-0000-0000000000e3');
-- Sale y vuelve al libro: vale la primera salida (jugada 3, desde B, con las jugadas de W1/W2 y W3 juntas).
select pg_temp.chk('RET', 'mine', 3, 'B w', array['Nc3', 'Nf3'], 'Nh3', 2, '00000000-0000-0000-0000-0000000000e1');
-- El mismo epd en repertorios de blancas y de negras no se mezcla: A está en los dos libros.
select pg_temp.chk('BK1', 'mine', 2, 'A b', array['c5'], 'e5', 1, '00000000-0000-0000-0000-0000000000e4');
select pg_temp.chk('BK4', 'gap', 2, 'A b', array['e5'], 'c5', 1, '00000000-0000-0000-0000-0000000000e1');
select pg_temp.chk('BK2', 'end', 5, 'O w', '{}', 'd4', 4, '00000000-0000-0000-0000-0000000000e4');
select pg_temp.chk('BK3', 'gap', 3, 'M w', array['Nf3'], 'Bc4', 2, '00000000-0000-0000-0000-0000000000e4');
-- Sin fila: book_plies = 0, sin posiciones guardadas, sin color, sin libro.
select pg_temp.chk('NOB', null, null, null, null, null, null, null);
select pg_temp.chk('NOPOS', null, null, null, null, null, null, null);
select pg_temp.chk('NOCOLOR', null, null, null, null, null, null, null);
select pg_temp.chk('NOBOOK', null, null, null, null, null, null, null);

-- my_games() trae lo mismo y las partidas sin fila salen sin libro.
do $$ begin
  assert (select count(*) from public.my_games()) = 15 and (select count(*) from public.my_games() where kind is not null) = 11, 'my_games: 15 partidas, 11 con libro';
  assert (select kind from public.my_games() g where g.id = (select id from sc where name = 'T1')) = 'gap', 'my_games lleva la salida de game_exits';
  assert (select count(*) from public.my_games() where kind is null and repertoire_id is null and epd is null) = 4, 'my_games: sin libro, sin pista';
end $$;

-- p_game_ids y p_epd.
do $$ declare ids uuid[] := (select array_agg(id) from sc where name in ('T1', 'T2', 'NOB')); begin
  assert (select count(*) from public.game_exits(ids)) = 2, 'p_game_ids: solo esas partidas (y la que no tiene fila, no)';
  assert (select count(*) from public.game_exits('{}'::uuid[])) = 0, 'p_game_ids vacío: ninguna';
  assert (select count(*) from public.game_exits()) = 11, 'sin filtros: todas las que tienen libro';
  -- p_epd: solo las filas cuya salida es esa posición, aunque otras partidas pasen por ella.
  assert (select array_agg(g.name order by g.name) from public.game_exits(p_epd => 'F w') e join sc g on g.id = e.game_id) = array['MINE', 'T2'], 'p_epd: salen en F';
  assert (select array_agg(g.name) from public.game_exits(p_epd => 'G b') e join sc g on g.id = e.game_id) = array['T1'], 'p_epd: END pasa por G pero sale en H';
  assert (select array_agg(g.name order by g.name) from public.game_exits(p_epd => 'A b') e join sc g on g.id = e.game_id) = array['BK1', 'BK4'], 'p_epd: A, una por color';
  assert (select count(*) from public.game_exits(p_epd => 'no existe')) = 0, 'p_epd desconocido';
  assert (select count(*) from public.game_exits(ids, 'F w')) = 1, 'p_game_ids y p_epd juntos';
end $$;

-- Estadísticas sobre estos datos: agrupadas por posición y color, no por repertorio.
do $$ declare s jsonb := pg_temp.sj('{}'); o jsonb; begin
  assert (s->'total'->>'games')::int = 15 and (s->'total'->>'with_book')::int = 11, 'totales';
  assert (s->'total'->>'mine')::int = 3 and (s->'total'->>'gap')::int = 4 and (s->'total'->>'end')::int = 3 and (s->'total'->>'inside')::int = 1, 'mine, gap, end e inside';
  assert (s->'counts'->>'mine')::int = 3 and (s->'counts'->>'gaps')::int = 4 and (s->'counts'->>'ends')::int = 3, 'posiciones por lista';
  assert jsonb_array_length(s->'openings') = 10, 'una apertura por posición y color';
  assert (select count(*) from jsonb_array_elements(s->'openings') x where x->>'epd' = 'A b') = 2, 'A b: una vez por color';
  select x into o from jsonb_array_elements(s->'openings') x where x->>'epd' = 'F w';
  assert (o->>'games')::int = 2 and o->>'user_color' = 'white' and o->>'repertoire_id' = '00000000-0000-0000-0000-0000000000e1', 'F w: dos partidas y la pista de menor id';
  assert (select count(*) from jsonb_array_elements(s->'mine') x where x->>'epd' = 'A b' and x->>'user_color' = 'black' and x->'expected' = '["c5"]'::jsonb) = 1, 'te sales en A como negras: el libro de las negras';
  assert (select count(*) from jsonb_array_elements(s->'gaps') x where x->>'epd' = 'A b' and x->>'user_color' = 'white' and x->'expected' = '["e5"]'::jsonb) = 1, 'se sale el rival en A como blancas: el libro de las blancas';
  assert s->'byRep' = '[]'::jsonb, 'byRep vacío';
end $$;

-- Filtro por repertorio: entran las partidas cuya posición de salida (o final) está en él.
--   W1: T1 (G), T2 (F), END (H), MINE (F), RET (B), BK4 (A)   W2: T2, MINE, W2B (J), RET, BK4   W3: W3 (R), RET, BK4
--   K1 (negras): BK1 (A), BK2 (O), BK3 (M). BK1 sale en A, que también está en W1, pero es de negras: no entra en W1.
--   W2B sale de W1 hacia W2 y no aparece en W1; T1 y END salen en posiciones solo de W1 y no aparecen en W2.
do $$ begin
  assert (pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000e1"}')->'total'->>'games')::int = 6, 'W1';
  assert (pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000e2"}')->'total'->>'games')::int = 5, 'W2';
  assert (pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000e3"}')->'total'->>'games')::int = 3, 'W3';
  assert (pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000e4"}')->'total'->>'games')::int = 3, 'K1';
  assert not exists (select 1 from public.stats_games('{"repertoire":"00000000-0000-0000-0000-0000000000e1"}') g join sc on sc.id = g.id where sc.name in ('W2B', 'BK1')), 'W2B no sale en W1, ni BK1 (negras)';
  assert not exists (select 1 from public.stats_games('{"repertoire":"00000000-0000-0000-0000-0000000000e2"}') g join sc on sc.id = g.id where sc.name in ('T1', 'END')), 'T1 y END no salen en W2';
  assert (select count(*) from public.stats_games('{"repertoire":"00000000-0000-0000-0000-0000000000e1"}') g join sc on sc.id = g.id where sc.name in ('T2', 'MINE')) = 2
     and (select count(*) from public.stats_games('{"repertoire":"00000000-0000-0000-0000-0000000000e2"}') g join sc on sc.id = g.id where sc.name in ('T2', 'MINE')) = 2, 'salir en F, que está en dos repertorios: aparece en ambos';
  assert (public.games_page('{"rep":"00000000-0000-0000-0000-0000000000e1"}')->>'total')::int = 6, 'games_page con repertorio';
  assert (public.games_page('{"rep":"00000000-0000-0000-0000-0000000000e2"}')->>'total')::int = 5, 'games_page con otro repertorio';
  assert (public.games_page('{"rep":"-"}')->>'total')::int = 4, 'games_page: sin libro';
  assert (public.games_page('{"rep":"no-es-un-uuid"}')->>'total')::int = 0, 'games_page: un id que no es uuid no rompe';
  assert (public.games_page('{}')->>'total')::int = 15 and jsonb_array_length(public.games_page('{}', 0, 3)->'rows') = 3, 'games_page: todas y por páginas';
  assert (public.games_page('{"kind":"gap"}')->>'total')::int = 4 and (public.games_page('{}')->'sum'->>'end')::int = 3, 'games_page: kind y resumen';
end $$;

-- El libro es el de hoy: si añades a W2 la jugada Bd3 desde F, MINE ya no se sale en F (Z entra en el libro) y acaba dentro.
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values ('00000000-0000-0000-0000-0000000000e2', 'F w', 'Z b', 'Bd3', true);
select pg_temp.chk('MINE', 'inside', 7, 'Z b', '{}', null, 7, '00000000-0000-0000-0000-0000000000e2');
delete from public.repertoire_moves where to_epd = 'Z b';
select pg_temp.chk('MINE', 'mine', 7, 'F w', array['Bb5', 'Bc4'], 'Bd3', 6, '00000000-0000-0000-0000-0000000000e1');
-- Los repertorios de otro color no cuentan: una jugada nueva en el libro de negras no cambia a las blancas.
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values ('00000000-0000-0000-0000-0000000000e4', 'F w', 'Z b', 'Bd3', false);
select pg_temp.chk('MINE', 'mine', 7, 'F w', array['Bb5', 'Bc4'], 'Bd3', 6, '00000000-0000-0000-0000-0000000000e1');
delete from public.repertoire_moves where to_epd = 'Z b';

-- Relleno desde la app: las partidas sin posiciones.
do $$ begin
  assert public.games_missing_count() = 1 and (select id from public.games_missing_positions()) = (select id from sc where name = 'NOPOS'), 'una partida sin posiciones';
  insert into public.games (account, pgn) select 'relleno', '1. e4' from generate_series(1, 600);
  assert public.games_missing_count() = 601, 'las cuenta todas';
  assert (select count(*) from public.games_missing_positions(1000)) = 500 and (select count(*) from public.games_missing_positions(0)) = 1
     and (select count(*) from public.games_missing_positions(-3)) = 1 and (select count(*) from public.games_missing_positions()) = 200, 'el límite va de 1 a 500 (200 por defecto)';
  delete from public.games where account = 'relleno';
end $$;

-- Las posiciones solo se guardan con coherencia y se borran con la partida.
do $$ begin
  begin
    insert into public.game_positions (game_id, epds, sans) values ((select id from sc where name = 'NOPOS'), array['S w', 'A b'], array['e4', 'e5']);
    assert false, 'epds y sans con longitudes incoherentes';
  exception when check_violation then null; end;
  delete from public.games where id = (select id from sc where name = 'NOB');
  assert not exists (select 1 from public.game_positions where game_id = (select id from sc where name = 'NOB')), 'al borrar la partida se borran sus posiciones';
end $$;

select set_config('tests.nopos', (select id::text from sc where name = 'NOPOS'), false);
-- RLS: con otro usuario no se ven las posiciones ajenas, ni sus salidas; con permiso (game_access_grants) las
-- posiciones se ven (solo lectura) pero game_exits() sigue siendo solo de quien llama.
set role authenticated;
set tests.uid = '00000000-0000-0000-0000-00000000000e';
do $$ begin
  assert (select count(*) from public.game_positions) = 0, 'RLS: otro usuario no ve posiciones ajenas';
  assert (select count(*) from public.game_exits()) = 0 and (select count(*) from public.my_games()) = 0 and public.games_missing_count() = 0, 'RLS: sin partidas propias, nada';
  begin
    insert into public.game_positions (game_id, user_id, epds, sans) values (current_setting('tests.nopos')::uuid, '00000000-0000-0000-0000-00000000000f', array['S w'], '{}');
    assert false, 'RLS: no se puede escribir en nombre de otro';
  exception when insufficient_privilege then null; end;
  -- Con su propio user_id, pero de una partida ajena (la de otro usuario): tampoco.
  begin
    insert into public.game_positions (game_id, epds, sans) values (current_setting('tests.nopos')::uuid, array['S w'], '{}');
    assert false, 'RLS: no se pueden guardar posiciones de una partida ajena';
  exception when insufficient_privilege then null; end;
end $$;
set tests.uid = '00000000-0000-0000-0000-00000000000f';
do $$ begin
  assert (select count(*) from public.game_positions) = 13, 'RLS: las mías sí';
  -- Y de una partida mía se pueden guardar (y borrar).
  insert into public.game_positions (game_id, epds, sans) values (current_setting('tests.nopos')::uuid, array['S w'], '{}');
  assert (select count(*) from public.game_positions) = 14, 'RLS: de una partida mía sí se guardan';
  delete from public.game_positions where game_id = current_setting('tests.nopos')::uuid;
  assert (select count(*) from public.game_exits()) = 11, 'RLS: el dueño ve sus salidas (con el rol authenticated)';
end $$;
reset role;
insert into public.game_access_grants values ('00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-00000000000e', null);
set role authenticated;
set tests.uid = '00000000-0000-0000-0000-00000000000e';
do $$ begin
  assert (select count(*) from public.game_positions) = 13, 'RLS: con permiso del alumno, el profesor las ve';
  assert (select count(*) from public.game_exits()) = 0, 'RLS: game_exits() es solo de quien llama';
end $$;
reset role;
reset tests.uid;
delete from public.game_access_grants;

-- Partidas largas (más de 30 posiciones: el cálculo mira primero las 30 primeras y, si no se resuelve, la partida entera).
--   W9: una línea de 45 jugadas S -l1-> L1 -l2-> L2 ... L45 (L1 es 'L1 b': tras k jugadas mueven blancas si k es par)
insert into public.repertoires values ('00000000-0000-0000-0000-0000000000e9', 'white');
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours)
select '00000000-0000-0000-0000-0000000000e9', case when k = 0 then 'S w' else 'L' || k || case when k % 2 = 0 then ' w' else ' b' end end,
       'L' || (k + 1) || case when (k + 1) % 2 = 0 then ' w' else ' b' end, 'l' || (k + 1), k % 2 = 0
  from generate_series(0, 44) k;
create function pg_temp.lpos(a int, b int) returns text[] language sql as
$$ select array_agg('L' || k || case when k % 2 = 0 then ' w' else ' b' end order by k) from generate_series(a, b) k $$;
create function pg_temp.lsans(a int, b int) returns text[] language sql as
$$ select array_agg('l' || k order by k) from generate_series(a, b) k $$;
select pg_temp.addgame('LONG1', '2026-03-20', 'blitz', 'white', 'T', 1500, 'lichess', '1-0', array['S w'] || pg_temp.lpos(1, 39), pg_temp.lsans(1, 39));
select pg_temp.addgame('LONG2', '2026-03-21', 'blitz', 'white', 'T', 1500, 'lichess', '1-0', array['S w'] || pg_temp.lpos(1, 34) || array['X35 b'], pg_temp.lsans(1, 34) || array['zz']);
-- Entrada tardía: 31 posiciones fuera del libro, luego L31 a L35 y se sale.
select pg_temp.addgame('LONG3', '2026-03-22', 'blitz', 'white', 'T', 1500, 'lichess', '1-0',
  (select array_agg('Q' || k || case when k % 2 = 1 then ' w' else ' b' end order by k) from generate_series(1, 31) k) || pg_temp.lpos(31, 35) || array['X37 w'],
  (select array_agg('q' || k order by k) from generate_series(1, 31) k) || pg_temp.lsans(32, 35) || array['zz']);
select pg_temp.chk('LONG1', 'inside', 39, 'L39 b', '{}', null, 39, '00000000-0000-0000-0000-0000000000e9');
select pg_temp.chk('LONG2', 'mine', 35, 'L34 w', array['l35'], 'zz', 34, '00000000-0000-0000-0000-0000000000e9');
select pg_temp.chk('LONG3', 'gap', 36, 'L35 b', array['l36'], 'zz', 4, '00000000-0000-0000-0000-0000000000e9');
delete from public.games where id in (select id from sc where name like 'LONG%');
delete from public.repertoires where id = '00000000-0000-0000-0000-0000000000e9';

-- Un repertorio que no empieza en la posición inicial (K2: después de 1.d4, para negras): la entrada es la
-- segunda posición y lo anterior no cuenta. Sin K1, las negras solo tienen K2.
--   K2: D4 -d5-> D5 -c4-> D6 -e6-> D7 -Nf3-> D8
delete from public.repertoires where id = '00000000-0000-0000-0000-0000000000e4';
insert into public.repertoires values ('00000000-0000-0000-0000-0000000000e5', 'black');
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values
  ('00000000-0000-0000-0000-0000000000e5', 'D4 b', 'D5 w', 'd5', true), ('00000000-0000-0000-0000-0000000000e5', 'D5 w', 'D6 b', 'c4', false),
  ('00000000-0000-0000-0000-0000000000e5', 'D6 b', 'D7 w', 'e6', true), ('00000000-0000-0000-0000-0000000000e5', 'D7 w', 'D8 b', 'Nf3', false);
select pg_temp.addgame('EN1', '2026-04-01', 'blitz', 'black', 'T', 1500, 'lichess', '1-0',
  array['S w','D4 b','D5 w','D6 b','D7 w','Y6 b'], array['d4','d5','c4','e6','Bg5']);
select pg_temp.addgame('EN2', '2026-04-02', 'blitz', 'black', 'T', 1500, 'lichess', '1-0', array['S w','D4 b'], array['d4']);
select pg_temp.addgame('EN3', '2026-04-03', 'blitz', 'black', 'T', 1500, 'lichess', '1-0', array['S w','D4 b','D5 w','D6 b'], array['d4','d5','c4']);
select pg_temp.addgame('EN4', '2026-04-04', 'blitz', 'black', 'T', 1500, 'lichess', '1-0', array['S w','D4 b','Y3 w'], array['d4','Nf6']);
select pg_temp.chk('EN1', 'gap', 5, 'D7 w', array['Nf3'], 'Bg5', 3, '00000000-0000-0000-0000-0000000000e5');
select pg_temp.chk('EN2', null, null, null, null, null, null, null);
select pg_temp.chk('EN3', 'inside', 3, 'D6 b', '{}', null, 2, '00000000-0000-0000-0000-0000000000e5');
select pg_temp.chk('EN4', null, null, null, null, null, null, null);
select pg_temp.chk('BK1', null, null, null, null, null, null, null);
select pg_temp.chk('BK2', null, null, null, null, null, null, null);

delete from public.games;
delete from public.repertoires;
delete from sc;

-- Lo que no cubres (migración 20261215). Tres repertorios: B1 y B2 (blancas) y N1 (negras). Posiciones con nombres
-- inventados cuyo segundo campo dice a quién le toca. S = la inicial.
--   B1: S -e4-> A -e5(rival)-> C -Nf3-> T          B2: S -d4-> B -d5(rival)-> D -Nf3-> T
--   B2 (otra rama): S -e4-> A -c5(rival)-> A2 -Nf3-> A3   (en A hay dos repertorios con jugada propia: factor 1 cada una)
--   N1: S -e4(rival)-> A -e5-> C   (negras: aquí mueve el blanco en S y en C)
do $$ declare
  b1 uuid := '00000000-0000-0000-0000-0000000000b1'; b2 uuid := '00000000-0000-0000-0000-0000000000b2'; n1 uuid := '00000000-0000-0000-0000-0000000000c1';
  bucket text := public.explorer_default_bucket();
  s text := 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
begin
  insert into public.repertoires values (b1, 'white'), (b2, 'white'), (n1, 'black');
  insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values
    (b1, s, 'A b', 'e4', true), (b1, 'A b', 'C w', 'e5', false), (b1, 'C w', 'T b', 'Nf3', true),
    (b2, s, 'B b', 'd4', true), (b2, 'B b', 'D w', 'd5', false), (b2, 'D w', 'T b', 'Nf3', true),
    (b2, s, 'A b', 'e4', true), (b2, 'A b', 'A2 w', 'c5', false), (b2, 'A2 w', 'A3 b', 'Nf3', true),
    (n1, s, 'A b', 'e4', false), (n1, 'A b', 'C w', 'e5', true);
  insert into public.explorer_cache values
    -- A: e5 60 %, c5 30 % (en el libro de B2), e6 6 % (hueco), d6 4 % (bajo el corte del 5 %)
    ('A b', bucket, '{"total": 1000, "moves": [{"uci":"e7e5","san":"e5","n":600},{"uci":"c7c5","san":"c5","n":300},{"uci":"e7e6","san":"e6","n":60},{"uci":"d7d6","san":"d6","n":40}]}'),
    -- B: d5 50 % (libro), Nf6 40 % y c5 10 % (huecos)
    ('B b', bucket, '{"total": 1000, "moves": [{"uci":"d7d5","san":"d5","n":500},{"uci":"g8f6","san":"Nf6","n":400},{"uci":"c7c5","san":"c5","n":100}]}'),
    -- T: Nc6 70 %, Nf6 25 %, d6 justo el 5 % (cuenta)
    ('T b', bucket, '{"total": 1000, "moves": [{"uci":"b8c6","san":"Nc6","n":700},{"uci":"g8f6","san":"Nf6","n":250},{"uci":"d7d6","san":"d6","n":50}]}'),
    -- A3: solo 10 partidas, no cuenta
    ('A3 b', bucket, '{"total": 10, "moves": [{"uci":"b8c6","san":"Nc6","n":10}]}'),
    -- C (mueve el blanco): para las negras es un hueco al 100 %; para las blancas no es posición del rival
    ('C w', bucket, '{"total": 100, "moves": [{"uci":"g1f3","san":"Nf3","n":100}]}'),
    -- Datos de otro nivel: no se usan
    ('B b', '1800|rapid', '{"total": 1000, "moves": [{"uci":"b7b6","san":"b6","n":1000}]}');
end $$;

create function pg_temp.keys(u jsonb) returns text[] language sql as
$$ select coalesce(array_agg((x->>'epd') || ':' || (x->>'san') order by ord), '{}') from jsonb_array_elements(u) with ordinality as t(x, ord) $$;
create function pg_temp.fq(u jsonb, i int) returns float8 language sql as $$ select (u->i->>'freq')::float8 $$;

-- Todos los repertorios: blancas y negras mezcladas, de mayor a menor frecuencia.
--   Negras: C w Nf3 = 1 (llega con 1, nadie la cubre: el libro de las blancas no cuenta para las negras).
--   Blancas: reach(A) = reach(B) = 1; reach(C) = 0,6 y reach(D) = 0,5, y reach(T) = max = 0,6 (no la suma).
--   T: Nc6 0,42, Nf6 0,15, d6 0,03. B: Nf6 0,4, c5 0,1. A: e6 0,06 (c5 y e5 están en el libro; d6 < 5 %).
--   A3 (reach 0,3) no sale: menos de 20 partidas.
do $$ declare u jsonb := public.uncovered_summary('{}'); begin
  assert pg_temp.keys(u) = array['C w:Nf3', 'T b:Nc6', 'B b:Nf6', 'T b:Nf6', 'B b:c5', 'A b:e6', 'T b:d6'], format('huecos y orden: %s', pg_temp.keys(u));
  assert abs(pg_temp.fq(u, 0) - 1) < 1e-9 and abs(pg_temp.fq(u, 1) - 0.42) < 1e-9 and abs(pg_temp.fq(u, 2) - 0.4) < 1e-9
     and abs(pg_temp.fq(u, 3) - 0.15) < 1e-9 and abs(pg_temp.fq(u, 4) - 0.1) < 1e-9 and abs(pg_temp.fq(u, 5) - 0.06) < 1e-9
     and abs(pg_temp.fq(u, 6) - 0.03) < 1e-9, 'valores de freq';
  assert u->0->>'color' = 'black' and u->1->>'color' = 'white' and u->1->>'uci' = 'b8c6', 'color y uci';
  assert u->0->>'repertoire_id' = '00000000-0000-0000-0000-0000000000c1' and u->2->>'repertoire_id' = '00000000-0000-0000-0000-0000000000b2'
     and u->1->>'repertoire_id' = '00000000-0000-0000-0000-0000000000b1', 'un repertorio que contiene la posición';
end $$;

-- Con filtro de repertorio: el reach solo sobre su árbol; la exclusión, con todo el libro del color.
--   B1: B no se alcanza. e5 y c5 siguen sin salir en A aunque c5 sea de B2 (libro del color).
do $$ declare u jsonb := public.uncovered_summary('{"repertoire": "00000000-0000-0000-0000-0000000000b1"}'); begin
  assert pg_temp.keys(u) = array['T b:Nc6', 'T b:Nf6', 'A b:e6', 'T b:d6'], format('B1: %s', pg_temp.keys(u));
  assert abs(pg_temp.fq(u, 0) - 0.42) < 1e-9 and abs(pg_temp.fq(u, 3) - 0.03) < 1e-9, 'B1: valores';
  assert not exists (select 1 from jsonb_array_elements(u) x where x->>'repertoire_id' <> '00000000-0000-0000-0000-0000000000b1'), 'B1: su repertorio';
end $$;
--   B2: reach(T) = 0,5 (solo por D); e5 es de B1 y tampoco sale (unión de los libros).
do $$ declare u jsonb := public.uncovered_summary('{"repertoire": "00000000-0000-0000-0000-0000000000b2"}'); begin
  assert pg_temp.keys(u) = array['B b:Nf6', 'T b:Nc6', 'T b:Nf6', 'B b:c5', 'A b:e6', 'T b:d6'], format('B2: %s', pg_temp.keys(u));
  assert abs(pg_temp.fq(u, 1) - 0.35) < 1e-9 and abs(pg_temp.fq(u, 2) - 0.125) < 1e-9 and abs(pg_temp.fq(u, 5) - 0.025) < 1e-9, 'B2: valores';
end $$;
--   N1 (negras) y un repertorio que no existe.
do $$ begin
  assert pg_temp.keys(public.uncovered_summary('{"repertoire": "00000000-0000-0000-0000-0000000000c1"}')) = array['C w:Nf3'], 'N1';
  assert public.uncovered_summary('{"repertoire": "00000000-0000-0000-0000-0000000000ff"}') = '[]'::jsonb, 'repertorio desconocido: vacío';
end $$;

-- Un libro grande (unas 30 000 jugadas, con transposiciones): da como mucho 12 y no tarda.
do $$ declare
  r uuid := '00000000-0000-0000-0000-0000000000d1'; t0 timestamptz := clock_timestamp(); u jsonb;
  bucket text := public.explorer_default_bucket();
begin
  insert into public.repertoires values (r, 'white');
  -- Capas de 300 posiciones; cada una lleva a dos de la siguiente (jugada propia o del rival, alternando).
  insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours)
  select r, case when l = 0 then 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -' else 'L' || l || '_' || i || case when l % 2 = 1 then ' b' else ' w' end end,
         'L' || (l + 1) || '_' || ((i * 2 + k) % 300) || case when (l + 1) % 2 = 1 then ' b' else ' w' end, 'm' || k, l % 2 = 0
    from generate_series(0, 49) l cross join generate_series(0, case when l = 0 then 0 else 299 end) i cross join generate_series(0, 1) k
   where l % 2 = 0 or true
  on conflict do nothing;
  insert into public.explorer_cache
  select 'L' || l || '_' || i || ' b', bucket, '{"total": 1000, "moves": [{"uci":"a1a2","san":"m0","n":500},{"uci":"a1a3","san":"m1","n":300},{"uci":"a1a4","san":"zz","n":200}]}'::jsonb
    from generate_series(1, 49, 2) l cross join generate_series(0, 299) i;
  u := public.uncovered_summary('{"repertoire": "00000000-0000-0000-0000-0000000000d1"}');
  assert jsonb_array_length(u) = 12, 'como mucho 12';
  raise notice 'libro grande: % jugadas, % s', (select count(*) from public.repertoire_moves where repertoire_id = r), extract(epoch from clock_timestamp() - t0);
  assert clock_timestamp() - t0 < interval '20 seconds', 'un libro grande tiene que ir rápido';
  delete from public.repertoire_moves where repertoire_id = r;
  delete from public.explorer_cache where epd like 'L%';
end $$;


-- ---------------------------------------------------------------------------------------------
-- Salidas guardadas (migración 20261221). Se carga aquí, con datos ya en las tablas (como en staging), y dos
-- veces seguidas. Hasta que se refresca, my_games() no tiene salidas; después da lo mismo que el cálculo en vivo.
-- ---------------------------------------------------------------------------------------------
reset role;
reset tests.uid;
delete from public.games;
delete from public.repertoires;
delete from sc;
\i :m5
\i :m5
insert into public.repertoires values
  ('00000000-0000-0000-0000-0000000000a1', 'white'), ('00000000-0000-0000-0000-0000000000a2', 'black');
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values
  ('00000000-0000-0000-0000-0000000000a1', 'S w', 'a1 b', 'e4', true), ('00000000-0000-0000-0000-0000000000a1', 'a1 b', 'a2 w', 'e5', false),
  ('00000000-0000-0000-0000-0000000000a1', 'a2 w', 'a3 b', 'Nf3', true), ('00000000-0000-0000-0000-0000000000a1', 'a3 b', 'a4 w', 'Nc6', false),
  ('00000000-0000-0000-0000-0000000000a1', 'a4 w', 'a5 b', 'Bb5', true), ('00000000-0000-0000-0000-0000000000a1', 'a5 b', 'a6 w', 'a6', false),
  ('00000000-0000-0000-0000-0000000000a2', 'S w', 'c1 b', 'e4', false), ('00000000-0000-0000-0000-0000000000a2', 'c1 b', 'c2 w', 'e5', true),
  ('00000000-0000-0000-0000-0000000000a2', 'c2 w', 'c3 b', 'Nf3', false), ('00000000-0000-0000-0000-0000000000a2', 'c3 b', 'c4 w', 'Nc6', true),
  ('00000000-0000-0000-0000-0000000000a2', 'c4 w', 'c5 b', 'Bb5', false);
select pg_temp.addgame('c1', '2026-01-01', 'blitz', 'white', 'A', 1500, 'lichess', '1-0', array['S w','a1 b','a2 w','a3 b','a4 w','x5 b'], array['e4','e5','Nf3','Nc6','Bc4']);
select pg_temp.addgame('c2', '2026-01-02', 'blitz', 'white', 'A', 1600, 'lichess', '0-1', array['S w','a1 b','a2 w','a3 b','a4 w','x5 b'], array['e4','e5','Nf3','Nc6','Bc4']);
select pg_temp.addgame('c3', '2026-01-03', 'rapid', 'black', 'B', 1700, 'pgn', '1/2-1/2', array['S w','c1 b','c2 w','c3 b','c4 w','c5 b','z6 w'], array['e4','e5','Nf3','Nc6','Bb5','Bc4']);
select pg_temp.addgame('c4', '2026-01-04', 'blitz', 'white', 'A', 1400, 'lichess', '1-0', array['S w','y1 b'], array['a3']);
select pg_temp.addgame('c5', '2026-01-05', 'blitz', 'white', 'A', 1400, 'lichess', '1-0', null, null);   -- sin posiciones: no cuenta como pendiente

create function pg_temp.ver() returns bigint language sql as $$ select coalesce((select version from public.book_state where user_id = auth.uid()), 0) $$;
create function pg_temp.cached() returns bigint language sql as $$ select count(*) from public.game_exit_cache $$;
-- Las salidas guardadas frente al cálculo en vivo, en las dos direcciones: tienen que ser las mismas filas.
create function pg_temp.diff() returns bigint language sql as $$
  select count(*) from (
    (select game_id, kind, ply, epd, expected, played, book_plies, repertoire_id from public.cached_exits()
     except select game_id, kind, ply, epd, expected, played, book_plies, repertoire_id from public.game_exits())
    union all
    (select game_id, kind, ply, epd, expected, played, book_plies, repertoire_id from public.game_exits()
     except select game_id, kind, ply, epd, expected, played, book_plies, repertoire_id from public.cached_exits())) x $$;
create function pg_temp.sums() returns jsonb language sql as $$
  select jsonb_agg(public.stats_summary(f::jsonb) - 'stale')
    from unnest(array['{}', '{"speed":"blitz"}', '{"repertoire":"00000000-0000-0000-0000-0000000000a2"}', '{"season":"2025"}']) f $$;

do $$ begin
  assert pg_temp.cached() = 0 and pg_temp.ver() >= 1, 'recién cargado: caché vacía y el libro con versión';
  assert (public.stats_summary('{}')->>'stale')::boolean, 'con partidas sin calcular, stale = true';
  assert (select count(*) from public.my_games() where kind is not null) = 0, 'sin refrescar, no hay salidas';
  assert (public.refresh_game_exits()->>'computed')::int = 4, 'calcula las 4 partidas con posiciones (c5 no tiene)';
  assert pg_temp.cached() = 4, 'una fila por partida con posiciones, también la que no entra en ningún libro';
  assert not (public.stats_summary('{}')->>'stale')::boolean and not public.exits_stale(), 'refrescado: stale = false';
  assert (public.refresh_game_exits()->>'computed')::int = 0, 'repetir no recalcula nada';
  assert pg_temp.diff() = 0, 'la caché da lo mismo que game_exits() en vivo';
  assert (select count(*) from public.my_games() where kind is not null) = 3, 'tres partidas con libro';
  assert (select count(*) from public.cached_exits('a4 w')) = 2 and (select count(*) from public.cached_exits('nada')) = 0, 'con p_epd, solo las de esa posición';
end $$;
select set_config('tests.cache_sums', pg_temp.sums()::text, false);
-- Mismo cálculo pero en vivo: cached_exits pasa un momento a game_exits.
create or replace function public.cached_exits(p_epd text default null)
returns table (game_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer, repertoire_id uuid)
language sql stable security invoker set search_path = '' as $$ select * from public.game_exits(null, p_epd) $$;
select set_config('tests.live_sums', pg_temp.sums()::text, false);
\i :m5
do $$ begin
  assert current_setting('tests.cache_sums')::jsonb = current_setting('tests.live_sums')::jsonb, 'stats_summary con la caché = stats_summary en vivo (cuatro filtros)';
  assert (select count(*) from pg_proc where proname = 'cached_exits' and prosrc like '%game_exit_cache%') = 1, 'la migración devuelve cached_exits a la caché';
end $$;

-- Cambiar un repertorio sube la versión (una vez por sentencia) y deja lo guardado obsoleto.
do $$ declare v bigint := pg_temp.ver(); before_kind text; begin
  select kind into before_kind from public.my_games() where id = (select id from sc where name = 'c1');
  insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values
    ('00000000-0000-0000-0000-0000000000a1', 'a4 w', 'x5 b', 'Bc4', true), ('00000000-0000-0000-0000-0000000000a1', 'x5 b', 'x6 w', 'Nf6', false);
  assert pg_temp.ver() = v + 1, 'dos jugadas en una sentencia: la versión sube una vez, no por fila';
  assert (public.stats_summary('{}')->>'stale')::boolean, 'tras cambiar el libro, stale = true';
  assert (select kind from public.my_games() where id = (select id from sc where name = 'c1')) = before_kind, 'mientras tanto se enseña lo guardado';
  assert pg_temp.diff() > 0, 'lo guardado ya no coincide con el libro de hoy';
  assert (public.refresh_game_exits()->>'computed')::int = 4, 'el libro cambió: se recalculan todas';
  assert not public.exits_stale() and pg_temp.diff() = 0, 'tras refrescar vuelve a coincidir';
  assert (select kind from public.my_games() where id = (select id from sc where name = 'c1')) is distinct from before_kind, 'la salida de c1 ha cambiado con el libro';
  update public.repertoire_moves set san = 'Bc4' where from_epd = 'x5 b';
  assert pg_temp.ver() = v + 2 and public.exits_stale(), 'update de jugadas: cambia el SAN';
  perform public.refresh_game_exits();
  update public.repertoire_moves set priority = 5, comment = 'x' where from_epd = 'x5 b';
  update public.repertoire_moves set priority = 6;
  update public.repertoire_moves set san = san, to_epd = to_epd;
  assert pg_temp.ver() = v + 2 and not public.exits_stale(), 'update de solo priority/comment/ours (importante, orden): la versión NO sube';
  update public.repertoire_moves set repertoire_id = '00000000-0000-0000-0000-0000000000a2' where from_epd = 'x5 b';
  assert pg_temp.ver() = v + 3 and public.exits_stale(), 'una jugada que pasa a otro repertorio sube la versión';
  update public.repertoire_moves set repertoire_id = '00000000-0000-0000-0000-0000000000a1' where from_epd = 'x5 b';
  v := v + 2;
  perform public.refresh_game_exits();
  delete from public.repertoire_moves where from_epd = 'x5 b';
  assert pg_temp.ver() = v + 3 and public.exits_stale(), 'borrar jugadas';
  perform public.refresh_game_exits();
  update public.repertoires set color = 'black' where id = '00000000-0000-0000-0000-0000000000a1';
  assert pg_temp.ver() = v + 4 and public.exits_stale(), 'cambiar el color de un repertorio';
  perform public.refresh_game_exits();
  update public.repertoires set color = 'white' where id = '00000000-0000-0000-0000-0000000000a1';
  perform public.refresh_game_exits();
  update public.repertoires set id = id, color = color;
  delete from public.repertoire_moves where from_epd = 'no existe';
  update public.repertoire_moves set san = san where from_epd = 'no existe';
  assert pg_temp.ver() = v + 5 and not public.exits_stale(), 'tocar otra cosa, o una sentencia sin filas, no cambia el libro';
  insert into public.repertoires values ('00000000-0000-0000-0000-0000000000a3', 'white');
  assert pg_temp.ver() = v + 5 and not public.exits_stale(), 'un repertorio vacío no cambia el libro';
  delete from public.repertoires where id = '00000000-0000-0000-0000-0000000000a3';
  assert pg_temp.ver() = v + 6 and public.exits_stale(), 'borrar un repertorio';
  perform public.refresh_game_exits();
  assert pg_temp.diff() = 0, 'tras todos los cambios, vuelve a coincidir';
end $$;

-- Los miembros de un repertorio compartido también ven obsoleto su libro.
insert into public.repertoire_members values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000e', 'editor');
do $$ begin
  assert (select version from public.book_state where user_id = '00000000-0000-0000-0000-00000000000e') >= 1, 'un miembro nuevo: su libro cambia';
  update public.book_state set version = 0, computed_version = 0 where user_id = '00000000-0000-0000-0000-00000000000e';
  insert into public.repertoire_moves values ('00000000-0000-0000-0000-0000000000a1', 'a6 w', 'a7 b', 'Ba4', true);
  assert (select version from public.book_state where user_id = '00000000-0000-0000-0000-00000000000e') = 1, 'un cambio en un repertorio compartido sube la versión del miembro';
  update public.book_state set version = 0 where user_id = '00000000-0000-0000-0000-00000000000e';
  delete from public.repertoires where id = '00000000-0000-0000-0000-0000000000a1';
  assert (select version from public.book_state where user_id = '00000000-0000-0000-0000-00000000000e') >= 1, 'borrar el repertorio avisa a sus miembros';
  perform public.refresh_game_exits();
  delete from public.book_state where user_id = '00000000-0000-0000-0000-00000000000e';
end $$;
delete from public.repertoire_members;

-- Partida nueva: marca stale y el refresco es incremental (solo calcula la nueva).
select pg_temp.addgame('c6', '2026-01-06', 'blitz', 'black', 'A', 1500, 'lichess', '1-0', array['S w','c1 b','c2 w','c3 b','c4 w','c5 b','c6 w'], array['e4','e5','Nf3','Nc6','Bb5','a6']);
select pg_temp.addgame('c7', '2026-01-07', 'blitz', 'white', 'A', 1500, 'lichess', '1-0', null, null);
do $$ declare v bigint; begin
  perform public.refresh_game_exits();  -- calcula c6
  v := pg_temp.ver();
  -- Una fila con un valor imposible: si el refresco incremental recalculase todo, desaparecería.
  update public.game_exit_cache set epd = 'CENTINELA' where game_id = (select id from sc where name = 'c3');
  perform pg_temp.addgame('c8', '2026-01-08', 'blitz', 'black', 'A', 1500, 'lichess', '1-0', array['S w','c1 b','c2 w','c3 b','z4 w'], array['e4','e5','Nf3','Bc4']);
  assert pg_temp.ver() = v, 'una partida nueva no cambia el libro';
  assert public.exits_stale() and (public.stats_summary('{}')->>'stale')::boolean, 'partida nueva con posiciones sin fila: stale = true';
  assert (public.refresh_game_exits()->>'computed')::int = 1, 'el refresco incremental calcula solo la nueva';
  assert (select epd from public.game_exit_cache where game_id = (select id from sc where name = 'c3')) = 'CENTINELA', 'y no toca las demás';
  assert not public.exits_stale(), 'al día otra vez';
  assert (select kind from public.my_games() where id = (select id from sc where name = 'c8')) is not null, 'la nueva ya tiene su salida';
  delete from public.games where id = (select id from sc where name = 'c8');
  assert not exists (select 1 from public.game_exit_cache where game_id = (select id from sc where name = 'c8')), 'al borrar la partida se borra su salida guardada';
  update public.book_state set computed_version = 0, version = 1 where user_id = auth.uid();
  assert public.exits_stale(), 'libro cambiado: obsoleta';
  perform public.refresh_game_exits();
  assert not exists (select 1 from public.game_exit_cache where epd = 'CENTINELA'), 'con el libro cambiado se recalcula todo';
  assert pg_temp.diff() = 0, 'y coincide con el cálculo en vivo';
end $$;

-- Refresco por tandas: como mucho p_limit partidas por llamada, y dice cuántas quedan.
do $$ declare r jsonb; begin
  update public.book_state set version = version + 1 where user_id = auth.uid();   -- el libro cambia: toca recalcular todo
  assert public.exits_stale(), 'libro cambiado: obsoleta';
  r := public.refresh_game_exits(2);
  assert (r->>'computed')::int = 2 and (r->>'remaining')::int = 3 and not (r->>'restart')::boolean, 'primera tanda: 2 de 5, quedan 3';
  assert (select computed_version = version from public.book_state where user_id = auth.uid()), 'la primera tanda fija computed_version';
  assert pg_temp.cached() = 2, 'tras vaciar, solo hay las 2 de la tanda';
  assert public.exits_stale(), 'con partidas pendientes sigue obsoleta';
  r := public.refresh_game_exits(2);
  assert (r->>'computed')::int = 2 and (r->>'remaining')::int = 1, 'segunda tanda: quedan 1';
  r := public.refresh_game_exits(2);
  assert (r->>'computed')::int = 1 and (r->>'remaining')::int = 0 and not public.exits_stale(), 'tercera tanda: al día';
  assert pg_temp.diff() = 0, 'por tandas da lo mismo que el cálculo en vivo';
  r := public.refresh_game_exits(0);
  assert (r->>'computed')::int = 0 and (r->>'remaining')::int = 0, 'sin trabajo, nada (y p_limit 0 se toma como 1)';
end $$;

-- Si cambian las posiciones o el color de una partida, su salida guardada se borra y se recalcula.
do $$ declare c1 uuid := (select id from sc where name = 'c1'); c2 uuid := (select id from sc where name = 'c2');
  c3 uuid := (select id from sc where name = 'c3'); v bigint := pg_temp.ver(); begin
  assert exists (select 1 from public.game_exit_cache where game_id = c1), 'c1 tiene salida guardada';
  update public.game_positions set sans = sans where game_id = c1;
  assert not exists (select 1 from public.game_exit_cache where game_id = c1) and public.exits_stale(), 'cambian las posiciones: salida borrada y obsoleta';
  assert (public.refresh_game_exits()->>'computed')::int = 1, 'el refresco incremental la recalcula';
  delete from public.game_positions where game_id = c2;
  assert not exists (select 1 from public.game_exit_cache where game_id = c2), 'borrar las posiciones borra la salida';
  assert not public.exits_stale(), 'sin posiciones no hay nada pendiente';
  update public.games set result = result where id = c3;
  assert exists (select 1 from public.game_exit_cache where game_id = c3), 'tocar otra columna de la partida no borra su salida';
  update public.games set user_color = 'white' where id = c3;
  assert not exists (select 1 from public.game_exit_cache where game_id = c3) and public.exits_stale(), 'cambia el color: salida borrada y obsoleta';
  assert (public.refresh_game_exits()->>'computed')::int = 1 and pg_temp.diff() = 0, 'se recalcula y coincide con el cálculo en vivo';
  assert pg_temp.ver() = v, 'nada de esto cambia el libro';
end $$;

-- Cambiar el usuario de un miembro avisa a los dos. Borrar usuarios (con repertorio propio o solo miembro de uno ajeno)
-- tiene que funcionar: los triggers no pueden crear estado para un usuario que se está borrando.
insert into auth.users values ('00000000-0000-0000-0000-000000000101'), ('00000000-0000-0000-0000-000000000102'), ('00000000-0000-0000-0000-000000000103');
insert into public.repertoires values ('00000000-0000-0000-0000-0000000000b1', 'white', '00000000-0000-0000-0000-000000000101');
insert into public.repertoire_members values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000101', 'owner'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000102', 'editor');
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours) values ('00000000-0000-0000-0000-0000000000b1', 'S w', 'q1 b', 'd4', true);
do $$ declare ids uuid[] := array['00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000103']; begin
  assert (select count(*) from public.book_state where user_id = any (ids)) = 2, 'el dueño y el miembro tienen su estado del libro';
  update public.repertoire_members set role = 'owner' where user_id = ids[2];
  assert (select count(*) from public.book_state where user_id = ids[3]) = 0, 'cambiar solo el rol no avisa a nadie';
  update public.book_state set version = 0 where user_id = any (ids);
  update public.repertoire_members set user_id = ids[3] where user_id = ids[2];
  assert (select version from public.book_state where user_id = ids[2]) = 1 and (select version from public.book_state where user_id = ids[3]) = 1
    and (select version from public.book_state where user_id = ids[1]) = 0, 'cambiar el usuario de un miembro avisa al de antes y al de después';
  delete from auth.users where id = ids[3];   -- solo miembro de un repertorio ajeno
  assert not exists (select 1 from public.repertoire_members where user_id = ids[3]) and not exists (select 1 from public.book_state where user_id = ids[3]), 'borrar un miembro: sin restos';
  delete from auth.users where id = ids[2];   -- sin repertorio ni libro propio
  delete from auth.users where id = ids[1];   -- con repertorio, jugadas y miembros
  assert not exists (select 1 from public.repertoires where id = '00000000-0000-0000-0000-0000000000b1')
    and not exists (select 1 from public.book_state where user_id = any (ids)), 'borrar al dueño: se lleva su repertorio y su estado';
end $$;

-- RLS: otro usuario no ve ni toca la caché ni el estado del libro de nadie.
set role authenticated;
set tests.uid = '00000000-0000-0000-0000-00000000000e';
do $$ declare n integer; begin
  assert (select count(*) from public.game_exit_cache) = 0 and (select count(*) from public.book_state where user_id <> auth.uid()) = 0, 'RLS: no ve la caché ni el estado de otro';
  assert (select count(*) from public.cached_exits()) = 0 and (select count(*) from public.my_games()) = 0, 'RLS: sin partidas propias, no hay salidas';
  assert not public.exits_stale() and (public.refresh_game_exits()->>'computed')::int = 0, 'RLS: refrescar no calcula partidas ajenas';
  delete from public.game_exit_cache; get diagnostics n = row_count;
  assert n = 0, 'RLS: no puede borrar la caché de otro';
  update public.book_state set computed_version = 99 where user_id = '00000000-0000-0000-0000-00000000000f'; get diagnostics n = row_count;
  assert n = 0, 'RLS: no puede cambiar el estado del libro de otro';
  begin
    insert into public.game_exit_cache (game_id, user_id, kind) values ((select id from sc where name = 'c1'), '00000000-0000-0000-0000-00000000000f', 'mine');
    assert false, 'RLS: no se puede escribir en nombre de otro';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.game_exit_cache (game_id, kind) values ((select id from sc where name = 'c1'), 'mine');
    assert false, 'RLS: no se puede guardar la salida de una partida ajena';
  exception when insufficient_privilege or unique_violation then null; end;
  begin
    insert into public.book_state (user_id, version) values ('00000000-0000-0000-0000-00000000000f', 5);
    assert false, 'RLS: no se puede crear el estado de otro';
  exception when insufficient_privilege or unique_violation then null; end;
end $$;
set tests.uid = '00000000-0000-0000-0000-00000000000f';
do $$ begin
  assert pg_temp.cached() > 0 and (select count(*) from public.book_state) = 1, 'RLS: el dueño ve lo suyo';
  assert has_table_privilege('authenticated', 'public.game_exit_cache', 'select') and not has_table_privilege('anon', 'public.game_exit_cache', 'select'), 'permisos de game_exit_cache';
  assert not has_table_privilege('anon', 'public.book_state', 'select'), 'permisos de book_state';
end $$;
reset role;
reset tests.uid;
do $$ declare f text; begin
  assert (select relrowsecurity from pg_class where oid = 'public.game_exit_cache'::regclass) and (select relrowsecurity from pg_class where oid = 'public.book_state'::regclass), 'RLS activada en las dos tablas';
  foreach f in array array['public.cached_exits(text)', 'public.exits_stale()', 'public.refresh_game_exits(integer)'] loop
    assert has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure) = false, f || ' con los permisos de quien llama';
  end loop;
  foreach f in array array['public.bump_book_version(uuid[])', 'public.bump_book_of_repertoires(uuid[])', 'public.trg_book_moves()', 'public.trg_book_repertoires()',
                           'public.trg_book_repertoire_delete()', 'public.trg_book_members()', 'public.trg_book_moves_update()',
                           'public.trg_book_members_update()', 'public.trg_exit_drop_positions()', 'public.trg_exit_drop_color()'] loop
    assert not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), f || ' no se puede llamar desde la API';
  end loop;
end $$;

-- Medida con datos sintéticos: stats_summary sobre 6 000 partidas, en vivo (antes) y con lo guardado (después).
delete from public.games;
delete from public.repertoires;
insert into public.repertoires values ('00000000-0000-0000-0000-0000000000a1', 'white');
insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours)
  select '00000000-0000-0000-0000-0000000000a1', case when k = 0 then 'S w' else 'M' || k || case when k % 2 = 0 then ' w' else ' b' end end,
         'M' || (k + 1) || case when (k + 1) % 2 = 0 then ' w' else ' b' end, 'm' || (k + 1), k % 2 = 0 from generate_series(0, 39) k;
insert into public.games (id, played_at, speed, user_color, account, opponent_elo, source, result)
  select gen_random_uuid(), date '2025-08-01' + (i % 300), 'blitz', 'white', 'A', 1500, 'lichess', '1-0' from generate_series(1, 6000) i;
with n as (select id, row_number() over (order by id) as rn from public.games)
insert into public.game_positions (game_id, epds, sans)
  select n.id, array['S w'] || (select array_agg('M' || k || case when k % 2 = 0 then ' w' else ' b' end order by k) from generate_series(1, 6 + n.rn::int % 30) k)
               || array['X' || n.rn || ' b'],
         (select array_agg('m' || k order by k) from generate_series(1, 6 + n.rn::int % 30) k) || array['zz']
    from n;
do $$ declare t0 timestamptz; live interval; cached interval; n integer; begin
  t0 := clock_timestamp(); perform public.refresh_game_exits(); n := (select count(*) from public.game_exit_cache);
  raise notice 'refresh (% partidas guardadas): % s', n, extract(epoch from clock_timestamp() - t0);
  t0 := clock_timestamp(); perform public.stats_summary('{}'); cached := clock_timestamp() - t0;
  create or replace function public.cached_exits(p_epd text default null)
  returns table (game_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer, repertoire_id uuid)
  language sql stable security invoker set search_path = '' as $f$ select * from public.game_exits(null, p_epd) $f$;
  t0 := clock_timestamp(); perform public.stats_summary('{}'); live := clock_timestamp() - t0;
  raise notice 'stats_summary: antes (en vivo) % s, ahora (guardado) % s', extract(epoch from live), extract(epoch from cached);
end $$;
\i :m5
delete from public.games;
delete from public.repertoires;

-- Quién puede llamarlas: usuarios con sesión, no anónimos; con los permisos de quien llama (no security definer).
do $$ declare f text; begin
  foreach f in array array['public.uncovered_summary(jsonb)', 'public.stats_summary(jsonb)', 'public.stats_progress(jsonb, text)', 'public.study_summary(jsonb)',
                           'public.stats_games(jsonb)', 'public.my_games()', 'public.games_page(jsonb, integer, integer)', 'public.game_exits(uuid[], text)',
                           'public.games_missing_positions(integer)', 'public.games_missing_count()'] loop
    assert has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'), f;
    assert (select prosecdef from pg_proc where oid = f::regprocedure) = false, f || ' con los permisos de quien llama';
  end loop;
  assert (select relrowsecurity from pg_class where oid = 'public.game_positions'::regclass), 'game_positions con RLS';
  assert has_table_privilege('authenticated', 'public.game_positions', 'select') and not has_table_privilege('anon', 'public.game_positions', 'select'), 'permisos de game_positions';
end $$;

-- Errores del Inicio (20261310000000): agrupar por posición y color, fecha, jugada más repetida y solo lo propio.
\i supabase/migrations/20261310000000_ultimos_errores.sql
\i supabase/migrations/20261310000000_ultimos_errores.sql
do $$
declare
  yo uuid := '00000000-0000-0000-0000-00000000000f';
  otro uuid := '00000000-0000-0000-0000-00000000000e';
  r record; g uuid;
begin
  delete from public.games;
  for r in select * from (values
      (yo, 'P1', 'white', 'd3', 'mine', 1), (yo, 'P1', 'white', 'd3', 'mine', 2), (yo, 'P1', 'white', 'h3', 'mine', 3),
      (yo, 'P2', 'black', 'e6', 'mine', 4), (yo, 'P2', 'black', 'e6', 'mine', 5),
      (yo, 'P3', 'white', 'a3', 'mine', 1),                                            -- una sola vez
      (yo, 'P4', 'white', 'b3', 'gap', 1), (yo, 'P4', 'white', 'b3', 'gap', 1),      -- no es error tuyo
      (yo, 'P5', 'white', 'c3', 'mine', 90), (yo, 'P5', 'white', 'c3', 'mine', 91),  -- de hace tres meses
      (otro, 'P9', 'white', 'g4', 'mine', 1), (otro, 'P9', 'white', 'g4', 'mine', 1)) v(uid, epd, color, played, kind, dias)
  loop
    insert into public.games (id, user_id, played_at, user_color) values (gen_random_uuid(), r.uid, current_date - r.dias, r.color) returning id into g;
    insert into public.game_exit_cache (game_id, user_id, kind, ply, epd, expected, played) values (g, r.uid, r.kind, 7, r.epd, array['zz'], r.played);
  end loop;
end $$;
set role authenticated;
do $$ begin
  assert (select string_agg(epd || ':' || color || ':' || played || ':' || times || ':' || repeated, ',') from public.recent_mistakes(now() - interval '30 days'))
    = 'P1:white:d3:3:true,P2:black:e6:2:true', 'las repetidas del último mes, de más a menos, sin las de otro usuario';
  -- Sin ninguna repetida desde la fecha: las más recientes, aunque sean anteriores.
  assert (select string_agg(epd || ':' || repeated, ',') from public.recent_mistakes(now() + interval '1 day'))
    = 'P1:false,P3:false,P2:false', 'sin repetidas, las 3 más recientes';
  perform set_config('tests.uid', '00000000-0000-0000-0000-00000000000e', true);
  assert (select string_agg(epd, ',') from public.recent_mistakes(now() - interval '30 days')) = 'P9', 'cada uno ve solo lo suyo';
end $$;
reset role;
do $$ begin
  assert has_function_privilege('authenticated', 'public.recent_mistakes(timestamptz, integer)', 'execute')
     and not has_function_privilege('anon', 'public.recent_mistakes(timestamptz, integer)', 'execute'), 'permisos de recent_mistakes';
end $$;
delete from public.games;

\o
\echo 'Estadísticas: todas las pruebas pasan'
