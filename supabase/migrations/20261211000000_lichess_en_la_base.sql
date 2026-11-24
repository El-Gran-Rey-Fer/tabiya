-- Los datos de Lichess se bajan dentro de la propia base de datos, con pg_cron,
-- en vez de con una tarea de GitHub (que salía con horas de retraso). Cada minuto
-- se piden unas 40 posiciones que falten, de una en una, con la misma función que
-- usa la app (explorer_fetch, que guarda en la caché común). Lo nuevo de un
-- repertorio se rellena en minutos y no hay tandas largas.
--
-- Qué se pide: solo el nivel por defecto (todos los niveles y ritmos), para las
-- posiciones del rival de todos los repertorios. Es un único nivel para todo el
-- mundo: así no se duplican los mismos datos por cada combinación que se pudiera elegir.
--
-- Se puede repetir sin problema (if not exists, or replace): en staging se marcan como
-- no aplicadas las migraciones de otras ramas y vuelven a ejecutarse.

create extension if not exists pg_cron with schema pg_catalog;

-- Estado de la tarea: si Lichess pide esperar, hasta cuándo; y qué hizo la última
-- vez (para poder mirarlo). Solo la usan las funciones de abajo.
create table if not exists public.explorer_job_state (
  id           boolean primary key default true check (id),
  paused_until timestamptz,
  last_run     timestamptz,
  last_done    integer,
  last_note    text
);
alter table public.explorer_job_state enable row level security;
insert into public.explorer_job_state (id) values (true) on conflict do nothing;

-- Posiciones que han dado error: no se reintentan hasta el día siguiente, para que
-- unas pocas que fallen siempre no tapen a las demás.
create table if not exists public.explorer_job_failures (
  epd       text not null,
  bucket    text not null,
  failed_at timestamptz not null default now(),
  error     text,
  primary key (epd, bucket)
);
alter table public.explorer_job_failures enable row level security;

-- Posiciones que faltan (o con datos de hace más de 180 días: hasta ahí explorer_fetch
-- da por buenos los de la caché y no vuelve a pedirlos), en el orden en que conviene pedirlas: primero las
-- que tienen más piezas (las del principio, que son las que más pesan) y las que
-- salen en más repertorios.
create or replace function public.explorer_pending(p_limit integer default 40)
returns table (epd text, ratings integer[], speeds text[])
language sql
stable
security definer
set search_path = ''
as $$
  with defecto as (
    select '{0,1000,1200,1400,1600,1800,2000,2200,2500}'::int[] as r,
           '{blitz,bullet,classical,correspondence,rapid,ultraBullet}'::text[] as s
  ), posiciones as (
    -- Donde le toca jugar al rival: antes de su jugada o después de la nuestra.
    select m.repertoire_id, case when m.ours then m.to_epd else m.from_epd end as epd
      from public.repertoire_moves m
  )
  select p.epd, d.r, d.s
    from posiciones p cross join defecto d
   where not exists (
     select 1 from public.explorer_cache c
      where c.epd = p.epd
        and c.bucket = array_to_string(d.r, ',') || '|' || array_to_string(d.s, ',')
        and c.fetched_at > now() - interval '180 days')
     and not exists (
     select 1 from public.explorer_job_failures f
      where f.epd = p.epd
        and f.bucket = array_to_string(d.r, ',') || '|' || array_to_string(d.s, ',')
        and f.failed_at > now() - interval '1 day')
   group by p.epd, d.r, d.s
   order by length(regexp_replace(split_part(p.epd, ' ', 1), '[^a-zA-Z]', '', 'g')) desc,
            count(distinct p.repertoire_id) desc
   limit p_limit;
$$;

-- Una pasada: hasta p_max posiciones o p_seconds segundos, lo que llegue antes. Es un
-- procedimiento que guarda (commit) cada posición al terminarla, como hacía la tarea de
-- GitHub: así la app ve enseguida lo descargado y no se queda esperando a que acabe toda
-- la pasada. Por eso no lleva SET ni security definer (no permiten commit); solo la llama
-- la tarea programada, como postgres. Si Lichess dice "más despacio", se para y no vuelve
-- a pedir hasta pasado un minuto.
-- No hace falta lanzarla a mano. Si se hace desde el editor SQL y falla a medias, puede quedar
-- el bloqueo de esa conexión cogido: se suelta con select pg_advisory_unlock_all().
create or replace procedure public.explorer_pasada(p_max integer default 40, p_seconds integer default 45)
language plpgsql
as $$
declare
  v_start timestamptz := clock_timestamp();
  v_lock bigint := hashtext('public.explorer_pasada');
  v_ratings integer[] := '{0,1000,1200,1400,1600,1800,2000,2200,2500}';
  v_speeds text[] := '{blitz,bullet,classical,correspondence,rapid,ultraBullet}';
  v_bucket text := '0,1000,1200,1400,1600,1800,2000,2200,2500|blitz,bullet,classical,correspondence,rapid,ultraBullet';
  v_epds text[];
  v_epd text;
  v_done integer := 0;
  v_errors integer := 0;
  v_note text := null;
  v_res jsonb;
begin
  -- Sin SET en la función (impediría el commit): se fija aquí, para toda la conexión.
  perform pg_catalog.set_config('search_path', 'pg_catalog, public', false);
  -- Nunca dos pasadas a la vez. El bloqueo es de la conexión: no se suelta con cada commit.
  if not pg_try_advisory_lock(v_lock) then return; end if;
  if exists (select 1 from public.explorer_job_state where paused_until > now()) then
    perform pg_advisory_unlock(v_lock);
    return;
  end if;

  select array_agg(epd) into v_epds from public.explorer_pending(p_max);

  foreach v_epd in array coalesce(v_epds, '{}'::text[]) loop
    exit when clock_timestamp() - v_start > make_interval(secs => p_seconds);
    begin
      v_res := public.explorer_fetch(v_epd, v_ratings, v_speeds);
    exception when others then
      v_res := jsonb_build_object('error', sqlerrm);
    end;
    if v_res->>'error' = 'rate' then
      update public.explorer_job_state set paused_until = now() + interval '61 seconds';
      v_note := 'Lichess pide esperar';
      commit;
      exit;
    elsif v_res->>'error' = 'sin_token' then
      v_note := 'falta el token de Lichess en el Vault';
      exit;
    elsif v_res ? 'error' then
      v_errors := v_errors + 1;
      v_note := 'último error: ' || (v_res::text);
      insert into public.explorer_job_failures (epd, bucket, error)
      values (v_epd, v_bucket, v_res::text)
      on conflict (epd, bucket) do update set failed_at = now(), error = excluded.error;
    else
      v_done := v_done + 1;
    end if;
    commit;
    perform pg_sleep(0.3);
  end loop;

  update public.explorer_job_state
     set last_run = now(), last_done = v_done,
         last_note = case when v_errors > 0 then v_errors || ' errores; ' else '' end || coalesce(v_note, '');
  perform pg_advisory_unlock(v_lock);
end;
$$;

-- Solo las llama la tarea programada (como postgres), nunca la app.
revoke execute on function public.explorer_pending(integer) from public, anon, authenticated;
revoke execute on routine public.explorer_pasada(integer, integer) from public, anon, authenticated;

-- Restos de pruebas anteriores en staging (una limpieza semanal por niveles que se descartó):
-- se deja de programar. En producción no existe y no hace nada.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'lichess-limpieza') then
    perform cron.unschedule('lichess-limpieza');
  end if;
end $$;

-- Cada minuto. Con el mismo nombre, volver a programarla la sustituye.
select cron.schedule('lichess-explorador', '* * * * *', 'call public.explorer_pasada()');
