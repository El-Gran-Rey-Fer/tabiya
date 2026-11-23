-- Partidas calculadas en el servidor: la lista se pide por páginas, con los
-- filtros y el resumen (victorias, salidas del libro...) hechos aquí, en vez de
-- descargar todas las partidas cada vez (con miles, tardaba mucho).

-- Cada partida con su desviación (la del repertorio con el que se comparó) y
-- su resultado para ti. Solo las tuyas.
create function public.my_games()
returns table (
  id uuid, played_at date, played_ts timestamptz, speed text, user_color text, account text,
  opponent text, opponent_elo integer, result text, source text, source_id text,
  repertoire_id uuid, kind text, ply integer, epd text, expected text[], played text, book_plies integer,
  outcome text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select g.id, g.played_at, g.played_ts, g.speed, g.user_color, g.account, g.opponent, g.opponent_elo, g.result,
         g.source, g.source_id,
         d.repertoire_id, d.kind, d.ply, d.epd, d.expected, d.played, d.book_plies,
         case
           when g.result = '1/2-1/2' then 'draw'
           when g.result = '1-0' then case g.user_color when 'white' then 'win' when 'black' then 'loss' end
           when g.result = '0-1' then case g.user_color when 'black' then 'win' when 'white' then 'loss' end
         end
    from public.games g
    left join lateral (
      select x.* from public.game_deviations x where x.game_id = g.id order by x.repertoire_id limit 1
    ) d on true
   where g.user_id = (select auth.uid());
$$;
revoke execute on function public.my_games() from public, anon;
grant execute on function public.my_games() to authenticated;

-- Una página de la lista, con los filtros de la pantalla Partidas. p_filters:
-- account, speed, year ('2025'), rep (id, o '-' = sin repertorio), result
-- (win/draw/loss), kind (mine/gap/end/inside), since (fecha ISO). Devuelve
-- {total, sum: {win, draw, loss, mine, gap, end, inside}, rows: [...]}.
create function public.games_page(p_filters jsonb default '{}'::jsonb, p_offset integer default 0, p_limit integer default 100)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with f as (
    select * from public.my_games() g
     where (coalesce(p_filters->>'account', '') = '' or g.account = p_filters->>'account')
       and (coalesce(p_filters->>'speed', '') = '' or g.speed = p_filters->>'speed')
       and (coalesce(p_filters->>'year', '') = '' or to_char(g.played_at, 'YYYY') = p_filters->>'year')
       and (coalesce(p_filters->>'rep', '') = ''
            or (p_filters->>'rep' = '-' and g.repertoire_id is null)
            or g.repertoire_id::text = p_filters->>'rep')
       and (coalesce(p_filters->>'result', '') = '' or g.outcome = p_filters->>'result')
       and (coalesce(p_filters->>'kind', '') = '' or g.kind = p_filters->>'kind')
       and (p_filters->>'since' is null
            or coalesce(g.played_ts, g.played_at::timestamptz) >= (p_filters->>'since')::timestamptz)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'sum', (select jsonb_build_object(
              'win', count(*) filter (where outcome = 'win'),
              'draw', count(*) filter (where outcome = 'draw'),
              'loss', count(*) filter (where outcome = 'loss'),
              'mine', count(*) filter (where kind = 'mine'),
              'gap', count(*) filter (where kind = 'gap'),
              'end', count(*) filter (where kind = 'end'),
              'inside', count(*) filter (where kind = 'inside')) from f),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.played_at desc nulls last, p.id)
        from (select * from f order by played_at desc nulls last, id
               limit least(greatest(p_limit, 1), 20000) offset greatest(p_offset, 0)) p
    ), '[]'::jsonb)
  );
$$;
revoke execute on function public.games_page(jsonb, integer, integer) from public, anon;
grant execute on function public.games_page(jsonb, integer, integer) to authenticated;

-- Valores para los desplegables de filtros: cuentas, ritmos y años con partidas.
create function public.games_facets()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'accounts', coalesce((select jsonb_agg(distinct account) from public.games where user_id = (select auth.uid()) and account is not null), '[]'::jsonb),
    'speeds', coalesce((select jsonb_agg(distinct speed) from public.games where user_id = (select auth.uid()) and speed is not null), '[]'::jsonb),
    'years', coalesce((select jsonb_agg(distinct to_char(played_at, 'YYYY') order by to_char(played_at, 'YYYY') desc)
                        from public.games where user_id = (select auth.uid()) and played_at is not null), '[]'::jsonb)
  );
$$;
revoke execute on function public.games_facets() from public, anon;
grant execute on function public.games_facets() to authenticated;
