# Dónde estamos (24 nov 2026)

Actualízalo en cada PR. Corto: lo abierto y lo pendiente, no la historia.

## PR abiertas, en cadena (mergear 69, luego 71, luego 73)
Al mergear una, cambia la base de la siguiente a `main` y actualízala.
- **#69 Visor de partida** (rama `visor-partida`). Tablero pequeño y "ver partida" en cada fila de Partidas; arreglo del desplazamiento en el móvil (las cuentas de Partidas ensanchaban la página) y X en el tablero ampliado. Pruebas: `gameLine` y `moveSquares` en vitest (el enroque se dibuja hasta g o c) y Playwright a 412 y 360 px. CI en verde. Fer la sigue viendo desplazada en su móvil: la vista previa entra con la cuenta de prueba (otros datos), así que falta confirmarlo con su ancho de pantalla y su cuenta.
- **#71 Sección Estadísticas** (rama `estadisticas-globales`). Arreglada la página en blanco (un `expected` nulo); `normalizeStats` y un `ErrorBoundary` para que ninguna pantalla deje la app en blanco. CI en verde.
- **#73 Lichess dentro de la base de datos** (rama `lichess-en-la-base`). `pg_cron` cada minuto, unas 40 posiciones; quita la tarea de Lichess de GitHub. Probado en staging.
  - Pendiente de que Fer apruebe dos cambios: (a) el nivel propio de un usuario solo se baja entero cuando lleva 24 h sin cambiar; antes, bajo demanda como ahora; (b) limpieza semanal de filtros que no tiene puestos nadie (se quedan el de por defecto y el actual de cada usuario).
  - Datos: un filtro completo son unas 13.600 posiciones, unos 15 MB y unas 5,5 h a 40 por minuto. Límite de la base: 500 MB.

## Pendiente de comprobar
- Escocés hasta 10.Da3 con el corte del 1 %, con los datos de Lichess.
- "Lo que más te puede salir y no tienes" (#57-#58) con datos completos.

## Decisiones abiertas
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
