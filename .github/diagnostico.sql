-- Solo lectura. Comprueba que la migración de recarga de caché está aplicada.
do $$
declare n int;
begin
  select count(*) into n from supabase_migrations.schema_migrations where version = '20261240000000';
  raise notice 'MIG 20261240000000 aplicada=% (1 = sí)', n;
end $$;
