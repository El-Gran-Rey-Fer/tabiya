import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { HOME_PATH, LEGAL_PATH, navigate, PRIVACY_PATH } from '../lib/route';

export type PaginaLegal = 'privacy' | 'legal';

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

/** Política de privacidad o aviso legal: páginas públicas, muy cortas, sin desplazamiento en móvil. */
export function PaginaLegalView({ pagina }: { pagina: PaginaLegal }) {
  const { t } = useTranslation();
  const ns = pagina === 'privacy' ? 'legal.privacidad' : 'legal.aviso';
  // Las claves se forman con la página; el tipado de t() no lo admite, así que se rebaja a texto.
  const tx = t as unknown as (clave: string) => string;
  const parrafos = tx(`${ns}.texto`).split('\n');
  return (
    <div className="legal">
      <header className="legal-top">
        <a className="brand" href={HOME_PATH} onClick={irA(HOME_PATH)}><img src="/logo.png" alt="" /><span>Tabiya</span></a>
        <a href={HOME_PATH} onClick={irA(HOME_PATH)}>{t('legal.volver')}</a>
      </header>
      <article>
        <h1>{tx(`${ns}.titulo`)}</h1>
        {parrafos.map((p, i) => <p key={i}>{p}</p>)}
        <p className="legal-otra">
          {pagina === 'privacy' ? <EnlaceLegal pagina="legal" /> : <EnlaceLegal pagina="privacy" />}
        </p>
      </article>
    </div>
  );
}
