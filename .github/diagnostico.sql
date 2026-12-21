-- Diagnóstico de solo lectura: tamaños y planes reales de las piezas de Estadísticas de partidas.
\set ON_ERROR_STOP off
begin;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', json_build_object('sub', (select user_id from public.games group by user_id order by count(*) desc limit 1))::text, true);
set local role authenticated;
select 'T repertoires', count(*) from public.repertoires;
select 'T repertoire_moves', count(*) from public.repertoire_moves;
select 'T rep_positions', count(*) from public.rep_positions();
select 'T game_exit_cache', count(*) from public.game_exit_cache;
select 'T game_positions', count(*), round(avg(cardinality(epds))) from public.game_positions;
explain (analyze, buffers, timing off, costs off) select count(*) from public.games_book_rows();
explain (analyze, buffers, timing off, costs off) select count(*) from public.rep_positions();
explain (analyze, buffers, timing off, costs off) select count(*) from public.games_book_rows() gr join public.rep_positions() rp on rp.color = gr.user_color and rp.epd = gr.epd;
explain (analyze, buffers, timing off, costs off) select count(*) from public.repertoires r cross join lateral public.rep_branch_map(r.id) b;
explain (analyze, buffers, timing off, costs off)
with rep as (select r.id, r.color from public.repertoires r order by name limit 1),
  rp as materialized (select epd from public.rep_positions() where rep_id = (select id from rep)),
  gr as materialized (
    select g.* from public.games_book_rows() g
     where g.kind in ('mine', 'gap') and g.user_color = (select color from rep) and g.epd in (select epd from rp)
  ), path as (
    select distinct gr.id, u.epd
      from gr join public.game_positions gp on gp.game_id = gr.id
     cross join lateral unnest(gp.epds[(gr.ply - (gr.my_ok + gr.opp_ok)):gr.ply]) as u(epd)
     where u.epd in (select epd from rp)
  ) select count(*) from path;
rollback;
