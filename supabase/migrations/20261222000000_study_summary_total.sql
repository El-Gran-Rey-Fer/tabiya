-- Estadísticas, pestaña Estudio: study_summary añade 'total' (posiciones distintas de tu repertorio que
-- se estudian: ours y no no_study, respetando el filtro de repertorio) y 'unseen' (total menos aprendidas
-- y aprendiendo, nunca negativo). El resto de claves y los permisos no cambian. Repetible (or replace).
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
    'total', (select count(*) from (
               select distinct m.from_epd, m.to_epd from public.repertoire_moves m
                where m.ours and not m.no_study
                  and (coalesce(p_filters->>'repertoire', '') = '' or m.repertoire_id::text = p_filters->>'repertoire')) t),
    'unseen', greatest(
               (select count(*) from (
                 select distinct m.from_epd, m.to_epd from public.repertoire_moves m
                  where m.ours and not m.no_study
                    and (coalesce(p_filters->>'repertoire', '') = '' or m.repertoire_id::text = p_filters->>'repertoire')) t)
               - (select count(*) from cards where (fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 4)
               - (select count(*) from cards
                   where coalesce(successes, 0) > 0 and not ((fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 4)),
               0),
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
