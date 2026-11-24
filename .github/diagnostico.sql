set default_transaction_read_only = on;
select 'BUCKET', bucket, count(*) from public.explorer_cache group by bucket order by 3 desc limit 6;
select 'TOKEN_LICHESS', count(*) from vault.secrets where name ilike '%lichess%';
select 'SETTINGS', count(*) filter (where data ? 'tabiya-nivel-lichess'), count(*) from public.user_settings;
