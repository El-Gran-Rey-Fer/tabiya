-- Estadísticas v3, pantalla de partidas (parte 2): qué estudiar, jugadas del rival sin cubrir y árbol de calor.
-- Todo se calcula aquí y a la app solo llegan las filas finales (pocas). Definiciones:
--   * Para estudiar (games_to_study): de las salidas donde te sales tú ('mine') o se sale el rival ('gap'),
--       las que cuentan según la regla de siempre de "lo importante": al menos 5 partidas y puntuación por
--       debajo de 0,5 (tablas = medio punto), de más a menos peso (partidas / 2 - ganadas - tablas / 2).
--       Máximo 3, más hasta 2 jugadas que fallas estudiando (por tasa de fallo, con al menos 2 intentos).
--   * Jugadas del rival sin cubrir (games_gaps): jugadas del rival que se repiten (2 o más partidas) donde
--       tu libro no tiene respuesta, de más a menos veces. Máximo 4.
--   * Árbol de calor (games_heat): cuántas partidas que se salieron del libro (tú o el rival) pasaron por
--       cada posición del repertorio. Las 800 con más partidas.
-- p_rep (opcional) limita todo a un repertorio. Solo añade o reemplaza funciones (repetible).

create or replace function public.games_to_study(p_color text, p_rep uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (
    select * from public.games_book_rows() where user_color = p_color and kind in ('mine', 'gap')
  ), rp as materialized (
    select * from public.rep_positions() where color = p_color and (p_rep is null or rep_id = p_rep)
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
revoke execute on function public.games_to_study(text, uuid) from public, anon;
grant execute on function public.games_to_study(text, uuid) to authenticated;

create or replace function public.games_gaps(p_color text, p_rep uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with gr as materialized (
    select * from public.games_book_rows() where user_color = p_color and kind = 'gap' and played is not null
  ), rp as materialized (
    select * from public.rep_positions() where color = p_color and (p_rep is null or rep_id = p_rep)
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
revoke execute on function public.games_gaps(text, uuid) from public, anon;
grant execute on function public.games_gaps(text, uuid) to authenticated;

create or replace function public.games_heat(p_rep uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with rep as (select r.id, r.color from public.repertoires r where r.id = p_rep),
  rp as materialized (select epd from public.rep_positions() where rep_id = p_rep),
  gr as materialized (
    select g.* from public.games_book_rows() g
     where g.kind in ('mine', 'gap') and g.user_color = (select color from rep) and g.epd in (select epd from rp)
  ), path as (
    -- Las posiciones que recorrió cada partida dentro del libro, de la entrada a la salida.
    select distinct gr.id, u.epd
      from gr
      join public.game_positions gp on gp.game_id = gr.id
     cross join lateral unnest(gp.epds[(gr.ply - (gr.my_ok + gr.opp_ok)):gr.ply]) as u(epd)
     where u.epd in (select epd from rp)
  ), n as (
    select epd, count(*) as n from path group by epd order by count(*) desc, epd limit 800
  )
  select jsonb_build_object(
    'total', (select count(*) from gr),
    'nodes', (select coalesce(jsonb_agg(jsonb_build_object('epd', n.epd, 'n', n.n) order by n.n desc, n.epd), '[]'::jsonb) from n)
  );
$$;
revoke execute on function public.games_heat(uuid) from public, anon;
grant execute on function public.games_heat(uuid) to authenticated;

notify pgrst, 'reload schema';
