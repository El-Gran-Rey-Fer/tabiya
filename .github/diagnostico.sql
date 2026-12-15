set default_transaction_read_only = on;
set statement_timeout = '120s';
-- Partidas como repaso (PR 125). Solo lectura, solo cifras agregadas del usuario con mas partidas.
do $$
declare u uuid; a int; b int; c int; d int; e int; f int; g int; h int; i int; j int; k int; l int;
begin
  select user_id into u from public.games group by user_id order by count(*) desc limit 1;
  select count(*) into a from public.games where user_id = u;
  select count(*) into b from public.game_positions where user_id = u;
  select count(*) into c from public.game_review_applied where user_id = u;
  select count(*) into d from public.games where user_id = u and user_color is null;
  select count(*) into e from public.games where user_id = u and coalesce(played_ts, played_at::timestamptz) is null;
  raise notice 'PARTIDAS total=% con_posiciones=% aplicadas=% sin_color=% sin_fecha=%', a, b, c, d, e;
  select count(*) filter (where grade='good'), count(*) filter (where grade='again'), count(*) into f, g, h
    from public.review_log where user_id = u and source = 'game';
  raise notice 'REVIEW_LOG source=game good=% again=% total=%', f, g, h;
  select count(*), count(*) filter (where fsrs ? 'last_review'), count(*) filter (where (fsrs->>'last_review')::timestamptz > now() - interval '1 day')
    into i, j, k from public.move_cards where user_id = u;
  raise notice 'MOVE_CARDS total=% con_last_review=% repasadas_ultimo_dia=%', i, j, k;
  -- Jugadas tuyas de cada partida que coinciden con una tarjeta ya estudiada, y cuantas serian "mas antiguas" que el ultimo repaso
  select count(*),
         count(*) filter (where mc.fsrs ? 'last_review'),
         count(*) filter (where mc.fsrs ? 'last_review' and (mc.fsrs->>'last_review')::timestamptz < coalesce(g2.played_ts, g2.played_at::timestamptz + interval '12 hours'))
    into l, i, j
  from public.game_positions gp
  join public.games g2 on g2.id = gp.game_id
  cross join lateral generate_series(1, cardinality(gp.epds) - 1) n
  join public.move_cards mc on mc.user_id = u and mc.epd = gp.epds[n] and mc.to_epd = gp.epds[n+1]
  where gp.user_id = u and ((g2.user_color = 'white' and n % 2 = 1) or (g2.user_color = 'black' and n % 2 = 0));
  raise notice 'JUGADAS_EN_PARTIDAS_CON_TARJETA pares=% con_last_review=% aplicables_(partida_mas_nueva_que_ultimo_repaso)=%', l, i, j;
  -- Cuantas partidas empiezan con una jugada tuya que tiene tarjeta (alguna coincidencia)
  select count(distinct gp.game_id) into k
  from public.game_positions gp join public.games g2 on g2.id = gp.game_id
  cross join lateral generate_series(1, least(cardinality(gp.epds) - 1, 12)) n
  join public.move_cards mc on mc.user_id = u and mc.epd = gp.epds[n] and mc.to_epd = gp.epds[n+1]
  where gp.user_id = u and ((g2.user_color = 'white' and n % 2 = 1) or (g2.user_color = 'black' and n % 2 = 0));
  raise notice 'PARTIDAS_CON_AL_MENOS_UNA_JUGADA_ESTUDIADA(12 primeras)=%', k;
end $$;
