-- Diagnóstico de solo lectura: copia temporal (dentro de una transacción que se deshace) de la caché y las funciones nuevas.
\set ON_ERROR_STOP off
\timing on
begin;
set local statement_timeout = '300s';
-- Estadísticas de partidas rápidas (parte 1): las posiciones de cada repertorio se guardan, no se recalculan.
-- Hasta ahora cada función de Estadísticas recorría de nuevo todas las jugadas de todos los repertorios
-- (rep_positions) y el árbol de cada uno (rep_branch_map) para cruzarlos con las partidas.
-- zz_rpc guarda, por repertorio y posición:
--   * is_pos: la posición es origen o destino de alguna jugada (lo que devolvía rep_positions).
--   * depth y branch_epd: lo que devuelve rep_branch_map (null si no se llega desde la raíz).
--   * is_leaf: se llega desde la raíz y el libro no tiene ninguna jugada desde ella.
-- Se mantiene sola con triggers por sentencia (como los de salidas guardadas): cada cambio en las jugadas, en
-- los nombres de rama o en la raíz de un repertorio reconstruye solo los repertorios afectados.
-- Solo la escriben las funciones del servidor; cada uno lee las de los repertorios que ve.
-- Solo añade y se puede repetir (if not exists, or replace, drop trigger if exists).

create table if not exists public.zz_rpc (
  repertoire_id uuid not null ,
  epd           text not null,
  is_pos        boolean not null default true,
  depth         integer,
  branch_epd    text,
  is_leaf       boolean not null default false,
  primary key (repertoire_id, epd)
);
create index if not exists zz_rpc_epd_idx on public.zz_rpc (epd);

alter table public.zz_rpc enable row level security;
-- Subconsulta sin correlación: se resuelve una vez (los repertorios que ve el usuario), no fila a fila.
drop policy if exists "zz ver" on public.zz_rpc;
create policy "zz ver" on public.zz_rpc for select to authenticated
  using (repertoire_id in (select r.id from public.repertoires r));
revoke all on public.zz_rpc from anon;
grant select on public.zz_rpc to authenticated;

-- Reconstruye las filas de un repertorio. Usa rep_branch_map, la misma función de siempre, para que
-- profundidad y rama salgan idénticas. Idempotente.
create or replace function public.zz_rebuild(p_rep uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('rep_cache:' || p_rep::text, 0));
  delete from public.zz_rpc where repertoire_id = p_rep;
  if not exists (select 1 from public.repertoires r where r.id = p_rep) then
    return;
  end if;
  insert into public.zz_rpc (repertoire_id, epd, is_pos, depth, branch_epd, is_leaf)
  select p_rep, coalesce(e.epd, b.epd), e.epd is not null, b.depth, b.branch_epd,
         b.epd is not null
           and not exists (select 1 from public.repertoire_moves x where x.repertoire_id = p_rep and x.from_epd = b.epd)
    from (select m.from_epd as epd from public.repertoire_moves m where m.repertoire_id = p_rep
          union
          select m.to_epd from public.repertoire_moves m where m.repertoire_id = p_rep) e
    full join public.rep_branch_map(p_rep) b on b.epd = e.epd;
end $$;
revoke execute on function public.zz_rebuild(uuid) from public, anon, authenticated;

-- Datos que ya existen: los repertorios con jugadas y sin filas guardadas (repetible: no toca los ya hechos).
do $$
declare v uuid;
begin
  for v in select r.id from public.repertoires r
            where exists (select 1 from public.repertoire_moves m where m.repertoire_id = r.id)
              and not exists (select 1 from public.zz_rpc c where c.repertoire_id = r.id) loop
    perform public.zz_rebuild(v);
  end loop;
end $$;

analyze public.zz_rpc;


-- Estadísticas de partidas rápidas (parte 2): las mismas funciones de Estadísticas v3 (partidas), con los
-- mismos resultados, leyendo las posiciones guardadas en zz_rpc (migración 20261270000000) en
-- lugar de recalcular cada vez los repertorios. Cambia solo de dónde salen las posiciones, la profundidad media
-- y las ramas; las definiciones (aciertos, cobertura, salidas, para estudiar, huecos, calor) son las de
-- 20261243000000 y 20261244000000. En el árbol de calor, además, cada posición del camino de una partida se
-- busca por clave en la caché en vez de cruzar listas.
-- Solo reemplaza funciones (repetible). security invoker: cada uno ve solo sus partidas y sus repertorios.

-- Posiciones de cada repertorio (las que aparecen como origen o destino de alguna jugada).
create or replace function public.zz_rep_positions()
returns table (rep_id uuid, color text, epd text)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.repertoire_id, r.color, c.epd
    from public.zz_rpc c join public.repertoires r on r.id = c.repertoire_id
   where c.is_pos;
$$;
revoke execute on function public.zz_rep_positions() from public, anon;
grant execute on function public.zz_rep_positions() to authenticated;

-- Cabecera y una fila por repertorio.
create or replace function public.zz_games_overview()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (select * from public.games_book_rows()),
  rp as materialized (
    select c.repertoire_id as rep_id, r.color, c.epd
      from public.zz_rpc c join public.repertoires r on r.id = c.repertoire_id
     where c.is_pos
  ),
  m as (
    select rp.rep_id, count(*) as games,
           sum(gr.my_ok) as my_ok, sum(gr.my_miss) as my_miss, sum(gr.opp_ok) as opp_ok, sum(gr.opp_miss) as opp_miss,
           avg(gr.exit_move) as lle
      from gr join rp on rp.color = gr.user_color and rp.epd = gr.epd
     group by rp.rep_id
  ), dep as (
    -- Profundidad media: de las posiciones finales del libro (sin jugada desde ellas), guardada en la caché.
    select c.repertoire_id as rep_id, avg((c.depth + 1) / 2.0) as dep
      from public.zz_rpc c
     where c.is_leaf and c.depth > 0
     group by c.repertoire_id
  )
  select jsonb_build_object(
    'total_games', (select count(*) from public.games g where g.user_id = (select auth.uid())),
    'global', (select jsonb_build_object(
        'games', count(*),
        'ac_pct', case when sum(my_ok) + sum(my_miss) > 0 then round(100.0 * sum(my_ok) / (sum(my_ok) + sum(my_miss))) end,
        'cob_pct', case when sum(opp_ok) + sum(opp_miss) > 0 then round(100.0 * sum(opp_ok) / (sum(opp_ok) + sum(opp_miss))) end,
        'lle', round(avg(exit_move), 1)) from gr),
    'reps', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'color', r.color, 'games', coalesce(m.games, 0),
        'ac_pct', case when m.my_ok + m.my_miss > 0 then round(100.0 * m.my_ok / (m.my_ok + m.my_miss)) end,
        'cob_pct', case when m.opp_ok + m.opp_miss > 0 then round(100.0 * m.opp_ok / (m.opp_ok + m.opp_miss)) end,
        'lle', round(m.lle, 1), 'dep', round(d.dep, 1)) order by r.name), '[]'::jsonb)
      from public.repertoires r left join m on m.rep_id = r.id left join dep d on d.rep_id = r.id)
  );
$$;
revoke execute on function public.zz_games_overview() from public, anon;
grant execute on function public.zz_games_overview() to authenticated;

-- Evolución de aciertos y cobertura: por mes (8) o trimestre (4), en global (rep null) y por repertorio.
-- Cada periodo lleva sus partidas; con pocas, el valor sale igual y la app decide si lo enseña.
create or replace function public.zz_games_evolution(p_period text default 'month')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with per as (
    select case when p_period = 'quarter' then 4 else 8 end as n,
           case when p_period = 'quarter' then interval '3 months' else interval '1 month' end as step,
           case when p_period = 'quarter' then 'quarter' else 'month' end as unit
  ), b as (
    select date_trunc((select unit from per), now()) - i * (select step from per) as s,
           date_trunc((select unit from per), now()) - i * (select step from per) + (select step from per) as e,
           case when p_period = 'quarter'
                then to_char(date_trunc('quarter', now()) - i * interval '3 months', 'YYYY') || '-' ||
                     extract(quarter from date_trunc('quarter', now()) - i * interval '3 months')::int
                else to_char(date_trunc('month', now()) - i * interval '1 month', 'YYYY-MM') end as key
      from generate_series(0, (select n from per) - 1) i
  ), gr as materialized (select * from public.games_book_rows() where played_at is not null),
  rp as materialized (
    select c.repertoire_id as rep_id, r.color, c.epd
      from public.zz_rpc c join public.repertoires r on r.id = c.repertoire_id
     where c.is_pos
  ),
  rows_ as (
    select b.key, null::uuid as rep, gr.* from b join gr on gr.played_at >= b.s::date and gr.played_at < b.e::date
    union all
    select b.key, rp.rep_id, gr.* from b join gr on gr.played_at >= b.s::date and gr.played_at < b.e::date
      join rp on rp.color = gr.user_color and rp.epd = gr.epd
  ), agg as (
    select key, rep, count(*) as games,
           sum(my_ok) as my_ok, sum(my_miss) as my_miss, sum(opp_ok) as opp_ok, sum(opp_miss) as opp_miss
      from rows_ group by key, rep
  ), reps as (
    select null::uuid as rep union all select r.id from public.repertoires r
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rep', r.rep, 'key', b.key, 'games', coalesce(a.games, 0),
           'ac_pct', case when a.my_ok + a.my_miss > 0 then round(100.0 * a.my_ok / (a.my_ok + a.my_miss)) end,
           'cob_pct', case when a.opp_ok + a.opp_miss > 0 then round(100.0 * a.opp_ok / (a.opp_ok + a.opp_miss)) end)
         order by r.rep nulls first, b.key), '[]'::jsonb)
    from b cross join reps r left join agg a on a.key = b.key and a.rep is not distinct from r.rep;
$$;
revoke execute on function public.zz_games_evolution(text) from public, anon;
grant execute on function public.zz_games_evolution(text) to authenticated;

-- Por rama (de los repertorios de un color): partidas y aciertos en libro. Las diez con más partidas.
create or replace function public.zz_games_by_branch(p_color text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (select * from public.games_book_rows() where user_color = p_color),
  j as (
    select r.id as rep_id, r.name as rep_name, bm.branch_epd, gr.my_ok, gr.my_miss
      from public.repertoires r
      join public.zz_rpc bm on bm.repertoire_id = r.id and bm.depth is not null
      join gr on gr.epd = bm.epd
     where r.color = p_color
  ), g as (
    select rep_id, rep_name, branch_epd, count(*) as games,
           case when sum(my_ok) + sum(my_miss) > 0 then round(100.0 * sum(my_ok) / (sum(my_ok) + sum(my_miss))) end as ac_pct
      from j group by rep_id, rep_name, branch_epd
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rep', x.rep_id, 'rep_name', x.rep_name, 'epd', x.branch_epd,
           'name', (select n.name from public.branch_names n where n.repertoire_id = x.rep_id and n.epd = x.branch_epd),
           'games', x.games, 'ac_pct', x.ac_pct) order by x.games desc, x.rep_name), '[]'::jsonb)
    from (select * from g order by games desc, rep_name limit 10) x;
$$;
revoke execute on function public.zz_games_by_branch(text) from public, anon;
grant execute on function public.zz_games_by_branch(text) to authenticated;

create or replace function public.zz_games_to_study(p_color text, p_rep uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (
    select * from public.games_book_rows() where user_color = p_color and kind in ('mine', 'gap')
  ), rp as materialized (
    select c.repertoire_id as rep_id, c.epd
      from public.zz_rpc c join public.repertoires r on r.id = c.repertoire_id
     where c.is_pos and r.color = p_color and (p_rep is null or c.repertoire_id = p_rep)
  ), s as (
    select gr.kind, gr.epd, gr.played, max(gr.ply) as ply, count(*) as games,
           count(*) filter (where gr.outcome = 'win') as win,
           count(*) filter (where gr.outcome = 'draw') as draw,
           count(*) filter (where gr.outcome = 'loss') as loss
      from gr
     where gr.epd in (select epd from rp)
     group by gr.kind, gr.epd, gr.played
  ), pick as (
    select s.*, (select min(rp.rep_id::text)::uuid from rp where rp.epd = s.epd) as rep_id
      from s
     where s.games >= 5 and 2 * s.win + s.draw < s.games
     order by s.games / 2.0 - s.win - s.draw / 2.0 desc, s.games desc, s.epd
     limit 3
  ), hard as (
    select c.epd, c.to_epd, c.failures, c.successes + c.failures as attempts, m.san, m.repertoire_id as rep_id
      from public.move_cards c
      join lateral (
        select x.san, x.repertoire_id from public.repertoire_moves x
          join public.repertoires r on r.id = x.repertoire_id and r.color = p_color
         where x.from_epd = c.epd and x.to_epd = c.to_epd and x.ours
           and (p_rep is null or x.repertoire_id = p_rep)
         order by x.repertoire_id limit 1) m on true
     where c.user_id = (select auth.uid()) and c.successes + c.failures >= 2 and c.failures > 0
     order by c.failures::numeric / (c.successes + c.failures) desc, c.successes + c.failures desc
     limit 2
  )
  select jsonb_build_object(
    'games', (select coalesce(jsonb_agg(jsonb_build_object(
                'kind', p.kind, 'rep', p.rep_id, 'rep_name', (select r.name from public.repertoires r where r.id = p.rep_id),
                'epd', p.epd, 'ply', p.ply, 'played', p.played, 'games', p.games, 'win', p.win, 'draw', p.draw, 'loss', p.loss)
                order by p.games / 2.0 - p.win - p.draw / 2.0 desc, p.games desc), '[]'::jsonb) from pick p),
    'study', (select coalesce(jsonb_agg(jsonb_build_object(
                'rep', h.rep_id, 'rep_name', (select r.name from public.repertoires r where r.id = h.rep_id),
                'epd', h.epd, 'san', h.san, 'failures', h.failures, 'attempts', h.attempts)), '[]'::jsonb) from hard h)
  );
$$;
revoke execute on function public.zz_games_to_study(text, uuid) from public, anon;
grant execute on function public.zz_games_to_study(text, uuid) to authenticated;

create or replace function public.zz_games_gaps(p_color text, p_rep uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (
    select * from public.games_book_rows() where user_color = p_color and kind = 'gap' and played is not null
  ), rp as materialized (
    select c.repertoire_id as rep_id, c.epd
      from public.zz_rpc c join public.repertoires r on r.id = c.repertoire_id
     where c.is_pos and r.color = p_color and (p_rep is null or c.repertoire_id = p_rep)
  ), s as (
    select gr.epd, gr.played, max(gr.ply) as ply, count(*) as games
      from gr where gr.epd in (select epd from rp)
     group by gr.epd, gr.played
    having count(*) >= 2
     order by count(*) desc, gr.epd, gr.played
     limit 4
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rep', (select min(rp.rep_id::text)::uuid from rp where rp.epd = s.epd),
           'rep_name', (select r.name from public.repertoires r
                         where r.id = (select min(rp.rep_id::text)::uuid from rp where rp.epd = s.epd)),
           'epd', s.epd, 'ply', s.ply, 'played', s.played, 'games', s.games) order by s.games desc, s.epd, s.played), '[]'::jsonb)
    from s;
$$;
revoke execute on function public.zz_games_gaps(text, uuid) from public, anon;
grant execute on function public.zz_games_gaps(text, uuid) to authenticated;

create or replace function public.zz_games_heat(p_rep uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with rep as (select r.id, r.color from public.repertoires r where r.id = p_rep),
  gr as materialized (
    select g.* from public.games_book_rows() g
      join public.zz_rpc c on c.repertoire_id = p_rep and c.is_pos and c.epd = g.epd
     where g.kind in ('mine', 'gap') and g.user_color = (select color from rep)
  ), path as (
    -- Las posiciones que recorrió cada partida dentro del libro, de la entrada a la salida.
    select distinct gr.id, u.epd
      from gr
      join public.game_positions gp on gp.game_id = gr.id
     cross join lateral unnest(gp.epds[(gr.ply - (gr.my_ok + gr.opp_ok)):gr.ply]) as u(epd)
      join public.zz_rpc c on c.repertoire_id = p_rep and c.is_pos and c.epd = u.epd
  ), n as (
    select epd, count(*) as n from path group by epd order by count(*) desc, epd limit 800
  )
  select jsonb_build_object(
    'total', (select count(*) from gr),
    'nodes', (select coalesce(jsonb_agg(jsonb_build_object('epd', n.epd, 'n', n.n) order by n.n desc, n.epd), '[]'::jsonb) from n)
  );
$$;
revoke execute on function public.zz_games_heat(uuid) from public, anon;
grant execute on function public.zz_games_heat(uuid) to authenticated;



select 'zz caché filas', count(*), count(*) filter (where is_pos), count(*) filter (where depth is not null), count(*) filter (where is_leaf) from public.zz_rpc;
-- Estadísticas de partidas rápidas (parte 3): "para estudiar" y huecos con un plan que no recorre una lista
-- dentro de otra. Con la lista de posiciones del repertorio materializada, Postgres cruzaba cada partida con
-- todas las posiciones una a una (19 millones de comparaciones); sin materializar, usa la caché con su
-- clave y cruza con una tabla hash. Mismos resultados que 20261271000000 (mismas definiciones).
-- Solo reemplaza funciones (repetible).

create or replace function public.zz_games_to_study(p_color text, p_rep uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (
    select * from public.games_book_rows() where user_color = p_color and kind in ('mine', 'gap')
  ), rp as not materialized (
    select c.repertoire_id as rep_id, c.epd
      from public.zz_rpc c join public.repertoires r on r.id = c.repertoire_id
     where c.is_pos and r.color = p_color and (p_rep is null or c.repertoire_id = p_rep)
  ), s as (
    select gr.kind, gr.epd, gr.played, max(gr.ply) as ply, count(*) as games,
           count(*) filter (where gr.outcome = 'win') as win,
           count(*) filter (where gr.outcome = 'draw') as draw,
           count(*) filter (where gr.outcome = 'loss') as loss
      from gr
     where gr.epd in (select epd from rp)
     group by gr.kind, gr.epd, gr.played
  ), pick as (
    select s.*, (select min(rp.rep_id::text)::uuid from rp where rp.epd = s.epd) as rep_id
      from s
     where s.games >= 5 and 2 * s.win + s.draw < s.games
     order by s.games / 2.0 - s.win - s.draw / 2.0 desc, s.games desc, s.epd
     limit 3
  ), hard as (
    select c.epd, c.to_epd, c.failures, c.successes + c.failures as attempts, m.san, m.repertoire_id as rep_id
      from public.move_cards c
      join lateral (
        select x.san, x.repertoire_id from public.repertoire_moves x
          join public.repertoires r on r.id = x.repertoire_id and r.color = p_color
         where x.from_epd = c.epd and x.to_epd = c.to_epd and x.ours
           and (p_rep is null or x.repertoire_id = p_rep)
         order by x.repertoire_id limit 1) m on true
     where c.user_id = (select auth.uid()) and c.successes + c.failures >= 2 and c.failures > 0
     order by c.failures::numeric / (c.successes + c.failures) desc, c.successes + c.failures desc
     limit 2
  )
  select jsonb_build_object(
    'games', (select coalesce(jsonb_agg(jsonb_build_object(
                'kind', p.kind, 'rep', p.rep_id, 'rep_name', (select r.name from public.repertoires r where r.id = p.rep_id),
                'epd', p.epd, 'ply', p.ply, 'played', p.played, 'games', p.games, 'win', p.win, 'draw', p.draw, 'loss', p.loss)
                order by p.games / 2.0 - p.win - p.draw / 2.0 desc, p.games desc), '[]'::jsonb) from pick p),
    'study', (select coalesce(jsonb_agg(jsonb_build_object(
                'rep', h.rep_id, 'rep_name', (select r.name from public.repertoires r where r.id = h.rep_id),
                'epd', h.epd, 'san', h.san, 'failures', h.failures, 'attempts', h.attempts)), '[]'::jsonb) from hard h)
  );
$$;
revoke execute on function public.zz_games_to_study(text, uuid) from public, anon;
grant execute on function public.zz_games_to_study(text, uuid) to authenticated;

create or replace function public.zz_games_gaps(p_color text, p_rep uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (
    select * from public.games_book_rows() where user_color = p_color and kind = 'gap' and played is not null
  ), rp as not materialized (
    select c.repertoire_id as rep_id, c.epd
      from public.zz_rpc c join public.repertoires r on r.id = c.repertoire_id
     where c.is_pos and r.color = p_color and (p_rep is null or c.repertoire_id = p_rep)
  ), s as (
    select gr.epd, gr.played, max(gr.ply) as ply, count(*) as games
      from gr where gr.epd in (select epd from rp)
     group by gr.epd, gr.played
    having count(*) >= 2
     order by count(*) desc, gr.epd, gr.played
     limit 4
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rep', (select min(rp.rep_id::text)::uuid from rp where rp.epd = s.epd),
           'rep_name', (select r.name from public.repertoires r
                         where r.id = (select min(rp.rep_id::text)::uuid from rp where rp.epd = s.epd)),
           'epd', s.epd, 'ply', s.ply, 'played', s.played, 'games', s.games) order by s.games desc, s.epd, s.played), '[]'::jsonb)
    from s;
$$;
revoke execute on function public.zz_games_gaps(text, uuid) from public, anon;
grant execute on function public.zz_games_gaps(text, uuid) to authenticated;



select set_config('request.jwt.claims', json_build_object('sub', (select user_id from public.games group by user_id order by count(*) desc limit 1))::text, true);
set local role authenticated;


select 'EQ study white', public.games_to_study('white', null) = public.zz_games_to_study('white', null);
select 'EQ study black', public.games_to_study('black', null) = public.zz_games_to_study('black', null);
select 'EQ gaps white', public.games_gaps('white', null) = public.zz_games_gaps('white', null);
select 'EQ gaps black', public.games_gaps('black', null) = public.zz_games_gaps('black', null);
select 'T nuevo study white', length(public.zz_games_to_study('white', null)::text);
select 'T nuevo study black', length(public.zz_games_to_study('black', null)::text);
select 'T nuevo gaps white', length(public.zz_games_gaps('white', null)::text);
select 'T nuevo gaps black', length(public.zz_games_gaps('black', null)::text);
rollback;
