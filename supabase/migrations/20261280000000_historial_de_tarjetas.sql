-- Historial de tus tarjetas acertadas que tienen partidas, resumido por día, para recalcular su plazo contando
-- todo (estudio y partidas). Solo lectura, por páginas. security invoker: solo ves lo tuyo (RLS).
-- Solo añade y se puede repetir.
create or replace function public.card_histories(p_after text default null, p_limit integer default 200)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with page as materialized (
    select c.epd, c.to_epd, c.fsrs, c.due, c.successes, c.failures, c.streak, c.seen_at, c.updated_at,
           c.epd || '|' || c.to_epd as k
      from public.move_cards c
     where c.user_id = (select auth.uid())
       and c.streak > 0
       and c.fsrs ->> 'state' = '2'
       and c.due is not null
       and (p_after is null or c.epd || '|' || c.to_epd > p_after)
       and exists (select 1 from public.review_log l
                    where l.user_id = c.user_id and l.source = 'game' and l.epd = c.epd and l.to_epd = c.to_epd)
     order by c.epd || '|' || c.to_epd
     limit greatest(1, least(coalesce(p_limit, 200), 500))
  ),
  days as (
    select p.k,
           max(l.reviewed_at) as at,
           bool_or(l.grade = 'again') as failed,
           (array_agg(l.grade order by l.reviewed_at desc, (l.grade = 'again') desc))[1] <> 'again' as ends_ok,
           (array_agg(l.repertoire_id order by l.reviewed_at desc))[1] as repertoire_id
      from page p
      join public.review_log l on l.user_id = (select auth.uid()) and l.epd = p.epd and l.to_epd = p.to_epd
     group by p.k, (l.reviewed_at at time zone 'UTC')::date
  ),
  cards as (
    select p.k,
           jsonb_build_object(
             'repertoire_id', (array_agg(d.repertoire_id order by d.at desc))[1],
             'updated_at', p.updated_at,
             'card', jsonb_build_object('epd', p.epd, 'to', p.to_epd, 'fsrs', p.fsrs, 'due', p.due,
                       'successes', p.successes, 'failures', p.failures, 'streak', p.streak, 'seen', p.seen_at),
             'days', jsonb_agg(jsonb_build_array(d.at, d.failed, d.ends_ok) order by d.at)) as j
      from page p
      join days d on d.k = p.k
     group by p.k, p.epd, p.to_epd, p.fsrs, p.due, p.successes, p.failures, p.streak, p.seen_at, p.updated_at
  )
  select jsonb_build_object(
    'next', (select case when count(*) = greatest(1, least(coalesce(p_limit, 200), 500)) then max(k) end from page),
    'cards', coalesce((select jsonb_agg(j order by k) from cards), '[]'::jsonb));
$$;
revoke execute on function public.card_histories(text, integer) from public, anon;
grant execute on function public.card_histories(text, integer) to authenticated;

create index if not exists review_log_jugada on public.review_log (user_id, epd, to_epd);

notify pgrst, 'reload schema';
