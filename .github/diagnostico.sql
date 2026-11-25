set default_transaction_read_only = on;
-- Partidas donde el rival jugó 4...Nc6 en el Morra aceptado y la app dice que falta en el libro.
with d as (
  select gd.repertoire_id, gd.epd, gd.expected, count(*) as n,
         min(g.played_at) as primera, max(g.played_at) as ultima
    from public.game_deviations gd
    join public.games g on g.id = gd.game_id
   where gd.kind = 'gap' and gd.played = 'Nc6'
     and gd.expected @> array['a6','e6','e5','g6','d6']
   group by gd.repertoire_id, gd.epd, gd.expected
)
select 'GAP', r.name, r.color, d.n, d.primera, d.ultima, d.expected::text,
       (select string_agg(m.san, ',' order by m.san) from public.repertoire_moves m
         where m.repertoire_id = d.repertoire_id and m.from_epd = d.epd) as libro_ahora,
       (select count(*) from public.repertoire_moves m where m.repertoire_id = d.repertoire_id) as jugadas_del_rep
  from d join public.repertoires r on r.id = d.repertoire_id;
-- Otros repertorios del mismo color que tengan esa posición y 4...Nc6.
select 'OTROS', r.name, r.color, m.san
  from public.repertoire_moves m join public.repertoires r on r.id = m.repertoire_id
 where m.san = 'Nc6' and m.from_epd in (
   select gd.epd from public.game_deviations gd
    where gd.kind = 'gap' and gd.played = 'Nc6' and gd.expected @> array['a6','e6','e5','g6','d6']);
