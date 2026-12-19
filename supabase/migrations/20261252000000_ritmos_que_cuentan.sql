-- Ritmos que cuentan. Se procesan TODAS las partidas (también bullet) y el ajuste de ritmos filtra al CONTAR,
-- así cambiarlo no obliga a reprocesar. Solo añade y se puede repetir.
--   * review_log.game_speed: ritmo de la partida (solo repasos de partida; null = antiguo, cuenta siempre
--     hasta que el reprocesado le ponga ritmo).
--   * save_move_review recibe p_game_speed y, si el repaso ya existe sin ritmo, se lo pone (el reprocesado
--     repite los mismos ids). Se sustituye la función (no se añade otra versión).
--   * counted_game_speeds(): los ritmos elegidos en Ajustes (user_settings), o todos menos bullet.
--   * move_review_totals y move_review_totals_for solo suman las partidas de esos ritmos.

alter table public.review_log add column if not exists game_speed text;

-- Poner el ritmo a un repaso tuyo que no lo tenía (solo esa columna).
grant update (game_speed) on public.review_log to authenticated;
drop policy if exists "etiquetar mis repasos de partida" on public.review_log;
create policy "etiquetar mis repasos de partida" on public.review_log for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop function if exists public.save_move_review(text, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, uuid, text, text, integer, text, text, timestamptz);
create or replace function public.save_move_review(
  p_epd text, p_to text, p_fsrs jsonb, p_due timestamptz,
  p_successes integer, p_failures integer, p_streak integer,
  p_reviewed_at timestamptz,
  rep uuid default null, p_log_id uuid default null, p_grade text default null, p_source text default null,
  p_response_ms integer default null, p_device text default null, p_played text default null,
  p_seen_at timestamptz default null, p_game_speed text default null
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
    insert into public.review_log as l (id, repertoire_id, epd, to_epd, played, grade, source, response_ms, device_id, reviewed_at, game_speed)
    values (p_log_id, rep, p_epd, p_to, p_played, p_grade, p_source, p_response_ms, p_device, p_reviewed_at, p_game_speed)
    on conflict (id) do update set game_speed = excluded.game_speed
     where l.game_speed is null and excluded.game_speed is not null;
  end if;
end;
$$;
revoke execute on function public.save_move_review(text, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, uuid, text, text, integer, text, text, timestamptz, text) from public, anon;
grant execute on function public.save_move_review(text, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, uuid, text, text, integer, text, text, timestamptz, text) to authenticated;

-- Ritmos que cuentan: los de Ajustes (tabiya-ajustes-estudio.countedSpeeds), o todos menos bullet.
create or replace function public.counted_game_speeds()
returns text[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (select array(select jsonb_array_elements_text(((u.data ->> 'tabiya-ajustes-estudio')::jsonb) -> 'countedSpeeds'))
       from public.user_settings u
      where u.user_id = (select auth.uid())
        and jsonb_typeof(((u.data ->> 'tabiya-ajustes-estudio')::jsonb) -> 'countedSpeeds') = 'array'),
    array['blitz', 'rapid', 'classical', 'correspondence']);
$$;
revoke execute on function public.counted_game_speeds() from public, anon;
grant execute on function public.counted_game_speeds() to authenticated;

-- Totales por jugada: las partidas solo suman si su ritmo cuenta (o aún no tiene ritmo).
create or replace function public.move_review_totals()
returns table (epd text, to_epd text, study_ok integer, study_fail integer, game_ok integer, game_fail integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with r as (
    select l.epd,
           coalesce(l.to_epd, u.to_epd) as to_epd,
           l.source, l.grade
      from public.review_log l
      left join lateral (
        select min(m.to_epd) as to_epd
          from public.repertoire_moves m
         where l.to_epd is null
           and l.source <> 'game'
           and m.repertoire_id = l.repertoire_id
           and m.from_epd = l.epd
           and m.ours
        having count(distinct m.to_epd) = 1
      ) u on true
     where l.user_id = (select auth.uid())
       and (l.source <> 'game' or l.game_speed is null or l.game_speed = any((select public.counted_game_speeds())))
  )
  select r.epd, r.to_epd,
         (count(*) filter (where r.source <> 'game' and r.grade <> 'again'))::integer,
         (count(*) filter (where r.source <> 'game' and r.grade = 'again'))::integer,
         (count(*) filter (where r.source = 'game' and r.grade <> 'again'))::integer,
         (count(*) filter (where r.source = 'game' and r.grade = 'again'))::integer
    from r
   where r.to_epd is not null
   group by r.epd, r.to_epd;
$$;

create or replace function public.move_review_totals_for(p_epd text)
returns table (epd text, to_epd text, study_ok integer, study_fail integer, game_ok integer, game_fail integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with r as (
    select l.epd,
           coalesce(l.to_epd, u.to_epd) as to_epd,
           l.source, l.grade
      from public.review_log l
      left join lateral (
        select min(m.to_epd) as to_epd
          from public.repertoire_moves m
         where l.to_epd is null
           and l.source <> 'game'
           and m.repertoire_id = l.repertoire_id
           and m.from_epd = l.epd
           and m.ours
        having count(distinct m.to_epd) = 1
      ) u on true
     where l.user_id = (select auth.uid())
       and l.epd = p_epd
       and (l.source <> 'game' or l.game_speed is null or l.game_speed = any((select public.counted_game_speeds())))
  )
  select r.epd, r.to_epd,
         (count(*) filter (where r.source <> 'game' and r.grade <> 'again'))::integer,
         (count(*) filter (where r.source <> 'game' and r.grade = 'again'))::integer,
         (count(*) filter (where r.source = 'game' and r.grade <> 'again'))::integer,
         (count(*) filter (where r.source = 'game' and r.grade = 'again'))::integer
    from r
   where r.to_epd is not null
   group by r.epd, r.to_epd
   order by r.to_epd;
$$;

notify pgrst, 'reload schema';
