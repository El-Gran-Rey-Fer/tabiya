# Sprints

Un sprint por semana. El lunes se escriben el objetivo y el plan; al cerrar la semana, qué salió, qué no y por qué, en tres líneas. Sirve para ver si planificamos de más o de menos. Lo más nuevo, arriba.

## Sprint corto del 11 al 13 dic

**Objetivo:** que la app vaya ágil en el móvil y cerrar lo que quedó a medias.

**Plan, en orden** (cada punto, su sesión y su PR):
1. Desplazamiento lateral en el móvil (PR #100, código hecho): revisar y que Fer lo pruebe. Hecho cuando: con un árbol ancho, el tablero no se mueve y solo se desplaza el árbol.
2. Trasposiciones (PR #103, código hecho): revisar y que Fer lo pruebe. Hecho cuando: la flecha lleva a la línea con la posición a la vista, y al ordenar las trasposiciones quedan en las secundarias.
3. Abrir al instante: enseñar lo guardado en el móvil y actualizar por detrás; Inicio sin la espera de 4 s. Se diseña con Fer antes (qué pasa con datos viejos). Sonnet y revisión a fondo. Hecho cuando: Mis repertorios aparece al momento sin esperar a la red. Pruebas: se ve lo guardado antes de la red y se actualiza después.
   **Diseño acordado con Fer (12 dic):**
   - Al abrir, se enseña al instante la copia guardada en el móvil (repertorios, progreso, árbol) y se actualiza por detrás, con una rayita "Actualizando"; los datos nuevos entran sin saltos. Sin copia (primera vez en un dispositivo), se espera como hoy.
   - Estudio y repasos: esperan a lo último un máximo de 2 s (para no pisar repasos hechos en otro dispositivo); sin red, usan la copia.
   - Guardar en el árbol: el cambio se ve al momento y ya no se descarga el repertorio entero tras cada guardado; la descarga completa es solo al abrirlo. Dos dispositivos editando a la vez no se ven hasta reabrir.
   - La app se abre en Mis repertorios; Inicio sigue en el menú y su consulta pesada solo corre si se entra en él (con su copia al instante). Repensar Inicio queda para el lunes.
   - Descarga del repertorio en paralelo (hoy va en tandas seguidas), para que crecer en repertorios no la haga más lenta.
4. Estadísticas lentas (pendiente del sprint anterior): guardar el cálculo pesado de las salidas del libro. Migración: Sonnet, staging primero y revisión a fondo. Hecho cuando: las estadísticas de un repertorio abren en el móvil sin error.
5. Bloquear repertorios que no empiezan en la posición inicial (pendiente del sprint anterior), con mensaje claro al importar. Haiku. Hecho cuando: importar un PGN que empieza en otra posición avisa y no crea el repertorio. Con su prueba.
6. Retoques: botón "Estudiar esta rama" en azul. Haiku, junto al punto 5 si da tiempo.

**Tareas de Fer:** probar las notas en producción (importar PGN con comentarios, "Ver plan", editar desde el estudio); oír el enroque en el móvil; "Ordenar por frecuencia" y comprobar que se queda al recargar.

**Realista:** caben del 1 al 3. El 4 es el más grande; si no llega, abre el sprint del lunes. El 5 y el 6, si sobra un rato.

**Para el lunes:** árbol en el móvil (botón flotante y plegar ramas) y repensar Inicio.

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
