# Bandeja de entrada

Ideas sin clasificar todavía. Se vacía en el triage: cada idea pasa a una meta de `docs/hoja-de-ruta.md`.

| Fecha | Idea |
|---|---|
| 1 dic | Subpáginas con dirección propia (por ejemplo `/estadisticas`, `/repertorio/<id>/estadisticas`), para que al refrescar no te lleve a la principal y se pueda abrir una pantalla directamente (también para medir el rendimiento de las estadísticas) |
| 1 dic | Retoque (para la PR de Retoques): el botón "Estudiar esta rama" tiene que ir en azul, como "Estudiar", para que no se pierda |
| 30 nov | Escala de las estadísticas de partidas: cada pantalla recalcula las salidas de todas las partidas (1,3 a 2,5 s con 10 000 partidas medidas con datos sintéticos) y el libro se arma leyendo toda repertoire_moves con RLS fila a fila. Si crece o se acerca al límite de tiempo de Supabase, guardar el resultado por versión del libro o aligerar la RLS |
| 30 nov | Comentarios en las jugadas del repertorio, para poder leer el plan de una posición cuando la estudias. (La columna `comment` ya existe en `repertoire_moves` pero ninguna pantalla la usa, y los comentarios de un PGN importado se pierden) |
| 24 nov | Elo de los rivales de Lichess: si a Fer le hace falta, 3 o 4 tramos de Elo sin ritmos (el Elo cambia el orden de aprender, el ritmo casi no), quizá elegido solo según el Elo de sus rivales en sus partidas. El ritmo se descartó |
