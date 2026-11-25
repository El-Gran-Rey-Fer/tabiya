set default_transaction_read_only = on;
-- Resumen general de lo guardado (de todos los usuarios; hay una cuenta real).
select 'RESUMEN', (select count(*) from public.games) as partidas,
       (select count(*) from public.game_deviations) as desviaciones,
       (select max(played_at) from public.games) as ultima_partida;
select 'POR_TIPO', kind, count(*) from public.game_deviations group by kind order by kind;
-- Reproduce lo que recibe la app: stats_summary llamada como el usuario con más partidas.
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select user_id from public.games group by user_id order by count(*) desc limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
select 'APP_TOTAL', public.stats_summary('{}'::jsonb)->'total'->>'games' as partidas,
       public.stats_summary('{}'::jsonb)->'total'->>'gap' as gap,
       public.stats_summary('{}'::jsonb)->'counts'->>'gaps' as posiciones_gap;
select 'APP_GAP', x->>'games' as partidas, x->>'played' as jugada, x->>'ply' as ply, x->>'expected' as libro, left(x->>'epd', 45) as epd
  from jsonb_array_elements(public.stats_summary('{}'::jsonb)->'gaps') x limit 6;
rollback;
