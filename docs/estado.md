# Dónde estamos (24 nov 2026)

Actualízalo en cada PR. Corto: lo abierto y lo pendiente, no la historia.

## PR abiertas
- **#73 Lichess dentro de la base de datos: mergeada el 24 nov** (rama `lichess-en-la-base`). Independiente de la #71. `pg_cron` cada minuto, unas 40 posiciones; quita la tarea de Lichess de GitHub (la #64) del todo, para ahorrar Actions. Decidido por Fer el 24 nov: un solo nivel para todo el mundo (todo Lichess, todos los ritmos), sin filtro de nivel ni de ritmo en Ajustes, para no duplicar datos. Se quitan de la app el selector de Ajustes y el nivel en los textos.
  - Producción (diagnóstico de solo lectura, 24 nov): `pg_cron` disponible pero sin activar (la migración lo activa), token de Lichess en el Vault, caché con solo el nivel por defecto (6.779 posiciones, 6 MB). El cron acabará el resto en unas horas.
  - La descarga de GitHub de hoy sigue en marcha (acaba como mucho a las 17:06 UTC): no se cancela; escribe en la misma caché y la base solo pide lo que falta.
  - `migraciones.yml` ahora, en staging, marca como no aplicadas las migraciones de otras ramas (nunca las de main ni en producción). Por eso las migraciones deben poder repetirse y no reutilizar números de versión (regla en `CLAUDE.md`). Las funciones SQL tienen su prueba en CI (job `sql`).
- **#71 Sección Estadísticas** (rama `estadisticas-globales`). No se mergea tal como está. Se rehace como un solo cálculo con los repertorios (el repertorio es un filtro), con gráficos de evolución y la temporada de julio a junio en todos lados. Fallos conocidos en su migración: "lo que dice el libro" sale vacío (`array_agg` de listas) y las jugadas del rival no se separan por jugada. Va después de la #73.

## Pendiente de comprobar
- Escocés hasta 10.Da3 con el corte del 1 %, con los datos de Lichess.
- "Lo que más te puede salir y no tienes" (#57-#58) con datos completos.

## Decisiones abiertas
- Estadísticas unificadas (regla de Fer, 24 nov): nunca dos cálculos. Es el contenido de la #71.
- El corte por frecuencia o profundidad corta también los repasos (de momento se queda así).
- ¿Para qué abre Fer todavía ChessTempo? (dice si la meta 1 está cumplida)

## Conocido y sin hacer
- El Elo de Fer en cada partida no se guarda: no hay rendimiento frente al esperado.
- "Recalcular con mis repertorios" sigue bajándose todas las partidas.
- Repertorios ya importados: alternativas en orden alfabético (se arregla promoviendo o reimportando).

## Tareas de Fer
- Resumen de la Italiana a partir de la mini.
- Borrar la rama `diagnostico` en GitHub.
- Permiso de Andrés para su repertorio de regalo.
