-- Lo que ves con la flecha estudiando cuenta: se guarda cuándo lo viste.
-- No lo da por aprendido (no es un acierto ni va al historial), pero ya no es
-- nuevo: en cualquier dispositivo te lo pregunta sin flecha. Si después lo
-- fallas, vuelve a salir con flecha (el intento es posterior a la vista).
alter table public.move_cards add column seen_at timestamptz;

-- save_move_review con la fecha de la vista. Se sustituye (no se añade otra
-- versión) para que la API no dude entre dos; la app anterior la sigue
-- llamando igual, sin p_seen_at, y la fecha guardada se conserva.
drop function public.save_move_review(text, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, uuid, text, text, integer, text, text);
create function public.save_move_review(
  p_epd text, p_to text, p_fsrs jsonb, p_due timestamptz,
  p_successes integer, p_failures integer, p_streak integer,
  p_reviewed_at timestamptz,
  rep uuid default null, p_log_id uuid default null, p_grade text default null, p_source text default null,
  p_response_ms integer default null, p_device text default null, p_played text default null,
  p_seen_at timestamptz default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.move_cards as c (epd, to_epd, fsrs, due, successes, failures, streak, updated_at, seen_at)
  values (p_epd, p_to, p_fsrs, p_due, p_successes, p_failures, p_streak, p_reviewed_at, p_seen_at)
  on conflict (user_id, epd, to_epd) do update
     set fsrs = excluded.fsrs, due = excluded.due, successes = excluded.successes,
         failures = excluded.failures, streak = excluded.streak, updated_at = excluded.updated_at,
         seen_at = coalesce(excluded.seen_at, c.seen_at)
   where c.updated_at <= excluded.updated_at;

  if rep is not null and exists (select 1 from public.repertoires where id = rep) then
    insert into public.rep_activity as a (repertoire_id, studied_at)
    values (rep, p_reviewed_at)
    on conflict (user_id, repertoire_id) do update
       set studied_at = excluded.studied_at
     where a.studied_at < excluded.studied_at;
  end if;

  if p_log_id is not null and rep is not null then
    insert into public.review_log (id, repertoire_id, epd, to_epd, played, grade, source, response_ms, device_id, reviewed_at)
    values (p_log_id, rep, p_epd, p_to, p_played, p_grade, p_source, p_response_ms, p_device, p_reviewed_at)
    on conflict (id) do nothing;
  end if;
end;
$$;
revoke execute on function public.save_move_review(text, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, uuid, text, text, integer, text, text, timestamptz) from public, anon;
grant execute on function public.save_move_review(text, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, uuid, text, text, integer, text, text, timestamptz) to authenticated;

-- Progreso: lo visto después de su último intento no es nuevo (cuenta como
-- aprendiendo) y toca cuando diga su plazo. Mismas reglas que src/lib/srs.ts.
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
           coalesce((fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 7, false) as is_learned
      from v
  )
  select repertoire_id,
         count(*) filter (where not is_new and next_due <= p_now)::integer,
         count(*) filter (where not is_new and is_learned)::integer,
         count(*) filter (where not is_new and not is_learned)::integer
    from s
   group by repertoire_id;
$$;
