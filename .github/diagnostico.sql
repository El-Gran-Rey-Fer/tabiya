set default_transaction_read_only = on;
-- Posición tras 1.e4 c5 2.d4 cxd4 3.c3 dxc3 4.Nxc3 (mueve el negro). Qué tienen guardado las desviaciones.
select 'DESV', r.name, gd.kind, gd.played, count(*) as n, max(g.played_at) as ultima, gd.expected::text
  from public.game_deviations gd
  join public.games g on g.id = gd.game_id
  join public.repertoires r on r.id = gd.repertoire_id
 where gd.epd like 'rnbqkbnr/pp1ppppp/8/8/4P3/2N5/PP3PPP/R1BQKBNR b %'
 group by r.name, gd.kind, gd.played, gd.expected
 order by n desc limit 20;
-- Qué jugadas hay AHORA en el libro desde esa posición, por repertorio.
select 'LIBRO', r.name, r.color, m.san, m.ours
  from public.repertoire_moves m join public.repertoires r on r.id = m.repertoire_id
 where m.from_epd like 'rnbqkbnr/pp1ppppp/8/8/4P3/2N5/PP3PPP/R1BQKBNR b %'
 order by r.name, m.san;
-- Todas las desviaciones gap con 4...Nc6 (por si la posición se guardó con otra clave).
select 'NC6', r.name, gd.epd, gd.expected::text, count(*) as n
  from public.game_deviations gd join public.repertoires r on r.id = gd.repertoire_id
 where gd.kind = 'gap' and gd.played = 'Nc6'
 group by r.name, gd.epd, gd.expected order by n desc limit 8;
