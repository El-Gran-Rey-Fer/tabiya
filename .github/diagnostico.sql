set default_transaction_read_only = on;
-- Firmas de las funciones de salidas guardadas. Solo lectura, sin datos de usuarios.
do $$
declare r record;
begin
  for r in select p.oid::regprocedure::text sig, has_function_privilege('authenticated', p.oid, 'execute') auth_exec
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('refresh_game_exits','refresh_uncovered','uncovered_cached') order by 1 loop
    raise notice 'FUNCION % auth_exec=%', r.sig, r.auth_exec;
  end loop;
  for r in select to_regclass('public.game_exits') t, to_regclass('public.uncovered_cache') u loop
    raise notice 'TABLAS game_exits=% uncovered_cache=%', r.t, r.u;
  end loop;
end $$;
select 'MIGRACIONES ' || string_agg(version, ',' order by version) from supabase_migrations.schema_migrations where version >= '20261221';
