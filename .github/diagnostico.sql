set default_transaction_read_only = on;
-- Tiempos de las consultas de Estadisticas, partidas. Solo lectura, sin datos personales (solo ids internos y tiempos).
select 'timeout_roles: ' || coalesce(string_agg(rolname || '=' || coalesce((select string_agg(c, ',') from unnest(rolconfig) c where c like 'statement_timeout%'), 'sin'), ' '), '')
  from pg_roles where rolname in ('authenticated', 'anon', 'authenticator', 'postgres');
select 'indices_games: ' || string_agg(indexname, ' ; ') from pg_indexes where schemaname = 'public' and tablename in ('games','game_positions','game_exit_cache');
begin;
set local statement_timeout = '120s';
do $$
declare
  u uuid; n_games int; n_pos bigint; t0 timestamptz; r jsonb; b boolean; c int; rr record;
begin
  select g.user_id, count(*) into u, n_games from public.games g group by g.user_id order by count(*) desc limit 1;
  select count(*) into n_pos from public.game_positions p join public.games g on g.id = p.game_id where g.user_id = u;
  select count(*) into c from public.game_exit_cache where user_id = u;
  raise notice 'usuario_con_mas_partidas: partidas=% posiciones=% en_cache=%', n_games, n_pos, c;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  set local role authenticated;

  t0 := clock_timestamp(); b := public.exits_stale();
  raise notice 'exits_stale=% tarda=%', b, clock_timestamp() - t0;

  t0 := clock_timestamp();
  select count(*) into c from public.games g
   where g.user_id = u and g.user_color is not null
     and exists (select 1 from public.game_positions p where p.game_id = g.id)
     and not exists (select 1 from public.game_exit_cache x where x.game_id = g.id);
  raise notice 'pendientes(refresh)=% tarda=%', c, clock_timestamp() - t0;

  t0 := clock_timestamp(); r := public.stats_summary('{}'::jsonb);
  raise notice 'stats_summary tarda=%', clock_timestamp() - t0;
  t0 := clock_timestamp(); r := public.stats_progress('{}'::jsonb, 'quarter');
  raise notice 'stats_progress tarda=%', clock_timestamp() - t0;
  t0 := clock_timestamp(); r := public.study_summary('{}'::jsonb);
  raise notice 'study_summary tarda=%', clock_timestamp() - t0;
  t0 := clock_timestamp(); r := public.uncovered_summary('{}'::jsonb);
  raise notice 'uncovered_summary(todos) tarda=%', clock_timestamp() - t0;
  t0 := clock_timestamp(); r := public.games_facets()::jsonb;
  raise notice 'games_facets tarda=%', clock_timestamp() - t0;
  for rr in select id from public.repertoires where owner_id = u order by id loop
    t0 := clock_timestamp(); r := public.uncovered_summary(jsonb_build_object('repertoire', rr.id));
    raise notice 'uncovered_summary(rep) tarda=%', clock_timestamp() - t0;
    t0 := clock_timestamp(); r := public.study_summary(jsonb_build_object('repertoire', rr.id));
    raise notice 'study_summary(rep) tarda=%', clock_timestamp() - t0;
    t0 := clock_timestamp(); r := public.stats_summary(jsonb_build_object('repertoire', rr.id));
    raise notice 'stats_summary(rep) tarda=%', clock_timestamp() - t0;
  end loop;
  begin
    t0 := clock_timestamp(); r := public.study_streak('Europe/Madrid')::jsonb;
    raise notice 'study_streak tarda=%', clock_timestamp() - t0;
  exception when others then raise notice 'study_streak error=%', sqlerrm; end;
  t0 := clock_timestamp(); select count(*) into c from public.my_games();
  raise notice 'my_games filas=% tarda=%', c, clock_timestamp() - t0;
  begin
    t0 := clock_timestamp(); select count(*) into c from public.games_to_review(50);
    raise notice 'games_to_review filas=% tarda=%', c, clock_timestamp() - t0;
  exception when others then raise notice 'games_to_review error=%', sqlerrm; end;
  -- game_exits para 300 partidas pendientes (lo que calcula cada tanda), sin escribir
  begin
    t0 := clock_timestamp();
    select count(*) into c from public.game_exits((select array_agg(id) from (select g.id from public.games g where g.user_id = u order by g.id limit 300) s));
    raise notice 'game_exits(300) filas=% tarda=%', c, clock_timestamp() - t0;
  exception when others then raise notice 'game_exits error=%', sqlerrm; end;
end $$;
rollback;
