-- Prueba de la descarga de Lichess dentro de la base de datos (migración 20261209), sobre
-- un PostgreSQL de verdad con las tablas de la app reducidas a lo que usan estas funciones.
-- Corre en cada PR (workflow Pruebas, job "sql"). Si algo no se cumple, el job falla y dice cuál.
-- Uso: psql -d pruebas -v ON_ERROR_STOP=1 -v m=<migración 20261209 sin pg_cron> -f tools/pruebas-lichess.sql

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create schema if not exists cron;
create table cron.job (jobname text, active boolean default true, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as
  $$ delete from cron.job where jobname = n; insert into cron.job (jobname, schedule, command) values (n, s, c); select 1::bigint $$;
create function cron.unschedule(n text) returns boolean language sql as
  $$ delete from cron.job where jobname = n; select true $$;
-- Un resto de pruebas anteriores en staging: la migración debe dejar de programarlo.
insert into cron.job (jobname, schedule) values ('lichess-limpieza', '41 4 * * 0');

create table public.repertoires (id uuid primary key, owner_id uuid);
create table public.repertoire_moves (repertoire_id uuid, from_epd text, to_epd text, ours boolean);
create table public.explorer_cache (epd text, bucket text, fetched_at timestamptz default now(), primary key (epd, bucket));
-- En lugar de pedir a Lichess, guarda lo pedido en la caché y apunta en qué transacción.
create table stub_modo (modo text);
insert into stub_modo values ('ok');
create table stub_log (epd text, tx bigint);
create function public.explorer_fetch(p_epd text, r int[], s text[]) returns jsonb language plpgsql as $$
declare m text := (select modo from stub_modo);
begin
  insert into stub_log values (p_epd, txid_current());
  if m = 'rate' then return '{"error":"rate"}'::jsonb; end if;
  if m = 'fallo' then return '{"error":"lichess 500"}'::jsonb; end if;
  insert into public.explorer_cache (epd, bucket) values (p_epd, array_to_string(r, ',') || '|' || array_to_string(s, ','))
  on conflict (epd, bucket) do update set fetched_at = now();
  return '{}'::jsonb;
end $$;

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

-- Una pasada descarga lo que falta y guarda cada posición al terminarla (una transacción por posición).
call public.explorer_pasada(100, 20);
do $$ begin
  assert (select count(*) from public.explorer_cache) = 3, 'la pasada descarga las 3 posiciones';
  assert (select count(distinct tx) from stub_log) = 3, 'cada posición se guarda en su propia transacción';
  assert (select count(*) from public.explorer_pending(100)) = 0, 'no queda nada pendiente';
  assert (select last_done from public.explorer_job_state) = 3, 'apunta lo que hizo';
  assert pg_try_advisory_lock(hashtext('public.explorer_pasada')), 'la pasada suelta su bloqueo al acabar';
  perform pg_advisory_unlock(hashtext('public.explorer_pasada'));
end $$;

-- Los datos se renuevan a los 180 días, no antes (hasta ahí explorer_fetch da por buena la caché y no pediría nada).
update public.explorer_cache set fetched_at = now() - interval '179 days' where epd = 'r2';
do $$ begin assert (select count(*) from public.explorer_pending(100)) = 0, 'con 179 días todavía no se renueva'; end $$;
update public.explorer_cache set fetched_at = now() - interval '181 days' where epd = 'r2';
do $$ begin assert (select count(*) from public.explorer_pending(100)) = 1, 'a los 181 días se pide otra vez'; end $$;
call public.explorer_pasada(100, 20);
do $$ begin assert (select count(*) from public.explorer_pending(100)) = 0 and (select fetched_at > now() - interval '1 minute' from public.explorer_cache where epd = 'r2'), 'se renueva'; end $$;

-- Si falla una posición, se anota y no se reintenta hasta mañana.
insert into public.repertoire_moves values ('00000000-0000-0000-0000-0000000000a1', 'r6', 'r7', true);
update stub_modo set modo = 'fallo';
call public.explorer_pasada(100, 20);
do $$ begin
  assert (select count(*) from public.explorer_job_failures where epd = 'r7') = 1, 'el fallo se anota';
  assert (select count(*) from public.explorer_pending(100)) = 0, 'no se reintenta hasta mañana';
end $$;

-- Si Lichess dice "más despacio", se para y no vuelve a pedir hasta pasado un rato.
insert into public.repertoire_moves values ('00000000-0000-0000-0000-0000000000a1', 'r8', 'r9', true);
update stub_modo set modo = 'rate';
call public.explorer_pasada(100, 20);
do $$ begin
  assert (select paused_until > now() from public.explorer_job_state), 'queda en pausa';
  assert (select last_note like '%esperar%' from public.explorer_job_state), 'lo apunta';
end $$;
delete from stub_log;
call public.explorer_pasada(100, 20);
do $$ begin assert (select count(*) from stub_log) = 0, 'en pausa no pide nada'; end $$;

-- La tarea de cada minuto está programada, y la limpieza semanal descartada desaparece.
do $$ begin
  assert (select count(*) from cron.job where jobname = 'lichess-explorador' and schedule = '* * * * *' and command = 'call public.explorer_pasada()') = 1, 'descarga programada cada minuto';
  assert (select count(*) from cron.job where jobname = 'lichess-limpieza') = 0, 'ya no hay limpieza semanal';
end $$;

-- La app (usuarios con sesión) no puede lanzar nada de esto, y las tablas nuevas tienen RLS.
do $$ begin
  assert not has_function_privilege('authenticated', 'public.explorer_pasada(integer, integer)', 'execute'), 'la pasada está cerrada a la app';
  assert not has_function_privilege('authenticated', 'public.explorer_pending(integer)', 'execute'), 'pending cerrado a la app';
  assert not has_function_privilege('anon', 'public.explorer_pasada(integer, integer)', 'execute'), 'la pasada está cerrada a anon';
  assert (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname in ('explorer_job_state', 'explorer_job_failures') and not c.relrowsecurity) = 0, 'las tablas nuevas tienen RLS';
end $$;

\echo 'Descarga de Lichess: todas las pruebas pasan'
