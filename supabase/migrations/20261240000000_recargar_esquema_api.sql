-- Recarga la caché de la API (PostgREST) para que vea las funciones nuevas, como move_review_totals. Repetible.
notify pgrst, 'reload schema';
