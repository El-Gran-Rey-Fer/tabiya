-- "Lo que no cubres" guardado. uncovered_summary() recorre todo el libro y tarda de 2 a 5 s (con todos los
-- repertorios, hasta 5 s): lanzada a la vez que otras consultas de Estadísticas pasaba del límite de 8 s.
-- Ahora el resultado se guarda por usuario, repertorio (o todos) y color, y solo se recalcula cuando cambia
-- el libro (book_state.version, ver 20261221000000_salidas_guardadas.sql) o pasan 12 horas (los datos de
-- Lichess se descargan por la noche y pueden llenar huecos).
--
--   * uncovered_summary(p_filters): igual que la de 20261217000000, con un filtro opcional "color"
--     ('white' o 'black'): solo recorre ese color. Sin él, los dos como antes.
--   * uncovered_cache: una fila por usuario, scope ('' = todos, o el id del repertorio) y color, con las
--     filas calculadas y la versión del libro con que se calcularon. Al borrar un repertorio sus filas
--     quedan huérfanas: no molesta (el scope se ignora si el repertorio no existe) y no hace falta trigger.
--   * refresh_uncovered(p_filters): recalcula un color de un scope y lo guarda. La app lo llama dos veces
--     (white y black) para que cada cálculo sea corto. Un repertorio ajeno o inventado no guarda nada.
--   * uncovered_cached(p_filters): lo guardado, las 10 mejores de los dos colores, y "stale" si falta un
--     color, el libro cambió desde que se calculó o tiene más de 12 horas. rows es null si no hay nada
--     guardado todavía (distinto de [], "calculado y sin huecos").
-- Solo añade y se puede repetir (if not exists, or replace, drop policy if exists).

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
  v_only text := nullif(p_filters->>'color', '');
  v_color text;
  v_rival text;
  v_out jsonb := '[]'::jsonb;
  v_epd text[]; v_to int[]; v_f float8[]; v_off int[]; v_cnt int[];
  v_n int; v_start int; v_i int; v_k int; v_u int; v_v int; v_nr float8;
  v_reach float8[]; v_cur int[]; v_next int[]; v_inq boolean[]; v_nc int; v_nn int; v_rounds int;
begin
  foreach v_color in array case when v_only in ('white', 'black') then array[v_only] else array['white', 'black'] end loop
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

create table if not exists public.uncovered_cache (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  scope       text not null,
  color       text not null check (color in ('white', 'black')),
  rows        jsonb not null,
  version     bigint not null,
  computed_at timestamptz not null default now(),
  primary key (user_id, scope, color)
);

alter table public.uncovered_cache enable row level security;
drop policy if exists "ver mis huecos" on public.uncovered_cache;
create policy "ver mis huecos" on public.uncovered_cache for select to authenticated using (user_id = auth.uid());
drop policy if exists "guardar mis huecos" on public.uncovered_cache;
create policy "guardar mis huecos" on public.uncovered_cache for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "actualizar mis huecos" on public.uncovered_cache;
create policy "actualizar mis huecos" on public.uncovered_cache for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "borrar mis huecos" on public.uncovered_cache;
create policy "borrar mis huecos" on public.uncovered_cache for delete to authenticated using (user_id = auth.uid());

revoke all on public.uncovered_cache from anon;
grant select, insert, update, delete on public.uncovered_cache to authenticated;

-- Recalcula y guarda un color de un scope. Uno a la vez por usuario, scope y color.
create or replace function public.refresh_uncovered(p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_scope text := coalesce(p_filters->>'repertoire', '');
  v_color text := p_filters->>'color';
  v_ver bigint;
  v_rows jsonb;
begin
  if v_uid is null or v_color is null or v_color not in ('white', 'black') then
    return jsonb_build_object('computed', false);
  end if;
  -- Un repertorio que no es tuyo (o no existe) no guarda nada (la RLS de repertoires solo deja ver los tuyos).
  if v_scope <> '' and not exists (select 1 from public.repertoires r where r.id::text = v_scope) then
    return jsonb_build_object('computed', false);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('uncovered:' || v_uid::text || ':' || v_scope || ':' || v_color, 0));
  insert into public.book_state (user_id, version, computed_version) values (v_uid, 0, 0) on conflict (user_id) do nothing;
  select b.version into v_ver from public.book_state b where b.user_id = v_uid;

  v_rows := public.uncovered_summary(jsonb_build_object('repertoire', v_scope, 'color', v_color));

  insert into public.uncovered_cache (user_id, scope, color, rows, version, computed_at)
  values (v_uid, v_scope, v_color, coalesce(v_rows, '[]'::jsonb), v_ver, now())
  on conflict (user_id, scope, color) do update
    set rows = excluded.rows, version = excluded.version, computed_at = excluded.computed_at;
  return jsonb_build_object('computed', true);
end;
$$;

-- Lo guardado: las 10 mejores de los dos colores (mismo orden que uncovered_summary) y si está al día.
create or replace function public.uncovered_cached(p_filters jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with c as (
    select * from public.uncovered_cache
     where user_id = (select auth.uid()) and scope = coalesce(p_filters->>'repertoire', '')
  ), cur as (
    select coalesce((select b.version from public.book_state b where b.user_id = (select auth.uid())), 0) as v
  )
  select jsonb_build_object(
    'rows', case when not exists (select 1 from c) then null else coalesce((
        select jsonb_agg(r order by (r->>'freq')::float8 desc, r->>'epd', r->>'san')
          from (select r from c, jsonb_array_elements(c.rows) r
                 order by (r->>'freq')::float8 desc, r->>'epd', r->>'san' limit 10) s(r)
      ), '[]'::jsonb) end,
    'stale', (select count(*) from c where color in ('white', 'black')) < 2
          or exists (select 1 from c, cur where c.version < cur.v or c.computed_at < now() - interval '12 hours'));
$$;

revoke execute on function public.uncovered_summary(jsonb) from public, anon;
grant execute on function public.uncovered_summary(jsonb) to authenticated;
revoke execute on function public.refresh_uncovered(jsonb) from public, anon;
grant execute on function public.refresh_uncovered(jsonb) to authenticated;
revoke execute on function public.uncovered_cached(jsonb) from public, anon;
grant execute on function public.uncovered_cached(jsonb) to authenticated;
notify pgrst, 'reload schema';
