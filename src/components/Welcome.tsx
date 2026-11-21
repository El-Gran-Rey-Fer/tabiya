import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';
import { AddRepertoiresModal } from './RepertoireModals';
import { GIFT } from '../lib/gift';
import { importPgn } from '../lib/repertoire';
import { saveRepertoire } from '../lib/store';
import { needsOnline, useOnline } from '../lib/useOnline';
import { fetchLichessStudy } from '../lib/gamesStore';

/** Primera pantalla de una cuenta sin repertorios: qué es Tabiya y cómo empezar. */
export function Welcome({ onCreated }: { onCreated: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const online = useOnline();
  const [adding, setAdding] = useState<false | 'pgn' | 'lichess' | 'empty'>(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const off = online ? undefined : needsOnline();

  async function addGift() {
    if (!GIFT) return;
    setBusy(true);
    setError(null);
    try {
      let text: string;
      if (GIFT.lichessStudy) text = await fetchLichessStudy(GIFT.lichessStudy);
      else {
        const res = await fetch(GIFT.pgn!);
        if (!res.ok) throw new Error(t('bienvenida.regaloError'));
        text = await res.text();
      }
      const { repertoire } = importPgn(text, GIFT.color);
      if (!repertoire?.moves.size) throw new Error(t('bienvenida.regaloError'));
      onCreated([await saveRepertoire(GIFT.name, repertoire)]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="welcome">
      <section className="hero">
        <span className="hero-text big">{t('bienvenida.titulo')}</span>
        <p className="hero-sub">{t('bienvenida.subtitulo')}</p>
      </section>

      <section className="today-section">
        <h2>{t('bienvenida.comoFunciona')}</h2>
        <ol className="welcome-steps">
          {(['paso1', 'paso2', 'paso3'] as const).map((k, i) => (
            <li key={k}><span className="welcome-num">{i + 1}</span><span>{t(`bienvenida.${k}`)}</span></li>
          ))}
        </ol>
      </section>

      <section className="today-section">
        <h2>{t('bienvenida.empieza')}</h2>
        <div className="welcome-cards">
          {GIFT && (
            <div className="welcome-card gift">
              <h3><Icon name="book" />{GIFT.author ? t('bienvenida.regaloTitulo') : t('bienvenida.ejemploTitulo')}</h3>
              <p>
                {GIFT.author ? t('bienvenida.regaloTexto', { name: GIFT.name, author: GIFT.author }) : t('bienvenida.ejemploTexto', { name: GIFT.name, color: t(`colorMin.${GIFT.color}`) })}{' '}
                <a href={GIFT.url} target="_blank" rel="noreferrer">{GIFT.author ? t('bienvenida.regaloWeb', { author: GIFT.author }) : t('bienvenida.verEstudio')}</a>
              </p>
              <button className="primary with-ico" disabled={!online || busy} title={off} onClick={addGift}>
                <Icon name="plus" />{busy ? t('bienvenida.regaloAnadiendo') : t('bienvenida.regaloAnadir')}
              </button>
            </div>
          )}
          <div className="welcome-card">
            <h3><Icon name="upload" />{t('bienvenida.pgnTitulo')}</h3>
            <p>{t('bienvenida.pgnTexto')}</p>
            <button className="primary with-ico" disabled={!online} title={off} onClick={() => setAdding('pgn')}><Icon name="upload" />{t('bienvenida.pgnBoton')}</button>
          </div>
          <div className="welcome-card">
            <h3><Icon name="tree" />{t('bienvenida.lichessTitulo')}</h3>
            <p>{t('bienvenida.lichessTexto')}</p>
            <button className="with-ico" disabled={!online} title={off} onClick={() => setAdding('lichess')}><Icon name="plus" />{t('bienvenida.lichessBoton')}</button>
          </div>
        </div>
        <p className="muted">
          {t('bienvenida.vacio')}{' '}
          <button className="link" disabled={!online} title={off} onClick={() => setAdding('empty')}>{t('bienvenida.vacioBoton')}</button>
        </p>
        {error && <p className="error">{error}</p>}
      </section>

      {adding && (
        <AddRepertoiresModal existingNames={[]} start={adding === 'empty' ? undefined : adding}
          onClose={() => setAdding(false)} onCreated={(ids) => { setAdding(false); onCreated(ids); }} />
      )}
    </div>
  );
}
