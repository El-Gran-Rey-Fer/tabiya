-- Catálogo de "Conseguir repertorios": las jugadas de los cursos que regalan los creadores.
-- Las jugadas NO van en el repositorio: esta migración solo crea la tabla y los datos se
-- cargan aparte en cada base. La app solo lee; nadie escribe desde la app.
create table if not exists public.catalog_courses (
  study text primary key check (study ~ '^[A-Za-z0-9]{8}$'),
  pgn text not null check (length(pgn) between 1 and 200000),
  updated_at timestamptz not null default now()
);

alter table public.catalog_courses enable row level security;

revoke all on public.catalog_courses from anon, authenticated;
grant select on public.catalog_courses to authenticated;

drop policy if exists "leer el catalogo" on public.catalog_courses;
create policy "leer el catalogo" on public.catalog_courses for select to authenticated using (true);

notify pgrst, 'reload schema';
