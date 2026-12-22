import type { MouseEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { HOME_PATH, LEGAL_PATH, navigate, PRIVACY_PATH } from '../lib/route';

export type PaginaLegal = 'privacy' | 'legal';

const SECCIONES: Record<PaginaLegal, string[]> = {
  privacy: ['responsable', 'datos', 'usos', 'base', 'proveedores', 'dispositivo', 'plazo', 'derechos'],
  legal: ['titular', 'objeto', 'licencia', 'uso', 'lichess', 'garantias', 'ley'],
};

/** Clic normal: se navega sin recargar. Con Ctrl, Shift o el botón central se deja al navegador (otra pestaña). */
function irA(path: string) {
  return (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(path);
  };
}

/** Enlace a una página legal, para la entrada y Ajustes. Se abre sin iniciar sesión. */
export function EnlaceLegal({ pagina }: { pagina: PaginaLegal }) {
  const { t } = useTranslation();
  const path = pagina === 'privacy' ? PRIVACY_PATH : LEGAL_PATH;
  return <a href={path} onClick={irA(path)}>{t(pagina === 'privacy' ? 'legal.enlacePrivacidad' : 'legal.enlaceAviso')}</a>;
}

/** Un texto por líneas: las que empiezan por "• " forman una lista; el resto, párrafos. */
function Parrafos({ texto }: { texto: string }) {
  const bloques: ReactNode[] = [];
  let lista: string[] = [];
  const cerrarLista = () => {
    if (lista.length) bloques.push(<ul key={bloques.length}>{lista.map((l, i) => <li key={i}>{l}</li>)}</ul>);
    lista = [];
  };
  for (const linea of texto.split('\n')) {
    if (linea.startsWith('• ')) lista.push(linea.slice(2));
    else if (linea.trim()) { cerrarLista(); bloques.push(<p key={bloques.length}>{linea}</p>); }
  }
  cerrarLista();
  return <>{bloques}</>;
}

/** Política de privacidad o aviso legal: páginas públicas, con su propia dirección. */
export function PaginaLegalView({ pagina }: { pagina: PaginaLegal }) {
  const { t } = useTranslation();
  const ns = pagina === 'privacy' ? 'legal.privacidad' : 'legal.aviso';
  // Las claves se forman con la sección; el tipado de t() no lo admite, así que se rebaja a texto.
  const tx = t as unknown as (clave: string) => string;
  return (
    <div className="legal">
      <header className="legal-top">
        <a className="brand" href={HOME_PATH} onClick={irA(HOME_PATH)}><img src="/logo.png" alt="" /><span>Tabiya</span></a>
        <a href={HOME_PATH} onClick={irA(HOME_PATH)}>{t('legal.volver')}</a>
      </header>
      <article>
        <h1>{pagina === 'privacy' ? t('legal.privacidad.titulo') : t('legal.aviso.titulo')}</h1>
        <p className="muted">{pagina === 'privacy' ? t('legal.privacidad.fecha') : t('legal.aviso.fecha')}</p>
        {SECCIONES[pagina].map((s) => (
          <section key={s}>
            <h2>{tx(`${ns}.${s}.titulo`)}</h2>
            <Parrafos texto={tx(`${ns}.${s}.texto`)} />
          </section>
        ))}
        <p className="legal-otra">
          {pagina === 'privacy' ? <EnlaceLegal pagina="legal" /> : <EnlaceLegal pagina="privacy" />}
        </p>
      </article>
    </div>
  );
}
