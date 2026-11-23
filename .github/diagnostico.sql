set default_transaction_read_only = on;
select 'BASE', pg_size_pretty(pg_database_size(current_database()));
select 'TABLA', c.relname, pg_size_pretty(pg_total_relation_size(c.oid)), n_live_tup
  from pg_class c join pg_stat_user_tables s on s.relid = c.oid
 where s.schemaname = 'public' order by pg_total_relation_size(c.oid) desc limit 8;
select 'PARTIDAS', count(*), count(distinct user_id), pg_size_pretty(avg(octet_length(pgn))::bigint), pg_size_pretty(sum(octet_length(pgn))::bigint) from public.games;
