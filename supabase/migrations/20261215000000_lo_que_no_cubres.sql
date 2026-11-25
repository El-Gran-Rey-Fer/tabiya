-- Lo que más te puede salir y no tienes, calculado en el servidor (un solo cálculo, igual para
-- todos tus repertorios a la vez y para uno concreto).
--
-- Por cada color, tu libro es la unión de las jugadas de todos tus repertorios de ese color. Las
-- posiciones se identifican por EPD, así que las transposiciones se unen solas.
--   * Frecuencia de llegada (reach) a cada posición, desde la inicial con 1. Una jugada tuya
--     multiplica por 1 (varias jugadas tuyas en una posición: cada rama cuenta como si fuera la
--     única). Una jugada del rival multiplica por su cuota en Lichess (n / total); sin datos o con
--     menos de 20 partidas, por 1. Si se llega por varios caminos, vale el máximo, no la suma.
--   * Huecos: jugadas del rival con al menos 20 partidas en la posición y cuota >= 5 % que no están
--     en tu libro de ese color (todos tus repertorios, aunque se filtre por uno). freq = reach × cuota.
-- Con el filtro de repertorio, el reach se calcula solo sobre el árbol de ese repertorio.
--
-- Los umbrales (20 partidas, 5 %) son MIN_GAMES y GAP_MIN_SHARE de src/lib/explorer.ts; una prueba
-- (src/lib/explorer.test.ts) comprueba que coinciden. El nivel de Lichess es el de la descarga
-- (explorer_default_bucket, que explorer.ts llama bucketOf(DEFAULT_LEVEL)).
--
-- Cómo va rápido con un libro grande (decenas de miles de jugadas): el grafo se pasa a vectores
-- (formato CSR) y el reach se propaga con una cola de trabajo, tocando solo lo que mejora. Cada
-- jugada se visita pocas veces. Se puede repetir sin problema (or replace, if not exists).

-- Las pocas búsquedas por posición (huecos y repertorio que la contiene) no tenían índice.
create index if not exists repertoire_moves_from_san_idx on public.repertoire_moves (from_epd, san);
create index if not exists repertoire_moves_to_epd_idx on public.repertoire_moves (to_epd);

-- Clave de explorer_cache del nivel por defecto (todos los niveles y ritmos), la misma que usa
-- la descarga con pg_cron y la app.
create or replace function public.explorer_default_bucket()
returns text
language sql
immutable
set search_path = ''
as $$ select '0,1000,1200,1400,1600,1800,2000,2200,2500|blitz,bullet,classical,correspondence,rapid,ultraBullet'::text $$;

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

    -- Huecos de este color: las 12 mejores (luego se mezclan los colores).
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
               limit 12
            ) h
        ) t), '[]'::jsonb);
  end loop;

  return coalesce((
    select jsonb_agg(r order by (r->>'freq')::float8 desc, r->>'epd', r->>'san')
      from (select r from jsonb_array_elements(v_out) r
             order by (r->>'freq')::float8 desc, r->>'epd', r->>'san' limit 12) s(r)
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.explorer_default_bucket() from public, anon;
grant execute on function public.explorer_default_bucket() to authenticated;
revoke execute on function public.uncovered_summary(jsonb) from public, anon;
grant execute on function public.uncovered_summary(jsonb) to authenticated;

notify pgrst, 'reload schema';
