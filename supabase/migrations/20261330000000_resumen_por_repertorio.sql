-- Estadísticas, cabecera y "Tus repertorios". Mismas definiciones que "dónde pierdes puntos" (20261320):
-- posición clave, un solo repertorio por partida, periodo de 3 meses y salidas guardadas. Añade una función
-- nueva y hace más rápida rep_key_positions (mismo resultado). Se puede repetir. security invoker: cada uno ve solo sus partidas y sus repertorios.
--   p_color: solo ese color. p_rep: solo las partidas de ese repertorio, y además sus ramas.
--   total y reps: partidas por salida (end = llegas al final, gap = se sale el rival, mine = te sales tú).
--   n_elo, pts y exp: partidas con resultado y los dos Elos, sus puntos y los esperados (diferencia en Elo).

-- La posición clave, leyendo solo las jugadas por las que se avanza. Antes leía todas las jugadas de todos los
-- repertorios, y el permiso se comprueba fila a fila: con 29 repertorios tardaba 1,7 s; así, 30 ms.
create or replace function public.rep_key_positions()
returns table (rep_id uuid, color text, key_epd text)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive
  -- nxt: hasta dos posiciones siguientes (basta para saber si hay una sola o más).
  walk(rep_id, color, ply, epd, nxt, seen) as (
    select r.id, r.color, 0, r.root_epd,
           array(select distinct m.to_epd from public.repertoire_moves m
                  where m.repertoire_id = r.id and m.from_epd = r.root_epd limit 2),
           array[r.root_epd]
      from public.repertoires r
    union all
    select w.rep_id, w.color, w.ply + 1, w.nxt[1],
           array(select distinct m.to_epd from public.repertoire_moves m
                  where m.repertoire_id = w.rep_id and m.from_epd = w.nxt[1] limit 2),
           w.seen || w.nxt[1]
      from walk w
     where cardinality(w.nxt) = 1 and w.ply < 150 and w.nxt[1] <> all (w.seen)
  )
  select distinct on (w.rep_id) w.rep_id, w.color, w.epd
    from walk w
   order by w.rep_id, (cardinality(w.nxt) >= 2) desc, (w.ply <= 8) desc, w.ply desc;
$$;
revoke execute on function public.rep_key_positions() from public, anon;
grant execute on function public.rep_key_positions() to authenticated;

create or replace function public.games_rep_summary(p_color text default null, p_rep uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with g as materialized (
    select x.id, x.played_at as at, x.user_color as color, x.epd, gp.epds,
           case when x.kind = 'inside' then 'end' else x.kind end as kind,
           case x.outcome when 'win' then 1 when 'draw' then 0.5 when 'loss' then 0 end as points,
           case when x.outcome is not null and x.user_elo is not null and x.opponent_elo is not null
                then 1 / (1 + power(10::numeric, (x.opponent_elo - x.user_elo) / 400.0)) end as expected
      from public.games_exit_rows() x
      left join public.game_positions gp on gp.game_id = x.id
     where p_color is null or x.user_color = p_color
  ), keys as materialized (
    select * from public.rep_key_positions()
  ), pos as materialized (
    select k.rep_id, k.color, k.key_epd, p.epd
      from keys k join public.rep_position_cache p on p.repertoire_id = k.rep_id and p.is_pos
  ), assigned as materialized (
    select distinct on (g.id) g.id, pos.rep_id
      from g join pos on pos.epd = g.epd and pos.color = g.color and pos.key_epd = any (g.epds)
     order by g.id, array_position(g.epds, pos.key_epd) desc, pos.rep_id
  ), rows_ as materialized (
    select g.*, a.rep_id from g left join assigned a on a.id = g.id
     where p_rep is null or a.rep_id = p_rep
  ), per_rep as (
    select r.rep_id,
           count(*) as games,
           count(*) filter (where r.kind = 'end') as n_end,
           count(*) filter (where r.kind = 'gap') as n_gap,
           count(*) filter (where r.kind = 'mine') as n_mine,
           count(r.expected) as n_elo,
           coalesce(sum(r.points) filter (where r.expected is not null), 0) as pts,
           coalesce(sum(r.expected), 0) as exp
      from rows_ r where r.rep_id is not null group by r.rep_id
  ), branch_of as (
    select r.*, c.branch_epd
      from rows_ r
      left join public.rep_position_cache c on c.repertoire_id = p_rep and c.epd = r.epd
     where p_rep is not null
  ), top as (
    -- Las 10 ramas con más partidas; las demás, y lo que no es de ninguna rama con nombre, van a "resto".
    select b.branch_epd from branch_of b where b.branch_epd is not null
     group by b.branch_epd order by count(*) desc, b.branch_epd limit 10
  ), per_branch as (
    select t.branch_epd as epd,
           count(*) as games,
           count(*) filter (where b.kind = 'end') as n_end,
           count(*) filter (where b.kind = 'gap') as n_gap,
           count(*) filter (where b.kind = 'mine') as n_mine,
           count(b.expected) as n_elo,
           coalesce(sum(b.points) filter (where b.expected is not null), 0) as pts,
           coalesce(sum(b.expected), 0) as exp
      from branch_of b left join top t on t.branch_epd = b.branch_epd
     group by t.branch_epd
  )
  select jsonb_build_object(
    'recent', coalesce((select bool_and(r.at >= now() - interval '3 months') from g r), true),
    'total', (select jsonb_build_object(
        'games', count(*),
        'end', count(*) filter (where kind = 'end'),
        'gap', count(*) filter (where kind = 'gap'),
        'mine', count(*) filter (where kind = 'mine'),
        'mine_n', count(points) filter (where kind = 'mine'),
        'mine_pts', coalesce(sum(points) filter (where kind = 'mine'), 0),
        'other_n', count(points) filter (where kind <> 'mine'),
        'other_pts', coalesce(sum(points) filter (where kind <> 'mine'), 0))
      from rows_),
    'reps', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'color', r.color, 'key_epd', k.key_epd,
        'games', coalesce(m.games, 0), 'end', coalesce(m.n_end, 0), 'gap', coalesce(m.n_gap, 0), 'mine', coalesce(m.n_mine, 0),
        'n_elo', coalesce(m.n_elo, 0), 'pts', coalesce(m.pts, 0), 'exp', coalesce(m.exp, 0)) order by r.name, r.id), '[]'::jsonb)
      from public.repertoires r
      join keys k on k.rep_id = r.id
      left join per_rep m on m.rep_id = r.id
     where (p_color is null or r.color = p_color) and (p_rep is null or r.id = p_rep)),
    'branches', (select coalesce(jsonb_agg(jsonb_build_object(
        'epd', b.epd,
        'name', (select n.name from public.branch_names n where n.repertoire_id = p_rep and n.epd = b.epd),
        'games', b.games, 'end', b.n_end, 'gap', b.n_gap, 'mine', b.n_mine,
        'n_elo', b.n_elo, 'pts', b.pts, 'exp', b.exp) order by (b.epd is null), b.games desc, b.epd), '[]'::jsonb)
      from per_branch b)
  );
$$;
revoke execute on function public.games_rep_summary(text, uuid) from public, anon;
grant execute on function public.games_rep_summary(text, uuid) to authenticated;

notify pgrst, 'reload schema';
