# Bandeja de entrada

Ideas sin clasificar todavía. Se vacía en el triage: cada idea pasa a una meta de `docs/hoja-de-ruta.md`.

| Fecha | Idea |
|---|---|
| 14 dic 2026 | Prueba inestable: `e2e/estadisticas.e2e.ts` (móvil, medición de saltos de diseño) falló una vez y pasó al relanzar, sin tocar código. Para la prueba de saltos más tolerante de la PR 6. |
| 14 dic 2026 | Panel de uso privado para Fer: usuarios (altas, activos por semana) y qué usan más (repasos por modo: repasar, aprender, drill, partida, repertorios, partidas importadas), para decidir qué desarrollar. Es solo para Fer y el equipo, NO es una pantalla de la app de los usuarios. Hoy no hay analítica de visitas ni de pantallas; los datos salen de Supabase por consultas de solo lectura. Diseño pendiente. Debe excluir las cuentas de prueba (@tabiya.test) en todas las cifras. |
| 14 dic 2026 | Versión de la app legible: hoy se muestra un hash (ej. 3296d04). Fer quiere saber de un vistazo qué PR o versión está desplegada (ej. "PR 121"), no números hex. Diseño pendiente. |
| 15 dic 2026 | FALLO Estadísticas > Partidas: "Actualizando las salidas del libro... 6000 de 9596" acaba en "canceling statement due to statement timeout" y luego "No hay partidas con estos filtros". Causa probable: `refresh_game_exits(p_limit default 1500)` (migración 20261221000000_salidas_guardadas.sql) recalcula 1500 partidas por llamada y con 9596 partidas una tanda pasa el límite de tiempo de Supabase (unos 8 s). Las tandas hechas (6000) quedan guardadas; solo se pierde lo calculado. Arreglo propuesto: tandas mucho más pequeñas (p. ej. 300), reducir si una tanda da timeout, y que el error no deje la pantalla vacía (mostrar los datos que ya hay). Sin tocar datos de partidas. Pendiente de meter en sprint. |
