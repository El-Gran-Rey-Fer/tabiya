set default_transaction_read_only = on;
set statement_timeout = '60s';
do $$
declare r record;
begin
  for r in select rules, count(*) n, max(applied_at) ult from public.game_review_applied group by 1 loop
    raise notice 'APLICADAS rules=% n=% ultima=%', r.rules, r.n, r.ult;
  end loop;
exception when others then raise notice 'APLICADAS error %', sqlerrm; end $$;
do $$
declare r record;
begin
  for r in select source, count(*) n, count(*) filter (where created_at > now()-interval '1 hour') ult_hora, max(created_at) ult from public.review_log group by 1 loop
    raise notice 'REVIEW_LOG source=% n=% ultima_hora=% ultima=%', r.source, r.n, r.ult_hora, r.ult;
  end loop;
exception when others then raise notice 'REVIEW_LOG error %', sqlerrm; end $$;
do $$
declare r record;
begin
  for r in select count(*) n, count(distinct user_id) u from public.repertoires loop raise notice 'REPS n=% usuarios=%', r.n, r.u; end loop;
  for r in select count(*) n from public.nodes loop raise notice 'NODOS n=%', r.n; end loop;
exception when others then raise notice 'REPS error %', sqlerrm; end $$;
do $$
declare r record;
begin
  for r in select relname, n_tup_ins, n_tup_upd, n_tup_del from pg_stat_user_tables where relname in ('review_log','move_cards','game_review_applied','explorer_cache','games') loop
    raise notice 'ESCRITURAS % ins=% upd=% del=%', r.relname, r.n_tup_ins, r.n_tup_upd, r.n_tup_del;
  end loop;
end $$;
