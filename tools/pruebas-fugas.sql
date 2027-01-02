-- Prueba de "dónde pierdes puntos" (migración 20261320000000) sobre un PostgreSQL de verdad. Se simula lo
-- mínimo (auth.uid(), roles, tablas de repertorios y partidas); las salidas las calculan las migraciones
-- reales (partidas, un libro por color y salidas guardadas). Corre en cada PR (workflow Pruebas, job "sql").
-- Uso: psql -d pruebas_fugas -v ON_ERROR_STOP=1 -f tools/pruebas-fugas.sql   (desde la raíz del repo)

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
$$ select '00000000-0000-0000-0000-00000000000f'::uuid $$;
insert into auth.users values ('00000000-0000-0000-0000-00000000000f');

create table public.repertoires (id uuid primary key, name text, color text, owner_id uuid, root_epd text not null default 'S w');
create table public.repertoire_moves (
  repertoire_id uuid not null references public.repertoires on delete cascade, from_epd text, to_epd text, san text, ours boolean, priority smallint not null default 0, comment text);
create table public.repertoire_members (repertoire_id uuid not null references public.repertoires on delete cascade, user_id uuid not null references auth.users on delete cascade, role text, primary key (repertoire_id, user_id));
create table public.explorer_cache (epd text not null, bucket text not null, data jsonb not null, primary key (epd, bucket));
create table public.move_cards (user_id uuid, epd text, to_epd text, fsrs jsonb, successes int, failures int);
create table public.review_log (user_id uuid, repertoire_id uuid, grade text, reviewed_at timestamptz);
create table public.games (
  id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
  pgn text not null default '', played_at date, played_ts timestamptz, speed text, user_color text, account text,
  opponent text, opponent_elo integer, user_elo integer, result text, source text, source_id text
);
create table public.game_deviations (game_id uuid, repertoire_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer);
create table public.game_access_grants (student_id uuid, viewer_id uuid, revoked_at timestamptz);
create function public.can_see_games_of(student uuid) returns boolean language sql stable as $$ select true $$;
-- La caché de posiciones la mantiene otra migración con sus triggers; aquí se rellena a mano (rellena()).
create table public.rep_position_cache (repertoire_id uuid, epd text, is_pos boolean not null default true, primary key (repertoire_id, epd));

\o /dev/null
\i supabase/migrations/20261201000000_partidas_en_servidor.sql
\i supabase/migrations/20261214000000_estadisticas.sql
\i supabase/migrations/20261215000000_lo_que_no_cubres.sql
\i supabase/migrations/20261216000000_un_libro_por_color.sql
\i supabase/migrations/20261216000001_posiciones_solo_mias.sql
\i supabase/migrations/20261221000000_salidas_guardadas.sql
set check_function_bodies = off;
\i supabase/migrations/20261243000000_estadisticas_v3_partidas.sql
reset check_function_bodies;
\i supabase/migrations/20261320000000_fugas_de_puntos.sql
-- Se puede repetir.
\i supabase/migrations/20261320000000_fugas_de_puntos.sql
-- Cabecera y "Tus repertorios" (20261330) usa además las ramas con nombre.
create table public.branch_names (repertoire_id uuid, epd text, name text, primary key (repertoire_id, epd));
alter table public.rep_position_cache add column branch_epd text;
\i supabase/migrations/20261330000000_resumen_por_repertorio.sql
\i supabase/migrations/20261330000000_resumen_por_repertorio.sql

-- Una línea del libro: 'S e4 e4b e5 e5w' = posición, jugada, posición, jugada, posición. Las posiciones
-- acaban en _w o _b (quién mueve).
create function pg_temp.epd(x text) returns text language sql immutable as $$ select replace(x, '_', ' ') $$;
create function pg_temp.line(p_rep uuid, p_line text) returns void language plpgsql as $$
declare v text[] := string_to_array(p_line, ' '); i int;
begin
  for i in 1 .. (cardinality(v) - 1) / 2 loop
    insert into public.repertoire_moves (repertoire_id, from_epd, to_epd, san, ours)
    select p_rep, pg_temp.epd(v[2*i-1]), pg_temp.epd(v[2*i+1]), v[2*i], true
     where not exists (select 1 from public.repertoire_moves m where m.repertoire_id = p_rep
                        and m.from_epd = pg_temp.epd(v[2*i-1]) and m.to_epd = pg_temp.epd(v[2*i+1]));
  end loop;
end $$;
create function pg_temp.rellena() returns void language sql as $$
  delete from public.rep_position_cache;
  insert into public.rep_position_cache (repertoire_id, epd)
  select distinct m.repertoire_id, e.epd from public.repertoire_moves m cross join lateral (values (m.from_epd), (m.to_epd)) e(epd);
$$;
-- p_n partidas iguales: 'S_w e4 e4_b ...' con resultado visto por el usuario (win, draw, loss).
create function pg_temp.games(p_n int, p_color text, p_line text, p_outcome text, p_days int default 10) returns void language plpgsql as $$
declare v text[] := string_to_array(p_line, ' '); v_id uuid; i int;
begin
  for i in 1 .. p_n loop
    insert into public.games (played_ts, played_at, user_color, opponent_elo, user_elo, result, source)
    values (now() - make_interval(days => p_days), (now() - make_interval(days => p_days))::date, p_color, 1500, 1500,
            case when p_outcome = 'draw' then '1/2-1/2' when (p_outcome = 'win') = (p_color = 'white') then '1-0' else '0-1' end, 'pgn')
    returning id into v_id;
    insert into public.game_positions (game_id, epds, sans)
    select v_id, array_agg(pg_temp.epd(t.x) order by t.i) filter (where t.i % 2 = 1), coalesce(array_agg(t.x order by t.i) filter (where t.i % 2 = 0), '{}')
      from unnest(v) with ordinality t(x, i);
  end loop;
end $$;
create function pg_temp.refresh() returns void language plpgsql as $$
begin
  perform pg_temp.rellena();
  update public.book_state set version = version + 1;
  perform public.refresh_game_exits(20000);
end $$;
create function pg_temp.leaks(p_color text default null, p_rep uuid default null) returns jsonb language sql as $$ select public.games_leaks(p_color, p_rep) $$;

-- Dos repertorios de negras que comparten 1.e4 e5 (escocesa e italiana), uno de blancas con una sola línea
-- larga y otro corto.
insert into public.repertoires (id, name, color) values
  ('00000000-0000-0000-0000-0000000000e5', 'Escocesa', 'black'), ('00000000-0000-0000-0000-0000000000a5', 'Italiana', 'black'),
  ('00000000-0000-0000-0000-0000000000f1', 'Larga', 'white'), ('00000000-0000-0000-0000-0000000000f2', 'Corta', 'white');
select pg_temp.line('00000000-0000-0000-0000-0000000000e5', 'S_w e4 e4_b e5 e5_w Nf3 nf_b Nc6 nc_w d4 d4_b exd4 ex_w Nxd4 nx_b Nf6 nf6_w');
select pg_temp.line('00000000-0000-0000-0000-0000000000e5', 'S_w e4 e4_b e5 e5_w Nf3 nf_b Nc6 nc_w d4 d4_b exd4 ex_w Bc4 bc_b Bc5 bc5_w');
select pg_temp.line('00000000-0000-0000-0000-0000000000a5', 'S_w e4 e4_b e5 e5_w Nf3 nf_b Nc6 nc_w Bc4 it_b Bc5 it_w c3 c3_b Nf6 c3n_w');
select pg_temp.line('00000000-0000-0000-0000-0000000000a5', 'S_w e4 e4_b e5 e5_w Nf3 nf_b Nc6 nc_w Bc4 it_b Bc5 it_w d3 d3_b d6 d3d_w');
select pg_temp.line('00000000-0000-0000-0000-0000000000f1', 'S_w a l1_b b l2_w c l3_b d l4_w e l5_b f l6_w g l7_b h l8_w i l9_b j l10_w');
select pg_temp.line('00000000-0000-0000-0000-0000000000f2', 'S_w a l1_b b l2_w c l3_b');

do $$ begin
  assert (select key_epd from public.rep_key_positions() where rep_id = '00000000-0000-0000-0000-0000000000e5') = 'ex w', 'clave con ramas: la primera posición con dos jugadas';
  assert (select key_epd from public.rep_key_positions() where rep_id = '00000000-0000-0000-0000-0000000000a5') = 'it w', 'clave de la italiana';
  assert (select key_epd from public.rep_key_positions() where rep_id = '00000000-0000-0000-0000-0000000000f1') = 'l8 w', 'una sola línea: media jugada 8';
  assert (select key_epd from public.rep_key_positions() where rep_id = '00000000-0000-0000-0000-0000000000f2') = 'l3 b', 'línea corta: la última';
end $$;

-- Partidas con negras: 2.d3 (6 derrotas), 1.f4 (4 derrotas y 1 victoria), escocesa y italiana donde te sales
-- tú, y una posición con solo 4.
select pg_temp.games(6, 'black', 'S_w e4 e4_b e5 e5_w d3 d3x_b', 'loss');
select pg_temp.games(4, 'black', 'S_w f4 f4_b', 'loss');
select pg_temp.games(1, 'black', 'S_w f4 f4_b', 'win');
select pg_temp.games(5, 'black', 'S_w e4 e4_b e5 e5_w Nf3 nf_b Nc6 nc_w d4 d4_b exd4 ex_w Nxd4 nx_b Qh4 qh_w', 'loss');
select pg_temp.games(6, 'black', 'S_w e4 e4_b e5 e5_w Nf3 nf_b Nc6 nc_w Bc4 it_b Bc5 it_w c3 c3_b h6 h6_w', 'loss');
select pg_temp.games(4, 'black', 'S_w e4 e4_b c5 c5_w', 'loss');
select pg_temp.refresh();

do $$ declare l jsonb := pg_temp.leaks(); begin
  assert jsonb_array_length(l->'mine') = 2, 'solo dos posiciones llegan a 5 partidas: ' || l::text;
  assert l->'mine'->0->>'rep_name' = 'Italiana' and (l->'mine'->0->>'games')::int = 6 and l->'mine'->0->>'played' = 'h6', 'primero la que más puntos cuesta';
  assert l->'mine'->1->>'rep_name' = 'Escocesa' and l->'mine'->1->>'epd' = 'nx b', 'la escocesa';
  assert jsonb_array_length(l->'gap') = 2, '2.d3 y 1.f4';
  assert l->'gap'->0->>'played' = 'd3' and l->'gap'->0->>'rep' is null, '2.d3 sin repertorio, ni escocesa ni italiana';
  assert l->'gap'->1->>'played' = 'f4' and (l->'gap'->1->>'ply')::int = 1 and l->'gap'->1->>'epd' = 'S w'
     and (l->'gap'->1->>'win')::int = 1 and (l->'gap'->1->>'loss')::int = 4, 'el rival que se sale en la jugada 1 cuenta';
  assert jsonb_array_length(pg_temp.leaks('white')->'mine') = 0 and jsonb_array_length(pg_temp.leaks('white')->'gap') = 0, 'filtro de color';
  assert jsonb_array_length(pg_temp.leaks(null, '00000000-0000-0000-0000-0000000000e5')->'mine') = 1
     and jsonb_array_length(pg_temp.leaks(null, '00000000-0000-0000-0000-0000000000e5')->'gap') = 0, 'filtro de repertorio';
end $$;

-- Un repertorio general (clave antes) que comparte posiciones: la escocesa sigue siendo de la clave más
-- avanzada (cada partida cuenta en uno solo) y 2.d3 pasa a ser del general.
insert into public.repertoires (id, name, color) values ('00000000-0000-0000-0000-0000000000d1', 'Contra e4', 'black');
select pg_temp.line('00000000-0000-0000-0000-0000000000d1', 'S_w e4 e4_b e5 e5_w Nf3 nf_b Nc6 nc_w d4 d4_b exd4 ex_w Nxd4 nx_b Nf6 nf6_w');
select pg_temp.line('00000000-0000-0000-0000-0000000000d1', 'S_w e4 e4_b c6 c6_w');
select pg_temp.refresh();
do $$ declare l jsonb := pg_temp.leaks(); begin
  assert l->'mine'->1->>'rep_name' = 'Escocesa', 'gana la clave más avanzada';
  assert l->'gap'->0->>'rep_name' = 'Contra e4', '2.d3 en el general';
  assert (select count(*) from jsonb_array_elements(pg_temp.leaks(null, '00000000-0000-0000-0000-0000000000d1')->'mine')) = 0, 'la escocesa no cuenta también en el general';
end $$;

-- Solo se enseña lo que cuesta puntos.
select pg_temp.games(5, 'black', 'S_w e4 e4_b e5 e5_w c4 c4x_b', 'win');
select pg_temp.refresh();
do $$ begin
  assert not exists (select 1 from jsonb_array_elements(pg_temp.leaks()->'gap') g where g->>'played' = 'c4'), 'si ganas, no es una fuga';
end $$;

-- Periodo: con menos de 30 partidas en 3 meses cuentan todas; con 30 o más, solo las de esos meses.
select pg_temp.games(8, 'black', 'S_w e4 e4_b e5 e5_w b4 b4x_b', 'loss', 200);
select pg_temp.refresh();
do $$ begin
  assert (select count(*) from public.games_exit_rows()) = 31, 'con 31 recientes (más de 30) se quedan fuera las viejas: ' || (select count(*) from public.games_exit_rows());
end $$;
select pg_temp.games(20, 'black', 'S_w e4 e4_b e5 e5_w', 'draw');
select pg_temp.refresh();
do $$ begin
  assert not exists (select 1 from jsonb_array_elements(pg_temp.leaks()->'gap') g where g->>'played' = 'b4'), 'lo de hace más de 3 meses no cuenta';
  assert (public.games_head('black')->>'games')::int > 0 and (public.games_head('white')->>'games')::int = 0, 'cabecera por color';
end $$;

-- Cabecera y "Tus repertorios".
do $$
declare
  s jsonb := public.games_rep_summary();
  n int := (select count(*) from public.games_exit_rows());
  t jsonb := s->'total';
  e5 uuid := '00000000-0000-0000-0000-0000000000e5';
  uno jsonb;
begin
  assert (t->>'games')::int = n, 'todas las partidas del periodo: ' || t::text;
  assert (t->>'end')::int + (t->>'gap')::int + (t->>'mine')::int = n, 'las tres salidas suman el total';
  assert (t->>'mine_n')::int + (t->>'other_n')::int = n, 'los dos lados de la frase';
  assert (s->>'recent')::boolean, 'periodo de 3 meses';
  assert jsonb_array_length(s->'reps') = 5, 'todos los repertorios, también sin partidas';
  assert (select sum((r->>'games')::int) from jsonb_array_elements(s->'reps') r) <= n, 'ninguna partida cuenta dos veces';
  assert (select r->>'key_epd' from jsonb_array_elements(s->'reps') r where r->>'id' = e5::text) = 'ex w', 'posición clave en la ficha';
  assert (public.games_rep_summary('white')->'total'->>'games')::int = 0 and jsonb_array_length(public.games_rep_summary('white')->'reps') = 2, 'filtro de color';
  uno := public.games_rep_summary(null, e5);
  assert jsonb_array_length(uno->'reps') = 1 and uno->'total'->>'games' = uno->'reps'->0->>'games', 'dentro de un repertorio, solo sus partidas';
  assert uno->'reps'->0->>'games' = (select r->>'games' from jsonb_array_elements(s->'reps') r where r->>'id' = e5::text), 'mismas partidas que en su ficha';
  assert jsonb_array_length(uno->'branches') = 1 and uno->'branches'->0->>'epd' is null, 'sin ramas con nombre, todo es resto';
end $$;

-- Una rama con nombre: lo que sale dentro de ella va a la rama y lo demás al resto.
insert into public.branch_names values ('00000000-0000-0000-0000-0000000000e5', 'nx b', 'Nxd4');
update public.rep_position_cache set branch_epd = 'nx b' where repertoire_id = '00000000-0000-0000-0000-0000000000e5' and epd = 'nx b';
do $$
declare uno jsonb := public.games_rep_summary(null, '00000000-0000-0000-0000-0000000000e5');
begin
  assert uno->'branches'->0->>'name' = 'Nxd4' and (uno->'branches'->0->>'mine')::int = 5, 'la rama: ' || (uno->'branches')::text;
  assert (select sum((b->>'games')::int) from jsonb_array_elements(uno->'branches') b) = (uno->'total'->>'games')::int, 'ramas y resto suman el total';
end $$;

-- Evolución, Estudio e Inicio (20261340).
alter table public.repertoire_moves add column if not exists no_study boolean not null default false;
alter table public.move_cards add column if not exists due timestamptz;
alter table public.move_cards add column if not exists seen_at timestamptz;
alter table public.review_log add column if not exists id uuid not null default gen_random_uuid();
alter table public.review_log add column if not exists epd text;
alter table public.review_log add column if not exists to_epd text;
alter table public.review_log add column if not exists source text not null default 'review';
\i supabase/migrations/20261340000000_evolucion_estudio_e_inicio.sql
\i supabase/migrations/20261340000000_evolucion_estudio_e_inicio.sql

-- Tarjetas y repasos: las jugadas de la escocesa donde te sales (nx b) y de la italiana (it w) están vencidas.
insert into public.move_cards (user_id, epd, to_epd, fsrs, due, successes, failures)
select auth.uid(), m.from_epd, m.to_epd, jsonb_build_object('state', 2, 'scheduled_days', 1, 'due', now() - interval '1 day'), now() - interval '1 day', 1, 0
  from (select distinct from_epd, to_epd from public.repertoire_moves) m;
update public.move_cards set fsrs = fsrs || jsonb_build_object('scheduled_days', 8, 'due', now() + interval '8 days') where epd = 'S w';

create function pg_temp.hoy(p_limit int default 20) returns jsonb language sql as
$$ select public.today_session(date_trunc('day', now()), now(), p_limit) $$;

do $$
declare s jsonb := pg_temp.hoy();
begin
  assert (s->>'done')::int = 0 and (s->>'has_leaks')::boolean, 'sin repasos hoy y con fugas';
  assert jsonb_array_length(s->'urgent') between 1 and 3, 'urgentes: ' || (s->'urgent')::text;
  assert s->'items'->0->>'kind' = 'fail' and s->'items'->0->>'epd' = s->'urgent'->0->>'epd', 'primero lo que fallas';
  assert (select count(*) = count(distinct i->>'epd') from jsonb_array_elements(s->'items') i), 'sin repetidos';
  assert (select string_agg(left(k, 2), '' order by o) from (select i->>'kind' as k, o from jsonb_array_elements(s->'items') with ordinality x(i, o)) y) ~ '^(fa)*(fr)*(pe)*$', 'orden: ' || (s->'items')::text;
  assert exists (select 1 from jsonb_array_elements(s->'items') i where i->>'kind' = 'pending'), 'hay pendientes';
  assert jsonb_array_length(pg_temp.hoy(2)->'items') = 2, 'tope';
  assert not exists (select 1 from jsonb_array_elements(s->'items') i where i->>'epd' = 'S w'), 'lo que no toca no entra';
end $$;

-- Acertar estudiando quita la fuga; cuenta como hecha hoy.
insert into public.review_log (user_id, repertoire_id, grade, epd, source, reviewed_at)
select auth.uid(), '00000000-0000-0000-0000-0000000000e5', 'good', pg_temp.hoy()->'urgent'->0->>'epd', 'review', now();
do $$
declare s jsonb := pg_temp.hoy();
begin
  assert (s->>'done')::int = 1, 'hecha hoy';
  assert not exists (select 1 from jsonb_array_elements(s->'urgent') u, public.review_log v where v.epd = u->>'epd'), 'acertada: fuera de lo urgente';
end $$;

-- Sin estudiar: ni la jugada ni lo que cuelga de ella.
update public.repertoire_moves set no_study = true where from_epd = 'S w';
do $$
declare s jsonb := pg_temp.hoy();
begin
  assert jsonb_array_length(s->'items') = 2 or not exists (select 1 from jsonb_array_elements(s->'items') i where i->>'epd' like '%b'), 'negras sin estudiar desde 1.e4: ' || (s->'items')::text;
  assert jsonb_array_length(s->'urgent') = 0 and not (s->>'has_leaks')::boolean, 'tampoco lo urgente';
end $$;
update public.repertoire_moves set no_study = false;

do $$
declare
  g jsonb := public.games_months();
  m jsonb := public.study_months();
  h jsonb := public.study_head('black');
  last text := to_char(now(), 'YYYY-MM');
begin
  assert jsonb_array_length(g->'keys') = 6 and g->'keys'->>5 = last, 'seis meses';
  assert (select sum((r->>'games')::int) from jsonb_array_elements(g->'rows') r where r->>'rep' is not null)
      <= (select sum((r->>'games')::int) from jsonb_array_elements(g->'rows') r where r->>'rep' is null), 'cada partida en un repertorio como mucho';
  assert (select bool_and((r->>'ok')::int <= (r->>'games')::int) from jsonb_array_elements(g->'rows') r), 'sin salirte tú';
  assert jsonb_array_length(public.games_months('white')->'rows') = 0, 'filtro de color';
  assert jsonb_array_length(m->'keys') = 6, 'seis meses de estudio';
  assert (select (r->>'learned')::int from jsonb_array_elements(m->'rows') r where r->>'rep' is null and r->>'key' = last) = 2, 'aprendidas hoy: solo las dos de 8 días, una vez aunque las compartan varios: ' || (m->'rows')::text;
  assert (h->>'total')::int = (h->>'learned')::int + (h->>'learning')::int + (h->>'new')::int and (h->>'total')::int > 0, 'cabecera por color: ' || h::text;
end $$;
