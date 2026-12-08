# Sprints

Un sprint por semana. El lunes se escriben el objetivo y el plan; al cerrar la semana, qué salió, qué no y por qué, en tres líneas. Sirve para ver si planificamos de más o de menos. Lo más nuevo, arriba.

## Semana del 30 nov

**Objetivo:** estudiar en Tabiya sin echar de menos ChessTempo, y que las estadísticas de partidas digan la verdad.

**Contexto:** Fer ya no estudia en ChessTempo, lo tiene de referencia; Tabiya aún no está a su nivel. Ya hay betatesters dando feedback.

**Plan, en orden** (cada punto, su sesión y su PR):
1. Retoques: sonido del enroque más corto y pegado a la jugada, y un solo botón "Salir".
2. Estadísticas: un solo libro por color (una partida solo sale del libro en una posición que no está en ningún repertorio de ese color; huecos por posición, no por repertorio). Grande y delicada: revisión a fondo.
3. Estadísticas, pantalla: que no salte al cargar y 5 a 10 por sección.
4. Notas del plan: comentarios y flechas en el estudio, y conservar los comentarios de los PGN importados. Se diseña con Fer antes de construir.

**Cierre (8 dic):**
- Salió: los cuatro puntos, todo mergeado. Retoques (enroque y un solo "Salir"); un solo libro por color en las estadísticas (#86); estadísticas sin saltos y con 10 por sección (#92) y arreglos del móvil (#93, #94); notas del plan completas: base con importar y exportar PGN (#95), notas y flechas en el árbol (#97) y botón "Ver plan" con edición desde el estudio (#98).
- No salió: arreglar que las estadísticas de un repertorio, en el móvil, tarden tanto que la base corta la consulta (sigue en la bandeja, sin arreglar). Tampoco el bloqueo de repertorios que no empiezan en la posición inicial.
- Por qué: el punto 4 resultó mucho más grande de lo previsto (tres fases) y se llevó casi toda la segunda mitad de la semana. Planificamos de menos para esa parte.
- Pasa al siguiente sprint: las estadísticas lentas en el móvil (guardar las salidas del libro por versión), el bloqueo de repertorios sin posición inicial, y la prueba de Fer en producción de las notas (importar PGN con comentarios, "Ver plan", editar desde el estudio).
- Para la revisión: las pruebas que exigen que una migración sea la última (la de la #92 rompió main al llegar la #93; ya hay regla de no escribirlas, falta ver cómo evitarlas en los encargos).
