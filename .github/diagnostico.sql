set default_transaction_read_only = on;
-- Firmas y permisos de las funciones de partidas. Solo lectura, sin datos de usuarios.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure::text sig, has_function_privilege('authenticated', p.oid, 'execute') auth_exec, p.prosecdef secdef
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('game_move_totals','game_move_results','games_review_pending_count') order by 1 loop
    raise notice 'FUNCION % auth_exec=% secdef=%', r.sig, r.auth_exec, r.secdef;
  end loop;
  for r in select count(*) c from information_schema.columns where table_schema='public' and table_name='review_log' and column_name in ('source','to_epd','grade') loop
    raise notice 'COLUMNAS review_log (esperadas 3)=%', r.c;
  end loop;
end $$;
select 'MIGRACIONES ' || coalesce(string_agg(version, ',' order by version),'ninguna') from supabase_migrations.schema_migrations where version >= '20261228';
