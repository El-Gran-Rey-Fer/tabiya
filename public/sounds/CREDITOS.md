# Sonidos

Las grabaciones de jugada, captura y enroque vienen de **PyChess**
(https://github.com/pychess/pychess, carpeta `sounds/`), con licencia
**GNU GPL 3.0**, compatible con la licencia de Tabiya (AGPL 3.0 o posterior).
Se han pasado a mono y normalizado de volumen. `castle.wav` está además
recortado del original de PyChess: se ha quitado el silencio entre el golpe del rey y el
de la torre (de 0,36 s a 0,12 s) para que suene pegado a la jugada.

| Archivo | Original en PyChess |
|---|---|
| move-1.wav | sounds/move1.wav |
| move-2.wav | sounds/mov2.wav |
| capture-1.wav | sounds/capture1.wav |
| capture-2.wav | sounds/capture2.wav |
| castle.wav | sounds/castle.wav |

Los sonidos de acierto y fallo se generan en el navegador (src/lib/sound.ts).
