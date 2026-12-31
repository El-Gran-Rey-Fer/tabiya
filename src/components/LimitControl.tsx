import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import { loadCached, type ExplorerData } from '../lib/explorer';
import { countWithin, type CountSource } from '../lib/limitCount';
import { shareText, stepDepth, stepShare } from '../lib/limitSteps';
import type { LimitChoice } from '../lib/useStudySettings';
import { Modal } from './Modal';

const DEPTH_SHORTCUTS = [5, 8, 10, 15];
const SHARE_SHORTCUTS = [0.1, 0.5, 1, 2, 5];

/**
 * Hasta dónde se estudia cada línea (igual para todos los repertorios), sin teclado: por jugada o por frecuencia,
 * con − y + y atajos de un toque. `branch`: en una rama las jugadas se cuentan desde su primera.
 * `sources`: de qué repertorios se cuenta cuántas jugadas entran (null mientras se cargan).
 */
export function LimitControl({ value, branch, sources, partial, onChange }: {
  value: LimitChoice; branch?: boolean; sources: CountSource[] | null;
  /** Falta algún repertorio por no haber copia sin conexión. */
  partial?: boolean;
  onChange: (limit: LimitChoice) => void;
}) {
  const { t } = useTranslation();
  const freq = value.limit === 'freq';
  const depth = (maxDepth: number) => onChange({ ...value, limit: 'depth', maxDepth });
  const share = (minSharePct: number) => onChange({ ...value, limit: 'freq', minSharePct });
  const step = (dir: 1 | -1) => (freq ? share(stepShare(value.minSharePct, dir)) : depth(value.limit === 'end' ? value.maxDepth : stepDepth(value.maxDepth, dir)));
  const shown = freq ? `${numero(value.minSharePct)} %` : value.limit === 'end' ? t('limite.todo') : String(value.maxDepth);
  return (
    <div className="limit-control">
      <div className="theme-pick limit-mode" role="radiogroup" aria-label={t('limite.modo')}>
        <button role="radio" aria-checked={!freq} onClick={() => { if (freq) depth(value.maxDepth); }}>{t('limite.porJugada')}</button>
        <button role="radio" aria-checked={freq} onClick={() => { if (!freq) share(value.minSharePct); }}>{t('limite.porFrecuencia')}</button>
      </div>
      <p className="muted">{freq ? t('limite.notaFrecuencia') : branch ? t('limite.notaRama') : t('limite.notaJugada')}</p>
      <div className="limit-stepper">
        <button aria-label={t('limite.menos')} onClick={() => step(-1)}>−</button>
        <output>{shown}</output>
        <button aria-label={t('limite.mas')} onClick={() => step(1)}>+</button>
      </div>
      <div className="limit-shortcuts">
        {freq
          ? SHARE_SHORTCUTS.map((n) => <button key={n} aria-pressed={value.minSharePct === n} onClick={() => share(n)}>{numero(n)} %</button>)
          : <>
            {DEPTH_SHORTCUTS.map((n) => <button key={n} aria-pressed={value.limit === 'depth' && value.maxDepth === n} onClick={() => depth(n)}>{n}</button>)}
            <button aria-pressed={value.limit === 'end'} onClick={() => onChange({ ...value, limit: 'end' })}>{t('limite.todo')}</button>
          </>}
      </div>
      <LimitCount value={value} sources={sources} partial={partial} />
    </div>
  );
}

function LimitCount({ value, sources, partial }: { value: LimitChoice; sources: CountSource[] | null; partial?: boolean }) {
  const { t, i18n } = useTranslation();
  const freq = value.limit === 'freq';
  // Solo lo que ya está guardado de Lichess (dispositivo o caché común): no se le pide nada nuevo.
  const [data, setData] = useState<Map<string, ExplorerData> | null>(null);
  useEffect(() => {
    if (!freq || !sources) return;
    let live = true;
    void loadCached([...new Set(sources.flatMap((s) => s.rival))]).then((d) => { if (live) setData(d); });
    return () => { live = false; };
  }, [freq, sources]);
  const ready = !!sources && (!freq || !!data);
  const count = useMemo(() => (sources && ready ? countWithin(sources, value, data ?? undefined) : null), [sources, ready, value, data]);
  const missing = freq && !!data && !!sources?.some((s) => s.rival.some((epd) => !data.has(epd)));
  if (count && !count.total) return null;
  return (
    <div className="limit-count" role="status">
      <strong>{count ? t('limite.entran', { count: count.inside, total: count.total, pct: shareText(count.inside, count.total, i18n.language) }) : t('comun.cargando')}</strong>
      {count && (
        <div className="limit-bar" aria-hidden="true">
          <div style={{ width: `${(100 * count.inside) / count.total}%`, minWidth: count.inside ? 4 : 0 }} />
        </div>
      )}
      {missing && <p className="muted">{t('limite.faltanLichess')}</p>}
      {partial && <p className="muted">{t('limite.faltanRepertorios')}</p>}
    </div>
  );
}

/** Al estudiar: una línea que dice hasta dónde llegas y abre el control. Se aplica al cerrar. */
export function LimitButton({ value, branch, sources, onChange }: {
  value: LimitChoice; branch?: boolean; sources: CountSource[]; onChange: (limit: LimitChoice) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<LimitChoice | null>(null);
  const summary = value.limit === 'freq' ? t('limite.resumenFrecuencia', { pct: numero(value.minSharePct) })
    : value.limit === 'end' ? t('limite.resumenFinal')
      : branch ? t('limite.resumenRama', { n: value.maxDepth }) : t('limite.resumenJugada', { n: value.maxDepth });
  const close = () => { if (draft) onChange(draft); setDraft(null); };
  return (
    <>
      <button className="limit-button" aria-haspopup="dialog" onClick={() => setDraft({ limit: value.limit, maxDepth: value.maxDepth, minSharePct: value.minSharePct })}>
        {summary} <span aria-hidden="true">▾</span>
      </button>
      {draft && (
        <Modal title={t('limite.titulo')} onClose={close} footer={<button className="primary" onClick={close}>{t('limite.listo')}</button>}>
          <LimitControl value={draft} branch={branch} sources={sources} onChange={setDraft} />
        </Modal>
      )}
    </>
  );
}
