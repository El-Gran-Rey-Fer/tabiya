# Bandeja de entrada

Ideas sin clasificar todavía. Se vacía en el triage: cada idea pasa a una meta de `docs/hoja-de-ruta.md`.

| Fecha | Idea |
|---|---|
| 10 dic | Móvil: ir rápido entre árbol y tablero. Estando profundo en una línea, al subir al tablero y volver, no te encuentras en el árbol (hoy en móvil el árbol no tiene caja propia y la página no sigue a la jugada actual). Opciones: A) botón flotante que salta entre tablero y árbol y, al bajar, el árbol se centra en la jugada actual; B) tablero fijo arriba y árbol en un panel con su propio scroll que sigue la jugada; C) plegar solas las ramas donde no estás. Pendiente de que Fer elija (recomendada: A+C) |
| 1 dic | Fallo real en el móvil (v0.88): al abrir las estadísticas de un repertorio sale "canceling statement due to statement timeout" (la base corta la consulta por tardar demasiado). Es el caso que preveía la fila de escala del 30 nov: pasa de posible a real. No bloquea el estudio, solo las estadísticas. Decidido: se sigue la hoja de ruta y se fija en el triage cuándo se arregla (guardar las salidas del libro por versión, y no repetir el cálculo pesado en resumen y evolución) |
| 1 dic | Subpáginas con dirección propia (por ejemplo `/estadisticas`, `/repertorio/<id>/estadisticas`), para que al refrescar no te lleve a la principal y se pueda abrir una pantalla directamente (también para medir el rendimiento de las estadísticas) |
| 1 dic | Retoque (para la PR de Retoques): el botón "Estudiar esta rama" tiene que ir en azul, como "Estudiar", para que no se pierda |
| 30 nov | Escala de las estadísticas de partidas: cada pantalla recalcula las salidas de todas las partidas (1,3 a 2,5 s con 10 000 partidas medidas con datos sintéticos) y el libro se arma leyendo toda repertoire_moves con RLS fila a fila. Si crece o se acerca al límite de tiempo de Supabase, guardar el resultado por versión del libro o aligerar la RLS |
| 30 nov | Comentarios en las jugadas del repertorio, para poder leer el plan de una posición cuando la estudias. (La columna `comment` ya existe en `repertoire_moves` pero ninguna pantalla la usa, y los comentarios de un PGN importado se pierden) |
| 24 nov | Elo de los rivales de Lichess: si a Fer le hace falta, 3 o 4 tramos de Elo sin ritmos (el Elo cambia el orden de aprender, el ritmo casi no), quizá elegido solo según el Elo de sus rivales en sus partidas. El ritmo se descartó |
