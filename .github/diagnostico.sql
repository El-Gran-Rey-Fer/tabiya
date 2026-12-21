-- Diagnóstico de solo lectura: desglose de games_overview para el usuario con más partidas.
\set ON_ERROR_STOP off
\timing on
begin;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', json_build_object('sub', (select user_id from public.games group by user_id order by count(*) desc limit 1))::text, true);
set local role authenticated;
select 'P0 base';
select 'P1 book_rows+rep_positions join', count(*) from public.games_book_rows() gr join public.rep_positions() rp on rp.color = gr.user_color and rp.epd = gr.epd;
select 'P2 solo dep (rep_branch_map x28)', count(*) from public.repertoires r cross join lateral public.rep_branch_map(r.id) b;
select 'P3 total games', count(*) from public.games g where g.user_id = (select auth.uid());
select 'P4 games_heat', length(public.games_heat((select id from public.repertoires order by name limit 1))::text);
select 'P5 games_overview', length(public.games_overview()::text);
rollback;
