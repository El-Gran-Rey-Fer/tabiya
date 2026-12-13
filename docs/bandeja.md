# Bandeja de entrada

Ideas sin clasificar todavía. Se vacía en el triage: cada idea pasa a una meta de `docs/hoja-de-ruta.md`.

| Fecha | Idea |
|---|---|
| 12 dic | Retoque: el botón "Estudiar esta rama" en azul y arriba, junto a "Estudiar" (hoy va abajo, en el árbol). Sale en la PR de Retoques |
| 12 dic | Introducir líneas a mano: tras guardar, la app debería salir sola del modo introducir (hoy no sale y molesta). Diagnóstico de lectura: en `Explorer.tsx`, `save()` solo vacía las jugadas provisionales y `introducing` solo se apaga con su botón; arreglo pequeño: llamar `setIntroducing(false)` al guardar con éxito |
| 12 dic | MUY IMPORTANTE (Fer): "Entrenar esta rama" debe estudiar también las jugadas tuyas no aprendidas que van antes de donde empieza la rama (el camino para llegar), aunque la profundidad se siga midiendo desde el inicio de la rama. Diagnóstico de lectura: `buildPlan` (`src/lib/study.ts`) recorre solo desde el nodo de la rama hacia abajo, así que el camino previo nunca entra en el plan (solo se guarda como `route`). Cambio pequeño y localizado: recorrer también los nodos del camino raíz-rama con tarjeta propia, sin límite de profundidad de rama, respetando `only`, `onlyImportant` y `noStudy`. Efecto lateral: los contadores "en la rama" (`Study.tsx` 390) y el aviso de rama vacía (`Explorer.tsx` 229) cuentan también el camino. Sin migración. Ideal con su prueba en `study.test.ts` |

- 2026-12-12: Un propietario puede meter a cualquier usuario como miembro de su repertorio y, con altas y bajas repetidas, dejarle la caché de salidas siempre obsoleta (fallo que ya existía en las políticas de miembros; no hay fuga de datos). Revisar al abrir el compartir repertorios a más gente (revisión de la migración de salidas guardadas).
- 2026-12-12: Racha de estudio (días seguidos) para el futuro Inicio: hoy no hay datos de ella en el servidor, hay que guardarla.
- 2026-12-12: Estudio, en Estadísticas: "sin ver" y el total de posiciones no salen porque `study_summary` no los devuelve. Añadirlos en el servidor cuando toque.
- 2026-12-13 (Fer): en el móvil, al entrar a un repertorio la página aparece desplazada a un punto cualquiera del árbol en vez de arriba. Diagnóstico de lectura: la app no reinicia el scroll al cambiar de pantalla (no hay ningún `scrollTo` salvo el de `Explorer.tsx` ~302, que solo actúa con `startAt`), así que se hereda la posición de la pantalla anterior (lista de repertorios) o del árbol. Arreglo pequeño: al montar el Explorer sin `startAt`, `window.scrollTo(0, 0)` (y lo mismo al cambiar de repertorio). Sin migración. Con su prueba en Playwright. No relacionado con la PR 114 ni con abrir al instante, que no tocan el scroll.
