-- Marcas de cada jugada del repertorio, que heredan hacia abajo:
-- - important (⭐): lo importante, que se estudia antes y forma el resumen
--   ("Estudiar lo importante": la línea hasta la jugada y lo que cuelga de ella).
-- - no_study: se queda en el libro, pero el estudio no lo pide. Gana a important.
alter table public.repertoire_moves add column important boolean not null default false;
alter table public.repertoire_moves add column no_study boolean not null default false;
