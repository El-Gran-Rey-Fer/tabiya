-- Racha de estudio: días seguidos con al menos un repaso, calculada en el servidor a partir de review_log.
-- "current": la racha que acaba hoy o ayer (si hoy aún no has estudiado, sigue viva); "best": la más larga;
-- "today": hay repaso hoy. Los días se cuentan en la zona horaria del cliente (UTC si no existe).
create or replace function public.study_streak(p_tz text default 'UTC')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with tz as (
    select coalesce((select n.name from pg_catalog.pg_timezone_names n where n.name = p_tz limit 1), 'UTC') as name
  ), days as (
    select distinct (l.reviewed_at at time zone (select name from tz))::date as day
      from public.review_log l
     where l.user_id = (select auth.uid())
  ), grp as (
    select day, day - (row_number() over (order by day))::int as g from days
  ), runs as (
    select min(day) as first_day, max(day) as last_day, count(*)::int as len from grp group by g
  ), today as (
    select (now() at time zone (select name from tz))::date as d
  )
  select jsonb_build_object(
    'current', coalesce((select r.len from runs r, today t where r.last_day >= t.d - 1 order by r.last_day desc limit 1), 0),
    'best', coalesce((select max(len) from runs), 0),
    'today', exists (select 1 from days, today t where days.day = t.d)
  );
$$;

revoke execute on function public.study_streak(text) from public, anon;
grant execute on function public.study_streak(text) to authenticated;

notify pgrst, 'reload schema';
