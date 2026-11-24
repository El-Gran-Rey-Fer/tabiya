-- Estadísticas globales (sección Estadísticas): todo calculado en el servidor
-- sobre todas tus partidas, con filtros. Temporada de julio a junio
-- (2025 = 2025-26). Solo lee, con tus permisos.

create function public.stats_summary(p_filters jsonb default '{}'::jsonb)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with g as (
    select x.*,
           case when extract(month from x.played_at) >= 7 then extract(year from x.played_at)::int
                else extract(year from x.played_at)::int - 1 end as season
      from public.my_games() x
  ), f as (
    select * from g
     where (coalesce(p_filters->>'account', '') = '' or account = p_filters->>'account')
       and (coalesce(p_filters->>'speed', '') = '' or speed = p_filters->>'speed')
       and (coalesce(p_filters->>'source', '') = '' or source = p_filters->>'source')
       and (coalesce(p_filters->>'season', '') = '' or season::text = p_filters->>'season')
  ), spots as (
    -- Posiciones donde se sale el libro: cuántas veces, qué se jugó más, qué dice el libro y cómo acabaron.
    select kind, repertoire_id, epd, min(ply) as ply, count(*) as games,
           mode() within group (order by played) as played, (array_agg(expected))[1] as expected,
           count(*) filter (where outcome = 'win') as win, count(*) filter (where outcome = 'draw') as draw,
           count(*) filter (where outcome = 'loss') as loss, max(played_at) as last
      from f where kind in ('mine', 'gap') group by kind, repertoire_id, epd
  )
  select jsonb_build_object(
    'total', (select jsonb_build_object('games', count(*), 'win', count(*) filter (where outcome = 'win'),
                'draw', count(*) filter (where outcome = 'draw'), 'loss', count(*) filter (where outcome = 'loss'),
                'elo', round(avg(opponent_elo)), 'mine', count(*) filter (where kind = 'mine'),
                'gap', count(*) filter (where kind = 'gap'), 'book', round(avg(book_plies)::numeric, 1)) from f),
    'byColor', (select coalesce(jsonb_agg(r order by r.key), '[]'::jsonb) from (
                 select user_color as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss
                   from f where user_color is not null group by user_color) r),
    'bySpeed', (select coalesce(jsonb_agg(r order by r.games desc), '[]'::jsonb) from (
                 select speed as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss
                   from f where speed is not null group by speed) r),
    'bySeason', (select coalesce(jsonb_agg(r order by r.key desc), '[]'::jsonb) from (
                 select season as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss,
                        round(100.0 * count(*) filter (where kind = 'mine') / nullif(count(*) filter (where kind is not null), 0)) as mine_pct
                   from f where season is not null group by season) r),
    'byRep', (select coalesce(jsonb_agg(r order by r.games desc), '[]'::jsonb) from (
                 select repertoire_id as key, count(*) as games, count(*) filter (where outcome = 'win') as win,
                        count(*) filter (where outcome = 'draw') as draw, count(*) filter (where outcome = 'loss') as loss,
                        count(*) filter (where kind = 'mine') as mine, round(avg(book_plies)::numeric, 1) as book
                   from f where repertoire_id is not null group by repertoire_id) r),
    'mine', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'mine' order by games desc, last desc limit 12) r),
    'gaps', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select * from spots where kind = 'gap' order by games desc, last desc limit 12) r),
    'seasons', (select coalesce(jsonb_agg(distinct season order by season desc), '[]'::jsonb) from g where season is not null)
  );
$$;
revoke execute on function public.stats_summary(jsonb) from public, anon;
grant execute on function public.stats_summary(jsonb) to authenticated;

-- Tu estudio: repasos de las últimas 12 semanas y jugadas aprendidas o aprendiendo
-- (mismas reglas que la app: aprendida = en repaso y con el siguiente a 5 días o más).
create function public.study_summary()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'weeks', (select coalesce(jsonb_agg(r order by r.week), '[]'::jsonb) from (
               select date_trunc('week', reviewed_at)::date as week, count(*) as reviews,
                      count(*) filter (where grade <> 'again') as good
                 from public.review_log
                where user_id = (select auth.uid()) and reviewed_at > now() - interval '12 weeks'
                group by 1) r),
    'learned', (select count(*) from public.move_cards where user_id = (select auth.uid())
                  and (fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 5),
    'learning', (select count(*) from public.move_cards where user_id = (select auth.uid())
                  and coalesce(successes, 0) > 0 and not ((fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 5))
  );
$$;
revoke execute on function public.study_summary() from public, anon;
grant execute on function public.study_summary() to authenticated;
