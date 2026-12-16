-- Solo lectura. Sin ids de usuario ni datos personales en la salida.
do $$
declare r record; u uuid; n int; c int;
begin
  for r in select version, name from supabase_migrations.schema_migrations where version >= '20261226000000' order by version loop
    raise notice 'MIG % %', r.version, r.name;
  end loop;

  select count(*) into n from pg_proc where proname = 'game_move_totals';
  raise notice 'FUNC game_move_totals existe=%', n;
  for r in select pg_get_function_identity_arguments(p.oid) a from pg_proc p where proname = 'game_move_totals' loop
    raise notice 'FUNC args=[%]', r.a;
  end loop;

  select count(distinct user_id) into n from public.review_log where source = 'game';
  raise notice 'USUARIOS con filas game en review_log=%', n;
  select user_id into u from public.review_log where source = 'game' group by user_id order by count(*) desc limit 1;

  begin
    perform set_config('request.jwt.claim.sub', u::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', u::text, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.game_move_totals();
    raise notice 'GMT filas para el usuario con mas filas=%', n;
    for r in select epd, to_epd, ok, fail from public.game_move_totals() order by (ok + fail) desc limit 10 loop
      raise notice 'GMT ok=% fail=% to_epd_null=%', r.ok, r.fail, (r.to_epd is null);
    end loop;
    reset role;
  exception when others then
    reset role;
    raise notice 'ERROR game_move_totals: %', sqlerrm;
  end;

  select count(*) into n from public.review_log where source = 'game' and to_epd is null;
  raise notice 'review_log game sin to_epd=%', n;

  for r in select column_name c from information_schema.columns where table_schema = 'public' and table_name = 'game_review_applied' order by ordinal_position loop
    raise notice 'COL game_review_applied %', r.c;
  end loop;
  for r in select source s, count(*) c from public.games group by source loop
    raise notice 'GAMES source=% filas=%', r.s, r.c;
  end loop;
  select count(*) into n from public.game_review_applied;
  raise notice 'game_review_applied filas=%', n;
exception when others then
  raise notice 'ERROR general: %', sqlerrm;
end $$;
