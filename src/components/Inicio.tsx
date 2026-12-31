import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { EnlaceLegal } from './Legal';
import { Board } from './Board';
import { StaticBoard, type StaticShape } from './MiniBoard';
import { resolveTheme, setThemePref, useThemePref } from '../lib/useTheme';
import './Inicio.css';
import {
  CICLO, FOTOGRAMA_FIJO, LINEA, PREVIA, esTurnoUsuario, evaluaJugada, jugadaLibro, posicionLinea,
} from '../lib/inicioEscenas';

const CORREO = 'contact@tabiyachess.org';
/** Caro-Kann tras 1.e4 c6 2.d4 d5 3.e5, para la tarjeta Aprende. */
const CARO = 'rnbqkbnr/pp2pppp/2p5/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq - 0 1';
const FLECHA_CARO: StaticShape[] = [{ orig: 'e4', dest: 'e5', brush: 'green' }];

/** Frase tras cada acierto, por semijugada. */
function ACIERTOS_T(t: TFunction): Record<number, string> {
  return { 6: t('inicio.acierto6'), 8: t('inicio.acierto8'), 10: t('inicio.acierto10'), 12: t('inicio.acierto12'), 14: t('inicio.acierto14') };
}

function Icono({ pausa }: { pausa: boolean }) {
  return pausa ? (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor" /></svg>
  ) : (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3" y="2.5" width="3.5" height="11" fill="currentColor" /><rect x="9.5" y="2.5" width="3.5" height="11" fill="currentColor" /></svg>
  );
}

/** Bucle de la cabecera: tu partida, te saliste, tu repaso, acertada. */
function Animacion() {
  const { t } = useTranslation();
  const reducir = useMemo(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const [i, setI] = useState(reducir ? FOTOGRAMA_FIJO : 0);
  const [pausada, setPausada] = useState(false);
  const [visible, setVisible] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  // Se para cuando no se ve en pantalla.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (reducir || pausada || !visible) return undefined;
    const id = window.setTimeout(() => setI((x) => (x + 1) % CICLO.length), CICLO[i].ms);
    return () => window.clearTimeout(id);
  }, [i, pausada, visible, reducir]);

  const f = CICLO[i];
  const escena = f.escena;
  const titulos = [t('inicio.anim0'), t('inicio.anim1'), t('inicio.anim2'), t('inicio.anim3')];
  const frases = [t('inicio.anim0t'), t('inicio.anim1t'), t('inicio.anim2t'), t('inicio.anim3t')];

  return (
    <div className="inicio-anim" ref={ref}>
      <div className="inicio-caja">
        <StaticBoard fen={f.fen} orientation="white" animationMs={reducir ? 0 : 350} lastMove={f.last} shapes={f.flechas} />
      </div>
      {!reducir && (
        <button type="button" className="inicio-pausa" aria-label={pausada ? t('inicio.animSeguir') : t('inicio.animPausar')}
          onClick={() => setPausada((p) => !p)}>
          <Icono pausa={pausada} />
        </button>
      )}
      <p className="inicio-anim-texto" aria-live="polite">
        <strong>{titulos[escena]}</strong>
        <span>{frases[escena]}</span>
      </p>
      <ol className="inicio-pasos" aria-label={t('inicio.h1a')}>
        {titulos.map((titulo, e) => (
          <li key={e} className={e === escena ? 'on' : undefined}>
            <b>{titulo}</b>
            <span>{frases[e]}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function PREGUNTAS(t: TFunction): [string, string][] {
  return [
    [t('inicio.q1'), t('inicio.a1')],
    [t('inicio.q2'), t('inicio.a2')],
    [t('inicio.q3'), t('inicio.a3')],
    [t('inicio.q4'), t('inicio.a4')],
    [t('inicio.q5'), t('inicio.a5')],
  ];
}

/** Línea jugable del Hígado Frito: juegas las blancas desde la cuarta jugada. */
function LineaJugable() {
  const { t } = useTranslation();
  const [n, setN] = useState(PREVIA);
  const [espera, setEspera] = useState(false);
  const [reset, setReset] = useState(0);
  const [pista, setPista] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; tipo: 'ok' | 'no' | '' }>({ texto: '', tipo: '' });

  const fin = n >= LINEA.length;
  const pos = useMemo(() => posicionLinea(n), [n]);
  const arrows = useMemo(
    () => (pista && esTurnoUsuario(n) ? [{ orig: jugadaLibro(n).from, brush: 'green' as const }] : undefined),
    [pista, n],
  );

  // Tras tu jugada, el rival responde medio segundo después.
  useEffect(() => {
    if (!espera) return undefined;
    const id = window.setTimeout(() => { setN((x) => x + 1); setEspera(false); }, 700);
    return () => window.clearTimeout(id);
  }, [espera]);

  const ACIERTOS = () => ACIERTOS_T(t);

  function alMover(orig: string, dest: string) {
    if (espera || fin || !esTurnoUsuario(n)) return;
    if (evaluaJugada(n, orig, dest) === 'bien') {
      setPista(false);
      setN((x) => x + 1);
      if (n === LINEA.length - 1) {
        setMensaje({ texto: t('inicio.fin'), tipo: 'ok' });
      } else {
        setEspera(true);
        setMensaje({ texto: ACIERTOS()[n] ?? '', tipo: 'ok' });
      }
    } else {
      setReset((r) => r + 1);
      setMensaje({ texto: t('inicio.noEs'), tipo: 'no' });
    }
  }

  function reiniciar() {
    setN(PREVIA);
    setEspera(false);
    setPista(false);
    setMensaje({ texto: '', tipo: '' });
    setReset((r) => r + 1);
  }

  const estado = mensaje.texto || (fin ? t('inicio.fin') : t('inicio.turno', { n: Math.floor(n / 2) + 1 }));
  const tipoEstado = mensaje.texto ? mensaje.tipo : '';

  return (
    <section id="pruebalo" className="inicio-banda inicio-banda-clara inicio-juego">
      <div className="inicio-w inicio-juego-grid">
        <div className="inicio-juego-texto">
          <h2>{t('inicio.juegoTitulo')}</h2>
          <p className="inicio-lead">{t('inicio.juegoTexto')}</p>
          <p className={`inicio-estado ${tipoEstado}`} aria-live="polite">{estado}</p>
          <div className="inicio-acciones">
            <button type="button" className="inicio-boton secundario" disabled={fin || espera}
              onClick={() => { setPista(true); setMensaje({ texto: t('inicio.pistaTexto'), tipo: '' }); }}>
              {t('inicio.pistaBoton')}
            </button>
            <button type="button" className="inicio-boton secundario" onClick={reiniciar}>
              {t('inicio.reiniciar')}
            </button>
          </div>
          {fin && <a className="inicio-boton primario" href="#entrar">{t('inicio.crear')}</a>}
        </div>
        <div className="inicio-juego-tablero">
          <Board
            fen={pos.fen}
            orientation="white"
            lastMove={pos.last}
            interactive={!espera && !fin}
            onMove={alMover}
            reset={reset}
            arrows={arrows}
          />
        </div>
      </div>
    </section>
  );
}

/** Dibujo de la tarjeta Repasa: dos líneas de repaso, cada vez más separadas. */
function LineaRepaso() {
  const { t } = useTranslation();
  return (
    <svg className="inicio-linea" viewBox="0 0 300 120" aria-hidden="true">
      <path d="M12 60H288" stroke="currentColor" strokeWidth={3} />
      <g fill="currentColor"><circle cx={14} cy={60} r={11} /><circle cx={54} cy={60} r={11} /><circle cx={134} cy={60} r={11} /><circle cx={284} cy={60} r={11} /></g>
      <path d="M20 42Q34 24 48 42M62 42Q94 10 126 42M144 42Q210 -14 276 42" fill="none" style={{ stroke: 'var(--title)' }} strokeWidth={2.5} strokeDasharray="5 5" />
      <text x={2} y={98} fill="currentColor" fontFamily="Inter" fontSize={13}>{t('inicio.hoy')}</text>
      <text x={214} y={98} fill="currentColor" fontFamily="Inter" fontSize={13}>{t('inicio.masTarde')}</text>
    </svg>
  );
}

/** Claro u oscuro, con el mismo tema que la app (se guarda en este dispositivo). */
function BotonTema() {
  const { t } = useTranslation();
  const [pref] = useThemePref();
  const ahora = resolveTheme(pref);
  const cambiar = ahora === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className="inicio-tema" onClick={() => setThemePref(cambiar)}
      aria-label={cambiar === 'light' ? t('tema.claro') : t('tema.oscuro')}>
      {cambiar === 'light' ? t('tema.claro') : t('tema.oscuro')}
    </button>
  );
}

function Tarjeta({ dibujo, titulo, texto }: { dibujo: ReactNode; titulo: string; texto: string }) {
  return (
    <article className="inicio-tarjeta">
      <div className="inicio-tarjeta-dibujo">{dibujo}</div>
      <div className="inicio-tarjeta-texto">
        <h3>{titulo}</h3>
        <p>{texto}</p>
      </div>
    </article>
  );
}

/** Página de presentación sin cuenta. `entrada` es el bloque de entrar (Google o email). */
export function Inicio({ entrada }: { entrada: ReactNode }) {
  const { t } = useTranslation();
  const fijo = CICLO[FOTOGRAMA_FIJO];
  return (
    <div className="inicio">
      <div className="inicio-banda inicio-banda-oscura">
        <header className="inicio-cabecera">
          <div className="inicio-w inicio-cabecera-fila">
            <a className="inicio-marca" href="#inicio"><img src="/logo.png" alt="" width="34" height="34" /><span>Tabiya</span></a>
            <nav className="inicio-menu" aria-label="Secciones">
              <a href="#pruebalo">{t('inicio.menuPruebalo')}</a>
              <a href="#como">{t('inicio.menuComo')}</a>
              <a href="#quienes">{t('inicio.menuQuienes')}</a>
              <BotonTema />
              <a href="#entrar" className="inicio-entrar">{t('inicio.menuEntrar')}</a>
            </nav>
          </div>
        </header>

        <section id="inicio" className="inicio-w inicio-cabeza">
          <div className="inicio-cabeza-texto">
            <h1>{t('inicio.h1a')} <span className="inicio-azul">{t('inicio.h1b')}</span></h1>
            <p className="inicio-lead">{t('inicio.lead')}</p>
            <div className="inicio-entrada-cabecera">{entrada}</div>
          </div>
          <Animacion />
        </section>
      </div>

      <LineaJugable />

      <section id="como" className="inicio-banda inicio-banda-superficie">
        <div className="inicio-w">
          <p className="inicio-kicker">{t('inicio.menuComo')}</p>
          <h2>{t('inicio.comoTitulo')}</h2>
          <div className="inicio-tres">
            <Tarjeta
              dibujo={<div className="inicio-caja"><StaticBoard fen={CARO} orientation="white" shapes={FLECHA_CARO} /></div>}
              titulo={t('inicio.aprende')}
              texto={t('inicio.aprendeTexto')}
            />
            <Tarjeta
              dibujo={<LineaRepaso />}
              titulo={t('inicio.repasa')}
              texto={t('inicio.repasaTexto')}
            />
            <Tarjeta
              dibujo={<div className="inicio-caja"><StaticBoard fen={fijo.fen} orientation="white" shapes={fijo.flechas} /></div>}
              titulo={t('inicio.descubre')}
              texto={t('inicio.descubreTexto')}
            />
          </div>
        </div>
      </section>

      <section id="quienes" className="inicio-banda inicio-banda-acento">
        <div className="inicio-w inicio-quienes">
          <div>
            <p className="inicio-kicker">{t('inicio.menuQuienes')}</p>
            <h2>{t('inicio.quienesTitulo')}</h2>
            <img className="inicio-logo" src="/logo.png" alt="Mate en Dos" width="96" height="96" />
          </div>
          <div>
            <p>{t('inicio.quienesP1')}</p>
            <p>{t('inicio.quienesP2')}</p>
            <p>
              <a href="https://www.youtube.com/@mateendos" target="_blank" rel="noopener noreferrer">{t('inicio.verCanal')}</a>
              {' · '}
              <a href="https://lichess.org/@/El_Rey_Fer/blog" target="_blank" rel="noopener noreferrer">{t('inicio.leerBlog')}</a>
              {' · '}
              <a href={`mailto:${CORREO}`}>{t('inicio.escribenos')}</a>
            </p>
            <h3>{t('inicio.porqueTitulo')}</h3>
            <p>{t('inicio.porqueP1')}</p>
            <p>{t('inicio.porqueP2')}</p>
          </div>
        </div>
      </section>

      <section className="inicio-banda inicio-banda-clara">
        <div className="inicio-w inicio-preguntas">
          <h2>{t('inicio.preguntasTitulo')}</h2>
          <div>
            {PREGUNTAS(t).map(([q, a], k) => (
              <details key={q} className="inicio-pregunta">
                <summary>{q}</summary>
                <p>
                  {a}
                  {k === 4 && <> <EnlaceLegal pagina="privacy" /></>}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="entrar" className="inicio-banda inicio-banda-oscura inicio-cierre">
        <div className="inicio-w inicio-cierre-grid">
          <div className="inicio-cierre-texto">
            <h2>{t('inicio.cierreTitulo')}</h2>
            <p>{t('inicio.cierreTexto')}</p>
          </div>
          <div className="inicio-cierre-entrada">{entrada}</div>
        </div>
      </section>

      <footer className="inicio-pie">
        <EnlaceLegal pagina="privacy" /> · <EnlaceLegal pagina="legal" />
      </footer>
    </div>
  );
}
