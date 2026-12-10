set default_transaction_read_only = on;
-- Tiempos (ms) de lo que la app pide al abrir Inicio, como el usuario con mas partidas. Solo lectura.
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select user_id from public.games group by user_id order by count(*) desc limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare s timestamptz; begin
  s := clock_timestamp(); perform public.rep_progress(now()); raise notice 'T % %', 'rep_progress', round(extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.games_page(jsonb_build_object('kind','mine','since',(now()-interval '30 days')::text), 0, 1); raise notice 'T % %', 'games_page_inicio', round(extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.games_missing_count(); raise notice 'T % %', 'games_missing_count', round(extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.games_missing_positions(200); raise notice 'T % %', 'games_missing_positions_200', round(extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.stats_summary('{}'::jsonb); raise notice 'T % %', 'stats_summary', round(extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.games_facets(); raise notice 'T % %', 'games_facets', round(extract(milliseconds from clock_timestamp()-s));
end $$;
select 'PENDIENTES', public.games_missing_count();
rollback;
