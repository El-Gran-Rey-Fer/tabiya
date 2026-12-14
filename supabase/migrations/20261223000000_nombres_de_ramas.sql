-- Nombres de ramas: el usuario puede poner nombre a una posición de su repertorio (normalmente
-- donde se separa la rama), p. ej. "Morra rechazado con Cf6". La clave es el EPD de la posición;
-- el nombre es de ese repertorio y no se comparte con otros, aunque tengan la misma posición.
-- Una posición cuenta como "de esa rama" hasta que otra posición posterior del camino tenga su nombre.
-- Se puede repetir sin problema (if not exists, drop policy if exists, grant repetible).
create table if not exists public.branch_names (
  repertoire_id uuid not null references public.repertoires on delete cascade,
  epd           text not null,
  name          text not null check (char_length(btrim(name)) between 1 and 80),
  updated_at    timestamptz not null default now(),
  primary key (repertoire_id, epd)
);

alter table public.branch_names enable row level security;

drop policy if exists "leer nombres de ramas si soy miembro" on public.branch_names;
create policy "leer nombres de ramas si soy miembro" on public.branch_names for select to authenticated
  using (public.rep_role_of(repertoire_id) is not null);

drop policy if exists "escribir nombres de ramas si edito" on public.branch_names;
create policy "escribir nombres de ramas si edito" on public.branch_names for all to authenticated
  using (public.rep_role_of(repertoire_id) in ('owner', 'editor'))
  with check (public.rep_role_of(repertoire_id) in ('owner', 'editor'));

-- Exposición explícita a la Data API (la exposición automática está desactivada).
grant select, insert, update, delete on public.branch_names to authenticated;
