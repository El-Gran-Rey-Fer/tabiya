set default_transaction_read_only = on;
set statement_timeout = '60s';
-- STAGING, solo lectura, solo cifras agregadas.
do $$
declare r record; a text := '';
begin
  raise notice 'DB size=%', pg_size_pretty(pg_database_size(current_database()));
  for r in select count(*) n, max(c) mx from (select count(*) c from public.games group by user_id) t loop
    raise notice 'GAMES usuarios=% max_partidas_un_usuario=%', r.n, r.mx;
  end loop;
  raise notice 'GAMES total=% game_positions total=% move_cards total=%', (select count(*) from public.games), (select count(*) from public.game_positions), (select count(*) from public.move_cards);
  for r in select state, wait_event_type, count(*) n, max(now()-query_start) maxdur from pg_stat_activity where datname=current_database() group by 1,2 loop
    raise notice 'ACT state=% wait=% n=% maxdur=%', r.state, r.wait_event_type, r.n, r.maxdur;
  end loop;
  for r in select relname, n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze from pg_stat_user_tables where n_live_tup > 5000 order by n_live_tup desc limit 8 loop
    raise notice 'TABLA % live=% dead=% autovac=% autoanalyze=%', r.relname, r.n_live_tup, r.n_dead_tup, r.last_autovacuum, r.last_autoanalyze;
  end loop;
  begin
    for r in select jobname, status, count(*) n, max(end_time) ult, max(end_time-start_time) maxdur from cron.job j join cron.job_run_details d using (jobid) where d.start_time > now() - interval '3 hours' group by 1,2 loop
      raise notice 'CRON % % n=% ultima=% maxdur=%', r.jobname, r.status, r.n, r.ult, r.maxdur;
    end loop;
  exception when others then raise notice 'CRON no disponible: %', sqlerrm; end;
  begin
    for r in select left(regexp_replace(query,'\s+',' ','g'),90) q, calls, round(mean_exec_time) mean_ms, round(max_exec_time) max_ms from pg_stat_statements order by total_exec_time desc limit 6 loop
      raise notice 'STMT calls=% mean_ms=% max_ms=% %', r.calls, r.mean_ms, r.max_ms, r.q;
    end loop;
  exception when others then raise notice 'STMT no disponible: %', sqlerrm; end;
end $$;
