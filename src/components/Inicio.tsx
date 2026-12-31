import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EnlaceLegal } from './Legal';
import './Inicio.css';
import {
  ESCENAS, clicJuego, juegoInicial, pista, respondeRival, type Juego, type Tablero,
} from '../lib/inicioTablero';

const GLIFO: Record<string, string> = { K: '\u265A', Q: '\u265B', R: '\u265C', B: '\u265D', N: '\u265E', P: '\u265F' };
const COLUMNAS = 'abcdefgh';

/** Tablero de 8x8 con las piezas de `b`. Con onClick, las casillas responden al clic. */
function Tablero8({ b, marcas = {}, onClick, clase = 'inicio-tablero' }: {
  b: Tablero;
  marcas?: Record<string, string>;
  onClick?: (sq: string) => void;
  clase?: string;
}) {
  const casillas: ReactNode[] = [];
  for (let r = 8; r >= 1; r--) {
    for (let f = 0; f < 8; f++) {
      const sq = `${COLUMNAS[f]}${r}`;
      const oscura = (f + r) % 2 === 1;
      const p = b[sq];
      const clases = ['inicio-casilla', oscura ? 'oscura' : 'clara', marcas[sq]].filter(Boolean).join(' ');
      casillas.push(
        <div key={sq} className={clases} data-sq={sq} onClick={onClick ? () => onClick(sq) : undefined}>
          {p && <span className={`inicio-pieza ${p[0]}`}>{GLIFO[p[1]]}</span>}
        </div>,
      );
    }
  }
  return <div className={clase}>{casillas}</div>;
}

function LineaJugable() {
  const { t } = useTranslation();
  const [mensaje, setMensaje] = useState<{ texto: string; tipo: string }>({ texto: '', tipo: '' });
  const [j, setJ] = useState<Juego>(juegoInicial);

  // Retardo visual antes de que el rival responda.
  useEffect(() => {
    if (!j.respuesta) return undefined;
    const id = window.setTimeout(() => setJ((x) => respondeRival(x)), 700);
    return () => window.clearTimeout(id);
  }, [j.respuesta]);

  const textoTurno = j.fin ? t('inicio.fin') : t('inicio.turno', { n: 4 + j.idx });
  const estado = mensaje.texto || textoTurno;
  const tipoEstado = mensaje.texto ? mensaje.tipo : (j.fin ? 'ok' : '');

  function clic(sq: string) {
    const r = clicJuego(j, sq);
    setJ(r.juego);
    if (r.evento === 'mal') setMensaje({ texto: t('inicio.noLibro'), tipo: 'no' });
    else if (r.evento === 'bien') setMensaje({ texto: t('inicio.bien'), tipo: 'ok' });
    else if (r.evento === 'fin') setMensaje({ texto: t('inicio.fin'), tipo: 'ok' });
    else if (r.evento === 'sel') setMensaje({ texto: '', tipo: '' });
  }

  const marcas: Record<string, string> = {};
  if (j.sel) marcas[j.sel] = 'sel';
  if (j.pista) marcas[j.pista] = 'pista';

  return (
    <section id="pruebalo" className="inicio-seccion inicio-juego">
      <div className="inicio-seccion-texto">
        <p className="inicio-kicker">{t('inicio.juegoKicker')}</p>
        <h2>{t('inicio.juegoTitulo')}</h2>
        <p>{t('inicio.juegoTexto')}</p>
        <p className={`inicio-estado ${tipoEstado}`} aria-live="polite">{estado}</p>
        <div className="inicio-acciones">
          <button type="button" className="inicio-boton secundario" disabled={j.fin || !!j.respuesta}
            onClick={() => { setJ((x) => pista(x)); setMensaje({ texto: t('inicio.pistaTexto'), tipo: '' }); }}>
            {t('inicio.pistaBoton')}
          </button>
          <button type="button" className="inicio-boton secundario"
            onClick={() => { setJ(juegoInicial()); setMensaje({ texto: '', tipo: '' }); }}>
            {t('inicio.reiniciar')}
          </button>
        </div>
      </div>
      <div className="inicio-juego-tablero">
        <div className="inicio-tablero-juego">
          <Tablero8 b={j.b} marcas={marcas} onClick={clic} />
        </div>
      </div>
    </section>
  );
}

function Animacion() {
  const { t } = useTranslation();
  const reducir = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [paso, setPaso] = useState(reducir ? ESCENAS.length - 1 : 0);
  const [pausada, setPausada] = useState(false);

  useEffect(() => {
    if (reducir || pausada) return undefined;
    const ultima = paso === ESCENAS.length - 1;
    const id = window.setTimeout(() => setPaso((p) => (p + 1) % ESCENAS.length), ultima ? 3000 : 2600);
    return () => window.clearTimeout(id);
  }, [paso, pausada, reducir]);

  const e = ESCENAS[paso];
  const tipo = e.chip === 'salida' ? 'malo' : e.chip === 'acierto' ? 'bien' : '';
  return (
    <figure className="inicio-anim" aria-label={t('inicio.animMuestra')}>
      <div className="inicio-anim-cabeza">
        <span className={`inicio-chip ${tipo}`}>{t(`inicio.${e.chip}`)}</span>
        <span className="inicio-paso">{paso + 1} / {ESCENAS.length}</span>
      </div>
      <Tablero8 b={e.tablero} marcas={e.marcas} clase="inicio-tablero inicio-tablero-anim" />
      <figcaption className="inicio-anim-texto" aria-live="polite">{t(`inicio.${e.texto}`)}</figcaption>
      {!reducir && (
        <div className="inicio-anim-controles">
          <button type="button" className="inicio-mini" onClick={() => setPausada((p) => !p)}>
            {pausada ? t('inicio.seguir') : t('inicio.pausar')}
          </button>
          <span className="muted">{t('inicio.animMuestra')}</span>
        </div>
      )}
    </figure>
  );
}

/** Página de presentación sin cuenta. `entrada` es el bloque de entrar (Google o email). */
export function Inicio({ entrada }: { entrada: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="inicio">
      <header className="inicio-cabecera">
        <a className="inicio-marca" href="#inicio"><img src="/logo.png" alt="" width="34" height="34" /><span>Tabiya</span></a>
        <nav className="inicio-menu" aria-label="Secciones">
          <a href="#pruebalo">{t('inicio.menuPruebalo')}</a>
          <a href="#como">{t('inicio.menuComo')}</a>
          <a href="#quienes">{t('inicio.menuQuienes')}</a>
          <a href="#entrar" className="inicio-entrar">{t('inicio.menuEntrar')}</a>
        </nav>
      </header>

      <section id="inicio" className="inicio-cabeza">
        <div className="inicio-cabeza-texto">
          <p className="inicio-kicker">{t('inicio.kicker')}</p>
          <h1>{t('inicio.titulo')}</h1>
          <p className="inicio-lead">{t('inicio.lead')}</p>
          <div className="inicio-acciones">
            <a className="inicio-boton primario" href="#entrar">{t('inicio.crear')}</a>
          </div>
        </div>
        <Animacion />
      </section>

      <LineaJugable />

      <section id="como" className="inicio-seccion">
        <p className="inicio-kicker">{t('inicio.comoKicker')}</p>
        <h2>{t('inicio.comoTitulo')}</h2>
        <div className="inicio-tres">
          <article className="inicio-tarjeta"><h3>{t('inicio.aprende')}</h3><p>{t('inicio.aprendeTexto')}</p></article>
          <article className="inicio-tarjeta"><h3>{t('inicio.repasa')}</h3><p>{t('inicio.repasaTexto')}</p></article>
          <article className="inicio-tarjeta"><h3>{t('inicio.descubre')}</h3><p>{t('inicio.descubreTexto')}</p></article>
        </div>
      </section>

      <section id="quienes" className="inicio-seccion">
        <p className="inicio-kicker">{t('inicio.quienesKicker')}</p>
        <span className="inicio-provisional">{t('inicio.provisional')}</span>
        <div className="inicio-dos">
          <article className="inicio-tarjeta"><h3>{t('inicio.fer')}</h3><p>{t('inicio.ferTexto')}</p></article>
          <article className="inicio-tarjeta"><h3>{t('inicio.marca')}</h3><p>{t('inicio.marcaTexto')}</p></article>
        </div>
      </section>

      <section className="inicio-seccion">
        <p className="inicio-kicker">{t('inicio.preguntasKicker')}</p>
        <details className="inicio-pregunta" open>
          <summary>{t('inicio.p1')}</summary>
          <p>{t('inicio.p1r')}</p>
        </details>
        <details className="inicio-pregunta">
          <summary>{t('inicio.p2')}</summary>
          <p>{t('inicio.p2r')}</p>
        </details>
        <details className="inicio-pregunta">
          <summary>{t('inicio.p3')}</summary>
          <p>{t('inicio.p3r')}</p>
        </details>
      </section>

      <section id="entrar" className="inicio-cierre">
        <h2>{t('inicio.cierreTitulo')}</h2>
        <p>{t('inicio.cierreTexto')}</p>
        {entrada}
      </section>

      <footer className="inicio-pie">
        <EnlaceLegal pagina="privacy" /> · <EnlaceLegal pagina="legal" />
      </footer>
    </div>
  );
}
