-- Estadísticas v3, pantalla de partidas (parte 1): cabecera, por repertorio, evolución y por rama.
-- Todo se calcula aquí, desde las salidas del libro guardadas (my_games). Definiciones:
--   * Aciertos en libro = de tus jugadas mientras la partida seguía en tu libro, las que acertaste:
--       aciertos / (aciertos + veces que te saliste tú).
--   * Cobertura de lo que te juegan = de las jugadas de tus rivales mientras la partida seguía en tu libro,
--       las que ya tenías: cubiertas / (cubiertas + veces que el rival se salió de tu libro).
--   * Hasta dónde llegas = jugada media (número de jugada, no de medias jugadas) a la que sales del libro,
--       en las partidas que salen (te sales tú, se sale el rival o se acaba tu libro). Las que acaban dentro
--       del libro no cuentan.
--   * Una partida es de un repertorio si la posición de su salida (o la final, si acaba dentro) está en él y
--       es del mismo color; una transposición a otro repertorio propio nunca es una salida (ya lo decide
--       game_exits: se mira la posición, no el camino).
--   * Tablas = medio punto.
-- Lo que sale de a_ y z_ (primera y última jugada, en medias jugadas, que se hicieron dentro del libro):
--   dentro del libro: a = ply + 1 - book_plies, z = ply;  con salida: a = ply - book_plies, z = ply - 1.
--   Blancas mueven en las medias jugadas impares y negras en las pares.
-- Solo añade o reemplaza funciones (repetible). security invoker: cada uno ve solo sus partidas.

create or replace function public.games_book_rows()
returns table (
  id uuid, played_at date, user_color text, kind text, ply integer, epd text, played text, outcome text,
  my_ok integer, my_miss integer, opp_ok integer, opp_miss integer, exit_move integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with g as (
    select x.*,
           case when x.kind = 'inside' then x.ply + 1 - x.book_plies else x.ply - x.book_plies end as a,
           case when x.kind = 'inside' then x.ply else x.ply - 1 end as z
      from public.my_games() x
     where x.kind is not null and x.user_color is not null and x.book_plies > 0
  ), c as (
    select g.*,
           case when g.user_color = 'white' then (g.z + 1) / 2 - g.a / 2 else g.z / 2 - (g.a - 1) / 2 end as mine_n
      from g
  )
  select c.id, c.played_at, c.user_color, c.kind, c.ply, c.epd, c.played, c.outcome,
         c.mine_n, (c.kind = 'mine')::integer,
         c.book_plies - c.mine_n, (c.kind = 'gap')::integer,
         case when c.kind in ('mine', 'gap', 'end') then (c.ply + 1) / 2 end
    from c;
$$;
revoke execute on function public.games_book_rows() from public, anon;
grant execute on function public.games_book_rows() to authenticated;

-- Posiciones de cada repertorio (las que aparecen como origen o destino de alguna jugada).
create or replace function public.rep_positions()
returns table (rep_id uuid, color text, epd text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct r.id, r.color, e.epd
    from public.repertoires r
    join public.repertoire_moves m on m.repertoire_id = r.id
   cross join lateral (values (m.from_epd), (m.to_epd)) e(epd);
$$;
revoke execute on function public.rep_positions() from public, anon;
grant execute on function public.rep_positions() to authenticated;

-- Cabecera y una fila por repertorio.
create or replace function public.games_overview()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (select * from public.games_book_rows()),
  rp as materialized (select * from public.rep_positions()),
  m as (
    select rp.rep_id, count(*) as games,
           sum(gr.my_ok) as my_ok, sum(gr.my_miss) as my_miss, sum(gr.opp_ok) as opp_ok, sum(gr.opp_miss) as opp_miss,
           avg(gr.exit_move) as lle
      from gr join rp on rp.color = gr.user_color and rp.epd = gr.epd
     group by rp.rep_id
  ), dep as (
    select r.id as rep_id,
           avg((b.depth + 1) / 2.0) as dep
      from public.repertoires r
      cross join lateral public.rep_branch_map(r.id) b
     where not exists (select 1 from public.repertoire_moves x where x.repertoire_id = r.id and x.from_epd = b.epd)
       and b.depth > 0
     group by r.id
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
revoke execute on function public.games_overview() from public, anon;
grant execute on function public.games_overview() to authenticated;

-- Evolución de aciertos y cobertura: por mes (8) o trimestre (4), en global (rep null) y por repertorio.
-- Cada periodo lleva sus partidas; con pocas, el valor sale igual y la app decide si lo enseña.
create or replace function public.games_evolution(p_period text default 'month')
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
  rp as materialized (select * from public.rep_positions()),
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
revoke execute on function public.games_evolution(text) from public, anon;
grant execute on function public.games_evolution(text) to authenticated;

-- Por rama (de los repertorios de un color): partidas y aciertos en libro. Las diez con más partidas.
create or replace function public.games_by_branch(p_color text)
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
      cross join lateral public.rep_branch_map(r.id) bm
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
revoke execute on function public.games_by_branch(text) from public, anon;
grant execute on function public.games_by_branch(text) to authenticated;

notify pgrst, 'reload schema';
