set default_transaction_read_only = on;
set statement_timeout = '120s';
-- Fechas raras en la ficha de jugada. Solo lectura, solo cifras agregadas del usuario con mas partidas.
do $$
declare u uuid; r record;
begin
  select user_id into u from public.games group by user_id order by count(*) desc limit 1;
  for r in select rules, count(*) n from public.game_review_applied where user_id = u group by rules order by rules loop
    raise notice 'APLICADAS rules=% n=%', r.rules, r.n;
  end loop;
  for r in select min(coalesce(played_ts, played_at::timestamptz)) mn, max(coalesce(played_ts, played_at::timestamptz)) mx,
                  count(*) filter (where played_ts is null) sin_ts, count(*) filter (where played_at is null) sin_at from public.games where user_id = u loop
    raise notice 'PARTIDAS fecha_min=% fecha_max=% sin_played_ts=% sin_played_at=%', r.mn, r.mx, r.sin_ts, r.sin_at;
  end loop;
  for r in select extract(year from coalesce(played_ts, played_at::timestamptz))::int y, count(*) n from public.games where user_id = u group by 1 order by 1 loop
    raise notice 'PARTIDAS_POR_ANIO %=%', r.y, r.n;
  end loop;
  for r in select source, count(*) n, min(reviewed_at) mn, max(reviewed_at) mx from public.review_log where user_id = u group by source loop
    raise notice 'REVIEW_LOG source=% n=% min=% max=%', r.source, r.n, r.mn, r.mx;
  end loop;
  for r in select extract(year from (fsrs->>'last_review')::timestamptz)::int y, count(*) n,
                  count(*) filter (where successes >= 50) n50 from public.move_cards where user_id = u and fsrs ? 'last_review' group by 1 order by 1 loop
    raise notice 'CARDS_LAST_REVIEW_ANIO %=% (con_50_aciertos=%)', r.y, r.n, r.n50;
  end loop;
  for r in select count(*) n, count(*) filter (where due < now()) vencidas, count(*) filter (where due < now() - interval '180 days') vencidas_180d from public.move_cards where user_id = u loop
    raise notice 'CARDS total=% due_pasado=% due_pasado_mas_180d=%', r.n, r.vencidas, r.vencidas_180d;
  end loop;
  -- tarjetas con muchos aciertos: ultimo repaso, plazo, y la ultima partida que las toca
  for r in
    select mc.successes, mc.streak, (mc.fsrs->>'last_review')::date lr, mc.due::date due, mc.fsrs->>'state' st,
      (select max(coalesce(g.played_ts, g.played_at::timestamptz))::date
         from public.game_positions gp join public.games g on g.id = gp.game_id
         cross join lateral generate_series(1, cardinality(gp.epds) - 1) n
        where gp.user_id = u and gp.epds[n] = mc.epd and gp.epds[n+1] = mc.to_epd
          and ((g.user_color = 'white' and n % 2 = 1) or (g.user_color = 'black' and n % 2 = 0))) ultima_partida,
      (select max(reviewed_at)::date from public.review_log l where l.user_id = u and l.epd = mc.epd and l.source = 'game') ult_log_partida
    from public.move_cards mc where mc.user_id = u and mc.successes >= 50 and mc.successes = mc.streak
      and (mc.fsrs->>'last_review')::timestamptz < now() - interval '1 year'
    order by mc.successes desc limit 12
  loop
    raise notice 'TARJETA aciertos=% seguidos=% last_review=% due=% estado=% ultima_partida_que_la_toca=% ultimo_log_partida=%', r.successes, r.streak, r.lr, r.due, r.st, r.ultima_partida, r.ult_log_partida;
  end loop;
end $$;
