-- Lo aprendido va por jugada, no por repertorio.
--
-- Una tarjeta es "en esta posición, tu jugada que lleva a esta otra posición".
-- Todos tus repertorios que tienen esa jugada en esa posición comparten la
-- tarjeta: 1.e4 o 2.Nf3 se aprenden una vez. Si dos repertorios responden
-- distinto (3.Bb5 en la Española, 3.d4 en la Escocesa), son dos tarjetas.
-- La jugada se identifica por la posición a la que lleva (to_epd), así el
-- enroque escrito de dos formas es la misma jugada.
--
-- Migración aditiva: la tabla cards se deja como estaba (copia del estado
-- anterior); la app deja de usarla.

create table public.move_cards (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  epd         text not null,  -- posición desde la que juegas
  to_epd      text not null,  -- posición a la que lleva tu jugada
  fsrs        jsonb not null default '{}'::jsonb,
  due         timestamptz,
  successes   integer not null default 0,
  failures    integer not null default 0,
  streak      integer not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (user_id, epd, to_epd)
);
alter table public.move_cards enable row level security;
create policy "mis jugadas aprendidas" on public.move_cards for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.move_cards to authenticated;

-- Con qué jugada respondiste en cada repaso (para ver con qué fallas), y a qué
-- jugada del libro correspondía.
alter table public.review_log add column to_epd text;
alter table public.review_log add column played text;
create index on public.review_log (user_id, epd, to_epd);

-- Conversión: cada tarjeta de un repertorio pasa a la jugada (o jugadas) tuyas
-- de ese repertorio en esa posición. Si la misma jugada tenía tarjeta en
-- varios repertorios, se queda la más reciente. Las "vistas con la flecha"
-- sin ningún intento no se pasan: siguen siendo nuevas.
insert into public.move_cards (user_id, epd, to_epd, fsrs, due, successes, failures, streak, updated_at)
select distinct on (c.user_id, c.epd, m.to_epd)
       c.user_id, c.epd, m.to_epd, c.fsrs, c.due, c.successes, c.failures, c.streak, c.updated_at
  from public.cards c
  join public.repertoire_moves m
    on m.repertoire_id = c.repertoire_id and m.from_epd = c.epd and m.ours
 where not (c.fsrs = '{}'::jsonb and c.successes = 0 and c.failures = 0)
 order by c.user_id, c.epd, m.to_epd, c.updated_at desc
on conflict do nothing;

-- Guardar un repaso de una jugada (y su entrada en el historial). Gana el más
-- reciente si llegan desordenados (varios dispositivos o la cola sin conexión).
create function public.save_move_review(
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

  if p_log_id is not null and rep is not null then
    insert into public.review_log (id, repertoire_id, epd, to_epd, played, grade, source, response_ms, device_id, reviewed_at)
    values (p_log_id, rep, p_epd, p_to, p_played, p_grade, p_source, p_response_ms, p_device, p_reviewed_at)
    on conflict (id) do nothing;
  end if;
end;
$$;
revoke execute on function public.save_move_review(text, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, uuid, text, text, integer, text, text) from public, anon;
grant execute on function public.save_move_review(text, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, uuid, text, text, integer, text, text) to authenticated;

-- Progreso de cada repertorio para la lista, contado por jugadas tuyas:
-- por repasar ya, aprendidas y aprendiendo (el resto, sin ver). Mismas reglas
-- que la app (src/lib/srs.ts): nueva = sin tarjeta o nunca acertada;
-- aprendida = en repaso y con el siguiente a 7 días o más.
create function public.rep_progress(p_now timestamptz default now())
returns table (repertoire_id uuid, due integer, learned integer, learning integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with j as (
    select m.repertoire_id, mc.fsrs, mc.due as due_col, mc.successes
      from public.repertoire_moves m
      left join public.move_cards mc
        on mc.user_id = (select auth.uid()) and mc.epd = m.from_epd and mc.to_epd = m.to_epd
     where m.ours
  ), s as (
    select repertoire_id,
           (fsrs is null or fsrs = '{}'::jsonb or (fsrs->>'state')::int = 0 or coalesce(successes, 0) = 0) as is_new,
           coalesce((fsrs->>'due')::timestamptz, due_col) as next_due,
           coalesce((fsrs->>'state')::int = 2 and (fsrs->>'scheduled_days')::numeric >= 7, false) as is_learned
      from j
  )
  select repertoire_id,
         count(*) filter (where not is_new and next_due <= p_now)::integer,
         count(*) filter (where not is_new and is_learned)::integer,
         count(*) filter (where not is_new and not is_learned)::integer
    from s
   group by repertoire_id;
$$;
revoke execute on function public.rep_progress(timestamptz) from public, anon;
grant execute on function public.rep_progress(timestamptz) to authenticated;
