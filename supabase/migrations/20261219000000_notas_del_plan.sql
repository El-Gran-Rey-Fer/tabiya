-- Notas del plan: una nota por posición y por repertorio, con texto y formas dibujadas
-- (flechas y círculos). La clave es el EPD de la posición; la nota es de ese repertorio y no se
-- comparte con otros, aunque tengan la misma posición.
-- Una sola cosa por posición: puede tener solo texto, solo formas o las dos.
-- repertoire_moves.comment queda sin usar (las migraciones no borran columnas): las notas
-- viven ahora en esta tabla.
-- Se puede repetir sin problema (if not exists, drop policy if exists, grant repetible).
create table if not exists public.position_notes (
  repertoire_id uuid not null references public.repertoires on delete cascade,
  epd           text not null,
  comment       text not null default '',
  -- [{ "orig": "e2", "dest": "e4", "brush": "green" }, { "orig": "d5", "brush": "red" }]; sin dest = círculo
  shapes        jsonb not null default '[]'::jsonb,
  updated_at    timestamptz not null default now(),
  primary key (repertoire_id, epd)
);

alter table public.position_notes enable row level security;

drop policy if exists "leer notas si soy miembro" on public.position_notes;
create policy "leer notas si soy miembro" on public.position_notes for select to authenticated
  using (public.rep_role_of(repertoire_id) is not null);

drop policy if exists "escribir notas si edito" on public.position_notes;
create policy "escribir notas si edito" on public.position_notes for all to authenticated
  using (public.rep_role_of(repertoire_id) in ('owner', 'editor'))
  with check (public.rep_role_of(repertoire_id) in ('owner', 'editor'));

-- Exposición explícita a la Data API (la exposición automática está desactivada).
grant select, insert, update, delete on public.position_notes to authenticated;
