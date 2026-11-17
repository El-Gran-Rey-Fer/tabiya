-- Tabiya: esquema inicial
-- Todo es privado por defecto. Cada tabla tiene RLS activado y solo se
-- exponen al rol "authenticated" las operaciones que las políticas permiten.
-- El rol "anon" no tiene acceso a nada.

-- ---------------------------------------------------------------------------
-- Repertorios y permisos
-- ---------------------------------------------------------------------------

create type public.rep_role as enum ('owner', 'editor', 'commenter', 'viewer');

create table public.repertoires (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null check (length(name) between 1 and 120),
  color       text not null check (color in ('white', 'black')),
  description text,
  forked_from uuid references public.repertoires on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.repertoire_members (
  repertoire_id uuid not null references public.repertoires on delete cascade,
  user_id       uuid not null references auth.users on delete cascade,
  role          public.rep_role not null,
  created_at    timestamptz not null default now(),
  primary key (repertoire_id, user_id)
);

-- El propietario entra como miembro automáticamente.
create function public.add_owner_membership() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.repertoire_members (repertoire_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end $$;

create trigger repertoires_owner_membership
after insert on public.repertoires
for each row execute function public.add_owner_membership();

-- Rol del usuario actual en un repertorio (null si no tiene acceso).
-- security definer evita la recursión de RLS sobre repertoire_members.
create function public.rep_role_of(rep uuid) returns public.rep_role
language sql stable security definer set search_path = '' as $$
  select role from public.repertoire_members
  where repertoire_id = rep and user_id = auth.uid()
$$;

-- Jugadas del libro. Las posiciones se identifican por EPD.
create table public.repertoire_moves (
  repertoire_id uuid not null references public.repertoires on delete cascade,
  from_epd      text not null,
  uci           text not null,
  san           text not null,
  to_epd        text not null,
  ours          boolean not null,
  priority      smallint not null default 0,
  comment       text,
  primary key (repertoire_id, from_epd, uci)
);
create index on public.repertoire_moves (repertoire_id, to_epd);

-- ---------------------------------------------------------------------------
-- Progreso: siempre de cada usuario
-- ---------------------------------------------------------------------------

create table public.cards (
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  repertoire_id uuid not null references public.repertoires on delete cascade,
  epd           text not null,
  fsrs          jsonb not null default '{}'::jsonb, -- estado FSRS: estabilidad, dificultad, próximo repaso
  due           timestamptz,
  successes     integer not null default 0,
  failures      integer not null default 0,
  primary key (user_id, repertoire_id, epd)
);
create index on public.cards (user_id, due);

-- Registro de repasos: solo se añaden filas, nunca se modifican.
create table public.review_log (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  repertoire_id uuid not null references public.repertoires on delete cascade,
  epd           text not null,
  grade         text not null check (grade in ('again', 'hard', 'good', 'easy')),
  source        text not null check (source in ('review', 'learn', 'drill', 'game')),
  response_ms   integer,
  device_id     text,
  reviewed_at   timestamptz not null default now()
);
create index on public.review_log (user_id, reviewed_at);

-- ---------------------------------------------------------------------------
-- Partidas
-- ---------------------------------------------------------------------------

create table public.games (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  pgn           text not null,
  played_at     date,
  time_control  text,       -- etiqueta TimeControl del PGN
  speed         text check (speed in ('bullet', 'blitz', 'rapid', 'classical', 'correspondence')),
  user_color    text check (user_color in ('white', 'black')),
  opponent      text,
  opponent_elo  integer,
  result        text,
  source        text not null default 'pgn' check (source in ('pgn', 'lichess', 'drive')),
  source_id     text,
  created_at    timestamptz not null default now(),
  unique (user_id, source, source_id)
);

create table public.game_deviations (
  game_id       uuid not null references public.games on delete cascade,
  repertoire_id uuid not null references public.repertoires on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  kind          text not null check (kind in ('mine', 'gap', 'end')),
  ply           integer not null,
  epd           text not null,
  expected      text[] not null default '{}',
  played        text,
  primary key (game_id, repertoire_id)
);

-- Permiso explícito y revocable de un alumno a un profesor para ver sus partidas.
create table public.game_access_grants (
  student_id  uuid not null default auth.uid() references auth.users on delete cascade,
  viewer_id   uuid not null references auth.users on delete cascade,
  granted_at  timestamptz not null default now(),
  revoked_at  timestamptz,
  primary key (student_id, viewer_id)
);

create function public.can_see_games_of(student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select student = auth.uid() or exists (
    select 1 from public.game_access_grants
    where student_id = student and viewer_id = auth.uid() and revoked_at is null
  )
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.repertoires        enable row level security;
alter table public.repertoire_members enable row level security;
alter table public.repertoire_moves   enable row level security;
alter table public.cards              enable row level security;
alter table public.review_log         enable row level security;
alter table public.games              enable row level security;
alter table public.game_deviations    enable row level security;
alter table public.game_access_grants enable row level security;

-- repertoires
create policy "ver si soy miembro" on public.repertoires for select to authenticated
  using (owner_id = auth.uid() or public.rep_role_of(id) is not null);
create policy "crear los míos" on public.repertoires for insert to authenticated
  with check (owner_id = auth.uid());
create policy "editar si soy propietario o editor" on public.repertoires for update to authenticated
  using (public.rep_role_of(id) in ('owner', 'editor'))
  with check (public.rep_role_of(id) in ('owner', 'editor'));
create policy "borrar si soy propietario" on public.repertoires for delete to authenticated
  using (owner_id = auth.uid());

-- repertoire_members: los ve cualquier miembro; solo el propietario los gestiona
create policy "ver miembros" on public.repertoire_members for select to authenticated
  using (public.rep_role_of(repertoire_id) is not null);
create policy "propietario gestiona miembros" on public.repertoire_members for all to authenticated
  using (public.rep_role_of(repertoire_id) = 'owner')
  with check (public.rep_role_of(repertoire_id) = 'owner' and role <> 'owner');

-- repertoire_moves
create policy "leer jugadas si soy miembro" on public.repertoire_moves for select to authenticated
  using (public.rep_role_of(repertoire_id) is not null);
create policy "escribir jugadas si edito" on public.repertoire_moves for all to authenticated
  using (public.rep_role_of(repertoire_id) in ('owner', 'editor'))
  with check (public.rep_role_of(repertoire_id) in ('owner', 'editor'));

-- cards: solo mis tarjetas, y solo de repertorios a los que tengo acceso
create policy "mis tarjetas" on public.cards for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.rep_role_of(repertoire_id) is not null);

-- review_log: leer y añadir los míos; nunca modificar ni borrar
create policy "leer mis repasos" on public.review_log for select to authenticated
  using (user_id = auth.uid());
create policy "añadir mis repasos" on public.review_log for insert to authenticated
  with check (user_id = auth.uid() and public.rep_role_of(repertoire_id) is not null);

-- games y game_deviations: las mías, o las de un alumno que me ha dado permiso (solo lectura)
create policy "ver partidas" on public.games for select to authenticated
  using (public.can_see_games_of(user_id));
create policy "gestionar mis partidas" on public.games for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "ver desviaciones" on public.game_deviations for select to authenticated
  using (public.can_see_games_of(user_id));
create policy "gestionar mis desviaciones" on public.game_deviations for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- game_access_grants: el alumno los gestiona; el profesor ve los que le afectan
create policy "ver permisos que me afectan" on public.game_access_grants for select to authenticated
  using (student_id = auth.uid() or viewer_id = auth.uid());
create policy "alumno gestiona sus permisos" on public.game_access_grants for all to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Exposición explícita a la Data API (la exposición automática está desactivada)
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.repertoires, public.repertoire_members, public.repertoire_moves,
  public.cards, public.games, public.game_deviations, public.game_access_grants
  to authenticated;
grant select, insert on public.review_log to authenticated;
grant execute on function public.rep_role_of(uuid), public.can_see_games_of(uuid) to authenticated;
revoke execute on function public.rep_role_of(uuid), public.can_see_games_of(uuid) from anon, public;
revoke execute on function public.add_owner_membership() from anon, authenticated, public;
