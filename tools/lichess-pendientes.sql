-- Posiciones del rival de todos los repertorios que aún no tienen datos de
-- Lichess (o los tienen de hace más de 180 días), para cada nivel en uso:
-- "todos" (el de por defecto) y el que haya elegido cada usuario en Ajustes.
-- Primero las que tienen más piezas (las más cercanas al principio, que son
-- las que más pesan) y las que salen en más repertorios.
-- Salida: epd | niveles | ritmos (formato de array de Postgres).
with niveles as (
  select '{0,1000,1200,1400,1600,1800,2000,2200,2500}'::int[] as r,
         '{blitz,bullet,classical,correspondence,rapid,ultraBullet}'::text[] as s
  union
  select (select array_agg(x::int order by x::int) from jsonb_array_elements_text(n->'ratings') x),
         (select array_agg(x order by x) from jsonb_array_elements_text(n->'speeds') x)
    from (select (data->>'tabiya-nivel-lichess')::jsonb as n from public.user_settings
           where data ? 'tabiya-nivel-lichess') u
  union
  -- Para probar el script: un nivel que nadie usa (solo con PRUEBA=1).
  select '{2500}'::int[], '{classical}'::text[] where :'prueba' = '1'
), posiciones as (
  select epd, count(distinct repertoire_id) as reps from (
    select from_epd as epd, repertoire_id from public.repertoire_moves where not ours
    union all
    select to_epd, repertoire_id from public.repertoire_moves where ours
  ) p group by epd
)
select p.epd, n.r, n.s
  from posiciones p cross join niveles n
 where n.r is not null and n.s is not null
   and not exists (
     select 1 from public.explorer_cache c
      where c.epd = p.epd
        and c.bucket = array_to_string(n.r, ',') || '|' || array_to_string(n.s, ',')
        and c.fetched_at > now() - interval '170 days')
 order by length(regexp_replace(split_part(p.epd, ' ', 1), '[^a-zA-Z]', '', 'g')) desc, p.reps desc
 limit :limite;
