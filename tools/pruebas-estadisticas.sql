-- Prueba del cálculo de Estadísticas (migración 20261213), sobre un PostgreSQL de verdad con
-- las tablas de la app reducidas a lo que usan las funciones. Corre en cada PR (workflow
-- Pruebas, job "sql"). Si algo no se cumple, el job falla y dice cuál.
-- Uso: psql -d pruebas_estadisticas -v ON_ERROR_STOP=1 -v m=<migración 20261213> -f tools/pruebas-estadisticas.sql

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create schema auth;
create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-00000000000f'::uuid $$;

create table public.repertoires (id uuid primary key, color text);
create table public.repertoire_moves (repertoire_id uuid, from_epd text, to_epd text, san text, ours boolean);
create table public.move_cards (user_id uuid, epd text, to_epd text, fsrs jsonb, successes int, failures int);
create table public.review_log (user_id uuid, repertoire_id uuid, grade text, reviewed_at timestamptz);

-- Las partidas del usuario ya con su desviación, como las da my_games().
create table public.stub_games (
  id uuid default gen_random_uuid(), played_at date, played_ts timestamptz, speed text, user_color text, account text,
  opponent text, opponent_elo integer, result text, source text, source_id text,
  repertoire_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer, outcome text
);
create function public.my_games() returns table (
  id uuid, played_at date, played_ts timestamptz, speed text, user_color text, account text,
  opponent text, opponent_elo integer, result text, source text, source_id text,
  repertoire_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer, outcome text
) language sql stable as $$ select * from public.stub_games $$;

\i :m
-- Repetir la migración no debe fallar (en staging se vuelven a ejecutar).
\i :m

-- Dos repertorios: R1 (blancas) y R2 (negras).
insert into public.repertoires values
  ('00000000-0000-0000-0000-0000000000a1', 'white'), ('00000000-0000-0000-0000-0000000000a2', 'black');

-- Nueve partidas. g1 es de la temporada 2024-25 (30 de junio) y g2 de la 2025-26 (1 de julio).
insert into public.stub_games (played_at, speed, user_color, account, opponent_elo, source, repertoire_id, kind, ply, epd, expected, played, book_plies, outcome) values
  ('2025-06-30', 'blitz',  'white', 'A', 1500, 'lichess', '00000000-0000-0000-0000-0000000000a1', 'mine',   5, 'e1', '{Bb5}',      'Bc4', 4,  'win'),
  ('2025-07-01', 'blitz',  'white', 'A', 1600, 'lichess', '00000000-0000-0000-0000-0000000000a1', 'mine',   5, 'e1', '{Bb5,d4}',   'Bc4', 4,  'loss'),
  ('2025-07-02', 'rapid',  'white', 'B', 1700, 'pgn',     '00000000-0000-0000-0000-0000000000a1', 'mine',   5, 'e1', '{Bb5}',      'd4',  4,  'draw'),
  ('2025-08-01', 'blitz',  'black', 'A', 1400, 'lichess', '00000000-0000-0000-0000-0000000000a2', 'gap',    6, 'e2', '{Be7}',      'Bc5', 5,  'win'),
  ('2025-08-02', 'blitz',  'black', 'A', 1450, 'lichess', '00000000-0000-0000-0000-0000000000a2', 'gap',    6, 'e2', '{Be7}',      'Nf6', 5,  'win'),
  ('2025-08-03', 'blitz',  'black', 'A', 1500, 'lichess', '00000000-0000-0000-0000-0000000000a2', 'gap',    6, 'e2', '{Be7}',      'Bc5', 5,  'loss'),
  ('2026-01-10', 'blitz',  'white', 'A', 1800, 'lichess', '00000000-0000-0000-0000-0000000000a1', 'end',    9, 'e3', '{}',         'a3',  8,  'win'),
  ('2026-01-11', 'blitz',  'white', 'A', 1900, 'lichess', '00000000-0000-0000-0000-0000000000a1', 'inside', 10, 'e4', '{}',         null,  10, 'draw'),
  ('2026-01-12', 'bullet', 'white', 'A', 1000, 'lichess', null,                                   null,     null, null, null,       null,  null, 'loss');

create function pg_temp.sj(p_filters text) returns jsonb language sql as $$ select public.stats_summary(p_filters::jsonb) $$;

-- Totales y filtros (cuenta, ritmo, fuente, temporada de julio a junio, repertorio).
do $$ declare t jsonb := pg_temp.sj('{}')->'total'; begin
  assert (t->>'games')::int = 9 and (t->>'win')::int = 4 and (t->>'draw')::int = 2 and (t->>'loss')::int = 3, 'totales y resultados';
  assert (t->>'with_book')::int = 8, 'partidas con repertorio';
  assert (t->>'mine')::int = 3 and (t->>'gap')::int = 3 and (t->>'end')::int = 1 and (t->>'inside')::int = 1, 'cuántas veces te sales, se sale el rival...';
  assert (t->>'book_plies')::int = 45, 'medias jugadas en el libro, solo de partidas con repertorio';
  assert (pg_temp.sj('{"account":"B"}')->'total'->>'games')::int = 1, 'filtro de cuenta';
  assert (pg_temp.sj('{"speed":"rapid"}')->'total'->>'games')::int = 1, 'filtro de ritmo';
  assert (pg_temp.sj('{"source":"pgn"}')->'total'->>'games')::int = 1, 'filtro de fuente';
  assert (pg_temp.sj('{"season":"2024"}')->'total'->>'games')::int = 1, 'la temporada 2024-25 acaba el 30 de junio';
  assert (pg_temp.sj('{"season":"2025"}')->'total'->>'games')::int = 8, 'la temporada 2025-26 empieza el 1 de julio';
  assert (pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000a2"}')->'total'->>'games')::int = 3, 'filtro de repertorio';
  assert (pg_temp.sj('{"speed":"blitz","repertoire":"00000000-0000-0000-0000-0000000000a1"}')->'total'->>'games')::int = 4, 'filtros juntos';
  assert (pg_temp.sj('{"speed":""}')->'total'->>'games')::int = 9, 'un filtro vacío no filtra';
  assert pg_temp.sj('{"season":"2024"}')->'seasons' = '[2025, 2024]'::jsonb, 'las temporadas disponibles no dependen del filtro de temporada';
end $$;

-- Donde te sales, donde se sale el rival, donde acaba tu libro.
do $$ declare s jsonb := pg_temp.sj('{}'); begin
  assert jsonb_array_length(s->'mine') = 1 and (s->'mine'->0->>'games')::int = 3, 'donde te sales: una fila por posición';
  assert s->'mine'->0->'played' = '{"Bc4": 2, "d4": 1}'::jsonb, 'lo que jugaste y cuántas veces';
  assert jsonb_typeof(s->'mine'->0->'expected') = 'array' and jsonb_array_length(s->'mine'->0->'expected') >= 1, 'lo que dice el libro no sale vacío (aunque en cada partida tenga distinta longitud)';
  assert jsonb_array_length(s->'gaps') = 2, 'donde se sale el rival: una fila por jugada suya';
  assert s->'gaps'->0->'played' = '{"Bc5": 2}'::jsonb and (s->'gaps'->0->>'games')::int = 2 and (s->'gaps'->0->>'win')::int = 1 and (s->'gaps'->0->>'loss')::int = 1, 'la jugada del rival más repetida va primero';
  assert s->'gaps'->0->'expected' = '["Be7"]'::jsonb, 'lo que tenías en el libro';
  assert jsonb_array_length(s->'ends') = 1 and s->'ends'->0->'played' = '{"a3": 1}'::jsonb, 'donde acaba tu preparación';
  assert jsonb_array_length(s->'openings') = 4 and (s->'openings'->0->>'games')::int = 3, 'partidas por posición de salida, para nombrar la apertura';
  assert (select count(*) from jsonb_array_elements(s->'byColor') c where c->>'key' = 'white' and (c->>'games')::int = 6) = 1, 'por color';
  assert jsonb_array_length(s->'bySpeed') = 3, 'por ritmo';
  assert (select (r->>'games')::int from jsonb_array_elements(s->'byRep') r where r->>'key' = '00000000-0000-0000-0000-0000000000a1') = 5, 'por repertorio';
  assert jsonb_array_length(pg_temp.sj('{"repertoire":"00000000-0000-0000-0000-0000000000a2"}')->'mine') = 0, 'con un repertorio solo salen sus cosas';
end $$;

-- Las listas de posiciones llevan las más repetidas y dicen cuántas hay; las aperturas que no caben
-- se cuentan juntas para que los totales cuadren.
do $$ declare s jsonb := pg_temp.sj('{}'); begin
  assert (s->'counts'->>'mine')::int = 1 and (s->'counts'->>'gaps')::int = 2 and (s->'counts'->>'ends')::int = 1, 'cuántas posiciones hay en cada lista';
  assert (s->'openings_other'->>'games')::int = 0, 'sin aperturas de más';
end $$;
insert into public.stub_games (played_at, speed, user_color, account, opponent_elo, source, repertoire_id, kind, ply, epd, expected, played, book_plies, outcome)
  select '2026-02-01', 'blitz', 'white', 'A', 1500, 'lichess', '00000000-0000-0000-0000-0000000000a1', case when n <= 120 then 'mine' else 'inside' end,
         5, 'masivo' || n, '{Bb5}', 'Bc4', 4, 'win'
    from generate_series(1, 1600) n;
do $$ declare s jsonb := pg_temp.sj('{}'); begin
  assert jsonb_array_length(s->'mine') = 100 and (s->'counts'->>'mine')::int = 121, 'la lista lleva 100 y dice que hay 121';
  assert jsonb_array_length(s->'openings') = 1500, 'las aperturas llevan las 1500 con más partidas';
  assert (s->'openings_other'->>'games')::int = 104, 'el resto se cuenta junto: 1604 posiciones menos las 1500 que caben';
  assert (s->'total'->>'games')::int = 1609 and (select sum((o->>'games')::int) from jsonb_array_elements(s->'openings') o) + (s->'openings_other'->>'games')::int = 1608, 'los totales cuadran';
end $$;
delete from public.stub_games where epd like 'masivo%';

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

-- Quién puede llamarlas: usuarios con sesión, no anónimos.
do $$ begin
  assert has_function_privilege('authenticated', 'public.stats_summary(jsonb)', 'execute') and not has_function_privilege('anon', 'public.stats_summary(jsonb)', 'execute'), 'stats_summary';
  assert has_function_privilege('authenticated', 'public.stats_progress(jsonb, text)', 'execute') and not has_function_privilege('anon', 'public.stats_progress(jsonb, text)', 'execute'), 'stats_progress';
  assert has_function_privilege('authenticated', 'public.study_summary(jsonb)', 'execute') and not has_function_privilege('anon', 'public.study_summary(jsonb)', 'execute'), 'study_summary';
  assert has_function_privilege('authenticated', 'public.stats_games(jsonb)', 'execute') and not has_function_privilege('anon', 'public.stats_games(jsonb)', 'execute'), 'stats_games';
end $$;

\echo 'Estadísticas: todas las pruebas pasan'
