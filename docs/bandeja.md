# Bandeja de entrada

Ideas sin clasificar todavía. Se vacía en el triage: cada idea pasa a una meta de `docs/hoja-de-ruta.md`.

| Fecha | Idea |
|---|---|
| 12 dic | Retoque: el botón "Estudiar esta rama" en azul y arriba, junto a "Estudiar" (hoy va abajo, en el árbol). Sale en la PR de Retoques |
| 12 dic | Introducir líneas a mano: tras guardar, la app sale sola del modo introducir (Fer quiere seguir en modo introducir hasta pulsar el botón). Diagnóstico de lectura: en `Explorer.tsx` `introducing` solo se apaga con el botón, así que la salida no viene de ahí; antes de la #107 el guardado recargaba el repertorio entero y es lo más probable que lo provocara. Desde la #107 ya no se recarga: Fer debe comprobar si sigue pasando. Si sigue, reproducir en la vista previa (solo lectura no basta) |
