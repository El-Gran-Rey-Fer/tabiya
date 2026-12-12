# Bandeja de entrada

Ideas sin clasificar todavía. Se vacía en el triage: cada idea pasa a una meta de `docs/hoja-de-ruta.md`.

| Fecha | Idea |
|---|---|
| 12 dic | Retoque: el botón "Estudiar esta rama" en azul y arriba, junto a "Estudiar" (hoy va abajo, en el árbol). Sale en la PR de Retoques |
| 12 dic | Introducir líneas a mano: tras guardar, la app debería salir sola del modo introducir (hoy no sale y molesta). Diagnóstico de lectura: en `Explorer.tsx`, `save()` solo vacía las jugadas provisionales y `introducing` solo se apaga con su botón; arreglo pequeño: llamar `setIntroducing(false)` al guardar con éxito |
