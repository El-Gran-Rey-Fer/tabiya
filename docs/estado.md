# Dónde estamos (24 nov 2026)

Actualízalo en cada PR. Corto: lo abierto y lo pendiente, no la historia.

## PR abiertas, en cadena (mergear 71, luego 73)
Al mergear una, cambia la base de la siguiente a `main` y actualízala.
- **#71 Sección Estadísticas** (rama `estadisticas-globales`). Arreglada la página en blanco (un `expected` nulo); `normalizeStats` y un `ErrorBoundary` para que ninguna pantalla deje la app en blanco. Fer pidió gráficos de evolución como en los repertorios: van en una PR aparte, encima de la #73, porque necesitan una función nueva en la base de datos y staging ya va por delante con la migración de la #73. Aquí queda la tabla por temporada. Decidido por Fer: la temporada va de julio a junio en todos lados (los repertorios iban de septiembre a agosto: cambiado en esta PR).
- **#73 Lichess dentro de la base de datos** (rama `lichess-en-la-base`). `pg_cron` cada minuto, unas 40 posiciones; quita la tarea de Lichess de GitHub. Probado en staging.
  - Pendiente de que Fer apruebe dos cambios: (a) el nivel propio de un usuario solo se baja entero cuando lleva 24 h sin cambiar; antes, bajo demanda como ahora; (b) limpieza semanal de filtros que no tiene puestos nadie (se quedan el de por defecto y el actual de cada usuario).
  - Datos: un filtro completo son unas 13.600 posiciones, unos 15 MB y unas 5,5 h a 40 por minuto. Límite de la base: 500 MB.

## Pendiente de comprobar
- El desplazamiento lateral en el móvil de Fer (arreglo de la #69, ya en producción): confirmar con su ancho de pantalla. La cuenta de las vistas previas ya está configurada.
- Escocés hasta 10.Da3 con el corte del 1 %, con los datos de Lichess.
- "Lo que más te puede salir y no tienes" (#57-#58) con datos completos.

## Decisiones abiertas
- Estadísticas unificadas (idea de Fer, 24 nov): un solo cálculo para cada repertorio y para el global, con el repertorio como filtro, más los gráficos de evolución. Va en una PR nueva, encima de la #73. Falta que Fer confirme el alcance.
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
