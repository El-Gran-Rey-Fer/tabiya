-- Prueba del cálculo de Estadísticas (migración 20261214), sobre un PostgreSQL de verdad con
-- las tablas de la app reducidas a lo que usan las funciones. Corre en cada PR (workflow
-- Pruebas, job "sql"). Si algo no se cumple, el job falla y dice cuál.
-- Uso: psql -d pruebas_estadisticas -v ON_ERROR_STOP=1 -v m=<migración 20261214> -v m2=<migración 20261215> -f tools/pruebas-estadisticas.sql

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create schema auth;
create function auth.uid() returns uuid language sql as $$ select '00000000-0000-0000-0000-00000000000f'::uuid $$;

create table public.repertoires (id uuid primary key, color text);
create table public.explorer_cache (epd text not null, bucket text not null, data jsonb not null, primary key (epd, bucket));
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
\i :m2
\i :m2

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

-- Quién puede llamarlas: usuarios con sesión, no anónimos.
do $$ begin
  assert has_function_privilege('authenticated', 'public.uncovered_summary(jsonb)', 'execute') and not has_function_privilege('anon', 'public.uncovered_summary(jsonb)', 'execute'), 'uncovered_summary';
  assert (select prosecdef from pg_proc where oid = 'public.uncovered_summary(jsonb)'::regprocedure) = false, 'uncovered_summary con los permisos de quien llama';
end $$;

-- Quién puede llamarlas: usuarios con sesión, no anónimos.
do $$ begin
  assert has_function_privilege('authenticated', 'public.stats_summary(jsonb)', 'execute') and not has_function_privilege('anon', 'public.stats_summary(jsonb)', 'execute'), 'stats_summary';
  assert has_function_privilege('authenticated', 'public.stats_progress(jsonb, text)', 'execute') and not has_function_privilege('anon', 'public.stats_progress(jsonb, text)', 'execute'), 'stats_progress';
  assert has_function_privilege('authenticated', 'public.study_summary(jsonb)', 'execute') and not has_function_privilege('anon', 'public.study_summary(jsonb)', 'execute'), 'study_summary';
  assert has_function_privilege('authenticated', 'public.stats_games(jsonb)', 'execute') and not has_function_privilege('anon', 'public.stats_games(jsonb)', 'execute'), 'stats_games';
end $$;

\echo 'Estadísticas: todas las pruebas pasan'
