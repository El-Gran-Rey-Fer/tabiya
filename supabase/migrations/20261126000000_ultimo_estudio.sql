-- Cuándo estudiaste por última vez cada repertorio (aprender o repasar), por
-- usuario: en Hoy salen primero los que tienes entre manos. Va aparte de
-- repertoires.updated_at, que es cuándo se cambiaron sus líneas.
create table public.rep_activity (
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  repertoire_id uuid not null references public.repertoires on delete cascade,
  studied_at    timestamptz not null,
  primary key (user_id, repertoire_id)
);
alter table public.rep_activity enable row level security;
create policy "mi actividad" on public.rep_activity for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on public.rep_activity to authenticated;

-- Lo que ya sabemos: el último repaso de cada repertorio en el historial.
insert into public.rep_activity (user_id, repertoire_id, studied_at)
select user_id, repertoire_id, max(reviewed_at)
  from public.review_log
 group by user_id, repertoire_id
on conflict do nothing;

-- Cada repaso guardado apunta la fecha (gana la más reciente, por si llegan
-- desordenados). Si el repertorio ya no existe o no lo ves, no se apunta nada.
create or replace function public.save_move_review(
  p_epd text, p_to text, p_fsrs jsonb, p_due timestamptz,
  p_successes integer, p_failures integer, p_streak integer,
  p_reviewed_at timestamptz,
  rep uuid default null, p_log_id uuid default null, p_grade text default null, p_source text default null,
  p_response_ms integer default null, p_device text default null, p_played text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.move_cards as c (epd, to_epd, fsrs, due, successes, failures, streak, updated_at)
  values (p_epd, p_to, p_fsrs, p_due, p_successes, p_failures, p_streak, p_reviewed_at)
  on conflict (user_id, epd, to_epd) do update
     set fsrs = excluded.fsrs, due = excluded.due, successes = excluded.successes,
         failures = excluded.failures, streak = excluded.streak, updated_at = excluded.updated_at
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
