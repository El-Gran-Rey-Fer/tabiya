import { chaptersColor, detectColor, importPgn, pgnChapters, type Color, type Repertoire } from './repertoire';

export interface PlannedRepertoire {
  name: string;
  color: Color;
  repertoire: Repertoire;
}

/**
 * Del PGN de un estudio a los repertorios que se crean: uno si todos los capítulos son del mismo color,
 * y uno por color (con "(blancas)" o "(negras)" en el nombre) si mezcla. El color de cada capítulo sale de
 * su orientación, si no de sus jugadas, y si no de `fallback`. Capítulos sin color ni fallback se saltan.
 */
export function planStudyImport(pgn: string, title: string, labels: Record<Color, string>, fallback?: Color): PlannedRepertoire[] {
  const { chapters } = pgnChapters(pgn);
  const byColor = new Map<Color, string[]>();
  const all = chaptersColor(chapters) ?? detectColor(pgn) ?? fallback;
  for (const c of chapters) {
    const color = c.orientation ?? (chapters.length === 1 ? all : detectColor(c.text)) ?? all ?? fallback;
    if (!color) continue;
    byColor.set(color, [...(byColor.get(color) ?? []), c.text]);
  }
  const out: PlannedRepertoire[] = [];
  for (const [color, texts] of byColor) {
    const { repertoire } = importPgn(texts.join('\n\n'), color);
    if (repertoire?.moves.size) out.push({ name: byColor.size > 1 ? `${title} (${labels[color]})` : title, color, repertoire });
  }
  return out;
}

/** ¿Ya hay un repertorio de este curso? Mismo nombre, o el nombre con "(blancas)"/"(negras)" detrás. */
export function alreadyImported(title: string, existingNames: string[]): boolean {
  const base = title.trim().toLowerCase();
  return existingNames.some((n) => {
    const x = n.trim().toLowerCase();
    return x === base || (x.startsWith(`${base} (`) && x.endsWith(')'));
  });
}
