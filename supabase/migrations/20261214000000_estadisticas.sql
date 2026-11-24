-- Estadísticas: un solo cálculo, en el servidor, para todos tus repertorios y para cada
-- uno de ellos. El repertorio es un filtro más (junto a cuenta, ritmo, fuente y temporada):
-- la pantalla de Estadísticas y la de cada repertorio piden lo mismo y lo enseñan igual.
-- La temporada va de julio a junio (2025 = 2025-26). Solo lee, con tus permisos.
--
-- Filtros (p_filters): account, speed, source ('lichess' o 'pgn'), season (año en que
-- empieza), repertoire (id).
--
-- Se puede repetir sin problema (or replace): en staging se marcan como no aplicadas las
-- migraciones de otras ramas y vuelven a ejecutarse.

-- Las partidas que cuentan, con el filtro aplicado y su temporada.
create or replace function public.stats_games(p_filters jsonb default '{}'::jsonb)
returns table (
  id uuid, played_at date, speed text, user_color text, account text, opponent_elo integer, source text,
  repertoire_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer,
  outcome text, season integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select x.id, x.played_at, x.speed, x.user_color, x.account, x.opponent_elo, x.source,
         x.repertoire_id, x.kind, x.ply, x.epd, x.expected, x.played, x.book_plies, x.outcome, x.season
    from (
      select g.*,
             case when g.played_at is null then null
                  when extract(month from g.played_at) >= 7 then extract(year from g.played_at)::int
                  else extract(year from g.played_at)::int - 1 end as season
        from public.my_games() g
    ) x
   where (coalesce(p_filters->>'account', '') = '' or x.account = p_filters->>'account')
     and (coalesce(p_filters->>'speed', '') = '' or x.speed = p_filters->>'speed')
     and (coalesce(p_filters->>'source', '') = '' or x.source = p_filters->>'source')
     and (coalesce(p_filters->>'repertoire', '') = '' or x.repertoire_id::text = p_filters->>'repertoire')
     and (coalesce(p_filters->>'season', '') = '' or x.season::text = p_filters->>'season');
$$;

-- Todo lo que enseña la pantalla, menos la evolución y el estudio (abajo).
create or replace function public.stats_summary(p_filters jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with f as (select * from public.stats_games(p_filters)),
  per_played as (
    -- Una fila por posición y jugada: lo que se jugó donde te sales, donde se sale el rival o donde se acaba tu libro.
    select kind, repertoire_id, epd, played, min(ply) as ply, count(*) as games,
           count(*) filter (where outcome = 'win') as win, count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss, max(played_at) as last,
           (array_agg(coalesce(to_jsonb(expected), '[]'::jsonb) order by played_at desc nulls last))[1] as expected
      from f where kind in ('mine', 'gap', 'end') group by kind, repertoire_id, epd, played
  ), opening_groups as (
    select repertoire_id, epd, count(*) as games, count(*) filter (where outcome = 'win') as win,
           count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss,
           coalesce(sum(opponent_elo), 0) as elo_sum, count(opponent_elo) as elo_n,
           row_number() over (order by count(*) desc, repertoire_id, epd) as rn
      from f where kind is not null group by repertoire_id, epd
  ), spots as (
    -- Donde te sales tú o se acaba tu libro: una fila por posición, con lo jugado y cuántas veces.
    select kind, repertoire_id, epd, min(ply) as ply, sum(games)::int as games, sum(win)::int as win,
           sum(draw)::int as draw, sum(loss)::int as loss, max(last) as last, (array_agg(expected order by last desc nulls last))[1] as expected,
           coalesce(jsonb_object_agg(played, games) filter (where played is not null), '{}'::jsonb) as played
      from per_played where kind in ('mine', 'end') group by kind, repertoire_id, epd
    union all
    -- Donde se sale el rival: una fila por jugada suya, lo que te falta en el libro.
    select kind, repertoire_id, epd, ply, games::int, win::int, draw::int, loss::int, last, expected,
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
    'byRep', (select coalesce(jsonb_agg(r order by r.games desc), '[]'::jsonb) from (
                 select repertoire_id as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss,
                        count(*) filter (where kind = 'mine') as mine, coalesce(sum(book_plies), 0) as book_plies
                   from f where repertoire_id is not null group by repertoire_id) r),
    'mine', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'mine' order by games desc, last desc nulls last limit 100) r),
    'gaps', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'gap' order by games desc, last desc nulls last limit 100) r),
    'ends', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'end' order by games desc, last desc nulls last limit 100) r),
    -- Cuántas posiciones hay en cada lista (las listas llevan las 100 más repetidas).
    'counts', (select jsonb_build_object('mine', count(*) filter (where kind = 'mine'), 'gaps', count(*) filter (where kind = 'gap'),
                                         'ends', count(*) filter (where kind = 'end')) from spots),
    -- Para poner nombre a la apertura de cada partida (el nombre sale del árbol del repertorio, en la app).
    'openings', (select coalesce(jsonb_agg(to_jsonb(r) - 'rn'), '[]'::jsonb) from opening_groups r where rn <= 1500),
    'openings_other', (select jsonb_build_object('games', coalesce(sum(games), 0), 'win', coalesce(sum(win), 0), 'draw', coalesce(sum(draw), 0),
                              'loss', coalesce(sum(loss), 0), 'elo_sum', coalesce(sum(elo_sum), 0), 'elo_n', coalesce(sum(elo_n), 0))
                         from opening_groups where rn > 1500),
    'seasons', (select coalesce(jsonb_agg(distinct season order by season desc), '[]'::jsonb)
                  from public.stats_games(p_filters - 'season') where season is not null)
  );
$$;

-- Evolución en el tiempo, por trimestre, temporada (julio a junio) o año. No lleva el filtro de
-- temporada: se compara precisamente a lo largo del tiempo.
create or replace function public.stats_progress(p_filters jsonb default '{}'::jsonb, p_period text default 'season')
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with g as (
    select x.*, extract(year from x.played_at)::int as y, extract(month from x.played_at)::int as m
      from public.stats_games(p_filters - 'season') x
     where x.kind is not null and x.played_at is not null
  ), k as (
    select g.*,
           case p_period
             when 'year' then y::text
             when 'quarter' then y::text || '-' || ((m + 2) / 3)::text
             else (case when m >= 7 then y else y - 1 end)::text
           end as key
      from g
  )
  select coalesce(jsonb_agg(r order by r.key), '[]'::jsonb) from (
    select key,
           count(*) as games,
           round(100.0 * count(*) filter (where kind = 'mine') / count(*)) as mine_pct,
           avg(book_plies)::numeric as book_plies,
           count(*) filter (where outcome = 'win') as win, count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss
      from k group by key
  ) r;
$$;

-- Tu estudio: repasos de las últimas 12 semanas, jugadas aprendidas o aprendiendo (mismas reglas que la
-- app: aprendida = en repaso y con el siguiente a 5 días o más) y las que más te cuestan. Con el filtro
-- de repertorio, solo las jugadas tuyas de ese repertorio.
create or replace function public.study_summary(p_filters jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with cards as (
    select c.*
      from public.move_cards c
     where c.user_id = (select auth.uid())
       and (coalesce(p_filters->>'repertoire', '') = '' or exists (
             select 1 from public.repertoire_moves m
              where m.repertoire_id::text = p_filters->>'repertoire' and m.ours
                and m.from_epd = c.epd and m.to_epd = c.to_epd))
  )
  select jsonb_build_object(
    'weeks', (select coalesce(jsonb_agg(r order by r.week), '[]'::jsonb) from (
               select date_trunc('week', reviewed_at)::date as week, count(*) as reviews,
                      count(*) filter (where grade <> 'again') as good
                 from public.review_log
                where user_id = (select auth.uid()) and reviewed_at > now() - interval '12 weeks'
                  and (coalesce(p_filters->>'repertoire', '') = '' or repertoire_id::text = p_filters->>'repertoire')
                group by 1) r),
    'learned', (select count(*) from cards where (fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 5),
    'learning', (select count(*) from cards
                  where coalesce(successes, 0) > 0 and not ((fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 5)),
    'hardest', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (
                 select c.epd, c.to_epd, c.failures, c.successes + c.failures as attempts, m.san, m.repertoire_id, rep.color
                   from cards c
                   join lateral (
                     select x.san, x.repertoire_id from public.repertoire_moves x
                      where x.from_epd = c.epd and x.to_epd = c.to_epd and x.ours
                        and (coalesce(p_filters->>'repertoire', '') = '' or x.repertoire_id::text = p_filters->>'repertoire')
                      order by x.repertoire_id limit 1) m on true
                   join public.repertoires rep on rep.id = m.repertoire_id
                  where c.successes + c.failures >= 2 and c.failures > 0
                  order by c.failures::numeric / (c.successes + c.failures) desc, c.successes + c.failures desc
                  limit 10) r)
  );
$$;

revoke execute on function public.stats_games(jsonb) from public, anon;
grant execute on function public.stats_games(jsonb) to authenticated;
revoke execute on function public.stats_summary(jsonb) from public, anon;
grant execute on function public.stats_summary(jsonb) to authenticated;
revoke execute on function public.stats_progress(jsonb, text) from public, anon;
grant execute on function public.stats_progress(jsonb, text) to authenticated;
revoke execute on function public.study_summary(jsonb) from public, anon;
grant execute on function public.study_summary(jsonb) to authenticated;

-- Que la API vea las funciones nada más crearlas.
notify pgrst, 'reload schema';
