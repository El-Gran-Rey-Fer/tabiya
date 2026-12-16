-- Diagnóstico de solo lectura: partidas como repaso y la ficha de 1.e4 (usuario con más filas en review_log).
\pset footer off
with u as (select user_id from review_log group by user_id order by count(*) desc limit 1)
select 'A total_game', count(*) as filas, count(l.to_epd) as con_to_epd, count(*) filter (where l.to_epd is null) as sin_to_epd
  from review_log l, u where l.source = 'game' and l.user_id = u.user_id;
with u as (select user_id from review_log group by user_id order by count(*) desc limit 1)
select 'B inicial', l.epd, l.to_epd, l.grade, count(*)
  from review_log l, u where l.source = 'game' and l.user_id = u.user_id
   and l.epd like 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w%'
 group by 2, 3, 4 order by 5 desc limit 10;
with u as (select user_id from review_log group by user_id order by count(*) desc limit 1)
select 'C top_game', l.epd, l.to_epd, count(*)
  from review_log l, u where l.source = 'game' and l.user_id = u.user_id
 group by 2, 3 order by 4 desc limit 8;
with u as (select user_id from review_log group by user_id order by count(*) desc limit 1)
select 'D inicial_otras_fuentes', l.source, l.to_epd is null as sin_to, count(*)
  from review_log l, u where l.user_id = u.user_id and l.epd like 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w%'
 group by 2, 3 order by 4 desc limit 10;
with u as (select user_id from review_log group by user_id order by count(*) desc limit 1)
select 'E applied', count(*) from game_review_applied g, u where g.user_id = u.user_id;
