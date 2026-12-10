set default_transaction_read_only = on;
-- Tiempos (ms) de lo que la app pide al abrir Inicio, como el usuario con mas partidas. Solo lectura.
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select user_id from public.games group by user_id order by count(*) desc limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table if not exists t(k text, ms numeric);
grant all on t to authenticated;
do $$ declare s timestamptz; begin
  s := clock_timestamp(); perform public.rep_progress(now()); insert into t values ('rep_progress', extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.games_page(jsonb_build_object('kind','mine','since',(now()-interval '30 days')::text), 0, 1); insert into t values ('games_page_inicio', extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.games_missing_count(); insert into t values ('games_missing_count', extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.games_missing_positions(200); insert into t values ('games_missing_positions_200', extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.stats_summary('{}'::jsonb); insert into t values ('stats_summary', extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.games_facets(); insert into t values ('games_facets', extract(milliseconds from clock_timestamp()-s));
end $$;
select 'T', k, round(ms) from t;
select 'PENDIENTES', public.games_missing_count();
rollback;
