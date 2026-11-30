# Tabiya

Entrenador de repertorio de aperturas (PWA) de Fer, marca Mate en Dos. Objetivo 1: que Fer deje ChessTempo.

Al empezar cada sesión, lee el issue #77 (Bitácora) y mira qué PR siguen abiertas en GitHub. La hoja de ruta completa está en `docs/hoja-de-ruta.md`; léela solo cuando la tarea lo pida.

## Idioma y estilo
- Responde siempre en español de España, corto y directo. Fer suele leer desde el móvil.
- Nunca uses el guion largo (U+2014), ni en el chat ni en el código ni en los textos de la app.
- Corrige a Fer si parte de una suposición equivocada. Sé preciso técnicamente.
- A Fer cuéntale las cosas con poco detalle técnico (se pierde): qué hace la app, qué debe revisar, qué decide. Baja al detalle técnico solo cuando algo falla.
- Mensajes cortos: sin pasos intermedios ni listas largas. Cuando toque responder a Fer, pega solo lo que debe contestar, una pregunta cada vez.
- Antes de crear un documento nuevo, pide permiso.

## Forma de trabajar
- Cada cambio va en una rama nueva y una PR, con su vista previa de Vercel: `https://tabiya-git-<rama>-rey-fer.vercel.app`.
- **No se mergea ninguna PR sin que Fer diga "mergea" para esa PR concreta.** Si una petición es ambigua, confírmala antes.
- Excepción: una PR que solo toca `docs/bandeja.md` se mergea sola, sin esperar el "mergea".
- Un sprint por semana en `docs/sprints.md`: el lunes, objetivo y plan; al cerrar, se compara con lo que salió.
- Las PR se numeran de forma continua. No hagas force-push.
- Ideas nuevas: a `docs/bandeja.md`, con fecha (sin abrir la hoja de ruta). No se hacen en el momento, salvo que sea un fallo que bloquea.
- **Toda PR se revisa antes de pedir el "mergea"**, también las pequeñas. La revisa la sesión principal (Opus) con el informe del `constructor` y los trozos del diff que importen.
- Una cosa cada vez: mientras se resuelve un problema, no se mezclan otros temas.
- Al guiar a Fer en una web (Vercel, Supabase, GitHub, Google), ve paso a paso.
- La bitácora (issue #77) se actualiza sin PR en cuanto se decide o cambia algo, también fuera de una PR o si una PR no se mergea: su cuerpo es el estado actual (lo pendiente, decisiones abiertas, tareas de Fer) y los comentarios, el diario por fechas. Nunca lista PR abiertas (eso lo dice GitHub). Nada privado ni secreto en ella: el repo será público. Si cambia el plan, la PR actualiza `docs/hoja-de-ruta.md`.
- Cada función nueva añade su prueba automática (vitest en `src/**/*.test.ts`, Playwright en `e2e/`).

## Seguridad (no negociable)
- Tokens y contraseñas nunca en el chat: van en secretos de GitHub, variables de Vercel o el Vault de Supabase. `VERCEL_AUTOMATION_BYPASS_SECRET` vive en secretos de GitHub y nunca se muestra.
- La clave `service_role` de Supabase nunca va en la app.
- Las migraciones solo añaden (nada de borrar columnas ni datos). Reglas por fila (RLS) en todas las tablas.
- Las migraciones deben poder repetirse (`if not exists`, `or replace`, `on conflict do nothing`): en staging, `migraciones.yml` marca como no aplicadas las de otras ramas y vuelven a ejecutarse. Nunca reutilices el número de versión de otra migración (staging los recuerda todos).
- Staging y producción están separados. Las migraciones se prueban primero en staging.
- Diagnósticos de producción, solo de lectura, mediante una rama temporal `diagnostico` con su workflow.
- Nada de apaños: si algo no se puede hacer bien, se dice.

## Técnica
- React 19, TypeScript, Vite, vite-plugin-pwa, chessground, chessops, i18next (textos en `src/i18n/es.json`), Supabase (prod `bkmlixsqltzpbtghsvmo`; staging en la variable `STAGING_PROJECT_REF`).
- Comandos: `npm test` (vitest), `npm run lint` (oxlint), `npm run build` (incluye `tsc -b`).
- Desde el entorno de Claude no se llega a `vercel.app` ni a `supabase.co`, y no se pueden instalar navegadores de Playwright. Las pruebas de interfaz se reproducen en CI (workflow `Pruebas`, job del navegador).
- Workflows: `pruebas.yml` (cada PR), `migraciones.yml` (aplica migraciones a staging o prod), `copia-seguridad.yml` (cada noche).
- El cron de GitHub va en UTC y en este repo llega con muchas horas de retraso. Lo periódico que importa va en Supabase con `pg_cron`.
- GitHub con `gh api`. Merge: `PUT repos/El-Gran-Rey-Fer/tabiya/pulls/N/merge -f merge_method=squash -f sha=...`.

## Reparto de trabajo: Opus piensa, Sonnet construye
La sesión principal va en Opus. Habla con Fer, diseña, decide y revisa resultados. **No construye**: escribir código, pasar pruebas, hacer push y esperar a CI es trabajo del agente `constructor` (Sonnet).
- Cuando algo esté decidido, encárgaselo al `constructor` en un solo encargo cerrado: rama y base, qué cambiar y en qué archivos, criterios de aceptación y qué pruebas añadir. Una tarea por encargo.
- Encargos sencillos y bien acotados (textos, retoques, cambios pequeños con su prueba): al `constructor` con el modelo Haiku (parámetro `model: "haiku"` del encargo). Migraciones, seguridad o lógica delicada: Sonnet, el modelo por defecto del `constructor`.
- Con su informe, mira solo la parte del diff que importe (`git diff origin/main...origin/<rama> -- <archivo>`), no el diff entero. Si hay que corregir algo, otro encargo al `constructor`.
- La sesión principal puede leer trozos de código para diseñar. Una búsqueda amplia por el repo, al agente `Explore`.
- Excepción: un cambio pequeño (hasta unas 10 líneas, sin migraciones ni seguridad) lo hace la sesión principal: arrancar al `constructor` cuesta más que hacerlo.
- Encargos con los archivos exactos (y las líneas, si se saben), para que el `constructor` no tenga que explorar.
- El merge lo hace la sesión principal cuando Fer diga "mergea" para esa PR.
- El agente `revisor` (Opus, contexto limpio) solo cuando Fer lo pida o la PR sea grande o delicada (migraciones, seguridad, datos de usuarios).

## Ahorrar consumo
- Si algo falla dos veces seguidas, se para y se avisa a Fer, en vez de seguir probando.
- No se vuelcan logs, diffs ni archivos enteros si basta con un trozo.
- Un tema por sesión. Al acabarlo, la bitácora al día y sesión nueva para el siguiente.
- Una sesión por PR. Si surge algo del mismo problema (por ejemplo, un fallo en producción de esa PR) y la sesión aún es pequeña, se sigue en ella. Si la sesión ya es grande o el tema es otro, sesión nueva con un resumen de dos líneas en la bitácora. Si conviene seguir en la misma, se compacta con /compact. Un hook (`.claude/hooks/aviso-contexto.mjs`) avisa cuando la conversación pasa de 150.000 tokens.
- Tras una pausa de horas, sesión nueva: retomar una sesión larga cuesta casi como releerla entera.
- Retoques pequeños (textos, colores, ajustes de diseño): se apuntan en la bandeja y salen juntos en una PR de "Retoques", no una PR por cada uno. Los fallos que bloquean van aparte.
