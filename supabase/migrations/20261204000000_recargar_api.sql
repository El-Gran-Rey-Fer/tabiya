-- La API (PostgREST) no veía la función stats_progress recién creada
-- ("Could not find the function ... in the schema cache"). Se le pide que
-- recargue su caché. No cambia datos ni estructura.
notify pgrst, 'reload schema';
