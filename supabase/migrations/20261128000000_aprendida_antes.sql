-- Aprendida antes: con el próximo repaso a 5 días o más (el tercer acierto
-- seguido en días distintos), no a 7 (cuatro aciertos, más de una semana).
-- Misma regla que LEARNED_DAYS en src/lib/srs.ts. Solo cambia el umbral.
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
           coalesce((fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 5, false) as is_learned
      from v
  )
  select repertoire_id,
         count(*) filter (where not is_new and next_due <= p_now)::integer,
         count(*) filter (where not is_new and is_learned)::integer,
         count(*) filter (where not is_new and not is_learned)::integer
    from s
   group by repertoire_id;
$$;
