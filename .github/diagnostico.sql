-- Diagnóstico de solo lectura: filas que devuelve move_review_totals para el usuario de Fer, y la fila de 1.e4.
\pset footer off
begin;
select set_config('request.jwt.claims', json_build_object('sub', (select user_id from review_log group by user_id order by count(*) desc limit 1))::text, true);
set local role authenticated;
select 'K filas_totales', count(*) from public.move_review_totals();
select 'L e4', epd, to_epd, study_ok, study_fail, game_ok, game_fail from public.move_review_totals() where to_epd = 'rnbqkbnr/pppp1ppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -' or to_epd like 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b%';
select 'M distintas_en_review_log', count(*) from (select distinct epd, coalesce(to_epd, '') from public.review_log where user_id = (select user_id from review_log group by user_id order by count(*) desc limit 1)) x;
rollback;
