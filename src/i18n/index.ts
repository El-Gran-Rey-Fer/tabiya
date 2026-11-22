/**
 * Traducción. Todo texto que ve el usuario sale de aquí: cada pantalla usa
 * claves (`t('estudio.pregunta')`) y cada idioma tiene su diccionario en
 * `src/i18n/<idioma>.json`. Las claves están tipadas: una clave que no
 * existe en español no compila.
 *
 * Plurales: claves con `_one` y `_other` y el parámetro `count`.
 * Fechas y números: `fecha()` y `numero()`, con el formato del idioma.
 *
 * Para añadir un idioma: copiar es.json, traducirlo, y añadirlo a IDIOMAS.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import es from './es.json';

export const IDIOMAS = { es: { nombre: 'Español', locale: 'es-ES', recursos: es } } as const;
export type Idioma = keyof typeof IDIOMAS;

const KEY = 'tabiya-idioma';

function inicial(): Idioma {
  try {
    const guardado = localStorage.getItem(KEY);
    if (guardado && guardado in IDIOMAS) return guardado as Idioma;
  } catch { /* sin almacenamiento */ }
  const navegador = (typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [])
    .map((l) => l.slice(0, 2));
  return (navegador.find((l) => l in IDIOMAS) as Idioma | undefined) ?? 'es';
}

/**
 * Miles con miniespacio (espacio fino que no se parte), como recomienda la RAE:
 * 74 691 254. Los de cuatro cifras van juntos (1519, 2026). Se aplica a todos
 * los textos, así cualquier número que se interpole sale bien.
 */
export const MILES = '\u202F';
/** Entero con miniespacio cada tres cifras (desde 4 cifras): 1 414. */
export const miles = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, MILES);

export function conMiles(texto: string): string {
  return texto.replace(/\d{5,}/g, (m, at: number, s: string) => {
    const before = s[at - 1];
    if (before === '.' || before === ',') return m; // parte decimal: no se toca
    return m.replace(/\B(?=(\d{3})+(?!\d))/g, MILES);
  });
}

void i18n.use(initReactI18next).use({ type: 'postProcessor', name: 'miles', process: (value: string) => conMiles(value) }).init({
  resources: Object.fromEntries(Object.entries(IDIOMAS).map(([k, v]) => [k, { translation: v.recursos }])),
  lng: inicial(),
  fallbackLng: 'es',
  interpolation: {
    escapeValue: false, // React ya escapa
    // Toda cantidad entera de 4 cifras o más, con miniespacio: 1 414, 74 691 254.
    // Años, Elo y códigos llevan ", raw" en el diccionario: {{year, raw}}.
    alwaysFormat: true,
    // `format` ya no está en los tipos de i18next, pero sigue funcionando: sustituye al formateador interno.
    ...({ format: (value: unknown, format?: string) =>
      format !== 'raw' && typeof value === 'number' && Number.isInteger(value) && Math.abs(value) >= 1000 ? miles(value) : value } as object),
  },
  returnNull: false,
  postProcess: ['miles'],
});

export function cambiarIdioma(idioma: Idioma) {
  try { localStorage.setItem(KEY, idioma); } catch { /* sin almacenamiento */ }
  void i18n.changeLanguage(idioma);
  document.documentElement.lang = idioma;
}

const locale = () => IDIOMAS[(i18n.language as Idioma) in IDIOMAS ? (i18n.language as Idioma) : 'es'].locale;

/** Fecha con el formato del idioma actual. */
export const fecha = (d: Date | string | number, opts?: Intl.DateTimeFormatOptions) =>
  new Date(d).toLocaleDateString(locale(), opts);

/** Número con el formato del idioma actual. */
export const numero = (n: number, opts?: Intl.NumberFormatOptions) =>
  Number.isInteger(n) && !opts ? miles(n)
    : new Intl.NumberFormat(locale(), opts).formatToParts(n).map((p) => (p.type === 'group' ? MILES : p.value)).join('');

/** Para código fuera de React (mensajes de error, etiquetas en lib/). */
export const t = i18n.t.bind(i18n);

export default i18n;
