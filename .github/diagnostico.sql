-- Diagnóstico de solo lectura: versión de move_review_totals y migraciones recientes en prod y staging.
\pset footer off
select 'G resultado_funcion', pg_get_function_result('public.move_review_totals'::regproc) as columnas;
select 'H migraciones', version, name from supabase_migrations.schema_migrations where version >= '20261230000000' order by version;
select 'I definicion_tiene_game', position('game_ok' in prosrc) > 0 as tiene_game_ok from pg_proc where proname = 'move_review_totals';
select 'J games_review_pending_count', public.games_review_pending_count() as pendiente_sin_usuario_null;
