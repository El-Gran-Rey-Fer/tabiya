-- Aprendida a los 4 días: la posición cuenta como aprendida con el próximo repaso a 4 días o más
-- (antes 5). Con los plazos actuales, acertando siempre: 1, 2, 4, 7 días... así que es el tercer
-- acierto seguido en días distintos. Misma regla que LEARNED_DAYS en src/lib/srs.ts.
-- Solo cambia el umbral de rep_progress (lista de repertorios, Hoy) y de study_summary (Estadísticas).
-- Se puede repetir sin problema (or replace). Los permisos de ambas funciones no cambian.
create or replace function public.rep_progress(p_now timestamptz default now())
returns table (repertoire_id uuid, due integer, learned integer, learning integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with j as (
    select m.repertoire_id, mc.fsrs, mc.due as due_col, mc.successes, mc.seen_at
      from public.repertoire_moves m
      left join public.move_cards mc
        on mc.user_id = (select auth.uid()) and mc.epd = m.from_epd and mc.to_epd = m.to_epd
     where m.ours
  ), v as (
    select *, (seen_at is not null and (fsrs->>'last_review' is null or seen_at >= (fsrs->>'last_review')::timestamptz)) as seen_since
      from j
  ), s as (
    select repertoire_id,
           (not seen_since and (fsrs is null or fsrs = '{}'::jsonb or (fsrs->>'state')::int = 0 or coalesce(successes, 0) = 0)) as is_new,
           case when seen_since then due_col else coalesce((fsrs->>'due')::timestamptz, due_col) end as next_due,
           coalesce((fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 4, false) as is_learned
      from v
  )
  select repertoire_id,
         count(*) filter (where not is_new and next_due <= p_now)::integer,
         count(*) filter (where not is_new and is_learned)::integer,
         count(*) filter (where not is_new and not is_learned)::integer
    from s
   group by repertoire_id;
$$;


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
    'learned', (select count(*) from cards where (fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 4),
    'learning', (select count(*) from cards
                  where coalesce(successes, 0) > 0 and not ((fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 4)),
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

notify pgrst, 'reload schema';
