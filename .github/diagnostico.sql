set default_transaction_read_only = on;
-- Tiempos (ms) de Mis repertorios y de abrir un repertorio, como el usuario con mas partidas. Solo lectura.
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select user_id from public.games group by user_id order by count(*) desc limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare s timestamptz; rid uuid; n int; begin
  s := clock_timestamp();
  select count(*) into n from (select r.id, r.name, r.color, r.updated_at, (select count(*) from public.repertoire_moves m where m.repertoire_id = r.id and m.ours) c from public.repertoires r order by r.updated_at desc) q;
  raise notice 'T lista_repertorios % (% repertorios)', round(extract(milliseconds from clock_timestamp()-s)), n;
  select r.id into rid from public.repertoires r order by (select count(*) from public.repertoire_moves m where m.repertoire_id = r.id) desc limit 1;
  select count(*) into n from public.repertoire_moves where repertoire_id = rid;
  raise notice 'T mayor_repertorio_jugadas %', n;
  s := clock_timestamp(); perform * from public.repertoire_moves where repertoire_id = rid order by from_epd, uci; raise notice 'T abrir_jugadas %', round(extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); select count(*) into n from public.move_cards; raise notice 'T tarjetas_total % filas, % ms', n, round(extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.rep_progress(now()); raise notice 'T rep_progress %', round(extract(milliseconds from clock_timestamp()-s));
  s := clock_timestamp(); perform public.study_summary('{}'::jsonb); raise notice 'T study_summary %', round(extract(milliseconds from clock_timestamp()-s));
end $$;
rollback;
