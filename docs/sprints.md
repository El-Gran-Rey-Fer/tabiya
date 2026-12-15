# Sprints

Un sprint por semana. El lunes se escriben el objetivo y el plan; al cerrar la semana, qué salió, qué no y por qué, en tres líneas. Sirve para ver si planificamos de más o de menos. Lo más nuevo, arriba.

## Plan hasta finales de enero (aprobado por Fer el 14 dic; ese mismo día el sprint 1 se amplía con nombre a ramas y racha, y todo se adelanta una semana)

Orden: primero lo que Fer usa cada día (árbol en el móvil); después Estadísticas v2, lo que más diferencia, que antes necesita diseño y dos piezas de datos (nombre de ramas y racha); luego cerrar la Meta 1 con la comodidad de ChessTempo; después la imagen para más betatesters; y al final compartir y clases, lo más grande y delicado. Es flexible: si vamos más rápido o más lento, se adapta al cerrar cada sprint. Tamaños: P (horas), M (un día), G (varios días).

- **Sprint 2 (21 a 27 dic): lo que no quepa de Estadísticas v2.** Fer pidió (15 dic) meter E0 a E6 en el sprint 1; si algo no llega, pasa aquí en el mismo orden. Detalle y criterios en `docs/hoja-de-ruta.md`, sección "Estadísticas v2". Fer: probarlas con sus partidas.
- **Sprint 3 (28 dic a 3 ene): nivel ChessTempo.** PR 7: atajos de teclado y rueda (P, Haiku). PR 8: límite de jugadas nuevas al día (M, Sonnet). PR 9: espacio lateral en el ordenador (M, Sonnet). PR 10: dirección propia por pantalla (M, Sonnet). Fer: qué va en el lateral y el límite por defecto; al cerrar, ver si la Meta 1 está cumplida.
- **Sprint 4 (4 a 10 ene): listos para más betatesters.** PR 11: diseño del front con la marca Mate en Dos (logo, entrada, repaso visual, animación al descargar partidas) (G, Sonnet). PR 12: inglés (M, Haiku). PR 13: descargar solas las partidas nuevas de Lichess (M, Sonnet). PR 14: repertorio de regalo de Andrés (P, Haiku). Fer: colores y logo, permiso de Andrés.
- **Sprints 5 y 6 (11 a 24 ene): compartir y clases.** PR 15: reglas de miembros (M, Sonnet, revisor). PR 16: compartir por invitación con roles (G, Sonnet, revisor). PR 17: el profesor ve progreso y partidas del alumno con permiso (G, Sonnet, revisor). PR 18: política de privacidad (P, Haiku). Fer: permisos de cada rol y probarlo con Andrés.
- **Más adelante:** antes de abrir al público, dominio, marca en Google, email con contraseña y correo propio, página de presentación con README y visitas. Final de producto: Inicio de verdad con rachas y logros, preparar partida contra un rival. Sin fecha: tramos de Elo de Lichess, colores en el árbol, login con Lichess, Chess.com, importar o exportar cursos, espacio en la base y licencia.

## Sprint 1: 14 a 20 dic

**Objetivo:** el árbol cómodo en el móvil, y Estadísticas v2 diseñadas y con sus piezas de datos (nombre de ramas y racha).

**Plan, en orden:**
1. PR 1: botón flotante que salta entre árbol y tablero y centra el árbol en la jugada actual (M, Sonnet). Hecho cuando: en el móvil, profundo en una línea, un toque lleva al tablero y otro vuelve a la jugada en el árbol. Con su prueba en Playwright.
2. PR 2: plegar solas las ramas donde no estás, con opción de abrirlas a mano (M, Sonnet). Después de la PR 1, porque toca el mismo árbol. Hecho cuando: el árbol enseña abierta solo la línea actual y se puede desplegar cualquier rama.
3. PR 3: nombre a las ramas (M, Sonnet, migración). **Hecho (#120, 14 dic).** Hecho cuando: se puede poner y cambiar el nombre de una rama en el árbol y se ve allí. Con su prueba.
4. (HECHO 14 dic, #119) PR 4: guardar la racha de estudio (días seguidos) en el servidor y enseñarla en la pestaña Estudio (M, Sonnet, migración). Hecho cuando: la racha sale igual en dos dispositivos. Con su prueba.
5. (HECHO 15 dic) Sesión de diseño de Estadísticas v2 con Fer, sin código. Diseño y encargos E0 a E6 en la hoja de ruta.
7. Estadísticas v2, todo en este sprint (Fer, 15 dic), todo Sonnet salvo E0 (Haiku). E0 (maqueta visual) y E1 (tu Elo en cada partida) ya tienen hilo propio. (HECHO 15 dic) E1 mergeada en la PR 124. Orden por dependencias: E0 y E1 en paralelo; E2 (partidas como repaso) no depende de ellas y puede ir a la vez; E3 (gráfica y tarjetas) necesita la maqueta aprobada (E0) y E1; E4 (contador estudio y partidas) necesita E2; E5 (árbol de calor) y E6 (fugas y huecos) solo necesitan E3, porque tocan Stats.tsx y TreeView.tsx, así que E5 y E6 van en serie después de E3, no a la vez. Se mergean de una en una con el "mergea" de Fer. Si el jueves 18 va justo, E6 pasa al sprint 2.
6. (HECHO 15 dic, #123) Arreglo urgente (Fer lo mete en el sprint): el cálculo de salidas del libro da "statement timeout" con muchas partidas (9596) y deja Estadísticas vacía. Tandas más pequeñas que se adaptan si una tarda, y un error no vacía la pantalla (S, Sonnet). Hecho cuando: con 9596 partidas Estadísticas abre y termina de calcular. Con su prueba.
8. (15 dic, Fer dijo ok) Fechas de la ficha tras la #129: (a) que la app enseñe cuánto falta del reprocesado de partidas (5.246 de 9.596 pendientes en la medición) y lo reanude si se corta; (b) que un "Próximo repaso" ya vencido diga "ahora" o "pendiente" y no "el año pasado" (`relative` en `src/lib/format.ts`, `PositionStats.tsx`). Una PR (M, Sonnet; la parte (b) sola sería Haiku). Antes, ver por qué se paró el reprocesado.

**Tareas de Fer:** decidir dónde va el botón y qué ramas se pliegan; nombrar sus ramas principales; cerrar el diseño de Estadísticas; probar en producción las notas del plan, Estadísticas (#113), "Entrenar esta rama" (#110) y "Ordenar por frecuencia"; oír el enroque en el móvil.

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

**Cierre (14 dic):**
- Salió: los seis puntos del plan, en fecha (el último, el sábado 13): lateral (#100), trasposiciones (#103), abrir al instante (#107, con Inicio desactivado en la #109), Estadísticas lentas resueltas con las salidas guardadas (#113, sustituye a la #112), bloquear repertorios sin posición inicial (#115) y "Estudiar esta rama" en azul (#114).
- Entró fuera del plan: entrenar rama con el camino previo (#110), Partidas en Ajustes (#111), Estadísticas en dos pestañas (#113), repertorio abierto arriba (#116), salir del modo introducir al guardar (#117) y "sin ver" en Estudio (#118). Todo eran ideas del 12 y 13 dic que se hicieron en el momento.
- No salió: nada del plan. Queda que Fer pruebe en producción lo nuevo (notas, Estadísticas, entrenar rama, ordenar por frecuencia).
- Por qué: el plan cabía; lo que falló fue la estimación ("caben del 1 al 3" fue pesimista) y la disciplina: el trabajo extra se coló sin pasar por la bandeja, justo la semana de la regla de oro. Además, la hoja de ruta y la bandeja no se limpiaban tras cada merge.
- Pasa al siguiente sprint: árbol en el móvil (botón flotante y plegar ramas) y diseñar Estadísticas v2. "Repensar Inicio" queda para el final de producto.
- Para la revisión: lo nuevo va a la bandeja y entra en el sprint solo si Fer lo dice; estimar con lo que de verdad tarda el constructor; limpiar hoja de ruta, bandeja y bitácora tras cada merge.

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
