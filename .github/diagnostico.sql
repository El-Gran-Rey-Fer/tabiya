-- Diagnóstico de solo lectura: coste de las llamadas de la pestaña Partidas de Estadísticas para el usuario con más partidas.
\set ON_ERROR_STOP off
\pset footer off
\timing on
select 'A tamaños', relname, pg_size_pretty(pg_total_relation_size(c.oid)) as total, pg_size_pretty(pg_indexes_size(c.oid)) as idx, reltuples::bigint as filas
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and relkind = 'r' and pg_total_relation_size(c.oid) > 1000000 order by pg_total_relation_size(c.oid) desc limit 10;
select 'B db', pg_size_pretty(pg_database_size(current_database())), (select round(100.0*sum(blks_hit)/nullif(sum(blks_hit)+sum(blks_read),0),2) from pg_stat_database) as cache_hit_pct;
select 'C rol authenticated timeout', rolconfig from pg_roles where rolname in ('authenticated','authenticator');
select 'D pgss', left(regexp_replace(query, '\s+', ' ', 'g'), 70), calls, round(mean_exec_time) as mean_ms, round(max_exec_time) as max_ms from pg_stat_statements where query ilike '%games_overview%' or query ilike '%games_evolution%' or query ilike '%games_by_branch%' or query ilike '%games_gaps%' or query ilike '%games_to_study%' or query ilike '%games_heat%' or query ilike '%exits_stale%' order by total_exec_time desc limit 10;
begin;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', json_build_object('sub', (select user_id from public.games group by user_id order by count(*) desc limit 1))::text, true);
set local role authenticated;
select 'E conteos', (select count(*) from public.games) as games, (select count(*) from public.game_positions) as pos, (select count(*) from public.game_exit_cache) as cache, (select count(*) from public.repertoires) as reps, (select count(*) from public.repertoire_moves) as moves, public.exits_stale() as stale;
select 'F1 games_overview', length(public.games_overview()::text);
select 'F2 games_evolution', length(public.games_evolution('month')::text);
select 'F3 games_by_branch white', length(public.games_by_branch('white')::text);
select 'F4 games_by_branch black', length(public.games_by_branch('black')::text);
select 'F5 games_to_study white', length(public.games_to_study('white', null)::text);
select 'F6 games_gaps white', length(public.games_gaps('white', null)::text);
select 'F7 exits_stale', public.exits_stale();
select 'G games_book_rows', count(*) from public.games_book_rows();
select 'H rep_positions', count(*) from public.rep_positions();
select 'I reps', r.id, r.name, (select count(*) from public.repertoire_moves m where m.repertoire_id = r.id) as moves from public.repertoires r order by 4 desc;
select format('select %L as rep_branch_map, count(*) from public.rep_branch_map(%L)', r.name, r.id) from public.repertoires r \gexec
explain (analyze, buffers, timing off) select * from public.games_book_rows();
explain (analyze, buffers, timing off) select count(*) from public.rep_positions();
rollback;
