-- Comentarios y fallos que mandan los betatesters desde la app.
-- Cada usuario solo puede escribir los suyos y no puede leer los de nadie
-- (ni siquiera los suyos): se leen desde el panel de Supabase.
create table public.comentarios (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  tipo        text not null check (tipo in ('fallo', 'idea', 'otro')),
  texto       text not null check (char_length(texto) between 1 and 5000),
  -- Pantalla, versión, navegador, tamaño de pantalla, tema e idioma.
  contexto    jsonb not null default '{}'::jsonb check (pg_column_size(contexto) < 4000),
  created_at  timestamptz not null default now()
);
alter table public.comentarios enable row level security;
create policy "enviar mis comentarios" on public.comentarios for insert to authenticated
  with check (user_id = auth.uid());
grant insert on public.comentarios to authenticated;
create index on public.comentarios (created_at desc);
