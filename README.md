# Tabiya

Entrenador de repertorio de aperturas que aprende de tus partidas. Es una app web instalable (PWA) que funciona sin conexión, con repetición espaciada, y que detecta dónde te desvías tú del libro y dónde se desvía tu rival.

Un proyecto de Mate en Dos.

## Estado

Fase 0 (cimientos):

- [x] PWA instalable y funcionando sin conexión
- [x] Tablero de Lichess (chessground) y reglas (chessops)
- [x] Importar un repertorio PGN a un grafo de posiciones, transposiciones incluidas
- [x] Detectar desviaciones en una partida: me desvié yo, hueco en el libro o fin de línea
- [x] Esquema de Supabase con seguridad por fila (RLS), roles y permisos de partidas
- [x] Login por email (enlace mágico)
- [ ] Guardar repertorios en Supabase y en el dispositivo
- [ ] Repaso con FSRS

## Desarrollo

```bash
npm install
cp .env.example .env.local   # rellena con los datos de Supabase
npm run dev                  # http://localhost:5173
npm test                     # tests de la lógica de repertorio
npm run build
```

Sin `.env.local` la app funciona en modo local, sin login.

## Base de datos

Las migraciones están en `supabase/migrations`. Para aplicarlas:

1. Supabase > SQL Editor, pega el contenido de la migración y ejecútalo; o bien
2. Con la CLI: `npx supabase link --project-ref <ref>` y `npx supabase db push`.

Todas las tablas tienen RLS activado. El rol anónimo no tiene acceso a nada.

## Licencia

[AGPL-3.0-or-later](LICENSE). Usa [chessground](https://github.com/lichess-org/chessground) y [chessops](https://github.com/niklasf/chessops), ambas GPL-3.0. Los nombres de las aperturas vienen de [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0); se regeneran con `node tools/build-openings.mjs <carpeta>`.
