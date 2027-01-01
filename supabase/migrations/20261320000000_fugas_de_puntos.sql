-- Estadísticas, "dónde pierdes puntos". Definiciones (las usan también los bloques que vengan después):
--   * Posición clave de un repertorio: desde su raíz se avanza mientras el libro tenga una sola jugada; es la
--     primera posición con dos o más. Si no se abre nunca (una sola línea), la de la media jugada 8, o la
--     última si la línea es más corta.
--   * Una partida es de UN solo repertorio de su color: el que contiene la posición de su salida y cuya clave
--     aparece en la partida. Si hay varios, el de clave más avanzada en la partida; a igualdad, el de id menor.
--     Si no hay ninguno, la partida queda sin repertorio (null).
--   * Periodo: los últimos 3 meses por fecha de partida; si ahí hay menos de 30, todas.
--   * Puntos: ganada 1, tablas 1/2. Esperado: 1 / (1 + 10 ^ ((elo rival - tu elo) / 400)); sin los dos Elos, 0,5.
--   * Coste de una fuga: (esperado - puntos) por n / (n + 10). Mínimo 5 partidas.
-- Las salidas son las guardadas (game_exit_cache). Solo añade funciones nuevas y se puede repetir.
-- security invoker: cada uno ve solo sus partidas y sus repertorios.

create or replace function public.rep_key_positions()
returns table (rep_id uuid, color text, key_epd text)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive
  mv as (select distinct m.repertoire_id, m.from_epd, m.to_epd from public.repertoire_moves m),
  st as materialized (
    select mv.repertoire_id, mv.from_epd, count(*) as n, min(mv.to_epd) as only_to from mv group by 1, 2
  ),
  walk(rep_id, color, ply, epd, n, seen) as (
    select r.id, r.color, 0, r.root_epd, coalesce(s.n, 0), array[r.root_epd]
      from public.repertoires r
      left join st s on s.repertoire_id = r.id and s.from_epd = r.root_epd
    union all
    select w.rep_id, w.color, w.ply + 1, s.only_to, coalesce(s2.n, 0), w.seen || s.only_to
      from walk w
      join st s on s.repertoire_id = w.rep_id and s.from_epd = w.epd
      left join st s2 on s2.repertoire_id = w.rep_id and s2.from_epd = s.only_to
     where w.n = 1 and w.ply < 150 and s.only_to <> all (w.seen)
  )
  select distinct on (w.rep_id) w.rep_id, w.color, w.epd
    from walk w
   order by w.rep_id, (w.n >= 2) desc, (w.ply <= 8) desc, w.ply desc;
$$;
revoke execute on function public.rep_key_positions() from public, anon;
grant execute on function public.rep_key_positions() to authenticated;

-- Tus partidas del periodo, de un color con algún repertorio, con su salida del libro. Incluye la salida que
-- no está guardada: el rival que se sale en la jugada 1 (no llegó a haber ninguna jugada en el libro).
create or replace function public.games_exit_rows()
returns table (
  id uuid, played_at timestamptz, user_color text, kind text, ply integer, epd text, played text,
  outcome text, user_elo integer, opponent_elo integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with colors as (select distinct r.color from public.repertoires r),
  g as materialized (
    select x.id, coalesce(x.played_ts, x.played_at::timestamptz) as at, x.user_color, x.user_elo, x.opponent_elo,
           case
             when x.result = '1/2-1/2' then 'draw'
             when x.result = '1-0' then case x.user_color when 'white' then 'win' else 'loss' end
             when x.result = '0-1' then case x.user_color when 'black' then 'win' else 'loss' end
           end as outcome,
           c.kind, c.ply, c.epd, c.played
      from public.games x
      join public.game_exit_cache c on c.game_id = x.id and c.user_id = (select auth.uid())
     where x.user_id = (select auth.uid()) and x.user_color in (select color from colors)
  ), black as (
    select distinct p.epd
      from public.rep_position_cache p
      join public.repertoires r on r.id = p.repertoire_id
     where p.is_pos and r.color = 'black'
  ), rows_ as (
    select g.id, g.at, g.user_color, g.kind, g.ply, g.epd, g.played, g.outcome, g.user_elo, g.opponent_elo
      from g where g.kind is not null
    union all
    select g.id, g.at, g.user_color, 'gap', 1, p.epds[1], p.sans[1], g.outcome, g.user_elo, g.opponent_elo
      from g
      join public.game_positions p on p.game_id = g.id
     where g.kind is null and g.user_color = 'black' and p.sans[1] is not null
       and p.epds[1] in (select epd from black)
       and not exists (select 1 from black b where b.epd = p.epds[2])
  ), recent as (
    select count(*) >= 30 as enough from rows_ where rows_.at >= now() - interval '3 months'
  )
  select r.id, r.at, r.user_color, r.kind, r.ply, r.epd, r.played, r.outcome, r.user_elo, r.opponent_elo
    from rows_ r, recent
   where not recent.enough or r.at >= now() - interval '3 months';
$$;
revoke execute on function public.games_exit_rows() from public, anon;
grant execute on function public.games_exit_rows() to authenticated;

-- Las fugas: las 3 posiciones en las que te sales tú y las 3 jugadas del rival que no tienes que más puntos
-- cuestan. p_color y p_rep son filtros opcionales.
create or replace function public.games_leaks(p_color text default null, p_rep uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with base as materialized (
    select x.id, x.user_color as color, x.kind, x.ply, x.epd, x.played, x.outcome,
           case when x.kind = 'gap' then x.played else '' end as move,
           case when x.user_elo is null or x.opponent_elo is null then 0.5
                else 1 / (1 + power(10::numeric, (x.opponent_elo - x.user_elo) / 400.0)) end as expected
      from public.games_exit_rows() x
     where x.kind in ('mine', 'gap') and x.outcome is not null and x.played is not null
       and (p_color is null or x.user_color = p_color)
  ), cand as (
    -- Solo lo que llega al mínimo necesita saber de qué repertorio es.
    select b.kind, b.color, b.epd, b.move from base b group by 1, 2, 3, 4 having count(*) >= 5
  ), keys as materialized (
    select * from public.rep_key_positions()
  ), assigned as (
    select b.*, a.rep
      from base b
      join cand c on c.kind = b.kind and c.color = b.color and c.epd = b.epd and c.move = b.move
      join public.game_positions gp on gp.game_id = b.id
      left join lateral (
        select k.rep_id as rep
          from keys k
          join public.rep_position_cache p on p.repertoire_id = k.rep_id and p.epd = b.epd and p.is_pos
         where k.color = b.color and k.key_epd = any (gp.epds)
         order by array_position(gp.epds, k.key_epd) desc, k.rep_id
         limit 1
      ) a on true
  ), grp as (
    select a.kind, a.color, a.epd, min(a.ply) as ply, count(*) as games,
           mode() within group (order by a.played) as played,
           nullif(mode() within group (order by coalesce(a.rep::text, '')), '')::uuid as rep,
           count(*) filter (where a.outcome = 'win') as win,
           count(*) filter (where a.outcome = 'draw') as draw,
           count(*) filter (where a.outcome = 'loss') as loss,
           (sum(a.expected) - sum(case a.outcome when 'win' then 1 when 'draw' then 0.5 else 0 end))
             * count(*) / (count(*) + 10.0) as cost
      from assigned a
     where p_rep is null or a.rep = p_rep
     group by a.kind, a.color, a.epd, a.move
    having count(*) >= 5
  ), ranked as (
    select g.*, row_number() over (partition by g.kind order by g.cost desc, g.games desc, g.epd, g.played) as rn
      from grp g
     where g.cost > 0
       -- Sin repertorio solo se enseña si alguno de ese color tiene la posición (hace falta para abrirla).
       and (g.rep is not null or exists (
             select 1 from public.rep_position_cache p join public.repertoires r on r.id = p.repertoire_id
              where p.epd = g.epd and p.is_pos and r.color = g.color))
  )
  select jsonb_build_object(
    'mine', coalesce(jsonb_agg(j order by rn) filter (where kind = 'mine'), '[]'::jsonb),
    'gap', coalesce(jsonb_agg(j order by rn) filter (where kind = 'gap'), '[]'::jsonb))
    from (
      select k.kind, k.rn, jsonb_build_object(
               'rep', k.rep, 'rep_name', (select r.name from public.repertoires r where r.id = k.rep),
               'color', k.color, 'epd', k.epd, 'ply', k.ply, 'played', k.played,
               'games', k.games, 'win', k.win, 'draw', k.draw, 'loss', k.loss) as j
        from ranked k where k.rn <= 3
    ) t;
$$;
revoke execute on function public.games_leaks(text, uuid) from public, anon;
grant execute on function public.games_leaks(text, uuid) to authenticated;

-- Las cifras de cabecera de un solo color (games_overview solo da las de todas las partidas).
create or replace function public.games_head(p_color text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
           'games', count(*),
           'ac_pct', case when sum(my_ok) + sum(my_miss) > 0 then round(100.0 * sum(my_ok) / (sum(my_ok) + sum(my_miss))) end,
           'cob_pct', case when sum(opp_ok) + sum(opp_miss) > 0 then round(100.0 * sum(opp_ok) / (sum(opp_ok) + sum(opp_miss))) end,
           'lle', round(avg(exit_move), 1))
    from public.games_book_rows()
   where user_color = p_color;
$$;
revoke execute on function public.games_head(text) from public, anon;
grant execute on function public.games_head(text) to authenticated;

notify pgrst, 'reload schema';
