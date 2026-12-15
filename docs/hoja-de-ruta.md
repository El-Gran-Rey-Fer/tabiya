# Tabiya: arquitectura, producto y plan

> Desde el 24 nov 2026 esta es la copia buena de la hoja de ruta (antes era un documento de Claude). El estado del día a día va en la bitácora (issue #77 de GitHub).

2026-11-14 · Fer

## Resumen

Tabiya es una app web instalable (PWA), de la marca Mate en Dos, para estudiar el repertorio de aperturas con repetición espaciada, que además lo compara con tus partidas reales y te dice dónde te desvías tú y dónde se desvía el rival.

- **Para quién:** primero para ti; después, para jugadores de club y profesores con sus alumnos.
- **Qué la diferencia:** ChessTempo y similares entrenan el repertorio, pero no lo cruzan con tus partidas. Aquí las partidas alimentan el repaso y las estadísticas dicen qué añadir al libro.
- **Principios:** privado por defecto, multiusuario desde el día uno, funciona sin conexión, código abierto en el cliente.

## Arquitectura general

Una sola PWA para web y móvil, con Supabase como servidor: el dispositivo trabaja con su copia local y sincroniza cuando hay conexión.

*(Diagrama en el documento original: arquitectura · dispositivo, Supabase y servicios externos)*

La app se sirve desde el hosting y se instala en el móvil. Login (Google, Lichess o email) y sincronización van contra Supabase; las llamadas a Lichess con token pasan siempre por funciones del servidor.

## Producto y pantallas

La app se organiza en cinco secciones con barra inferior en el móvil y lateral en el ordenador; la pantalla central es el árbol del repertorio con el tablero.

| Sección | Qué se ve | Paso del roadmap |
|---|---|---|
| Entrar | Pantalla propia con "Continuar con Google" y email como alternativa | 1 |
| Hoy | Tarjetas pendientes, botón de empezar repaso, racha y avisos ("te desviaste en la partida del sábado") | 2 |
| <br>Repertorios | Carpetas, repertorios con nombre automático y sus resúmenes; al abrir uno, árbol + tablero | 1 |
| Partidas | Partidas importadas con su desviación y resultado, filtros por ritmo | 3 |
| Estadísticas | Huecos frecuentes, líneas débiles, profundidad de salida del libro | 3 |
| Perfil | Cuentas enlazadas (Lichess, Google), ajustes de repaso, exportar o borrar datos | 1 y 3 |

**Organización de repertorios**

- **Nombre automático:** al importar, la app nombra el repertorio con la apertura de la posición donde se separan sus líneas (por ejemplo "Italiana: Giuoco Piano"), usando la base de nombres de aperturas de Lichess, que es libre y funciona sin conexión. Se puede renombrar.
- **Carpetas:** cada usuario crea las suyas ("Todo", "Agresivo con blancas") y un repertorio puede estar en varias a la vez.
- **Resúmenes:** un resumen es una selección de líneas de un repertorio, elegidas a mano o hasta cierta profundidad. No es una copia: comparte las tarjetas con el completo, así que repasar el resumen cuenta para el completo y al revés, y un cambio en el completo aparece en el resumen.

**El árbol del repertorio**

- **Vista lista, como los estudios de Lichess:** jugadas en línea, variantes sangradas y plegables. Es la vista por defecto, porque cabe en el móvil.
- **Tablero sincronizado:** tocar una jugada mueve el tablero; mover en el tablero navega por el árbol o avisa de "fuera de libro".
- **Información en cada jugada:** color según lo bien que la sabes (verde, amarillo, rojo), frecuencia en Lichess a tu nivel y ritmo, y una marca donde los rivales se salen a menudo.
- **Acciones:** entrenar desde esta posición, añadir o borrar jugadas, comentar, marcar prioridad.
- **Transposiciones:** una posición a la que se llega por dos caminos aparece en ambos con un indicador, y se repasa una sola vez.

**Disposición:** en el móvil, tablero arriba y árbol debajo; en el ordenador, tablero a la izquierda y árbol a la derecha. Tema oscuro por defecto, piezas y tablero de Lichess.

**Decidido****:** no hace falta una vista gráfica del árbol (nodos y ramas). La vista lista tiene que poder verse como el árbol de ChessTempo; Fer pasará una captura como referencia.

## Librerías de ajedrez

Se usan las mismas librerías de código abierto que Lichess, integradas en la app: funcionan sin conexión y no dependen de ningún servidor externo.

| Pieza | Librería | Qué hace | Licencia |
|---|---|---|---|
| Tablero | chessground | Mover piezas con ratón o dedo, flechas, casillas resaltadas | GPL-3 |
| Reglas | chessops | Jugadas legales, PGN, FEN, claves de posición para transposiciones | GPL-3 |
| Análisis (paso 6) | Stockfish WASM | Evaluación en el propio dispositivo, sin conexión | GPL-3 |

**Licencia:** el código del cliente tiene que publicarse con licencia compatible con GPL-3. El servidor puede ser cerrado, porque estas librerías son GPL y no AGPL y solo van en el navegador. Se puede cobrar por el servicio (alojamiento, sincronización, funciones de profesor). Los datos de los usuarios no se ven afectados por la licencia.

**Alternativa si algún día se quiere todo cerrado:** chess.js (BSD) para reglas y un tablero con licencia permisiva. Hoy no compensa.

## Modelo de datos

El repertorio se guarda como un grafo de posiciones, no como una lista de líneas: dos líneas que transponen a la misma posición comparten nodo. La clave de cada posición es el FEN sin contadores de jugadas (EPD).

| Tabla | Contenido | Dueño |
|---|---|---|
| users | Cuenta, preferencias, cuentas enlazadas (Lichess, Google) | El propio usuario |
| repertoires | Nombre, color (blancas o negras), descripción, origen (PGN, fork de otro) | owner_id |
| positions | Clave EPD de la posición, única en todo el sistema | Compartida, sin datos personales |
| repertoire_moves | Repertorio, posición de origen, jugada, posición de destino, si es jugada propia o del rival, prioridad manual, comentario | Del repertorio |
| cards | Usuario, repertorio, posición donde le toca mover, estado FSRS (estabilidad, dificultad, próximo repaso), contadores de aciertos y fallos | user_id |
| review_log | Usuario, tarjeta, fecha, resultado, tiempo de respuesta, modo, dispositivo. Solo se añaden filas, nunca se modifican | user_id |
| games | PGN, ritmo (etiqueta TimeControl), fecha, rival, Elo del rival, resultado, origen | user_id |
| game_positions | Partida, posiciones (EPD) y jugadas de la partida. Dónde se sale del libro se calcula en el servidor, con el libro de hoy y sin recalcular a mano (un solo libro por color: una transposición no es salir) | user_id |
| game_deviations | Sin uso desde dic. 2026 (antes: la desviación de cada partida contra un repertorio, calculada al importar) | user_id |
| repertoire_members | Repertorio, usuario, rol | Del repertorio |
| game_access_grants | Alumno, profesor, alcance, fecha de concesión y de revocación | Del alumno |
| explorer_cache | Posición, ritmo, tramo de Elo, frecuencias de Lichess, fecha | Compartida |
| folders | Carpetas de cada usuario: nombre, orden | user_id |
| folder_items | Carpeta y repertorio o resumen que contiene; uno puede estar en varias | Del dueño de la carpeta |
| repertoire_views | Resúmenes: repertorio base, nombre, líneas incluidas o profundidad máxima. Usa las tarjetas del repertorio base | user_id, con acceso al repertorio base |

El progreso (cards, review_log) siempre es de cada usuario, aunque el repertorio sea compartido.

## Seguridad, cuentas y repertorios compartidos

Todo es privado por defecto, y la base de datos (no la app) decide quién ve cada fila.

- **Autenticación:** Supabase Auth. Enlace por email ya funciona; Google llega en el paso 1; Lichess en el paso 3, con OAuth propio desde una función del servidor porque Supabase no lo trae de serie. Sesiones con token de corta duración que se renueva solo.
- **Row Level Security:** cada tabla con datos de usuario tiene políticas del tipo "solo filas donde user_id es el usuario actual, o donde existe un permiso en repertoire_members". Un fallo en el código de la app no puede saltarse esto.
- **Roles por repertorio:** propietario, editor, comentarista y lector. El detalle de cada rol se cierra más adelante; el modelo ya los admite.
- **Compartir en vivo o fork:** suscribirse ve los cambios del autor al momento; un fork es una copia independiente.
- **Partidas del alumno:** ver el repertorio no da acceso a las partidas. El alumno concede ese permiso aparte y lo puede retirar.
- **Sin enlaces públicos** en la primera versión: solo usuarios con cuenta e invitación.
- **Tokens de terceros:** Lichess con permisos mínimos de solo lectura. Los tokens se guardan cifrados en el servidor y las llamadas a Lichess con token se hacen desde funciones del servidor, no desde el navegador.
- **Datos sin conexión:** la copia local (IndexedDB) depende del bloqueo del móvil. Al cerrar sesión se ofrece borrarla.
- **RGPD:** exportar y borrar todos los datos de una cuenta desde la app. Servidor en la UE.

## Motor de repaso

Cada posición donde te toca mover es una tarjeta con su estado FSRS, y una cola ordena qué tarjeta toca según lo olvidada que esté, lo importante que sea y tu historial con ella.

**Prioridad de cada tarjeta**

```latex
P = (1 - R) \cdot I \cdot (1 + \alpha \cdot F)
```

- **R (retención):** probabilidad de recordarla hoy, según FSRS. Cuanto más tiempo sin repasar, más baja.
- **I (importancia):** probabilidad de llegar a esa posición en una partida real. Se calcula con las frecuencias del explorador de Lichess para tu ritmo y tramo de Elo, mezcladas con la frecuencia en tus propias partidas y una prioridad manual que tú puedes subir o bajar.
- **F (fallos):** proporción suavizada de fallos, (fallos + 1) / (intentos + 2). Un fallo en una partida real pesa más que uno en el repaso.
- **α:** peso ajustable. Empezamos con un valor y se calibra con el uso.

**Cómo se arma una sesión**

1. Se toman las tarjetas pendientes de la rama elegida (o de todo el repertorio) y se ordenan por P.
2. La tarjeta con más prioridad decide la línea. La app juega sola y rápido las jugadas hasta llegar a ella, o salta directamente a la posición, según prefieras.
3. A partir de ahí la línea sigue mientras haya tarjetas pendientes por debajo. Cuando el rival tiene varias respuestas en el libro, se elige con probabilidad proporcional a su frecuencia a tu nivel, favoreciendo ramas con tarjetas pendientes.
4. La nota se pone sola: acierto a la primera, acierto con pista o fallo. Si fallas, se muestra la jugada y la tarjeta vuelve en la misma sesión.
5. Las tarjetas nuevas entran por orden de importancia, con un máximo diario configurable.

**Modos**

- **Aprender:** introduce jugadas nuevas, de las más frecuentes a las más raras.
- **Repasar:** la cola del día.
- **Machacar una rama:** entrenamiento libre en un subárbol. Interruptor para que cuente o no en el calendario.

**Varias jugadas buenas:** si el libro admite dos jugadas en una posición, se acepta la principal y la alternativa se marca como válida sin penalizar.

**Sin conexión:** cada repaso se guarda en review_log en el móvil y se sube al volver la conexión. El estado FSRS se recalcula a partir del registro, así que repasar en dos dispositivos no genera conflictos.

## Análisis de partidas

Cada partida se recorre posición a posición contra el repertorio de su color hasta el primer punto donde sale del libro, y esa salida se clasifica.

| Tipo | Qué pasó | Qué hace la app |
|---|---|---|
| Me desvié yo | En mi turno, el libro tenía jugada y jugué otra | La tarjeta se marca como fallo real y vuelve a la cola |
| Hueco en el libro | El rival jugó algo que el libro no cubre | Suma al contador de esa posición; si se repite, propone añadirla |
| Fin del libro | La partida llegó al final de una línea preparada | Nada; sirve para medir hasta dónde llegas preparado |
| Transposición | Orden de jugadas distinto, misma posición del libro | No cuenta como desviación |

**Estadísticas**

- Posiciones donde los rivales salen del libro más a menudo: candidatas a añadir.
- Líneas donde fallas tú con más frecuencia: candidatas a repasar más.
- Profundidad media de salida del libro, por apertura.
- Resultado y Elo del rival según dónde y cómo se salió del libro.

**Filtros en todo:** ritmo (a partir de la etiqueta TimeControl), año o temporada, color, repertorio y tramo de Elo del rival. Los mismos filtros se aplican al repaso, para poder priorizar, por ejemplo, solo lo que pasa en clásicas.

## Integraciones

El login con Lichess es obligatorio para usar su explorador de aperturas: desde que Lichess cerró el acceso anónimo, cada consulta por API lleva un token OAuth ([anuncio de Lichess](https://lichess.org/@/thibault/blog/the-opening-explorer-now-requires-authentication/FSWh9Zg3)).

| Servicio | Para qué | Acceso | Notas |
|---|---|---|---|
| Lichess OAuth (PKCE) | Enlazar cuenta, importar partidas y estudios privados | Lectura de estudios y partidas | Sin tokens de refresco: se pide uno nuevo al caducar |
| Explorador de Lichess | Frecuencias por posición, ritmo y tramo de Elo | Token del propio usuario | Caché por posición, ritmo y tramo; consultas en segundo plano y espaciadas |
| Subida de PGN | Repertorios y partidas de torneo sobre el tablero (OTB) | Fichero local | Lee TimeControl, Elo y rival de las etiquetas |

Cada usuario consulta el explorador con su propio token, lo que reparte la carga y respeta los límites de Lichess. Chess.com queda para más adelante.

## Plan de negocio

El hueco no es "repaso espaciado de aperturas", que ya existe, sino partidas de torneo sobre el tablero, profesores con alumnos y estadísticas por ritmo. Chessbook ya cubre repaso espaciado, transposiciones y revisión de partidas online de Lichess y Chess.com, así que es el competidor a batir.

**Competidores**

| App | Precio | Repaso espaciado | Cruza con tus partidas | Para profesores |
|---|---|---|---|---|
| [Chessbook](https://apps.apple.com/es/app/chessbook/id6466343415) | Gratis hasta 400 jugadas; Pro 5,99 €/mes o 59,99 €/año (App Store Alemania) | Sí, con transposiciones | Partidas online de Lichess y Chess.com | No consta |
| [ChessTempo](https://en.chesstempo.com/opening-training) | Entrenador gratis; funciones extra con suscripción | Sí | Solo partidas jugadas en ChessTempo | Membresías de grupo |
| [Chessable](https://apps.apple.com/be/app/chessable/id1523279049) | PRO 9,99 €/mes o 67,99 €/año (App Store Bélgica) | Sí, sobre cursos | No | No |
| Estudios de Lichess | Gratis | No | No | Compartir estudios |

**Propuesta de valor**

- Importa partidas de torneo en PGN, no solo online, con su ritmo real.
- Las desviaciones en partidas reales alimentan el repaso.
- Repertorios compartidos con roles, para profesores y equipos de club.
- Estadísticas por ritmo, temporada y Elo del rival.
- Funciona sin conexión y es de código abierto en el cliente.

**Modelo (hipótesis a validar)**

- **Gratis para jugadores**, con límites generosos, para crecer en clubes.
- **Plan profesor o club** de pago: grupos de alumnos, acceso a sus partidas con permiso, paneles de seguimiento.
- Precio orientativo por debajo de Chessbook Pro para el plan individual si algún día lo hay.

**Costes de arranque:** los niveles gratuitos de Supabase y del hosting bastan para uso personal y un club pequeño. El primer coste fijo aparece al superar el nivel gratuito de Supabase (aprox. 25 USD/mes en su plan Pro, por confirmar).

**Riesgos**

- Chessbook añade partidas OTB y funciones de profesor antes que nosotros.
- Dependencia de la API de Lichess y de sus cambios de acceso.
- Tiempo disponible: es un proyecto de una persona con ayuda de Claude.
- Con el cliente en GPL, alguien puede copiar la parte abierta; el servicio y los datos no.

**Prioridad:** primero es una herramienta para uso propio. El negocio se valida después, cuando la app ya se use a diario.

## Roadmap v2 (desde el 19 de noviembre)

### Qué queremos

Ante todo es un hobby. En orden:

1. **Personal:** que Fer deje ChessTempo y entrene con Tabiya. Si no está pulida y no es al menos tan cómoda como CT, no hay cambio.
2. **Equipo y clases:** usarla con su compañero de entrenamiento, su entrenador (Andrés) y el equipo, con clases y repertorios compartidos.
3. **Escaparate:** si sale bien, enseñarla en LinkedIn, a Lichess y a ChessMood.
4. **Sueño:** abrirla al público e incluso comercializarla. No es prioridad.

Puede llegar a tener dominio propio y ser "otro bebé", como el podcast.

### Cómo trabajamos

- **Cambios:** todo va en una rama y una PR con vista previa. Fer la prueba y dice "mergea" o "comitea". Un cambio de texto pequeño puede ir directo si Fer lo dice.
- **Ideas nuevas:** entran en la bandeja de entrada (`docs/bandeja.md`) con su fecha, tal cual. No se hacen en el momento, salvo que sea un fallo que bloquea. Ninguna idea se cuela por ser la última.
- **Triage:** al empezar cada sesión, Claude pasa la bandeja a una meta con prioridad y Fer lo confirma o corrige. Los cambios que solo tocan la bandeja se mergean solos, para que no se pierda ninguna idea.
- **Sprints:** uno por semana, en `docs/sprints.md`: el lunes, objetivo y plan; al cerrar, qué salió y qué no.
- **Ritmo:** una cosa cada vez. Al guiar en una web (Vercel, Supabase, Google), paso a paso. Mientras se resuelve un problema, no se mezclan otras cosas.
- **Calidad:** cada PR lleva tests y prueba en el navegador en claro y oscuro, en móvil y ordenador. Las pruebas automáticas (#63) se pasan solas en cada PR; cada función nueva añade la suya, que se queda para siempre. El uso real va en paralelo y no frena el desarrollo.
- **Seguridad:** tokens y contraseñas nunca en el chat (van como secretos de GitHub o variables de Vercel). La clave secreta de Supabase nunca en la app. Las migraciones solo añaden. Reglas por fila en todas las tablas.
- **Textos:** cuando esté la traducción, todo texto nuevo es una clave del diccionario. Español de España, sin guion largo.
- **Este documento:** vive en el repo y lo mantiene Claude. La bitácora (issue #77) se actualiza sin PR y, si cambia el plan, la PR actualiza este documento.

### Bandeja de entrada

Está en `docs/bandeja.md`, para apuntar ideas sin cargar este documento.

### Candidatas al próximo sprint (limpiado el 14 dic; plan por sprints aprobado el 14 dic y sprint 1 ampliado, detalle en `docs/sprints.md`)

Lo pendiente, por orden de recomendación. Lo hecho sale de aquí y pasa a "Hecho"; lo que entra en un sprint queda apuntado en `docs/sprints.md`.

| Tarea | Prioridad | Estado |
|---|---|---|
| Móvil: ir rápido entre árbol y tablero (10 dic). Al estar profundo en una línea y subir al tablero, no te encuentras al volver al árbol. Opción A: botón flotante que salta entre tablero y árbol y centra el árbol en la jugada actual | Alta | Hecho (PR 121) |
| Móvil: plegar solas las ramas donde no estás (opción C, con opción de abrirlas a mano), para que el árbol sea corto y se encuentre la línea actual | Alta | Hecho (PR 122) |
| Estadísticas, feedback de Fer tras probar la #113 (12 dic). Idea de fondo: todo debe ser relativo a su repertorio (quién se sale del libro, tú o el rival, y qué pasa después), no estadísticas que ya da Lichess; esto aplica también a la parte de arriba. Puntos: (1) "¿Mejoras?" por trimestre, temporada y año no sirve: temporada y año son casi lo mismo y año es muy largo; decidir entre mes, trimestre y año, o solo trimestre. (2) "Todas las salidas" no se entiende (y el nombre suena mal): renombrar o replantear. (3) El gráfico "Por apertura" no se entiende: qué queremos decir con él. (4) En "Lo importante" no queda claro si te sales tú o se sale el rival y qué pasa: decirlo explícito (quién, en qué posición de tu repertorio y qué ocurre después). (5) Los nombres de aperturas de Lichess no gustan: referirlos a nuestros repertorios (nombre del repertorio o de la rama), hay que pensar cómo  Se le suma el feedback de un betatester (13 dic): más estadísticas a la vista sin filtrar, al estilo Lichess (cómo te va con cada apertura, bajo Blancas y Negras); coincide en que arriba debe salir algo útil sin filtros, pero relativo a los repertorios (cómo te va en cada repertorio o rama). Incluye también la antigua "Vista global de todos los repertorios" (qué repasar más, rendimiento según Elo, salidas y huecos) y, en la pestaña Estudio, la racha de estudio (guardada en el servidor y visible en la pestaña Estudio desde la #119, 14 dic; falta integrarla en el diseño de Estadísticas v2) | Alta | Diseño cerrado el 15 dic (sección de abajo, "Estadísticas v2"); construcción en los sprints 1 a 3 (E1 a E6) |
| Ordenador: la vista del repertorio aprovecha poco el espacio lateral (11 dic; en el móvil, tras la #100, va bien) | Media | Sprint 3 (PR 9) |
| Subpáginas con dirección propia (por ejemplo `/estadisticas`, `/repertorio/<id>/estadisticas`): al refrescar no te lleva a la principal y se puede abrir una pantalla directamente (1 dic). No acelera por sí sola | Media | Sprint 3 (PR 10) |
| Prueba de CLS de Estadísticas (e2e/estadisticas.e2e.ts): puede ser más tolerante, porque Estadísticas se va a rehacer (11 dic) | Baja | Sprint 2, dentro de la PR 6 |
| Futuro Inicio de verdad (decidido 12 dic), cosa de final de producto y solo si es rápido: hiperresumen de la semana (repertorios y líneas aprendidas, racha, partidas jugadas y salidas del libro), rachas, logros, avatar, amigos, clases y novedades de la app | Baja | Más adelante (final de producto) |
| Elo de los rivales de Lichess: 3 o 4 tramos de Elo sin ritmos, quizá elegido según el Elo de tus rivales (24 nov). El ritmo se descartó | Baja | Idea sin fecha |

Descartado el 14 dic: "Inicio: al pulsar un repertorio se pierde un clic" (Inicio ya no está) y la opción B del árbol en el móvil (tablero fijo y árbol en panel propio).

### Estadísticas v2: diseño cerrado con Fer (15 dic)

**Qué verá el usuario.** Arriba, una gráfica de % de puntos mes a mes con todas sus partidas (selector Mes o Trimestre; se quitan temporada y año). Encima, tres cifras: partidas, % de puntos y precisión en libro (con una frase pequeña: "llegas al final de tu preparación en el X % de las partidas"). Debajo, una tarjeta por repertorio, agrupadas en Blancas y Negras (lo que pidió el betatester): nombre propio, % de puntos, minigráfica y "rindes +X puntos sobre lo esperado" por el Elo. Al tocar una tarjeta sale la misma pantalla solo con ese repertorio, y de ahí: árbol de calor, top 3 fugas y huecos frecuentes. Todo muy gráfico y pensado para aprender aperturas.

**Reglas decididas**
- Nombres: los de rama o repertorio del usuario (`branchChainFor` en `src/lib/repertoire.ts`); nombre de Lichess solo de respaldo; quizá una opción en Ajustes más adelante.
- Transponer a otro repertorio propio nunca cuenta como salirse ni como fallo (un solo libro por color, como ya hace `stats_games`).
- "Te sales tú" (la jugada estaba en tu libro) va separado de "huecos frecuentes": jugadas del rival que te repiten muchas veces, no tienes en el libro y te cuestan puntos. Que el rival se salga NO es fallo por sí solo.
- Precisión en libro = % de tus jugadas que estaban en libro y acertaste. Segundo dato: % de partidas que llegan al final de tu preparación. Sustituye a "profundidad".
- Elo: se usa el delta con el rival. Hoy solo se guarda el Elo del rival (`games.opponent_elo`), no el tuyo: hay que guardarlo (E1). Puntos esperados = suma de 1 / (1 + 10^((Elo rival - tu Elo) / 400)); "rindes" = puntos reales menos esperados. Sin tu Elo (partidas sin Elo) no se calcula.
- Fuga de puntos = línea donde puntúas por debajo de tu media en ese repertorio, ordenada por puntos perdidos (partidas x diferencia), mínimo 5 partidas. Top 3 con botón "Estudiar esta rama" (si está en el libro) o "Añadir al repertorio" (si es un hueco).
- Descartado: marca de "antes y después" según la fecha de añadir una línea.

**Partidas como repaso (E2, la pieza clave).** Interruptor en Ajustes, apagado por defecto. Encendido: cada partida recorre tus jugadas que estaban en libro. Acierto = esa jugada cuenta como repasada (vuelve más tarde). Fallo (te sales con una jugada que no está en tu libro) = sube en la cola, sin castigar la dificultad del repaso, porque en partida se falla por otras razones (bullet, salidas a propósito); en bullet los fallos no cuentan. Fecha que cuenta = la de la partida, no la de importación; una partida vieja nunca pisa un repaso más reciente (`save_move_review` ya ignora lo más antiguo que la tarjeta). Solo se repasan tarjetas ya estudiadas alguna vez: jugar algo de memoria no lo da por aprendido. Los fallos en partida se cuentan aparte de los del estudio.

**Encargos (uno por PR; Sonnet en todos: ninguno es tan simple como para Haiku, todos tocan migraciones o lógica de datos; revisor Opus solo si Fer da permiso, y lo recomiendo para E2)**
- **E0, maqueta visual (sin PR):** una página de maqueta con la gráfica, las tres cifras y las tarjetas (claro y oscuro, móvil), para que Fer la vea antes de construir. Se enseña con un enlace y no entra en el repo.
- **E1, tu Elo en cada partida (P, migración). HECHO 15 dic (PR 124); `StoredGame` y `games_page` aún no devuelven `user_elo`, E3 lo lee en `stats_games`.** Rama `elo-propio`. Migración nueva con `alter table public.games add column if not exists user_elo integer`, y rellenar las existentes leyendo `WhiteElo`/`BlackElo` del `pgn` guardado según `user_color` (repetible, solo filas con `user_elo is null`). `importGames` en `src/lib/gamesStore.ts` (línea ~210, junto a `opponent_elo`) guarda `user_elo`; `StoredGame` y el mapeo de `gamesPage` lo incluyen. Hecho cuando: partidas importadas nuevas y antiguas llevan su Elo y el rival el suyo; las sin Elo quedan en null. Pruebas: vitest de la extracción del Elo por color; la migración es repetible.
- **E2, partidas como repaso (G, migración).** Rama `partidas-como-repaso`. Archivos: `src/lib/gameReview.ts` nuevo (función pura que, dado el libro de un color, las posiciones de la partida y su color, devuelve la lista de jugadas acertadas y la fallada, con la regla de transposición), `src/lib/useStudySettings.ts` y `src/lib/settingsSync.ts` (ajuste `games_count_as_review`, apagado), pantalla de Ajustes (casilla con su texto en `src/i18n/es.json`), `src/lib/gamesStore.ts` (procesar por tandas, de la más antigua a la más nueva, las partidas sin procesar, usando `save_move_review` con `p_reviewed_at` = `played_ts` o `played_at`, y `p_source = 'game'`), migración con tabla `game_review_applied(game_id, user_id, applied_at)` con RLS para no repetir y una columna `game_failures` en `move_cards` (o equivalente en `review_log` con `source = 'game'`; elegir lo más simple y repetible). Acierto: valoración Good de `src/lib/srs.ts` a la fecha de la partida. Fallo: solo adelanta `due` a ahora, sin Again ni tocar `failures`. Hecho cuando: con el interruptor apagado no cambia nada; encendido, una partida con 5 jugadas de libro acertadas repasa esas 5 tarjetas con la fecha de la partida, una partida más antigua que el último repaso no cambia nada, una salida a otra posición propia no es fallo, y reencender no duplica. Pruebas: vitest de `gameReview` (acierto, fallo, transposición, bullet, partida vieja) y del orden por fecha; Playwright del interruptor en Ajustes.
- **E3, Estadísticas v2 parte 1 (G, migración pequeña).** Rama `estadisticas-v2-global`. `stats_progress` pasa a admitir `p_period = 'month'` (clave `AAAA-MM`) y se quitan temporada y año de `PERIODS` en `src/lib/stats.ts`; `src/components/ProgressChart.tsx` pinta % de puntos; `src/components/Stats.tsx` nueva cabecera (tres cifras, gráfica) y tarjetas por repertorio con la maqueta aprobada en E0, reutilizando el filtro `repertoire` de `stats_games` (no inventar otra atribución); nombres con `branchChainFor`, Lichess de respaldo; precisión en libro y "llegas al final" desde los datos de `stats_summary`; rindes sobre lo esperado con E1. Hecho cuando: gráfica y tarjetas salen con los datos reales y al tocar una tarjeta se filtra. Pruebas: vitest del cálculo (puntos, esperados por Elo, precisión) y Playwright de gráfica, tarjetas y selector.
- **E4, "estudio X de Y, partidas X de Y" (M).** Rama `contador-partidas`. Por rama o línea: de tus jugadas, cuántas has estudiado y cuántas han salido en partida. Nueva función SQL de solo lectura o ampliar `rep_progress`; texto en la tarjeta de rama del árbol. Después de E2. Pruebas: vitest y Playwright.
- **E5, árbol de calor (G, SQL).** Rama `arbol-de-calor`. Función `position_results` que, por posición del repertorio, da partidas, ganadas, tablas y perdidas a partir de `game_positions`; en `src/components/TreeView.tsx`, interruptor "Resultados" que colorea las jugadas de verde a rojo según % de puntos (mínimo 3 partidas, gris si no hay). Criterio de rendimiento: con 9596 partidas responde en menos de 3 s en staging o se guarda calculado como las salidas (`game_exit_cache`). Es la que más riesgo tiene de timeout. Pruebas: vitest del color por resultado y Playwright del interruptor.
- **E6, fugas y huecos (M).** Rama `fugas-y-huecos`. Top 3 fugas de puntos con botones "Estudiar esta rama" y "Añadir al repertorio" (reutiliza `onTrainAt` y `onOpenAt` de `Stats.tsx` y `src/components/Uncovered.tsx`), separar "Te sales tú" de "Huecos frecuentes" (rival repite, no tienes y cuesta puntos), y textos nuevos en `src/i18n/es.json` que digan quién se sale y qué pasa después. Pruebas: vitest del orden de fugas y Playwright de los botones.

**Orden y por qué.** E0 y E1 primero (E1 es pequeña y E3 la necesita). E2 antes de las estadísticas, como pidió Fer (es lo que diferencia a la app y no depende del diseño). Luego E3 a E5, y E6 abre el sprint 3 si no cabe. Cambio respecto a lo propuesto: el contador "estudio X de Y" sale de E2 como PR propia (E4) para que E2 no engorde, y "profundidad" desaparece a favor de la precisión en libro. Fer prueba cada una con su vista previa antes de que se mergee.

### Meta 1: me voy de ChessTempo

Casi cumplida (30 nov): Fer ya no estudia en ChessTempo, lo tiene de referencia. Falta que Tabiya llegue a su nivel.

| Tarea | Prioridad | Estado |
|---|---|---|
| Retoques del estudio: profundidad 0 = hasta el final; al terminar una línea, avanzar y retroceder en el tablero; en el móvil, "Ver árbol" arriba; el cuadro de abajo con los datos del repertorio o la rama, no de la sesión | Alta | Hecho (PR #48; y #49: frenar antes de cada parada) |
| Repasos compartidos entre repertorios (misma posición y misma jugada cuentan en todos) y guardar con qué jugada fallas, para verlo en las estadísticas de cada jugada. Un solo cambio en la base de datos y una conversión de los repasos actuales | Alta | Hecho (PR #50): tarjetas por jugada (move_cards), conversión aplicada; cards se conserva como copia |
| Retoques: flechas del tablero visibles, Mis repertorios ordenados por color y alfabético, dos columnas en ordenador, quitar "Comprobar una partida" | Alta | Hecho (PR #29; blancas en crema y negras en marrón) |
| Pasar los repertorios reales de Fer (Drive y CT) y sus partidas, y usarla a diario | Alta | En paralelo |
| Probar toda la app en el móvil | Alta | En curso, con el uso real de Fer y los betatesters |
| Partidas: rediseño con la cuenta real. Resumen calculado en el servidor (sin descargar todo cada vez), estadísticas de conjunto (dónde te sales y con qué jugada), tablero con la partida en el punto donde te saliste y miniatura de esa posición | Alta | Hecho y sustituido: lista y resumen en el servidor (#67), Partidas pasa a Ajustes (#111) y Estadísticas en dos pestañas (#113) |
| Vista global de todos los repertorios: qué repasar más, rendimiento según Elo, desviaciones y huecos | Alta | Fusionada en Estadísticas v2 (candidatas) |
| Guardar flechas en el estudio (planes e ideas en una posición) | Media | Hecho: notas del plan con texto y flechas (#95, #97, #98) |
| Editar y podar líneas (quitar, reordenar) y resúmenes para repasar solo lo podado | Alta | Hecho: menú de cada jugada con promover, borrar con deshacer y copiar (#65); ⭐ importante (se estudia antes, resaltado en el árbol, y "Lo importante" estudia solo eso: el resumen del repertorio) y sin estudiar (#66). Fer hará a mano el resumen de la Italiana desde la mini. |
| Poner nombre a ramas | Baja | Hecho: el nombre es de toda la rama, se pone con clic derecho en cualquier jugada y se ve antes de su primera jugada, con casilla para ocultarlos y cadena (Italiana > Fegatello). Falta usarlo en Estadísticas v2 (`branchChainFor` ya está lista) (#120) |
| Límite de jugadas nuevas al día, elegido por cada usuario | Baja | Sprint 3 (PR 8) |
| Sonidos activables | Baja | Hecho (PR #45): grabaciones de PyChess y silenciar en Ajustes |
| Rueda del ratón y atajos de teclado de Lichess | Baja | Sprint 3 (PR 7) |
| Jugadas automáticas más rápidas lejos de la posición que toca | Baja | Hecho (PR #44) |
| Posiciones comunes primero, con la frecuencia de Lichess, y prioridad de líneas elegida en el árbol (la columna priority ya existe en la base). Diferenciador directo | Alta | Hecho: porcentajes del rival en el árbol y huecos (#51); lo visto con flecha estudiando cuenta en todos los dispositivos (#54); lo nuevo por frecuencia, que elige la línea más frecuente y la completa entera, con "cada línea" hasta el final, hasta una jugada o mientras sea frecuente (#55); nivel y ritmos de Lichess en Ajustes (#56, sustituido el 24 nov por un único nivel, todo Lichess, para no duplicar datos); lo que más te puede salir y no tienes, en Estadísticas (#57), calculado en el servidor (`uncovered_summary`) y para todos los repertorios a la vez o para uno (#76, a probar en producción). La frecuencia es de todo Lichess, contada sobre las partidas que entran en el repertorio. Prioridades de ramas: hecho con ⭐ (#66). |
| Animación mientras se descargan partidas | Baja | Sprint 4, dentro de la PR 11 |
| Colores en el árbol según cómo llevas cada jugada (aprendida, aprendiendo, sin ver, la fallas mucho) | Baja | Aparcado |

### Meta 2: betatesters (prealfa con el compañero de entrenamiento y Andrés)

En marcha (30 nov): ya hay betatesters usando la app y dando feedback.

| Tarea | Prioridad | Estado |
|---|---|---|
| Datos seguros: staging con un segundo proyecto de Supabase para las vistas previas, y copia de seguridad diaria automática (que además evita la pausa por inactividad) | Alta | Hecho (PR #30): staging tabiya-staging para las vistas previas, migraciones primero en staging y en producción al mergear, copia diaria 3:17 UTC guardada 30 días |
| Traducción: todos los textos como claves (i18next, claves tipadas, plurales, fechas por idioma). Primero la estructura en español; luego inglés y otros | Alta | Hecho (PR #31): estructura en español, 390 claves; falta traducir a inglés y otros. Inglés: sprint 4 (PR 12) |
| Botón de enviar comentario o informar de un fallo | Alta | Hecho (PR #32) |
| Primera pantalla para una cuenta vacía | Alta | Hecho (PR #33); falta activar el repertorio de regalo |
| Repertorio de regalo en cada cuenta nueva: el gratuito de la web de Andrés, con su permiso y su nombre | Media | Sprint 4 (PR 14), si Andrés da permiso |
| Descargar solas las partidas nuevas de Lichess | Baja | Sprint 4 (PR 13) |

Para la prealfa basta entrar con Google. El enlace por email no les llegaría hasta tener correo propio.

### Meta 3: equipo y clases

| Tarea | Prioridad | Estado |
|---|---|---|
| Profesor y alumnos: compartir repertorios y seguir el progreso. Antes de abrir el compartir a más gente, revisar las políticas de miembros: hoy un propietario puede meter a cualquier usuario como miembro y, con altas y bajas repetidas, dejarle la caché de salidas siempre obsoleta (sin fuga de datos; 12 dic) | Alta | Sprints 5 y 6 (PR 15, 16 y 17) |
| Preparar una partida contra un rival cruzando su repertorio con el tuyo | Media | Más adelante (final de producto) |
| Política de privacidad: nadie consulta datos de usuarios salvo para soporte y con permiso | Media | Sprint 6 (PR 18) |

### Meta 4: escaparate

| Tarea | Prioridad | Estado |
|---|---|---|
| Dominio propio y que Google muestre "Tabiya" al entrar (verificar la marca) | Media | Antes de abrir al público |
| Email y contraseña, y correo propio para los enlaces (necesita dominio) | Media | Antes de abrir al público |
| Pruebas de interfaz automáticas en el repositorio | Media | Hecho (PR #63): tipos, tests y lint en cada PR, y pruebas de humo en el navegador (ordenador y móvil) contra cada vista previa |
| Página de presentación y README | Baja | Antes de abrir al público |
| Estadísticas de visitas (Vercel Web Analytics), cuando haya página de presentación: saber cuánta gente llega desde LinkedIn o Lichess | Baja | Antes de abrir al público, con la página de presentación |

### Meta 5: sueño (pública o comercial)

| Tarea | Prioridad | Estado |
|---|---|---|
| "Exportar a Tabiya" desde cursos como los de Andrés | Baja | Idea |
| Importar repertorios de otros, gratis o de pago | Baja | Idea |
| Conectar con Chess.com (Fer decidirá si quiere) | Baja | Por decidir |
| Motivación: rachas, objetivos diarios, logros | Baja | Idea |
| Espacio en la base de datos con muchos usuarios. Medido el 24 nov: 53 MB en total, casi todo de Fer (repertorios 24 MB con 52 000 jugadas, partidas 11 MB con 10 227, unos 1 KB cada una; datos de Lichess comunes a todos, unos 15 MB por nivel completos). Plan gratuito: 500 MB y 5 GB de transferencia al mes; Pro: 25 $/mes con 8 GB. 100 usuarios normales caben (unos 300 MB); 100 como Fer, no (unos 3,8 GB). Para ahorrar: guardar cada posición una sola vez (las jugadas repiten el texto completo de dos posiciones), y los repertorios regalados compartidos en vez de copiados en cada cuenta. La lista de partidas ya se calcula en el servidor (#67), así que la transferencia no crece con las partidas de cada uno | Baja | Cuando haga falta |
| Login con Lichess | Baja | Idea |
| Licencia: chessops es GPL, lo que condiciona una versión de pago o cerrar el código | Baja | A tener en cuenta |

### Hecho

Pasos 1, 2, 3 y rediseño (PR 1 a 28): repertorios, importar y exportar (varios PGN, estudios de Lichess, nombres por apertura), modo introducir, estudio con repaso espaciado, entrenar ramas, sin conexión, partidas de PGN y Lichess con desviaciones, estadísticas y gráficos, marca Mate en Dos, temas claro y oscuro, pantalla Hoy con Practicar todo y estudio en modo concentración. El detalle está en el roadmap v1, abajo.

PR 29 a 47 (19 a 22 nov): retoques de flechas y Mis repertorios, datos seguros (staging y copia diaria), traducción a claves, botón de comentarios, primera pantalla y repertorio de ejemplo, versión en Ajustes (v0.N = última PR), arreglos de la primera prueba en móvil (enroque repetido, repertorios vacíos por la copia del móvil, partidas sin PGN, pegar enlaces, errores visibles), estudio (ver no cuenta como repasar, lo nunca acertado sale con flecha, varias jugadas tuyas, tablero quieto y cabecera compacta en móvil, más rápido lejos de la posición), sonidos, y estudios de Lichess que se traen al pegar y siempre enteros.

PR 50 a 54 (22 y 23 nov): jugadas aprendidas comunes a todos los repertorios (#50), explorador de Lichess con porcentajes y huecos (#51), notación de las piezas, Hoy por lo último estudiado y miniespacio en los miles (#52), aviso mientras cargan las partidas (#53) y lo visto con flecha estudiando cuenta en todos los dispositivos (#54).

PR 55 a 64 (23 nov): lo nuevo por frecuencia de Lichess y "cada línea" hasta el final, hasta una jugada o mientras sea frecuente (#55), nivel y ritmos de Lichess en Ajustes (#56), lo que más te puede salir y no tienes en Estadísticas, sin lo que tienes en otro repertorio (#57, #58), coordenadas del tablero (#59), aprendida al tercer acierto seguido (#60), ver en el árbol lleva al tablero (#61), ajustes en la cuenta (#62), pruebas automáticas (#63) y datos de Lichess descargados de madrugada en el servidor (#64).

PR 65 a 118 (24 nov a 13 dic): editar y podar líneas con ⭐ importante y sin estudiar (#65, #66), partidas en el servidor (#67), un solo libro por color (#86), estadísticas sin saltos (#92), móvil al introducir (#93), notas del plan con flechas (#95, #97, #98), sin desplazamiento lateral (#100), trasposiciones en el árbol (#103), abrir al instante con la copia del móvil (#107), Inicio desactivado y Repasar todo en Mis repertorios (#109), entrenar rama con el camino previo (#110), Partidas en Ajustes (#111), Estadísticas en dos pestañas con salidas guardadas (#113), retoques (#114, #116, #117), bloquear repertorios sin posición inicial (#115) y "sin ver" en Estudio (#118).

Copias de seguridad: las hacemos nosotros cada noche (el plan gratuito de Supabase no las tiene). El token de GitHub para Supabase caduca a los 90 días: cuando falle la Action con un error de autenticación, se genera otro con los mismos permisos y los dos proyectos.

## Roadmap v1 (histórico hasta el 19 de noviembre)

El paso 0 está publicado en [tabiya-two.vercel.app](https://tabiya-two.vercel.app); el paso 1 está terminado y publicado, y el paso 2 (repasar, también sin conexión) también. El paso 3 (partidas y estadísticas) está publicado; quedan retoques finos. Orden decidido: primero el paso 3 (tus partidas) y después el 2b (diseño), con los colores corporativos de Mate en Dos que pasará Fer.

| Paso | Qué podrás hacer | Incluye | Estado |
|---|---|---|---|
| 0. Cimientos | Subir un PGN, navegarlo en el tablero y comprobar una partida | PWA, chessground y chessops, esquema con RLS, login por email, despliegue | Hecho |
| 1. Repertorios guardados | Entrar con Google y tener tus repertorios guardados, con nombre, y verlos como árbol | Pantalla de entrada, guardado en Supabase y en el móvil, vista árbol, modo introducir (añadir líneas moviendo en el tablero), confirmar el borrado en una ventana emergente, iconos Editar y Eliminar en Mis repertorios, panel de partida, ventana al subir un PGN (color; nuevo o añadir a uno existente), exportar a PGN | Hecho |
| 2. Repasar | Repasar cada día en el móvil, sin conexión, y dejar ChessTempo | FSRS, cola de prioridad, aprender, repasar y machacar rama, el rival mueve solo en el estudio, icono Estudiar, sincronización | Hecho |
| 2b. Diseño e identidad | Usar una app con la imagen de Mate en Dos y un aspecto cuidado | Logo y colores de la marca, pantalla de entrada cuidada, revisión del frontend sobre las pantallas que ya se usan a diario, rueda del ratón y atajos de teclado de Lichess | Pendiente |
| 3. Tus partidas | Ver dónde te sales del libro en tus partidas y que los fallos vuelvan al repaso | Importar PGN y Lichess, login con Lichess, desviaciones, estadísticas por ritmo, icono Estadísticas | Pendiente |
| 4. Lichess por niveles | Repasar más lo que más se juega a tu nivel y ritmo | Explorador de Lichess con caché, importancia en la cola | Pendiente |
| 5. Compartir | Compartir repertorios con alumnos o compañeros de equipo | Roles, suscripción y fork, permisos de partidas | Pendiente |
| 6. Extras | Analizar con motor y gestionar grupos | Stockfish, grupos y clases, plan de pago si se decide | Pendiente |

**Pendientes**

Histórico (14 dic): esta tabla ya no se usa. Lo que figura como pendiente está hecho o repetido en las metas del roadmap v2.

| Idea | Prioridad | Paso | Estado |
|---|---|---|---|
| Ventana al subir un PGN: color y qué hacer (nuevo o añadir a uno existente) | Media | 1 | Hecho |
| Importar una parte en un repertorio existente y exportar a PGN | Media | 1 | Hecho |
| Panel de partida: línea actual, nombre de la apertura y navegación | Media | 1 | Hecho |
| Confirmar el borrado en una ventana emergente | Media | 1 | Hecho |
| Modo introducir: añadir líneas moviendo en el tablero | Media | 1 | Hecho |
| Login con Google | Media | 1 | Hecho |
| El rival mueve solo en el estudio (solo ahí; en el explorador no) | Alta | 2 | Hecho |
| Rueda del ratón y atajos de teclado de Lichess | Baja | 2b | Pendiente |
| Logo y frontend con la marca Mate en Dos | Media | 2b | Pendiente |
| Editar y podar líneas, con resúmenes (versión completa y podada que comparten progreso) | Baja | Después del 2 | Pendiente |
| Importar estudios de Lichess y repertorios de otros, gratis o de pago | Muy baja | Futuro | Pendiente |
| Iconos en Mis repertorios: Exportar PGN, Propiedades (engranaje: nombre y color) y Eliminar | Media | 1 | Hecho |
| Icono Estudiar: entrenar el repertorio completo | Alta | 2 | Hecho |
| Icono Repasar: entrenar solo el resumen (versión podada) | Baja | Después del 2, con los resúmenes | Pendiente |
| Icono Estadísticas: huecos, fallos y desviaciones del repertorio | Media | 3 | Pendiente |
| Probar las vistas previas sin iniciar sesión: entrada automática con una cuenta de prueba, solo en las vistas previas y nunca en la app publicada | Alta | 1 | Hecho |
| Icono Editar el repertorio: añadir, quitar y cambiar el orden de jugadas (nombre y color ya están en Propiedades) | Media | Añadir con el modo introducir (1); quitar y reordenar con la poda (después del 2) | Pendiente |
| Pantalla de login de verdad (en vez de los campos de la cabecera) | Media | 1 (diseño sencillo; se viste en el 2b) | Hecho |
| Dominio propio a tu nombre, y que Google muestre "Tabiya" al entrar: comprar el dominio (unos 10-15 $ al año; .chess aún no existe, FIDE lo ha solicitado a ICANN), botón de Google dentro de la app (Google Identity Services) y verificar la marca en Google (gratis; pide página de inicio y política de privacidad). Descartado: dominio propio en Supabase (10 $/mes, solo con el plan Pro de 25 $/mes) | Baja | Lo último de todo | Pendiente |
| Modo introducir: cada línea nueva debe acabar en una jugada nuestra (si acaba en una del rival, no deja guardar y avisa) | Media | 1 | Hecho |
| Al repasar, no ver el árbol al lado (ni nada que chive la respuesta) | Alta | 2 | Hecho |
| Entrar con email y contraseña (sin enlace), y correos de Supabase con remitente y plantillas propias (SMTP propio, necesita dominio) | Media | Antes de abrir a gente nueva; con betatesters basta Google | Pendiente |
| Árbol: guías horizontales hasta cada variante | Baja | 1 | Hecho |
| Tarjetas nuevas al día: ilimitadas de momento; después, que cada usuario elija su límite en sus ajustes | Media | 2 (ilimitado); ajuste después | Ilimitado hecho; ajuste pendiente |
| Motivación: rachas, objetivo de X tarjetas al día, logros y similares | Baja | Al final | Pendiente |
| Repaso básico: acierto o fallo automático (FSRS), la app juega hasta la posición y sigues tú hasta el final de la línea, posición nueva con flecha, fallo vuelve en la sesión, por líneas con profundidad máxima (8 por defecto), pausa al final de línea. Parámetros del algoritmo ajustables por nosotros, no por el usuario (recuerdo buscado 97 %: con todo acertado 1, 2, 4, 7, 13, 22, 36, 58, 90 días… y más de un año hacia el acierto 13) | Alta | 2 (primer PR, hecho: también refuerzo hasta aprendida a 7 días, repasos adelantados y cambio de camino con aviso) | Hecho |
| Entrenar una rama (profundidad = jugada de inicio + X) y contadores: por repasar, aprendidas, aprendiendo, sin ver; datos de cada posición (aciertos, última vez, racha, próximo repaso) | Alta | 2 (segundo PR, hecho; incluye aviso de "por repasar" en Mis repertorios, transposiciones en ramas y las 3 primeras veces siempre a mano) | Hecho |
| Prioridad "posiciones comunes primero" con la frecuencia de Lichess | Media | 3 | Pendiente |
| Estudio: jugadas automáticas más rápidas cuanto más lejos de la posición que toca, y más lentas al acercarse | Baja | Después del 2 | Pendiente |
| Sonidos (mover, capturar, acierto, fallo…), activables y desactivables | Baja | 2b, con el diseño | Pendiente |
| Probar toda la app en el móvil (de momento solo se prueba en ordenador); ya visto: algunos menús se cortan | Media | 2b, con el diseño | Pendiente |
| Desde Estudiar, poder volver directamente a Mis repertorios | Media | 2 | Hecho |
| Repasar sin conexión: copia de todo en el dispositivo, repasos en cola que se suben solos, gana el repaso más reciente; sin conexión solo ver y estudiar (editar desactivado) | Alta | 2 | Hecho |
| Estadísticas del repertorio: cuántas posiciones vistas, aprendidas, aprendiendo y sin ver en total (sin límite de profundidad). Resumen sencillo en Mis repertorios: hecho; la página completa, con el icono Estadísticas del paso 3 | Media | Por decidir | Pendiente |
| Partidas: importar PGN (las de torneo de Fer están en un PGN) y cuentas de Lichess; cada usuario añade sus propias cuentas, y filtros por cuenta, repertorio y ritmo (no ajustado a los ritmos de Fer) | Alta | 3 | Pendiente |
| Preparar una partida contra un rival: cargar el repertorio o las partidas del rival (Lichess u otras webs) y cruzarlo con el mío: dónde se va a desviar, qué líneas suyas tengo preparadas y cuáles no | Media | Al final | Pendiente |
| Conectar con Chess.com (tiene API pública de partidas). Fer decidirá si quiere hacerlo | Baja | Futuro, por decidir | Pendiente |
| Paso 3 (hecho y publicado): pestaña Partidas (cuentas y nombres, subir PGN, descargar de Lichess, desviaciones, fallos al repaso, filtros) y Estadísticas del repertorio (te sales tú, lo que te falta, fin de preparación, resultados por apertura, las que más cuestan). Añadido después: elegir qué descargar de Lichess (cuántas o desde cuándo, ritmos, solo con Elo), partidas y estadísticas sin conexión, gráficos de progreso (¿mejoras?) por trimestre, temporada o año. Pendiente: login con Lichess (no hace falta para descargar) | Alta | 3 | Hecho |
| Espacio en la base de datos con muchos usuarios: 1000 partidas son 1-2 MB (el plan gratuito da 500 MB). Si hace falta, guardar solo el principio de cada partida | Baja | Cuando haya más usuarios | Pendiente |
| Mientras se descargan o importan partidas, una animación de progreso mejor que el texto actual | Baja | 2b, con el diseño | Pendiente |
| Vista global de todos tus repertorios: qué líneas repasar más y cuáles menos, por % de victorias (también relativo al Elo del rival: rendimiento frente a lo esperado), por % de veces que te desvías, y líneas que añadir porque te juegan a menudo algo que no tienes en el libro | Alta | 3 (retoques) | Pendiente |
| Traducción de la app a otros idiomas: sacar todos los textos a un diccionario (hoy están escritos en español dentro del código) y añadir selector de idioma. Imprescindible antes de abrir al público | Alta | Antes de abrir al público (mejor pronto: cuanto más texto haya, más cuesta) | Pendiente |
| Subir varios repertorios de una vez (varios PGN, o un PGN con un capítulo por repertorio, como los estudios de Lichess) | Media | Refinamientos del paso 1 | Hecho (PR #24) |
| Al importar, proponer el nombre del repertorio o capítulo por la apertura (p. ej. "Ruy López" aunque el capítulo se llame "Capítulo 11"), con la base de aperturas de Lichess | Media | Refinamientos del paso 1 | Hecho (PR #25) |
| Practicar en general: un botón que repase lo que toque de todos los repertorios a la vez, sin elegir uno | Media | Refinamientos del paso 2 | Hecho (PR #27) |
| Tema claro y oscuro: por defecto sigue al sistema, con interruptor en Ajustes (claro, oscuro, automático) guardado en el dispositivo. Todos los colores como variables, sin colores escritos a mano en los componentes; tablero, gráficos, logo y barra de estado del móvil ajustados a cada tema | Alta | Paso 2b (diseño) | Hecho. Rediseño en 3 PR: #26 base visual, #27 Hoy y Practicar todo, #28 estudio en modo concentración |
| Flechas del tablero: la azul casi no se ve, sobre todo en casilla marrón. Darle una vuelta (más oscura, borde claro u otro color) | Alta | Retoques del paso 2b | Pendiente |
| Guardar flechas en el estudio: poder dejar dibujadas algunas flechas (planes, ideas) en una posición y que salgan al estudiarla | Media | Refinamientos del paso 2 | En curso: notas del plan por la posición, por fases (a base y lectura en el estudio, b escribir en el árbol, c escribir en el estudio); ver bitácora #77 |
| Mis repertorios ordenados por color y por orden alfabético | Media | Retoques del paso 2b | Pendiente |
| Mis repertorios: que quepan todos en pantalla; en ordenador, quizá dos columnas (negras y blancas) | Media | Retoques del paso 2b | Pendiente |
| Partidas: Fer aún no la ve clara del todo. Revisarla cuando la pruebe con su cuenta de verdad y rediseñarla (filtros, resumen, qué se ve de cada partida) | Media | Retoques del paso 2b / 3 | Pendiente |

## Entorno y flujo de trabajo

Yo escribo el código y tú decides qué se publica: cada cambio va en una rama con su versión de prueba, y solo pasa a `main` cuando lo apruebas.

**Flujo de cada cambio**

1. Trabajo en una rama nueva y abro un pull request en GitHub.
2. Vercel crea una versión de prueba de ese pull request, con su propia dirección.
3. La pruebas en el móvil o el ordenador y comentas lo que haga falta.
4. Cuando das el visto bueno, se une a `main` y se publica en la dirección principal.

Los dos primeros commits (esqueleto y arreglo del login) se subieron directamente a `main`; a partir del paso 1 todo va por pull request.

**Dónde está cada cosa**

| Pieza | Dónde | Notas |
|---|---|---|
| Código | Repositorio privado El-Gran-Rey-Fer/tabiya en GitHub | La app Claude de GitHub tiene acceso solo a este repositorio |
| Publicación | Vercel, proyecto tabiya, plan Hobby | Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` de tipo Config |
| Base de datos y login | Supabase, organización Mate en Dos, proyecto tabiya, plan Free | Se pausa tras una semana sin uso; se reactiva con un clic |
| Migraciones | Carpeta `supabase/migrations` del repositorio | Se aplican en el editor SQL de Supabase |

**Desde dónde se trabaja:** en casa con VS Code y Claude Code; fuera, desde Claude Code en la web o en la app de Claude, sobre el mismo repositorio. Las versiones de prueba se abren en el móvil.

## Decisiones y preguntas abiertas

| Decisión | Elegido |
|---|---|
| Nombre | Tabiya, bajo la marca Mate en Dos |
| Licencia | AGPL-3.0-or-later |
| Publicación | Vercel, porque ya se usa en otro proyecto |
| Prioridad | Primero para uso propio; el negocio después |
| Roles | Propietario, editor, comentarista y lector; detalle por cerrar |

- Qué te gusta y qué te molesta del entrenador de ChessTempo, para copiar lo bueno.
- Captura del árbol de ChessTempo como referencia de la vista lista.
- Credenciales de Google Cloud para el login con Google (paso 1).
- Detalle de permisos de cada rol.
- Si algún día se cobra: plan profesor, plan club o ambos.

## Fuentes

- [Lichess: el explorador exige autenticación](https://lichess.org/@/thibault/blog/the-opening-explorer-now-requires-authentication/FSWh9Zg3)
- [ChessTempo: entrenador de aperturas](https://en.chesstempo.com/opening-training)
- [ChessTempo: membresías](https://en.chesstempo.com/memberships)
- [Chessbook en App Store](https://apps.apple.com/es/app/chessbook/id6466343415)
- [Chessable en App Store](https://apps.apple.com/be/app/chessable/id1523279049)
