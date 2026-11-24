set default_transaction_read_only = on;
select 'EXT', name, default_version, coalesce(installed_version, 'no instalada') from pg_available_extensions where name in ('pg_cron', 'pg_net', 'http');
select 'PRELOAD', current_setting('shared_preload_libraries');
select 'CACHE', count(*), count(distinct bucket), pg_size_pretty(pg_total_relation_size('public.explorer_cache')) from public.explorer_cache;
select 'BUCKET', bucket, count(*) from public.explorer_cache group by 1 order by 3 desc limit 6;
select 'TOKEN_LICHESS', count(*) from vault.secrets where name ilike '%lichess%';
