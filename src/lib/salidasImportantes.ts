// "Lo importante" de Estadísticas: de las salidas del libro (las tuyas y las del rival) que ya llegan del
// servidor, las que se repiten y te cuestan puntos. Regla decidida por Fer: una salida es importante si
// tiene al menos MIN_PARTIDAS partidas y su puntuación está por debajo de UMBRAL (justo en el umbral, no).
// puntuación = (ganadas + tablas / 2) / partidas

/** Una salida se considera repetida con al menos estas partidas */
export const MIN_PARTIDAS = 5;
/** Puntuación (0 a 1) por debajo de la cual una salida repetida te cuesta puntos */
export const UMBRAL_PUNTUACION = 0.5;
/** Tarjetas como mucho en "Lo importante" */
export const MAX_IMPORTANTES = 5;
/** Barra de puntuación: rojo por debajo de este % y verde por encima de ALTO; entre los dos, neutra */
export const TONO_BAJO = 45;
export const TONO_ALTO = 55;

interface Resultado { games: number; win: number; draw: number; loss: number }

/** Puntuación de 0 a 1, o undefined sin partidas */
export const puntuacion = (x: Resultado) => (x.games > 0 ? (x.win + x.draw / 2) / x.games : undefined);

/** Peso = partidas * (0,5 - puntuación): los puntos que pierdes respecto a un 50 %. Más alto, más importa. */
export const peso = (x: Resultado) => x.games / 2 - x.win - x.draw / 2;

export const esRepetida = (x: Resultado) => x.games >= MIN_PARTIDAS;
// Con enteros (2 * ganadas + tablas contra partidas) para que el 50 % justo no dependa de decimales.
export const cuestaPuntos = (x: Resultado) => 2 * x.win + x.draw < x.games * (UMBRAL_PUNTUACION * 2);

export function esImportante(x: Resultado): boolean {
  return esRepetida(x) && cuestaPuntos(x);
}

/** Tono de la barra de puntuación según el % que se enseña */
export function tonoPuntuacion(pct: number): 'bad' | 'neutral' | 'good' {
  return pct < TONO_BAJO ? 'bad' : pct > TONO_ALTO ? 'good' : 'neutral';
}

/**
 * Las importantes (hasta MAX_IMPORTANTES), de más a menos peso; con el mismo peso, la de más partidas y,
 * si siguen empatadas, el orden en que llegaron. `repetidasBien`: las que se repiten pero te van bien.
 */
export function salidasImportantes<T extends Resultado>(spots: T[]): { importantes: T[]; repetidasBien: number } {
  const importantes = spots
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => esImportante(s))
    .sort((a, b) => peso(b.s) - peso(a.s) || b.s.games - a.s.games || a.i - b.i)
    .slice(0, MAX_IMPORTANTES)
    .map(({ s }) => s);
  return { importantes, repetidasBien: spots.filter((s) => esRepetida(s) && !cuestaPuntos(s)).length };
}
