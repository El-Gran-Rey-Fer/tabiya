-- Diez por sección: cada lista de Estadísticas enseña solo las 10 más repetidas y ya no se
-- descargan más (antes, 100 en "Dónde te sales", "Falta en tu libro" y "Acaba tu preparación", y
-- 12 en "Lo que más te puede salir y no tienes").
-- Vuelve a crear stats_summary y uncovered_summary, idénticas a las últimas definiciones
-- (20261216000000 y 20261215000000) salvo los límites. Solo añade (create or replace) y se puede repetir.

-- Todo lo que enseña la pantalla, menos la evolución y el estudio. Se agrupa por posición y color
-- (no por repertorio); repertoire_id es la pista para nombrar la apertura y orientar el tablero.
-- byRep ya no se usa: se devuelve vacío para que una app antigua no se rompa.
create or replace function public.stats_summary(p_filters jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  -- Las partidas se calculan una sola vez (sin el filtro de temporada, que da las temporadas disponibles).
  with base as materialized (select * from public.stats_games(p_filters - 'season')),
  f as (select * from base where coalesce(p_filters->>'season', '') = '' or season::text = p_filters->>'season'),
  per_played as (
    -- Una fila por posición y jugada: lo que se jugó donde te sales, donde se sale el rival o donde se acaba tu libro.
    select kind, user_color, epd, played, min(ply) as ply, count(*) as games,
           (array_agg(repertoire_id order by repertoire_id))[1] as repertoire_id,
           count(*) filter (where outcome = 'win') as win, count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss, max(played_at) as last,
           (array_agg(coalesce(to_jsonb(expected), '[]'::jsonb) order by played_at desc nulls last))[1] as expected
      from f where kind in ('mine', 'gap', 'end') group by kind, user_color, epd, played
  ), opening_groups as (
    select user_color, (array_agg(repertoire_id order by repertoire_id))[1] as repertoire_id, epd, count(*) as games,
           count(*) filter (where outcome = 'win') as win,
           count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss,
           coalesce(sum(opponent_elo), 0) as elo_sum, count(opponent_elo) as elo_n,
           row_number() over (order by count(*) desc, user_color, epd) as rn
      from f where kind is not null group by user_color, epd
  ), spots as (
    -- Donde te sales tú o se acaba tu libro: una fila por posición, con lo jugado y cuántas veces.
    select kind, user_color, (array_agg(repertoire_id order by repertoire_id))[1] as repertoire_id, epd,
           min(ply) as ply, sum(games)::int as games, sum(win)::int as win,
           sum(draw)::int as draw, sum(loss)::int as loss, max(last) as last, (array_agg(expected order by last desc nulls last))[1] as expected,
           coalesce(jsonb_object_agg(played, games) filter (where played is not null), '{}'::jsonb) as played
      from per_played where kind in ('mine', 'end') group by kind, user_color, epd
    union all
    -- Donde se sale el rival: una fila por jugada suya, lo que te falta en el libro.
    select kind, user_color, repertoire_id, epd, ply, games::int, win::int, draw::int, loss::int, last, expected,
           case when played is null then '{}'::jsonb else jsonb_build_object(played, games) end
      from per_played where kind = 'gap'
  )
  select jsonb_build_object(
    'total', (select jsonb_build_object(
                'games', count(*), 'win', count(*) filter (where outcome = 'win'),
                'draw', count(*) filter (where outcome = 'draw'), 'loss', count(*) filter (where outcome = 'loss'),
                'elo', round(avg(opponent_elo)), 'elo_sum', coalesce(sum(opponent_elo), 0), 'elo_n', count(opponent_elo),
                'with_book', count(*) filter (where kind is not null),
                'mine', count(*) filter (where kind = 'mine'), 'gap', count(*) filter (where kind = 'gap'),
                'end', count(*) filter (where kind = 'end'), 'inside', count(*) filter (where kind = 'inside'),
                'book_plies', coalesce(sum(book_plies) filter (where kind is not null), 0)) from f),
    'byColor', (select coalesce(jsonb_agg(r order by r.key), '[]'::jsonb) from (
                 select user_color as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss
                   from f where user_color is not null group by user_color) r),
    'bySpeed', (select coalesce(jsonb_agg(r order by r.games desc), '[]'::jsonb) from (
                 select speed as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss
                   from f where speed is not null group by speed) r),
    'byRep', '[]'::jsonb,
    'mine', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'mine' order by games desc, last desc nulls last limit 10) r),
    'gaps', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'gap' order by games desc, last desc nulls last limit 10) r),
    'ends', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'end' order by games desc, last desc nulls last limit 10) r),
    -- Cuántas posiciones hay en cada lista (las listas llevan las 10 más repetidas).
    'counts', (select jsonb_build_object('mine', count(*) filter (where kind = 'mine'), 'gaps', count(*) filter (where kind = 'gap'),
                                         'ends', count(*) filter (where kind = 'end')) from spots),
    -- Para poner nombre a la apertura de cada partida (el nombre sale del árbol del repertorio, en la app).
    'openings', (select coalesce(jsonb_agg(to_jsonb(r) - 'rn'), '[]'::jsonb) from opening_groups r where rn <= 1500),
    'openings_other', (select jsonb_build_object('games', coalesce(sum(games), 0), 'win', coalesce(sum(win), 0), 'draw', coalesce(sum(draw), 0),
                              'loss', coalesce(sum(loss), 0), 'elo_sum', coalesce(sum(elo_sum), 0), 'elo_n', coalesce(sum(elo_n), 0))
                         from opening_groups where rn > 1500),
    'seasons', (select coalesce(jsonb_agg(distinct season order by season desc), '[]'::jsonb)
                  from base where season is not null)
  );
$$;

create or replace function public.uncovered_summary(p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  c_min_games constant numeric := 20;
  c_min_share constant numeric := 0.05;
  c_start constant text := 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
  v_bucket text := public.explorer_default_bucket();
  v_rep text := nullif(p_filters->>'repertoire', '');
  v_color text;
  v_rival text;
  v_out jsonb := '[]'::jsonb;
  v_epd text[]; v_to int[]; v_f float8[]; v_off int[]; v_cnt int[];
  v_n int; v_start int; v_i int; v_k int; v_u int; v_v int; v_nr float8;
  v_reach float8[]; v_cur int[]; v_next int[]; v_inq boolean[]; v_nc int; v_nn int; v_rounds int;
begin
  foreach v_color in array array['white', 'black'] loop
    v_rival := case v_color when 'white' then 'b' else 'w' end;

    -- Nodos (posiciones) y aristas (jugadas) del libro de este color, con su factor.
    -- Los CTE no tienen estadísticas y el planificador cree que tienen una fila: elegiría bucles anidados
    -- (minutos con 30 000 jugadas). Con hash joins va en milisegundos; solo para esta consulta.
    perform set_config('enable_nestloop', 'off', true);
    with g as (
      select m.from_epd, m.to_epd, m.san, bool_or(m.ours) as ours
        from public.repertoire_moves m
        join public.repertoires r on r.id = m.repertoire_id
       where r.color = v_color and (v_rep is null or m.repertoire_id::text = v_rep)
       group by m.from_epd, m.to_epd, m.san
    ), nodes as (
      select e.epd, row_number() over (order by e.epd)::int as id
        from (select from_epd as epd from g union select to_epd from g) e
    ), edges as (
      select a.id as from_id, b.id as to_id,
             case when g.ours or c.data is null or (c.data->>'total')::numeric < c_min_games then 1::float8
                  else coalesce((select (x->>'n')::numeric from jsonb_array_elements(c.data->'moves') x
                                  where x->>'san' = g.san limit 1), 0)::float8 / (c.data->>'total')::float8
             end as f
        from g
        join nodes a on a.epd = g.from_epd
        join nodes b on b.epd = g.to_epd
        left join public.explorer_cache c on c.epd = g.from_epd and c.bucket = v_bucket
    )
    select (select array_agg(epd order by id) from nodes),
           (select array_agg(to_id order by from_id, to_id) from edges),
           (select array_agg(f order by from_id, to_id) from edges),
           (select array_agg(coalesce(k.cnt, 0) order by n.id) from nodes n
              left join (select from_id, count(*)::int as cnt from edges group by from_id) k on k.from_id = n.id)
      into v_epd, v_to, v_f, v_cnt;
    perform set_config('enable_nestloop', 'on', true);

    v_n := coalesce(array_length(v_epd, 1), 0);
    continue when v_n = 0;
    v_start := array_position(v_epd, c_start);
    continue when v_start is null;

    -- off[u] = primera posición de las aristas de u en v_to / v_f.
    v_off := array_fill(0, array[v_n + 1]);
    v_off[1] := 1;
    for v_i in 1..v_n loop v_off[v_i + 1] := v_off[v_i] + v_cnt[v_i]; end loop;

    -- Propagación del máximo con una cola de trabajo, por rondas.
    v_reach := array_fill(0::float8, array[v_n]);
    v_inq := array_fill(false, array[v_n]);
    v_cur := array_fill(0, array[v_n]);
    v_next := array_fill(0, array[v_n]);
    v_reach[v_start] := 1;
    v_cur[1] := v_start; v_nc := 1; v_rounds := 0;
    while v_nc > 0 and v_rounds < 100000 loop
      v_rounds := v_rounds + 1;
      v_nn := 0;
      for v_i in 1..v_nc loop
        v_u := v_cur[v_i];
        v_inq[v_u] := false;
      end loop;
      for v_i in 1..v_nc loop
        v_u := v_cur[v_i];
        for v_k in v_off[v_u]..v_off[v_u + 1] - 1 loop
          v_v := v_to[v_k];
          v_nr := v_reach[v_u] * v_f[v_k];
          if v_nr > v_reach[v_v] then
            v_reach[v_v] := v_nr;
            if not v_inq[v_v] then
              v_nn := v_nn + 1; v_next[v_nn] := v_v; v_inq[v_v] := true;
            end if;
          end if;
        end loop;
      end loop;
      v_cur := v_next; v_nc := v_nn;
    end loop;

    -- Huecos de este color: las 10 mejores (luego se mezclan los colores).
    v_out := v_out || coalesce((
      select jsonb_agg(to_jsonb(t))
        from (
          select h.epd, h.san, h.uci, h.freq, v_color as color,
                 (select m.repertoire_id from public.repertoire_moves m
                    join public.repertoires r on r.id = m.repertoire_id
                   where r.color = v_color and (v_rep is null or m.repertoire_id::text = v_rep)
                     and (m.from_epd = h.epd or m.to_epd = h.epd)
                   order by m.repertoire_id limit 1) as repertoire_id
            from (
              select p.epd, x->>'san' as san, x->>'uci' as uci,
                     p.reach * (x->>'n')::float8 / (c.data->>'total')::float8 as freq
                from unnest(v_epd, v_reach) as p(epd, reach)
                join public.explorer_cache c on c.epd = p.epd and c.bucket = v_bucket
                cross join lateral jsonb_array_elements(c.data->'moves') x
               where p.reach > 0 and split_part(p.epd, ' ', 2) = v_rival
                 and (c.data->>'total')::numeric >= c_min_games
                 and (x->>'n')::numeric / (c.data->>'total')::numeric >= c_min_share
                 and not exists (
                   select 1 from public.repertoire_moves bm
                     join public.repertoires br on br.id = bm.repertoire_id
                    where br.color = v_color and bm.from_epd = p.epd and bm.san = x->>'san')
               order by freq desc, p.epd, x->>'san'
               limit 10
            ) h
        ) t), '[]'::jsonb);
  end loop;

  return coalesce((
    select jsonb_agg(r order by (r->>'freq')::float8 desc, r->>'epd', r->>'san')
      from (select r from jsonb_array_elements(v_out) r
             order by (r->>'freq')::float8 desc, r->>'epd', r->>'san' limit 10) s(r)
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.stats_summary(jsonb) from public, anon;
grant execute on function public.stats_summary(jsonb) to authenticated;
revoke execute on function public.uncovered_summary(jsonb) from public, anon;
grant execute on function public.uncovered_summary(jsonb) to authenticated;

notify pgrst, 'reload schema';
