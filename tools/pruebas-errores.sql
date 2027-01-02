-- Prueba de los errores del Inicio (migración 20261350000000) sobre un PostgreSQL de verdad, con lo mínimo
-- simulado. Uso: psql -d pruebas_errores -v ON_ERROR_STOP=1 -f tools/pruebas-errores.sql   (desde la raíz del repo)

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create schema auth;
create function auth.uid() returns uuid language sql stable as
$$ select '00000000-0000-0000-0000-00000000000f'::uuid $$;

create table public.games (id uuid primary key default gen_random_uuid(), user_id uuid default auth.uid(), user_color text, played_ts timestamptz, played_at date);
create table public.game_exit_cache (game_id uuid, user_id uuid default auth.uid(), epd text, played text, ply integer, repertoire_id uuid, kind text);
create table public.review_log (user_id uuid default auth.uid(), epd text, grade text, source text, reviewed_at timestamptz);

\o /dev/null
\i supabase/migrations/20261350000000_errores_repasados.sql
\o

-- Cuatro posiciones repetidas: a (5 veces), b (4), c (3), d (2). La última vez de cada una, hace 5 días.
with p(epd, n) as (values ('a', 5), ('b', 4), ('c', 3), ('d', 2)),
g as (
  insert into public.games (user_color, played_ts)
  select 'white', '2027-01-10 12:00+00'::timestamptz - interval '5 days' - i * interval '1 hour' from p, generate_series(1, n) i
  returning id
),
gn as (select id, row_number() over () as rn from g),
pn as (select epd, row_number() over (order by epd, i) as rn from p, generate_series(1, n) i)
insert into public.game_exit_cache (game_id, epd, played, ply, kind) select gn.id, pn.epd, 'd3', 7, 'mine' from gn join pn using (rn);

create function pg_temp.ahora() returns text language sql as $$
  select string_agg(epd || case when hit_at is null then '' else '*' end, ',' order by times desc)
    from public.recent_mistakes_v2('2026-12-11 00:00+00', '2027-01-10 00:00+00') $$;

create function pg_temp.espera(nombre text, quiero text) returns void language plpgsql as $$
begin
  if pg_temp.ahora() is distinct from quiero then raise exception '%: sale %, quería %', nombre, pg_temp.ahora(), quiero; end if;
end $$;

select pg_temp.espera('sin repasos', 'a,b,c');
-- No cuentan: un fallo estudiando, un acierto en partida ni un acierto anterior al último fallo.
insert into public.review_log (epd, grade, source, reviewed_at) values
  ('a', 'again', 'review', '2027-01-10 09:00+00'), ('a', 'good', 'game', '2027-01-10 09:00+00'), ('a', 'good', 'review', '2027-01-01 09:00+00');
select pg_temp.espera('lo que no cuenta', 'a,b,c');
insert into public.review_log (epd, grade, source, reviewed_at) values ('a', 'good', 'review', '2027-01-10 10:00+00');
select pg_temp.espera('acertada hoy', 'a*,b,c');
insert into public.review_log (epd, grade, source, reviewed_at) values ('b', 'good', 'review', '2027-01-09 10:00+00');
select pg_temp.espera('acertada ayer: entra la siguiente', 'a*,c,d');
-- Volver a acertarla hoy no la trae de vuelta; volver a fallarla en partida, sí.
insert into public.review_log (epd, grade, source, reviewed_at) values ('b', 'good', 'review', '2027-01-10 10:00+00');
select pg_temp.espera('repasada otra vez', 'a*,c,d');
with g as (insert into public.games (user_color, played_ts) values ('white', '2027-01-10 11:00+00') returning id)
insert into public.game_exit_cache (game_id, epd, played, ply, kind) select id, 'b', 'd3', 7, 'mine' from g;
select pg_temp.espera('fallada otra vez: vuelve, sin marca', 'b,a*,c');
\echo 'OK errores del Inicio'
