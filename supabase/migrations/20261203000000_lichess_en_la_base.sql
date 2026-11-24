-- Los datos de Lichess se bajan dentro de la propia base de datos, con pg_cron,
-- en vez de con una tarea de GitHub (que salía con horas de retraso). Cada minuto
-- se piden unas 40 posiciones que falten, de una en una, con la misma función que
-- usa la app (explorer_fetch, que guarda en la caché común). Lo nuevo de un
-- repertorio se rellena en minutos y no hay tandas largas.
--
-- Qué se pide:
--   * El nivel por defecto (todos los niveles y ritmos) para las posiciones del
--     rival de todos los repertorios.
--   * El nivel que ha elegido cada usuario en Ajustes, solo para las posiciones de
--     sus repertorios, y antes que lo demás: al cambiar de filtro, lo tiene enseguida.
-- Lo bajado con un filtro se queda en la caché aunque se cambie de filtro.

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

-- Lee un texto como jsonb; si no lo es, null (un ajuste mal guardado no debe parar la tarea).
create or replace function public.jsonb_or_null(p text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::jsonb;
exception when others then
  return null;
end;
$$;

-- Posiciones que faltan (o con datos de hace más de 170 días; la caché da por
-- buenos los de hasta 180), en el orden en que conviene pedirlas.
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
  ), niveles as (
    select u.user_id,
           (select array_agg(x::int order by x::int) from jsonb_array_elements_text(u.n->'ratings') x) as r,
           (select array_agg(x order by x) from jsonb_array_elements_text(u.n->'speeds') x) as s
      from (select user_id, public.jsonb_or_null(data->>'tabiya-nivel-lichess') as n
              from public.user_settings where data ? 'tabiya-nivel-lichess') u
     where jsonb_typeof(u.n->'ratings') = 'array' and jsonb_typeof(u.n->'speeds') = 'array'
  ), posiciones as (
    -- Donde le toca jugar al rival: antes de su jugada o después de la nuestra.
    select m.repertoire_id, case when m.ours then m.to_epd else m.from_epd end as epd
      from public.repertoire_moves m
  ), pedidas as (
    select p.epd, d.r, d.s, 1 as orden, count(distinct p.repertoire_id) as reps
      from posiciones p cross join defecto d
     group by p.epd, d.r, d.s
    union all
    select p.epd, n.r, n.s, 0 as orden, count(distinct p.repertoire_id) as reps
      from posiciones p
      join public.repertoires rep on rep.id = p.repertoire_id
      join niveles n on n.user_id = rep.owner_id
     where n.r is not null and n.s is not null
     group by p.epd, n.r, n.s
  )
  select q.epd, q.r, q.s
    from pedidas q
   where not exists (
     select 1 from public.explorer_cache c
      where c.epd = q.epd
        and c.bucket = array_to_string(q.r, ',') || '|' || array_to_string(q.s, ',')
        and c.fetched_at > now() - interval '170 days')
     and not exists (
     select 1 from public.explorer_job_failures f
      where f.epd = q.epd
        and f.bucket = array_to_string(q.r, ',') || '|' || array_to_string(q.s, ',')
        and f.failed_at > now() - interval '1 day')
   group by q.epd, q.r, q.s
   -- Primero lo que ha elegido alguien; luego las posiciones con más piezas (las
   -- del principio, que son las que más pesan) y las que salen en más repertorios.
   order by min(q.orden),
            length(regexp_replace(split_part(q.epd, ' ', 1), '[^a-zA-Z]', '', 'g')) desc,
            max(q.reps) desc
   limit p_limit;
$$;

-- Una pasada: hasta p_max posiciones o p_seconds segundos, lo que llegue antes.
-- Si Lichess dice "más despacio", se para y no vuelve a pedir hasta pasado un minuto.
create or replace function public.explorer_tick(p_max integer default 40, p_seconds integer default 45)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := clock_timestamp();
  v_done integer := 0;
  v_errors integer := 0;
  v_note text := null;
  v_row record;
  v_res jsonb;
begin
  -- Nunca dos pasadas a la vez.
  if not pg_try_advisory_xact_lock(hashtext('public.explorer_tick')) then return 0; end if;
  if exists (select 1 from public.explorer_job_state where paused_until > now()) then return 0; end if;

  for v_row in select * from public.explorer_pending(p_max) loop
    exit when clock_timestamp() - v_start > make_interval(secs => p_seconds);
    begin
      v_res := public.explorer_fetch(v_row.epd, v_row.ratings, v_row.speeds);
    exception when others then
      v_res := jsonb_build_object('error', sqlerrm);
    end;
    if v_res->>'error' = 'rate' then
      update public.explorer_job_state set paused_until = now() + interval '61 seconds';
      v_note := 'Lichess pide esperar';
      exit;
    elsif v_res->>'error' = 'sin_token' then
      v_note := 'falta el token de Lichess en el Vault';
      exit;
    elsif v_res ? 'error' then
      v_errors := v_errors + 1;
      v_note := 'último error: ' || (v_res::text);
      insert into public.explorer_job_failures (epd, bucket, error)
      values (v_row.epd, array_to_string(v_row.ratings, ',') || '|' || array_to_string(v_row.speeds, ','), v_res::text)
      on conflict (epd, bucket) do update set failed_at = now(), error = excluded.error;
    else
      v_done := v_done + 1;
    end if;
    perform pg_sleep(0.3);
  end loop;

  update public.explorer_job_state
     set last_run = now(), last_done = v_done,
         last_note = case when v_errors > 0 then v_errors || ' errores; ' else '' end || coalesce(v_note, '');
  return v_done;
end;
$$;

-- Solo las llama la tarea programada (como postgres), nunca la app.
revoke execute on function public.explorer_pending(integer) from public, anon, authenticated;
revoke execute on function public.explorer_tick(integer, integer) from public, anon, authenticated;
revoke execute on function public.jsonb_or_null(text) from public, anon, authenticated;

-- Cada minuto. Con el mismo nombre, volver a programarla la sustituye.
select cron.schedule('lichess-explorador', '* * * * *', 'select public.explorer_tick()');
