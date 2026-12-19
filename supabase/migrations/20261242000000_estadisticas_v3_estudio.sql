-- Estadísticas v3, pantalla Estudio: todo el cálculo en el servidor. A la app solo llegan números finales.
--
--   * rep_branch_map(p_rep): a qué rama pertenece cada posición de un repertorio. Una rama es una posición
--     con nombre propio (branch_names); cada posición es de la rama con nombre más cercana en su camino más
--     corto desde la raíz. branch_epd es null si ninguna rama con nombre llega hasta ella ("resto").
--   * study_overview(): cabecera (Dominado, Retención de los últimos 30 días, por repasar, nuevas) y una
--     fila por repertorio con lo mismo. Misma regla de "aprendida" que rep_progress y study_summary.
--   * study_evolution(p_period): dominado y retención por mes (8) o trimestre (4), en global (rep null) y por
--     repertorio. El dominado de los periodos pasados se reconstruye de review_log: una jugada cuenta como
--     dominada si su último repaso de ese momento llevaba tres aciertos seguidos en días distintos (la misma
--     regla que "aprendida a 4 días"). El último punto es siempre el valor real de hoy.
--   * study_branches(p_color): por rama, jugadas aprendidas, aprendiendo y sin empezar.
-- Solo añade o reemplaza funciones (repetible). security invoker: cada uno ve solo lo suyo (auth.uid() y RLS).

create or replace function public.rep_branch_map(p_rep uuid)
returns table (epd text, branch_epd text, depth integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with recursive
  mv as (select m.from_epd, m.to_epd from public.repertoire_moves m where m.repertoire_id = p_rep),
  root as (select r.root_epd as epd from public.repertoires r where r.id = p_rep),
  bfs(epd, depth) as (
    select r.epd, 0 from root r
    union
    select m.to_epd, b.depth + 1 from bfs b join mv m on m.from_epd = b.epd where b.depth < 150
  ),
  d as (select b.epd, min(b.depth) as depth from bfs b group by b.epd),
  -- Solo las jugadas del camino más corto: una posición hereda la rama del camino por el que se llega antes.
  sp as (
    select m.from_epd, m.to_epd from mv m
      join d a on a.epd = m.from_epd
      join d b on b.epd = m.to_epd and b.depth = a.depth + 1
  ),
  br(epd, branch_epd) as (
    select r.epd, (select n.epd from public.branch_names n where n.repertoire_id = p_rep and n.epd = r.epd) from root r
    union
    select sp.to_epd, coalesce(n.epd, b.branch_epd)
      from br b
      join sp on sp.from_epd = b.epd
      left join public.branch_names n on n.repertoire_id = p_rep and n.epd = sp.to_epd
  )
  select distinct on (br.epd) br.epd, br.branch_epd, d.depth
    from br join d on d.epd = br.epd
   order by br.epd, br.branch_epd nulls last;
$$;
revoke execute on function public.rep_branch_map(uuid) from public, anon;
grant execute on function public.rep_branch_map(uuid) to authenticated;

-- Cabecera de Estudio y una fila por repertorio.
create or replace function public.study_overview()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mv as (
    select distinct m.repertoire_id, m.from_epd, m.to_epd
      from public.repertoire_moves m where m.ours and not m.no_study
  ), st as (
    select mv.repertoire_id, mv.from_epd, mv.to_epd,
           coalesce((c.fsrs->>'state')::int = 2 and (c.fsrs->>'scheduled_days')::numeric >= 4, false) as is_learned,
           coalesce(c.successes, 0) > 0 as seen
      from mv
      left join public.move_cards c on c.user_id = (select auth.uid()) and c.epd = mv.from_epd and c.to_epd = mv.to_epd
  ), ret as (
    select l.repertoire_id, count(*) as n, count(*) filter (where l.grade <> 'again') as good
      from public.review_log l
     where l.user_id = (select auth.uid()) and l.source <> 'game' and l.reviewed_at > now() - interval '30 days'
     group by rollup (l.repertoire_id)
  ), due as (
    select p.repertoire_id, p.due from public.rep_progress(now()) p
  ), per_rep as (
    select r.id, r.name, r.color,
           count(st.*) as total,
           count(*) filter (where st.is_learned) as learned,
           count(*) filter (where st.seen and not st.is_learned) as learning
      from public.repertoires r
      left join st on st.repertoire_id = r.id
     group by r.id, r.name, r.color
  ), glob as (
    select count(*) as total, count(*) filter (where is_learned) as learned,
           count(*) filter (where seen and not is_learned) as learning
      from (select from_epd, to_epd, bool_or(is_learned) as is_learned, bool_or(seen) as seen
              from st group by from_epd, to_epd) g
  )
  select jsonb_build_object(
    'global', (select jsonb_build_object(
        'total', g.total, 'learned', g.learned, 'learning', g.learning,
        'new', greatest(g.total - g.learned - g.learning, 0),
        'due', coalesce((select sum(d.due) from due d), 0),
        'ret_n', coalesce((select r.n from ret r where r.repertoire_id is null), 0),
        'ret_pct', (select case when r.n >= 10 then round(100.0 * r.good / r.n) end from ret r where r.repertoire_id is null))
      from glob g),
    'reps', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'color', p.color, 'total', p.total, 'learned', p.learned, 'learning', p.learning,
        'new', greatest(p.total - p.learned - p.learning, 0),
        'due', coalesce((select d.due from due d where d.repertoire_id = p.id), 0),
        'ret_n', coalesce(r.n, 0),
        'ret_pct', case when r.n >= 10 then round(100.0 * r.good / r.n) end) order by p.name), '[]'::jsonb)
      from per_rep p left join ret r on r.repertoire_id = p.id)
  );
$$;
revoke execute on function public.study_overview() from public, anon;
grant execute on function public.study_overview() to authenticated;

-- Evolución del dominio y de la retención.
create or replace function public.study_evolution(p_period text default 'month')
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
    select i,
           date_trunc((select unit from per), now()) - i * (select step from per) as s,
           date_trunc((select unit from per), now()) - i * (select step from per) + (select step from per) as e,
           case when p_period = 'quarter'
                then to_char(date_trunc('quarter', now()) - i * interval '3 months', 'YYYY') || '-' ||
                     extract(quarter from date_trunc('quarter', now()) - i * interval '3 months')::int
                else to_char(date_trunc('month', now()) - i * interval '1 month', 'YYYY-MM') end as key
      from generate_series(0, (select n from per) - 1) i
  ), mv as (
    select distinct m.repertoire_id, m.from_epd, m.to_epd
      from public.repertoire_moves m where m.ours and not m.no_study
  ), rl as (
    -- Repasos con la jugada resuelta (los antiguos sin to_epd, solo si solo hay una jugada posible).
    select l.id, l.epd, coalesce(l.to_epd, u.to_epd) as to_epd, l.grade, l.source, l.repertoire_id, l.reviewed_at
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
  ), learned_at as (
    -- Jugadas dominadas al final de cada periodo (la última revisión de ese momento).
    select b.key, r3.epd, r3.to_epd
      from b join r3 on r3.reviewed_at < b.e and (r3.next_at is null or r3.next_at >= b.e)
     where r3.grade <> 'again' and r3.streak >= 3
  ), live as (
    select mv.repertoire_id, mv.from_epd, mv.to_epd,
           coalesce((c.fsrs->>'state')::int = 2 and (c.fsrs->>'scheduled_days')::numeric >= 4, false) as is_learned
      from mv left join public.move_cards c on c.user_id = (select auth.uid()) and c.epd = mv.from_epd and c.to_epd = mv.to_epd
  ), totals as (
    select repertoire_id, count(*) as total, count(*) filter (where is_learned) as learned from live group by repertoire_id
    union all
    select null::uuid, count(*), count(*) filter (where il) from (select from_epd, to_epd, bool_or(is_learned) as il from live group by from_epd, to_epd) g
  ), dom as (
    select b.key, t.repertoire_id as rep, t.total,
           case when b.i = 0 then t.learned
                when t.repertoire_id is null then (select count(distinct (la.epd, la.to_epd)) from learned_at la where la.key = b.key)
                else (select count(distinct (la.epd, la.to_epd)) from learned_at la
                       join mv x on x.repertoire_id = t.repertoire_id and x.from_epd = la.epd and x.to_epd = la.to_epd
                      where la.key = b.key) end as learned
      from b cross join totals t
  ), rets as (
    select b.key, v.rep, count(*) as n, count(*) filter (where x.grade <> 'again') as good
      from b
      join lateral (
        select l.repertoire_id, l.grade from public.review_log l
         where l.user_id = (select auth.uid()) and l.source <> 'game' and l.reviewed_at >= b.s and l.reviewed_at < b.e) x on true
     cross join lateral (values (x.repertoire_id), (null::uuid)) as v(rep)
     group by b.key, v.rep
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rep', d.rep, 'key', d.key,
           'dom_pct', case when d.total > 0 then least(100, round(100.0 * d.learned / d.total)) end,
           'ret_n', coalesce(r.n, 0),
           'ret_pct', case when r.n >= 5 then round(100.0 * r.good / r.n) end)
         order by d.rep nulls first, d.key), '[]'::jsonb)
    from dom d left join rets r on r.key = d.key and r.rep is not distinct from d.rep;
$$;
revoke execute on function public.study_evolution(text) from public, anon;
grant execute on function public.study_evolution(text) to authenticated;

-- Por rama (de los repertorios de un color): jugadas aprendidas, aprendiendo y sin empezar.
create or replace function public.study_branches(p_color text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with mv as (
    select distinct m.repertoire_id, m.from_epd, m.to_epd
      from public.repertoire_moves m
      join public.repertoires r on r.id = m.repertoire_id and r.color = p_color
     where m.ours and not m.no_study
  ), st as (
    select mv.repertoire_id, mv.from_epd,
           coalesce((c.fsrs->>'state')::int = 2 and (c.fsrs->>'scheduled_days')::numeric >= 4, false) as is_learned,
           coalesce(c.successes, 0) > 0 as seen
      from mv
      left join public.move_cards c on c.user_id = (select auth.uid()) and c.epd = mv.from_epd and c.to_epd = mv.to_epd
  ), j as (
    select r.id as rep_id, r.name as rep_name, bm.branch_epd, s.is_learned, s.seen
      from public.repertoires r
      cross join lateral public.rep_branch_map(r.id) bm
      join st s on s.repertoire_id = r.id and s.from_epd = bm.epd
     where r.color = p_color
  ), g as (
    select j.rep_id, j.rep_name, j.branch_epd,
           count(*) as total,
           count(*) filter (where j.is_learned) as learned,
           count(*) filter (where j.seen and not j.is_learned) as learning
      from j group by j.rep_id, j.rep_name, j.branch_epd
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'rep', x.rep_id, 'rep_name', x.rep_name, 'epd', x.branch_epd,
           'name', (select n.name from public.branch_names n where n.repertoire_id = x.rep_id and n.epd = x.branch_epd),
           'total', x.total, 'learned', x.learned, 'learning', x.learning,
           'new', greatest(x.total - x.learned - x.learning, 0)) order by x.total desc, x.rep_name), '[]'::jsonb)
    from (select * from g order by total desc, rep_name limit 30) x;
$$;
revoke execute on function public.study_branches(text) from public, anon;
grant execute on function public.study_branches(text) to authenticated;

notify pgrst, 'reload schema';
