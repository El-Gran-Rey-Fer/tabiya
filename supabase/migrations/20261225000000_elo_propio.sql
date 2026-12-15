-- Tu Elo en cada partida (games.user_elo), para calcular el delta con el rival (Estadísticas v2).
-- Solo añade una columna. Las partidas ya guardadas se rellenan leyendo WhiteElo/BlackElo de su pgn
-- según user_color. Repetible: solo toca filas con user_elo vacío; las sin Elo se quedan en null.
-- La columna hereda las reglas por fila (RLS) que ya tiene la tabla games.
alter table public.games add column if not exists user_elo integer;

update public.games g
   set user_elo = case g.user_color
         when 'white' then substring(g.pgn from '\[WhiteElo "(\d{1,4})"\]')::integer
         when 'black' then substring(g.pgn from '\[BlackElo "(\d{1,4})"\]')::integer
       end
 where g.user_elo is null
   and g.user_color in ('white', 'black');
