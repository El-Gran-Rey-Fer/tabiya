-- Dos cambios a la descarga de Lichess dentro de la base de datos (20261203):
--
--  1. El nivel que elige un usuario en Ajustes solo se baja entero cuando lleva 24 h
--     sin cambiar. Mientras tanto, funciona como antes: la app pide en el momento las
--     posiciones que se miran. Así, probar filtros no dispara descargas de unos 15 MB.
--  2. Cada domingo se borran de la caché los datos de niveles que no tiene puesto nadie
--     (se quedan el de por defecto y el actual de cada usuario). Es solo caché de
--     Lichess, se puede volver a bajar; la app lo pide otra vez si hace falta.
--
-- Se puede repetir sin problema (if not exists, or replace): en staging se marcan como
-- no aplicadas las migraciones de otras ramas y vuelven a ejecutarse.

-- Desde cuándo tiene cada usuario puesto su nivel actual. Solo la usan las funciones de abajo.
create table if not exists public.explorer_level_seen (
  user_id uuid primary key,
  nivel   jsonb not null,
  since   timestamptz not null default now()
);
alter table public.explorer_level_seen enable row level security;

-- El nivel de un ajuste, limpio: solo los tramos de Elo y los ritmos que conoce la app
-- (como readLevel en src/lib/explorer.ts). Cualquier usuario puede guardar un ajuste con
-- cualquier texto, así que lo que no vale se descarta. Si no queda ningún tramo o ningún
-- ritmo, no hay nivel (null) y cuenta el de por defecto.
create or replace function public.explorer_level_of(p text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with n as (select public.jsonb_or_null(p) as j),
  r as (
    -- Tramos: solo números, como en la app (1000.0 vale, "1000" no).
    select array_agg(distinct q.v order by q.v) as v from (
      select (e #>> '{}')::numeric::int as v
        from n, jsonb_array_elements(case when jsonb_typeof(n.j->'ratings') = 'array' then n.j->'ratings' else '[]'::jsonb end) e
       where case when jsonb_typeof(e) = 'number'
                  then (e #>> '{}')::numeric in (0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500) else false end
    ) q
  ), s as (
    -- Ritmos: solo textos conocidos.
    select array_agg(distinct q.v order by q.v) as v from (
      select e #>> '{}' as v
        from n, jsonb_array_elements(case when jsonb_typeof(n.j->'speeds') = 'array' then n.j->'speeds' else '[]'::jsonb end) e
       where case when jsonb_typeof(e) = 'string'
                  then (e #>> '{}') in ('ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence') else false end
    ) q
  )
  select case when r.v is not null and s.v is not null
              then jsonb_build_object('ratings', to_jsonb(r.v), 'speeds', to_jsonb(s.v)) end
    from r, s;
$$;

-- Apunta el nivel de cada usuario y desde cuándo lo tiene. Si lo cambia, vuelve a contar desde ahora.
create or replace function public.explorer_levels_sync()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.explorer_level_seen (user_id, nivel, since)
  select u.user_id, u.n, now()
    from (select user_id, public.explorer_level_of(data->>'tabiya-nivel-lichess') as n
            from public.user_settings where data ? 'tabiya-nivel-lichess') u
   where u.n is not null
  on conflict (user_id) do update
     set nivel = excluded.nivel, since = now()
   where public.explorer_level_seen.nivel is distinct from excluded.nivel;

  -- Quien ya no tiene un nivel propio válido puesto, deja de contar.
  delete from public.explorer_level_seen s
   where not exists (select 1 from public.user_settings us
                      where us.user_id = s.user_id and us.data ? 'tabiya-nivel-lichess'
                        and public.explorer_level_of(us.data->>'tabiya-nivel-lichess') is not null);
end;
$$;

-- Igual que antes, pero el nivel propio de cada usuario solo entra cuando lleva 24 h sin cambiar.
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
    -- El nivel ya está limpio (explorer_level_of): los valores son tramos y ritmos conocidos.
    select u.user_id,
           (select array_agg(x::int order by x::int) from jsonb_array_elements_text(u.n->'ratings') x) as r,
           (select array_agg(x order by x) from jsonb_array_elements_text(u.n->'speeds') x) as s
      from (select user_id, nivel as n from public.explorer_level_seen
             where since <= now() - interval '24 hours') u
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
   order by min(q.orden),
            length(regexp_replace(split_part(q.epd, ' ', 1), '[^a-zA-Z]', '', 'g')) desc,
            max(q.reps) desc
   limit p_limit;
$$;

-- Igual que antes, pero antes de pedir apunta los niveles de los usuarios.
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
  perform public.explorer_levels_sync();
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

-- Qué se borraría de la caché: cuántas posiciones tiene cada nivel que no usa nadie. Solo lee.
create or replace function public.explorer_cleanup_preview()
returns table (bucket text, posiciones bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with vivos as (
    select '0,1000,1200,1400,1600,1800,2000,2200,2500|blitz,bullet,classical,correspondence,rapid,ultraBullet' as bucket
    union
    select array_to_string(q.r, ',') || '|' || array_to_string(q.s, ',')
      from (select (select array_agg(x::int order by x::int) from jsonb_array_elements_text(l.n->'ratings') x) as r,
                   (select array_agg(x order by x) from jsonb_array_elements_text(l.n->'speeds') x) as s
              from (select public.explorer_level_of(data->>'tabiya-nivel-lichess') as n
                      from public.user_settings where data ? 'tabiya-nivel-lichess') l
             where l.n is not null) q
  )
  select c.bucket, count(*)
    from public.explorer_cache c
   where not exists (select 1 from vivos v where v.bucket = c.bucket)
   group by c.bucket;
$$;

-- Limpieza semanal de la caché de Lichess: borra los niveles que no tiene puesto nadie
-- (se quedan el de por defecto y el actual de cada usuario) y los errores de más de una semana.
-- Devuelve cuántas posiciones borró.
create or replace function public.explorer_cleanup()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  with vivos as (
    select '0,1000,1200,1400,1600,1800,2000,2200,2500|blitz,bullet,classical,correspondence,rapid,ultraBullet' as bucket
    union
    select array_to_string(q.r, ',') || '|' || array_to_string(q.s, ',')
      from (select (select array_agg(x::int order by x::int) from jsonb_array_elements_text(l.n->'ratings') x) as r,
                   (select array_agg(x order by x) from jsonb_array_elements_text(l.n->'speeds') x) as s
              from (select public.explorer_level_of(data->>'tabiya-nivel-lichess') as n
                      from public.user_settings where data ? 'tabiya-nivel-lichess') l
             where l.n is not null) q
  )
  delete from public.explorer_cache c
   where not exists (select 1 from vivos v where v.bucket = c.bucket);
  get diagnostics v_deleted = row_count;
  delete from public.explorer_job_failures where failed_at < now() - interval '7 days';
  return v_deleted;
end;
$$;

-- Solo las llama la tarea programada (como postgres), nunca la app.
revoke execute on function public.explorer_level_of(text) from public, anon, authenticated;
revoke execute on function public.explorer_levels_sync() from public, anon, authenticated;
revoke execute on function public.explorer_cleanup() from public, anon, authenticated;
revoke execute on function public.explorer_cleanup_preview() from public, anon, authenticated;

-- Los domingos a las 4:41 UTC. Con el mismo nombre, volver a programarla la sustituye.
select cron.schedule('lichess-limpieza', '41 4 * * 0', 'select public.explorer_cleanup()');
