-- Guardar un repaso (también los hechos sin conexión, que llegan más tarde).
-- La tarjeta y el historial se guardan juntos, en una transacción.
-- Si la tarjeta ya tiene un repaso más reciente (de otro dispositivo), se
-- respeta: gana el más reciente. El historial guarda los dos.
-- El id del repaso lo pone el dispositivo: reintentar la subida no duplica.
-- security invoker: se aplica la RLS de quien llama.

alter table public.cards add column updated_at timestamptz not null default now();

create function public.save_review(
  rep uuid, p_epd text, p_fsrs jsonb, p_due timestamptz,
  p_successes integer, p_failures integer, p_streak integer,
  p_reviewed_at timestamptz,
  p_log_id uuid default null, p_grade text default null, p_source text default null,
  p_response_ms integer default null, p_device text default null
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.cards as c (repertoire_id, epd, fsrs, due, successes, failures, streak, updated_at)
  values (rep, p_epd, p_fsrs, p_due, p_successes, p_failures, p_streak, p_reviewed_at)
  on conflict (user_id, repertoire_id, epd) do update
     set fsrs = excluded.fsrs, due = excluded.due, successes = excluded.successes,
         failures = excluded.failures, streak = excluded.streak, updated_at = excluded.updated_at
   where c.updated_at <= excluded.updated_at;

  if p_log_id is not null then
    insert into public.review_log (id, repertoire_id, epd, grade, source, response_ms, device_id, reviewed_at)
    values (p_log_id, rep, p_epd, p_grade, p_source, p_response_ms, p_device, p_reviewed_at)
    on conflict (id) do nothing;
  end if;
end;
$$;

revoke execute on function public.save_review(uuid, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, text, text, integer, text) from public, anon;
grant execute on function public.save_review(uuid, text, jsonb, timestamptz, integer, integer, integer, timestamptz, uuid, text, text, integer, text) to authenticated;
