-- Medición de solo lectura tras aplicar 20261270-20261272 (PR 156). Solo conteos y tiempos, sin datos de usuarios.
\set ON_ERROR_STOP off
\timing on
begin read only;
set local statement_timeout = '60s';

select count(*) as filas_cache from public.rep_position_cache;
select count(distinct repertoire_id) as repertorios_en_cache from public.rep_position_cache;

-- Usuario con más repertorios: solo para medir, no se muestra.
select owner_id::text as uid from public.repertoires group by owner_id order by count(*) desc limit 1 \gset
select id::text as rep from public.repertoires where owner_id = :'uid'::uuid limit 1 \gset

select set_config('request.jwt.claims', json_build_object('sub', :'uid', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', :'uid', true);
set local role authenticated;

select 'games_overview' as f, length(public.games_overview()::text) as bytes;
select 'games_evolution' as f, length(public.games_evolution('month')::text) as bytes;
select 'games_by_branch' as f, length(public.games_by_branch('white')::text) as bytes;
select 'games_to_study' as f, length(public.games_to_study('white')::text) as bytes;
select 'games_gaps' as f, length(public.games_gaps('white')::text) as bytes;
select 'games_heat' as f, length(public.games_heat(:'rep'::uuid)::text) as bytes;

rollback;
