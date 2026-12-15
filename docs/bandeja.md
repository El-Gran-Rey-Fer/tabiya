# Bandeja de entrada

Ideas sin clasificar todavía. Se vacía en el triage: cada idea pasa a una meta de `docs/hoja-de-ruta.md`.

| Fecha | Idea |
|---|---|
| 14 dic 2026 | Prueba inestable: `e2e/estadisticas.e2e.ts` (móvil, medición de saltos de diseño) falló una vez y pasó al relanzar, sin tocar código. Para la prueba de saltos más tolerante de la PR 6. |
| 14 dic 2026 | Panel de uso privado para Fer: usuarios (altas, activos por semana) y qué usan más (repasos por modo: repasar, aprender, drill, partida, repertorios, partidas importadas), para decidir qué desarrollar. Es solo para Fer y el equipo, NO es una pantalla de la app de los usuarios. Hoy no hay analítica de visitas ni de pantallas; los datos salen de Supabase por consultas de solo lectura. Diseño pendiente. Debe excluir las cuentas de prueba (@tabiya.test) en todas las cifras. |
| 14 dic 2026 | Versión de la app legible: hoy se muestra un hash (ej. 3296d04). Fer quiere saber de un vistazo qué PR o versión está desplegada (ej. "PR 121"), no números hex. Diseño pendiente. |
| 15 dic 2026 | Partidas bullet en "partidas como repaso" (PR 125): hacer activable o desactivable la regla de que el bullet no cuenta como fallo. Fer a veces usa bullet a propósito para comprobar si se acuerda de una línea (si la hace en menos de un minuto, sirve) y otras para hacer tonterías. |
| 15 dic 2026 | Ajustes: dividirlo en subpestañas (ya hay muchas opciones distintas) y acortar el texto explicativo de la casilla de partidas como repaso, que es demasiado largo. |
| 15 dic 2026 | Rediseñar "partidas como repaso" (PR 125): hoy el recorrido solo se hace al marcar la casilla (guarda por partida qué ya se aplicó, así que marcar y desmarcar no repite lo hecho, pero lo pendiente se procesa de golpe al marcar y cada acierto se guarda uno a uno en el móvil, lo que será lento con miles de partidas). Idea: calcular el resultado de cada partida (qué jugadas del libro acertaste o fallaste) al importarla, esté la casilla marcada o no, y guardarlo; la casilla solo decide si ese resultado cuenta para el repaso, y al marcarla se aplica en una sola escritura. Diseño pendiente, dentro de Estadísticas v2 (E2/E4). |
