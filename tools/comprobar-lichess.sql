-- Comprueba, después de cada migración, que la descarga de Lichess dentro de la
-- base de datos sigue bien montada (ver la migración 20261203 lichess_en_la_base).
-- Solo lee. Si algo no está, falla y para la Action.
do $$
begin
  if not exists (select 1 from cron.job where jobname = 'lichess-explorador' and active and schedule = '* * * * *') then
    raise exception 'La tarea lichess-explorador no está programada cada minuto';
  end if;
  if has_function_privilege('authenticated', 'public.explorer_tick(integer, integer)', 'execute')
     or has_function_privilege('anon', 'public.explorer_tick(integer, integer)', 'execute')
     or has_function_privilege('authenticated', 'public.explorer_pending(integer)', 'execute') then
    raise exception 'La app no debe poder lanzar la descarga de Lichess';
  end if;
  if not exists (select 1 from cron.job where jobname = 'lichess-limpieza' and active and schedule = '41 4 * * 0') then
    raise exception 'La limpieza semanal lichess-limpieza no está programada';
  end if;
  if has_function_privilege('authenticated', 'public.explorer_cleanup()', 'execute')
     or has_function_privilege('anon', 'public.explorer_cleanup()', 'execute')
     or has_function_privilege('authenticated', 'public.explorer_levels_sync()', 'execute')
     or has_function_privilege('authenticated', 'public.explorer_level_of(text)', 'execute')
     or has_function_privilege('authenticated', 'public.explorer_cleanup_preview()', 'execute') then
    raise exception 'La app no debe poder lanzar la limpieza ni el apunte de niveles';
  end if;
  perform * from public.explorer_pending(5);
end $$;

\echo 'Estado de la descarga de Lichess:'
select last_run, last_done, last_note, paused_until from public.explorer_job_state;
\echo 'Últimas pasadas:'
select d.status, d.start_time, left(d.return_message, 120) as mensaje
  from cron.job_run_details d join cron.job j using (jobid)
 where j.jobname = 'lichess-explorador'
 order by d.start_time desc limit 5;
\echo 'Muestra de lo que falta:'
select epd, ratings, speeds from public.explorer_pending(5);
\echo 'Lo que borraría la próxima limpieza semanal (niveles que no usa nadie):'
select bucket, posiciones from public.explorer_cleanup_preview();
