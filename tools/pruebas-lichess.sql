-- Prueba de la descarga de Lichess dentro de la base de datos (migraciones 20261203 y
-- 20261207), sobre un PostgreSQL de verdad con las tablas de la app reducidas a lo que
-- usan estas funciones. Corre en cada PR (workflow Pruebas, job "sql"). Si algo no se
-- cumple, el job falla y dice cuál.
-- Uso: psql -d pruebas -v ON_ERROR_STOP=1 -v m1=<migración 20261203 sin pg_cron> -v m2=<migración 20261207> -f tools/pruebas-lichess.sql

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create schema if not exists cron;
create table cron.log (name text, sched text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as
  $$ insert into cron.log values (n, s); select 1::bigint $$;

create table public.user_settings (user_id uuid primary key, data jsonb);
create table public.repertoires (id uuid primary key, owner_id uuid);
create table public.repertoire_moves (repertoire_id uuid, from_epd text, to_epd text, ours boolean);
create table public.explorer_cache (epd text, bucket text, fetched_at timestamptz default now(), primary key (epd, bucket));
-- En lugar de pedir a Lichess, guarda lo pedido en la caché.
create function public.explorer_fetch(p_epd text, r int[], s text[]) returns jsonb language sql as $$
  insert into public.explorer_cache (epd, bucket) values (p_epd, array_to_string(r, ',') || '|' || array_to_string(s, ','))
  on conflict do nothing; select '{}'::jsonb $$;

\i :m1
\i :m2
-- Repetir una migración no debe fallar (en staging se vuelven a ejecutar).
\i :m1
\i :m2

-- Cuatro usuarios: A con un nivel bueno, B, C y D con ajustes mal guardados (cualquier
-- usuario puede guardar cualquier texto), y E sin nivel propio.
insert into public.repertoires values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000c'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000d'),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000e');
insert into public.repertoire_moves
  select r.id, 'p' || g, 'p' || (g + 1), (g % 2 = 0) from public.repertoires r, generate_series(1, 3) g;
insert into public.user_settings values
  ('00000000-0000-0000-0000-00000000000a', '{"tabiya-nivel-lichess": "{\"ratings\":[1600,1800],\"speeds\":[\"blitz\"]}"}'),
  ('00000000-0000-0000-0000-00000000000b', '{"tabiya-nivel-lichess": "{\"ratings\":[\"abc\",1800.5],\"speeds\":[\"blitz\"]}"}'),
  ('00000000-0000-0000-0000-00000000000c', '{"tabiya-nivel-lichess": "{\"ratings\":[1800],\"speeds\":[\"nope\"]}"}'),
  ('00000000-0000-0000-0000-00000000000d', '{"tabiya-nivel-lichess": "esto no es json"}');

-- explorer_level_of: se queda con lo que conoce la app y descarta lo demás.
do $$ begin
  assert public.explorer_level_of('{"ratings":[1800,"x"],"speeds":["blitz","zzz"]}') = '{"ratings":[1800],"speeds":["blitz"]}'::jsonb, 'quita tramos y ritmos desconocidos';
  assert public.explorer_level_of('{"ratings":[2000,1600,1600],"speeds":["rapid","blitz"]}') = '{"ratings":[1600,2000],"speeds":["blitz","rapid"]}'::jsonb, 'ordena y quita repetidos';
  assert public.explorer_level_of('{"ratings":["abc"],"speeds":["blitz"]}') is null, 'sin tramos válidos no hay nivel';
  assert public.explorer_level_of('{"ratings":[1800.5],"speeds":["blitz"]}') is null, 'un decimal no es un tramo';
  assert public.explorer_level_of('{"ratings":[1800],"speeds":[]}') is null, 'sin ritmos no hay nivel';
  assert public.explorer_level_of('{"ratings":["1000"],"speeds":["blitz"]}') is null, 'un tramo escrito como texto no vale, como en la app';
  assert public.explorer_level_of('{"ratings":[1000.0, 1e3, 1800],"speeds":["blitz"]}') = '{"ratings":[1000,1800],"speeds":["blitz"]}'::jsonb, '1000.0 y 1e3 son 1000, como en la app';
  assert public.explorer_level_of('{"ratings":[1800],"speeds":[5, null, {"a":1}, ["blitz"]]}') is null, 'un ritmo que no es texto no vale';
  assert public.explorer_level_of('{"ratings":[[1800], {"a":1}, null, 1e400],"speeds":["blitz"]}') is null, 'tramos anidados, objetos, null o enormes no rompen';
  assert public.explorer_level_of('[1]') is null and public.explorer_level_of('esto no es json') is null and public.explorer_level_of(null) is null, 'lo que no es un nivel no rompe';
end $$;

-- Antes de las 24 h el nivel propio no entra, y los ajustes mal guardados no rompen nada.
select public.explorer_levels_sync();
do $$ begin
  assert (select count(*) from public.explorer_level_seen) = 1, 'solo el nivel bueno se apunta';
  assert (select count(*) from public.explorer_pending(100)) > 0, 'hay posiciones del nivel por defecto';
  assert (select count(*) from public.explorer_pending(100) where array_length(ratings, 1) <> 9) = 0, 'el nivel propio no entra antes de 24 h';
end $$;

-- Con 24 h cumplidas entra, y va antes que lo demás.
update public.explorer_level_seen set since = now() - interval '25 hours';
do $$ begin
  assert (select count(*) from public.explorer_pending(100) where array_length(ratings, 1) = 2) = 2, 'con 24 h entra el nivel propio (2 posiciones)';
  assert (select array_length(ratings, 1) from public.explorer_pending(1)) = 2, 'el nivel propio va primero';
end $$;

-- Cambiarlo reinicia la cuenta.
update public.user_settings set data = '{"tabiya-nivel-lichess": "{\"ratings\":[2000],\"speeds\":[\"rapid\"]}"}'
 where user_id = '00000000-0000-0000-0000-00000000000a';
select public.explorer_levels_sync();
do $$ begin
  assert (select since > now() - interval '1 minute' from public.explorer_level_seen), 'cambiar el nivel reinicia las 24 h';
  assert (select count(*) from public.explorer_pending(100) where array_length(ratings, 1) = 1) = 0, 'el nivel nuevo no entra antes de 24 h';
end $$;

-- Limpieza: se queda el de por defecto y el actual de cada usuario; se va lo que no usa nadie.
insert into public.explorer_cache (epd, bucket) values
  ('x', '0,1000,1200,1400,1600,1800,2000,2200,2500|blitz,bullet,classical,correspondence,rapid,ultraBullet'),
  ('x', '2000|rapid'),
  ('x', '1600,1800|blitz'), ('y', '1600,1800|blitz');
do $$ begin
  assert (select count(*) from public.explorer_cleanup_preview()) = 1 and (select posiciones from public.explorer_cleanup_preview()) = 2, 'la vista previa cuenta lo que se borraría';
  assert public.explorer_cleanup() = 2, 'borra solo el nivel que no usa nadie';
  assert (select count(*) from public.explorer_cache where bucket = '2000|rapid') = 1, 'se queda el nivel actual del usuario';
  assert (select count(*) from public.explorer_cache where bucket like '0,1000,%') >= 1, 'se queda el nivel por defecto';
  assert (select count(*) from public.explorer_cache where bucket = '1600,1800|blitz') = 0, 'se va el nivel que ya no usa nadie';
end $$;

-- Una pasada entera no falla con los ajustes mal guardados, y quien quita su nivel deja de contar.
do $$ begin assert public.explorer_tick(5, 5) >= 0, 'la pasada corre'; end $$;
delete from public.user_settings;
select public.explorer_levels_sync();
do $$ begin
  assert (select count(*) from public.explorer_level_seen) = 0, 'sin nivel propio, no se apunta';
  assert (select count(*) from cron.log where name = 'lichess-explorador' and sched = '* * * * *') >= 1, 'descarga programada cada minuto';
  assert (select count(*) from cron.log where name = 'lichess-limpieza' and sched = '41 4 * * 0') >= 1, 'limpieza programada cada domingo';
end $$;

-- La app (usuarios con sesión) no puede lanzar nada de esto.
do $$ begin
  assert not has_function_privilege('authenticated', 'public.explorer_tick(integer, integer)', 'execute'), 'tick cerrado a la app';
  assert not has_function_privilege('authenticated', 'public.explorer_pending(integer)', 'execute'), 'pending cerrado a la app';
  assert not has_function_privilege('authenticated', 'public.explorer_cleanup()', 'execute'), 'limpieza cerrada a la app';
  assert not has_function_privilege('authenticated', 'public.explorer_cleanup_preview()', 'execute'), 'vista previa cerrada a la app';
  assert not has_function_privilege('authenticated', 'public.explorer_levels_sync()', 'execute'), 'apunte de niveles cerrado a la app';
  assert not has_function_privilege('authenticated', 'public.explorer_level_of(text)', 'execute'), 'limpieza de niveles cerrada a la app';
  assert (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname like 'explorer_%' and c.relkind = 'r' and c.relname <> 'explorer_cache' and not c.relrowsecurity) = 0, 'las tablas nuevas tienen RLS';
end $$;

\echo 'Descarga de Lichess: todas las pruebas pasan'
