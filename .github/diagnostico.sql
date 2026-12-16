-- Solo lectura. Sin ids de usuario ni datos personales en la salida.
do $$
declare r record; u uuid; n int; m int; t0 timestamptz; t1 timestamptz;
begin
  for r in select version from supabase_migrations.schema_migrations where version in ('20261236000000', '20261237000000') order by version loop
    raise notice 'MIG % aplicada', r.version;
  end loop;
  select count(*) into n from supabase_migrations.schema_migrations where version in ('20261236000000', '20261237000000');
  raise notice 'MIG encontradas de 2=%', n;

  select count(*) into n from pg_proc where proname = 'move_review_totals';
  raise notice 'FUNC move_review_totals existe=%', n;
  for r in select pg_get_function_identity_arguments(p.oid) a, pg_get_function_result(p.oid) res from pg_proc p where proname = 'move_review_totals' loop
    raise notice 'FUNC args=[%] devuelve=[%]', r.a, left(r.res, 200);
  end loop;

  select user_id into u from public.review_log group by user_id order by count(*) desc limit 1;
  select count(*) into n from public.review_log where user_id = u;
  raise notice 'USUARIO con mas filas en review_log: filas=%', n;

  begin
    perform set_config('request.jwt.claim.sub', u::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', u::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    t0 := clock_timestamp();
    select count(*) into m from public.move_review_totals();
    t1 := clock_timestamp();
    raise notice 'MRT filas=% ms=%', m, round(extract(epoch from (t1 - t0)) * 1000);
    for r in select epd, to_epd, study_ok, study_fail, game_ok, game_fail from public.move_review_totals() order by (game_ok + game_fail + study_ok + study_fail) desc limit 5 loop
      raise notice 'MRT top epd=% estudio=%/% partidas=%/%', left(r.epd, 25), r.study_ok, r.study_ok + r.study_fail, r.game_ok, r.game_ok + r.game_fail;
    end loop;
    reset role;
  exception when others then
    reset role;
    raise notice 'ERROR move_review_totals: %', sqlerrm;
  end;
exception when others then
  raise notice 'ERROR general: %', sqlerrm;
end $$;
