set default_transaction_read_only = on;
select 'JOB', jobname, schedule, command, active from cron.job;
select 'ESTADO', last_run, last_done, last_note, paused_until from public.explorer_job_state;
select 'PASADAS', status, start_time, left(return_message, 80) from cron.job_run_details d join cron.job j using (jobid) where j.jobname = 'lichess-explorador' order by start_time desc limit 4;
select 'CACHE', count(*), pg_size_pretty(pg_total_relation_size('public.explorer_cache')) from public.explorer_cache;
select 'PENDIENTES', count(*) from public.explorer_pending(100000);
-- repetido
