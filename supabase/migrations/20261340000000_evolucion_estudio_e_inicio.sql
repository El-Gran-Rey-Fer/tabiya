-- Estadísticas (evolución y Estudio) y la sesión corta del Inicio. Mismas definiciones que 20261320 y 20261330:
-- posición clave, un solo repertorio por partida y salidas guardadas. Solo añade (funciones nuevas y un
-- índice) y se puede repetir. security invoker: cada uno ve solo sus partidas, repertorios y repasos.

-- Lo marcado "sin estudiar" es poco: con este índice se encuentra sin leer todas las jugadas.
create index if not exists repertoire_moves_no_study_idx on public.repertoire_moves (repertoire_id) where no_study;

-- "Partidas sin salirte tú": por mes (los 6 últimos), partidas y en cuántas no te saliste tú; en total
-- (rep null) y por repertorio. p_color: solo ese color.
create or replace function public.games_months(p_color text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with months as (
    select to_char(date_trunc('month', now()) - i * interval '1 month', 'YYYY-MM') as key from generate_series(0, 5) i
  ), colors as (
    select distinct r.color from public.repertoires r
  ), g as materialized (
    select x.id, coalesce(x.played_ts, x.played_at::timestamptz) as at, x.user_color as color, c.kind, c.epd
      from public.games x
      join public.game_exit_cache c on c.game_id = x.id and c.user_id = (select auth.uid())
     where x.user_id = (select auth.uid()) and x.user_color in (select color from colors)
       and (p_color is null or x.user_color = p_color)
       and coalesce(x.played_ts, x.played_at::timestamptz) >= date_trunc('month', now()) - interval '5 months'
  ), black as (
    select distinct p.epd
      from public.rep_position_cache p
      join public.repertoires r on r.id = p.repertoire_id
     where p.is_pos and r.color = 'black'
  ), rows_ as materialized (
    select g.id, g.at, g.color, g.kind, g.epd, gp.epds
      from g left join public.game_positions gp on gp.game_id = g.id
     where g.kind is not null
    union all
    -- El rival que se sale en la jugada 1 no tiene salida guardada (ver games_exit_rows).
    select g.id, g.at, g.color, 'gap', p.epds[1], p.epds
      from g
      join public.game_positions p on p.game_id = g.id
     where g.kind is null and g.color = 'black' and p.sans[1] is not null
       and p.epds[1] in (select epd from black)
       and not exists (select 1 from black b where b.epd = p.epds[2])
  ), keys as materialized (
    select * from public.rep_key_positions()
  ), pos as materialized (
    select k.rep_id, k.color, k.key_epd, p.epd
      from keys k join public.rep_position_cache p on p.repertoire_id = k.rep_id and p.is_pos
  ), assigned as materialized (
    select distinct on (r.id) r.id, pos.rep_id
      from rows_ r join pos on pos.epd = r.epd and pos.color = r.color and pos.key_epd = any (r.epds)
     order by r.id, array_position(r.epds, pos.key_epd) desc, pos.rep_id
  ), j as (
    select to_char(date_trunc('month', r.at), 'YYYY-MM') as key, a.rep_id, r.kind
      from rows_ r left join assigned a on a.id = r.id
  ), counted as (
    select null::uuid as rep, j.key, count(*) as games, count(*) filter (where j.kind <> 'mine') as ok from j group by j.key
    union all
    select j.rep_id, j.key, count(*), count(*) filter (where j.kind <> 'mine') from j where j.rep_id is not null group by j.rep_id, j.key
  )
  select jsonb_build_object(
    'keys', (select jsonb_agg(m.key order by m.key) from months m),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('rep', c.rep, 'key', c.key, 'games', c.games, 'ok', c.ok)), '[]'::jsonb)
               from counted c where c.key in (select key from months)));
$$;
revoke execute on function public.games_months(text) from public, anon;
grant execute on function public.games_months(text) to authenticated;

-- "Jugadas aprendidas" por mes (los 6 últimos), en número; en total (rep null) y por repertorio. Los meses
-- pasados se reconstruyen del historial (igual que study_evolution: tres aciertos seguidos en días distintos);
-- el mes en curso es el valor real de hoy.
create or replace function public.study_months(p_color text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with b as (
    select i,
           date_trunc('month', now()) - i * interval '1 month' + interval '1 month' as e,
           to_char(date_trunc('month', now()) - i * interval '1 month', 'YYYY-MM') as key
      from generate_series(0, 5) i
  ), mv as materialized (
    select distinct m.repertoire_id, m.from_epd, m.to_epd
      from public.repertoires r
      join public.repertoire_moves m on m.repertoire_id = r.id and m.ours and not m.no_study
     where p_color is null or r.color = p_color
  ), moves as materialized (
    select distinct from_epd, to_epd from mv
  ), rl as (
    select l.id, l.epd, coalesce(l.to_epd, u.to_epd) as to_epd, l.grade, l.reviewed_at
      from public.review_log l
      left join lateral (
        select min(m.to_epd) as to_epd from public.repertoire_moves m
         where l.to_epd is null and l.source <> 'game' and m.repertoire_id = l.repertoire_id and m.from_epd = l.epd and m.ours
        having count(distinct m.to_epd) = 1) u on true
     where l.user_id = (select auth.uid())
  ), r1 as (
    select rl.*,
           count(*) filter (where rl.grade = 'again') over (partition by rl.epd, rl.to_epd order by rl.reviewed_at, rl.id) as grp
      from rl where rl.to_epd is not null
  ), r2 as (
    select r1.*,
           lag(r1.reviewed_at::date) over (partition by r1.epd, r1.to_epd, r1.grp order by r1.reviewed_at, r1.id) as prev_day,
           lead(r1.reviewed_at) over (partition by r1.epd, r1.to_epd order by r1.reviewed_at, r1.id) as next_at
      from r1
  ), r3 as (
    select r2.*,
           sum(case when r2.grade <> 'again' and (r2.prev_day is null or r2.prev_day <> r2.reviewed_at::date) then 1 else 0 end)
             over (partition by r2.epd, r2.to_epd, r2.grp order by r2.reviewed_at, r2.id) as streak
      from r2
  ), learned_at as materialized (
    select b.key, r3.epd as from_epd, r3.to_epd
      from b join r3 on r3.reviewed_at < b.e and (r3.next_at is null or r3.next_at >= b.e)
     where b.i > 0 and r3.grade <> 'again' and r3.streak >= 3
    union
    select (select b.key from b where b.i = 0), c.epd, c.to_epd
      from public.move_cards c
     where c.user_id = (select auth.uid()) and (c.fsrs->>'state')::int = 2 and (c.fsrs->>'scheduled_days')::numeric >= 4
  ), counted as (
    select null::uuid as rep, la.key, count(*) as learned
      from learned_at la join moves x using (from_epd, to_epd) group by la.key
    union all
    select x.repertoire_id, la.key, count(*)
      from learned_at la join mv x using (from_epd, to_epd) group by x.repertoire_id, la.key
  )
  select jsonb_build_object(
    'keys', (select jsonb_agg(b.key order by b.key) from b),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('rep', c.rep, 'key', c.key, 'learned', c.learned)), '[]'::jsonb) from counted c));
$$;
revoke execute on function public.study_months(text) from public, anon;
grant execute on function public.study_months(text) to authenticated;

-- La tarjeta de Estudio de un solo color (study_overview solo da la de todo, y sumar repertorios repetiría las
-- jugadas compartidas).
create or replace function public.study_head(p_color text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mv as (
    select distinct m.from_epd, m.to_epd
      from public.repertoires r
      join public.repertoire_moves m on m.repertoire_id = r.id and m.ours and not m.no_study
     where r.color = p_color
  ), st as (
    select coalesce((c.fsrs->>'state')::int = 2 and (c.fsrs->>'scheduled_days')::numeric >= 4, false) as is_learned,
           coalesce(c.successes, 0) > 0 as seen
      from mv
      left join public.move_cards c on c.user_id = (select auth.uid()) and c.epd = mv.from_epd and c.to_epd = mv.to_epd
  ), ret as (
    select count(*) as n, count(*) filter (where l.grade <> 'again') as good
      from public.review_log l
      join public.repertoires r on r.id = l.repertoire_id and r.color = p_color
     where l.user_id = (select auth.uid()) and l.source <> 'game' and l.reviewed_at > now() - interval '30 days'
  )
  select jsonb_build_object(
    'total', count(*),
    'learned', count(*) filter (where st.is_learned),
    'learning', count(*) filter (where st.seen and not st.is_learned),
    'new', count(*) filter (where not st.seen and not st.is_learned),
    'due', 0,
    'ret_n', (select n from ret),
    'ret_pct', (select case when n >= 10 then round(100.0 * good / n) end from ret))
    from st;
$$;
revoke execute on function public.study_head(text) from public, anon;
grant execute on function public.study_head(text) to authenticated;

-- La sesión de hoy del Inicio.
--   done: posiciones distintas repasadas hoy estudiando (desde p_day_start, la medianoche del usuario).
--   items: hasta p_limit posiciones distintas, en este orden: 'fail' (las de urgent), 'frequent' (tocan hoy y
--     han salido en tus partidas de los últimos 3 meses, de más a menos) y 'pending' (el resto de las que tocan,
--     la más atrasada primero). reps: los repertorios donde se puede estudiar.
--   urgent: hasta 3 fugas en las que te sales tú (mismas reglas que games_leaks) sin acierto posterior al
--     último fallo. has_leaks: hay alguna fuga, acertada o no.
-- Nunca lo "sin estudiar" ni lo que cuelga de ello.
create or replace function public.today_session(p_day_start timestamptz, p_now timestamptz default now(), p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive
  reps as materialized (select r.id, r.color, r.name from public.repertoires r),
  -- Posiciones que cuelgan de una jugada "sin estudiar", por repertorio.
  excl(rep_id, epd) as (
    select m.repertoire_id, m.to_epd
      from reps r join public.repertoire_moves m on m.repertoire_id = r.id and m.no_study
    union
    select e.rep_id, m.to_epd
      from excl e join public.repertoire_moves m on m.repertoire_id = e.rep_id and m.from_epd = e.epd
  ),
  -- Misma regla de "toca" que rep_progress.
  cards as (
    select c.epd, c.to_epd,
           (c.seen_at is not null and (c.fsrs->>'last_review' is null or c.seen_at >= (c.fsrs->>'last_review')::timestamptz)) as seen_since,
           c.fsrs, c.due, c.successes
      from public.move_cards c
     where c.user_id = (select auth.uid())
  ),
  due as (
    select c.epd, c.to_epd, case when c.seen_since then c.due else coalesce((c.fsrs->>'due')::timestamptz, c.due) end as next_due
      from cards c
     where c.seen_since or not (c.fsrs is null or c.fsrs = '{}'::jsonb or (c.fsrs->>'state')::int = 0 or coalesce(c.successes, 0) = 0)
  ),
  due_pos as materialized (
    select d.epd, min(d.next_due) as due, array_agg(distinct r.id) as rep_ids
      from due d
      join public.repertoire_moves m on m.from_epd = d.epd and m.to_epd = d.to_epd and m.ours and not m.no_study
      join reps r on r.id = m.repertoire_id
     where d.next_due <= p_now
       and not exists (select 1 from excl e where e.rep_id = r.id and e.epd = d.epd)
     group by d.epd
  ),
  freq as (
    select e.epd, count(distinct g.id) as n
      from public.games g
      join public.game_positions p on p.game_id = g.id
     cross join lateral unnest(p.epds) e(epd)
      join due_pos d on d.epd = e.epd
     where g.user_id = (select auth.uid())
       and coalesce(g.played_ts, g.played_at::timestamptz) >= p_now - interval '3 months'
       and g.user_color = case when split_part(e.epd, ' ', 2) = 'w' then 'white' else 'black' end
     group by e.epd
  ),
  -- Las fugas en las que te sales tú, como en games_leaks.
  base as materialized (
    select x.id, x.played_at as at, x.user_color as color, x.ply, x.epd, x.played, x.outcome,
           case when x.user_elo is null or x.opponent_elo is null then 0.5
                else 1 / (1 + power(10::numeric, (x.opponent_elo - x.user_elo) / 400.0)) end as expected
      from public.games_exit_rows() x
     where x.kind = 'mine' and x.outcome is not null and x.played is not null
  ),
  cand as (select b.color, b.epd from base b group by 1, 2 having count(*) >= 5),
  keys as materialized (select * from public.rep_key_positions()),
  assigned as (
    select b.*, a.rep
      from base b
      join cand c on c.color = b.color and c.epd = b.epd
      join public.game_positions gp on gp.game_id = b.id
      left join lateral (
        select k.rep_id as rep
          from keys k
          join public.rep_position_cache p on p.repertoire_id = k.rep_id and p.epd = b.epd and p.is_pos
         where k.color = b.color and k.key_epd = any (gp.epds)
         order by array_position(gp.epds, k.key_epd) desc, k.rep_id
         limit 1
      ) a on true
  ),
  leaks as materialized (
    select a.color, a.epd, min(a.ply) as ply, count(*) as games, max(a.at) as last_at,
           mode() within group (order by a.played) as played,
           nullif(mode() within group (order by coalesce(a.rep::text, '')), '')::uuid as rep,
           count(*) filter (where a.outcome = 'win') as win,
           count(*) filter (where a.outcome = 'draw') as draw,
           count(*) filter (where a.outcome = 'loss') as loss,
           (sum(a.expected) - sum(case a.outcome when 'win' then 1 when 'draw' then 0.5 else 0 end))
             * count(*) / (count(*) + 10.0) as cost
      from assigned a
     group by a.color, a.epd
  ),
  -- Dónde se puede estudiar cada una.
  open_ as materialized (
    select l.*, (select array_agg(distinct r.id)
                   from reps r join public.repertoire_moves m on m.repertoire_id = r.id and m.from_epd = l.epd and m.ours and not m.no_study
                  where r.color = l.color and not exists (select 1 from excl e where e.rep_id = r.id and e.epd = l.epd)) as rep_ids
      from leaks l
     where l.cost > 0
  ),
  urgent as materialized (
    select o.*, row_number() over (order by o.cost desc, o.games desc, o.epd) as rn
      from open_ o
     where o.rep_ids is not null
       and not exists (select 1 from public.review_log v
                        where v.user_id = (select auth.uid()) and v.epd = o.epd and v.source <> 'game' and v.grade <> 'again'
                          and v.reviewed_at > o.last_at)
     order by o.cost desc, o.games desc, o.epd
     limit 3
  ),
  items as (
    select 0 as grp, u.rn::numeric as rank, null::timestamptz as due, u.epd,
           case when u.rep = any (u.rep_ids) then array[u.rep] else u.rep_ids end as rep_ids
      from urgent u
    union all
    select case when f.n is null then 2 else 1 end, coalesce(-f.n, 0), d.due, d.epd, d.rep_ids
      from due_pos d left join freq f on f.epd = d.epd
     where not exists (select 1 from urgent u where u.epd = d.epd)
  ),
  top as (
    select * from items order by grp, rank, due, epd limit greatest(0, least(coalesce(p_limit, 20), 200))
  )
  select jsonb_build_object(
    'done', (select count(distinct v.epd) from public.review_log v
              where v.user_id = (select auth.uid()) and v.source <> 'game' and v.reviewed_at >= p_day_start),
    'has_leaks', exists (select 1 from open_ o where o.rep_ids is not null),
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'epd', t.epd, 'kind', (array['fail', 'frequent', 'pending'])[t.grp + 1], 'reps', to_jsonb(t.rep_ids))
                order by t.grp, t.rank, t.due, t.epd), '[]'::jsonb) from top t),
    'urgent', (select coalesce(jsonb_agg(jsonb_build_object(
                'rep', u.rep, 'rep_name', (select r.name from reps r where r.id = u.rep),
                'color', u.color, 'epd', u.epd, 'ply', u.ply, 'played', u.played,
                'games', u.games, 'win', u.win, 'draw', u.draw, 'loss', u.loss) order by u.rn), '[]'::jsonb) from urgent u));
$$;
revoke execute on function public.today_session(timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.today_session(timestamptz, timestamptz, integer) to authenticated;

notify pgrst, 'reload schema';
