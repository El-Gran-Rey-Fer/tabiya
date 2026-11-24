-- Prueba de la descarga de Lichess dentro de la base de datos (migración 20261208), sobre
-- un PostgreSQL de verdad con las tablas de la app reducidas a lo que usan estas funciones.
-- Corre en cada PR (workflow Pruebas, job "sql"). Si algo no se cumple, el job falla y dice cuál.
-- Uso: psql -d pruebas -v ON_ERROR_STOP=1 -v m=<migración 20261208 sin pg_cron> -f tools/pruebas-lichess.sql

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create schema if not exists cron;
create table cron.job (jobname text, active boolean default true, schedule text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as
  $$ delete from cron.job where jobname = n; insert into cron.job (jobname, schedule) values (n, s); select 1::bigint $$;
create function cron.unschedule(n text) returns boolean language sql as
  $$ delete from cron.job where jobname = n; select true $$;
-- Un resto de pruebas anteriores en staging: la migración debe dejar de programarlo.
insert into cron.job (jobname, schedule) values ('lichess-limpieza', '41 4 * * 0');

create table public.repertoires (id uuid primary key, owner_id uuid);
create table public.repertoire_moves (repertoire_id uuid, from_epd text, to_epd text, ours boolean);
create table public.explorer_cache (epd text, bucket text, fetched_at timestamptz default now(), primary key (epd, bucket));
-- En lugar de pedir a Lichess, guarda lo pedido en la caché.
create function public.explorer_fetch(p_epd text, r int[], s text[]) returns jsonb language sql as $$
  insert into public.explorer_cache (epd, bucket) values (p_epd, array_to_string(r, ',') || '|' || array_to_string(s, ','))
  on conflict do nothing; select '{}'::jsonb $$;

\i :m
-- Repetir la migración no debe fallar (en staging se vuelven a ejecutar).
\i :m

-- Un repertorio con tres jugadas, otro que comparte una posición.
insert into public.repertoires values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b');
insert into public.repertoire_moves values
  ('00000000-0000-0000-0000-0000000000a1', 'r1', 'r2', true),
  ('00000000-0000-0000-0000-0000000000a1', 'r2', 'r3', false),
  ('00000000-0000-0000-0000-0000000000a1', 'r3', 'r4', true),
  ('00000000-0000-0000-0000-0000000000b1', 'r3', 'r5', false);

-- Solo el nivel por defecto (todos los niveles y ritmos), una vez por posición.
do $$ begin
  assert (select count(*) from public.explorer_pending(100)) = 3, 'posiciones del rival: r2, r3 y r4, sin repetir';
  assert (select count(*) from public.explorer_pending(100) where array_length(ratings, 1) <> 9 or array_length(speeds, 1) <> 6) = 0, 'solo el nivel por defecto';
  assert (select count(*) from public.explorer_pending(2)) = 2, 'respeta el límite';
end $$;

-- Una pasada descarga lo que falta y ya no lo vuelve a pedir; si falla una, no se reintenta hasta mañana.
do $$ begin
  assert public.explorer_tick(100, 20) = 3, 'la pasada descarga las 3 posiciones';
  assert (select count(*) from public.explorer_pending(100)) = 0, 'no queda nada pendiente';
  assert (select last_done from public.explorer_job_state) = 3, 'apunta lo que hizo';
end $$;
update public.explorer_cache set fetched_at = now() - interval '171 days' where epd = 'r2';
do $$ begin assert (select count(*) from public.explorer_pending(100)) = 1, 'los datos de más de 170 días se piden otra vez'; end $$;

-- La tarea de cada minuto está programada, y la limpieza semanal descartada desaparece.
do $$ begin
  assert (select count(*) from cron.job where jobname = 'lichess-explorador' and schedule = '* * * * *') = 1, 'descarga programada cada minuto';
  assert (select count(*) from cron.job where jobname = 'lichess-limpieza') = 0, 'ya no hay limpieza semanal';
end $$;

-- La app (usuarios con sesión) no puede lanzar nada de esto, y las tablas nuevas tienen RLS.
do $$ begin
  assert not has_function_privilege('authenticated', 'public.explorer_tick(integer, integer)', 'execute'), 'tick cerrado a la app';
  assert not has_function_privilege('authenticated', 'public.explorer_pending(integer)', 'execute'), 'pending cerrado a la app';
  assert not has_function_privilege('anon', 'public.explorer_tick(integer, integer)', 'execute'), 'tick cerrado a anon';
  assert (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname in ('explorer_job_state', 'explorer_job_failures') and not c.relrowsecurity) = 0, 'las tablas nuevas tienen RLS';
end $$;

\echo 'Descarga de Lichess: todas las pruebas pasan'
