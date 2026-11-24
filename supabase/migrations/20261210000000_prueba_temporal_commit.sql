-- TEMPORAL, solo para probar en staging que el reloj guarda cada posición con commit.
-- Pone tres posiciones de la caché como caducadas (más de 180 días) para que la próxima pasada
-- las vuelva a pedir. Se quita antes de mergear.
update public.explorer_cache set fetched_at = now() - interval '181 days'
 where (epd, bucket) in (select epd, bucket from public.explorer_cache order by epd limit 3);
