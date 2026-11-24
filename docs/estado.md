# Dónde estamos (24 nov 2026)

Actualízalo en cada PR. Corto: lo abierto y lo pendiente, no la historia.

## PR abiertas
- **#71 Estadísticas, un solo cálculo** (rama `estadisticas-globales`). Regla de Fer (24 nov): nunca dos cálculos. Las estadísticas del menú y las de cada repertorio son la misma pantalla (`Stats.tsx`) y el mismo cálculo en el servidor (`stats_summary`, `stats_progress`, `study_summary`, migración `20261214`); el repertorio es un filtro más. Mismos bloques en las dos: cómo te va, evolución con gráficos (trimestre, temporada, año), tu libro en la práctica (solo con todos los repertorios), dónde te sales, qué te falta en el libro, dónde acaba tu preparación, lo que no cubres, por apertura, lo que más te cuesta y tu estudio. Temporada de julio a junio en todos lados. Se borra `RepStats.tsx` y el cálculo en el navegador. Corrige dos fallos de la #71 anterior (lo que dice el libro salía vacío y las jugadas del rival se agrupaban mal). Pruebas del SQL en CI (`tools/pruebas-estadisticas.sql`).
  - Pendiente: "Lo que no cubres" necesita un repertorio concreto (usa su árbol y los datos de Lichess); con "Todos los repertorios" dice que elijas uno. Falta decidir si se calcula también para todos a la vez.

## Pendiente de comprobar
- Escocés hasta 10.Da3 con el corte del 1 %, con los datos de Lichess.
- "Lo que más te puede salir y no tienes" (#57-#58) con datos completos. La descarga de Lichess en producción acaba en unas horas desde la #73.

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
