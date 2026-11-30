import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from './Modal';
import { repertoiresAt } from '../lib/store';
import { decideOpen, type RepChoice } from '../lib/openAt';
import type { Color } from '../lib/repertoire';

export type OpenAction = 'open' | 'train';

/** Elegir en qué repertorio abrir una posición que está en varios. */
export function PickRepertoire({ list, action, onPick, onClose }: {
  list: RepChoice[]; action: OpenAction; onPick: (id: string) => void; onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal title={action === 'train' ? t('selector.tituloEntrenar') : t('selector.titulo')} onClose={onClose}
      footer={<button onClick={onClose}>{t('comun.cancelar')}</button>}>
      <ul className="pick-names">
        {list.map((r) => (
          <li key={r.id}><button className="link" onClick={() => onPick(r.id)}>{r.name}</button></li>
        ))}
      </ul>
    </Modal>
  );
}

/**
 * Abrir (o entrenar) una posición de una partida o de las estadísticas. La posición puede estar en varios
 * de tus repertorios de ese color: con uno se abre directamente, con varios se pregunta, y si no hay
 * ninguno (o no se puede saber) se usa la pista de la fila. Se pinta `picker` en la pantalla.
 */
export function useOpenAt(handlers: { open: (repertoireId: string, epd: string) => void; train?: (repertoireId: string, epd: string) => void }): {
  go: (action: OpenAction, epd: string, color: Color, hint?: string | null) => Promise<void>;
  picker: ReactNode;
} {
  const ref = useRef(handlers);
  useEffect(() => { ref.current = handlers; });
  const [asking, setAsking] = useState<{ list: RepChoice[]; epd: string; action: OpenAction } | null>(null);
  const run = useCallback((action: OpenAction, id: string, epd: string) => {
    (action === 'open' ? ref.current.open : ref.current.train)?.(id, epd);
  }, []);
  const go = useCallback(async (action: OpenAction, epd: string, color: Color, hint?: string | null) => {
    const d = decideOpen(await repertoiresAt(epd, color), hint);
    if (d.kind === 'open') run(action, d.id, epd);
    else if (d.kind === 'pick') setAsking({ list: d.list, epd, action });
  }, [run]);
  const picker = asking
    ? <PickRepertoire list={asking.list} action={asking.action} onClose={() => setAsking(null)}
        onPick={(id) => { const a = asking; setAsking(null); run(a.action, id, a.epd); }} />
    : null;
  return { go, picker };
}
