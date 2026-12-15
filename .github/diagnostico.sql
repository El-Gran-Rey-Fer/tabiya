\timing on
set default_transaction_read_only = on;
set statement_timeout = '60s';
select 'ping';
select count(*) from public.games;
select count(*) from public.game_positions;
select 'TOP', calls, round(mean_exec_time) mean_ms, round(max_exec_time) max_ms, round(total_exec_time/1000) total_s, left(regexp_replace(query,'\s+',' ','g'),230) q from pg_stat_statements where calls > 5 order by total_exec_time desc limit 8;
select 'LENTAS', calls, round(mean_exec_time) mean_ms, round(max_exec_time) max_ms, left(regexp_replace(query,'\s+',' ','g'),230) q from pg_stat_statements where calls > 5 and query not like '%explorer%' order by mean_exec_time desc limit 6;
select 'CACHE', round(100.0*sum(heap_blks_hit)/nullif(sum(heap_blks_hit+heap_blks_read),0),1) hit_pct, sum(heap_blks_read) leidos_disco from pg_statio_user_tables;
select 'CRONFALLOS', status, left(return_message,120) msg, count(*) from cron.job_run_details where start_time > now()-interval '6 hours' and status<>'succeeded' group by 2,3;
select 'CRONHORAS', date_trunc('hour', start_time) h, count(*), round(avg(extract(epoch from end_time-start_time))::numeric,1) avg_s, round(max(extract(epoch from end_time-start_time))::numeric,1) max_s from cron.job_run_details where start_time > now()-interval '8 hours' group by 2 order by 2;
