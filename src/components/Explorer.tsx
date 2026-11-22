import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { Board } from './Board';
import { GamePanel } from './GamePanel';
import { TreeView } from './TreeView';
import { Modal } from './Modal';
import { PositionStats } from './PositionStats';
import { cardKey, type CardRow } from '../lib/srs';
import { loadCards } from '../lib/store';
import { buildPlan } from '../lib/study';
import { boardMove, withMoves, type RepMove, type Repertoire } from '../lib/repertoire';
import { Icon } from './Icon';
import { buildTree, moveKey } from '../lib/tree';

type Added = NonNullable<ReturnType<typeof boardMove>>;

const parentId = (id: string) => id.split(' ').slice(0, -1).join(' ');

/**
 * Tablero sincronizado con el árbol del repertorio, y comprobación de una partida.
 * Con onSave se puede activar el modo introducir: las jugadas que no están en el
 * libro se añaden como provisionales hasta que se guardan o se descartan.
 */
export function Explorer({ rep, onSave, repertoireId, onTrainBranch, canEdit = true, startAt }: {
  rep: Repertoire; onSave?: (moves: RepMove[]) => Promise<void>;
  /** Con repertorio guardado: se cargan tus datos de repaso de cada posición */
  repertoireId?: string;
  /** Entrenar solo la rama de la posición actual */
  onTrainBranch?: (id: string) => void;
  /** false = sin conexión: no se pueden introducir jugadas */
  canEdit?: boolean;
  /** Empezar en esta posición (EPD), si está en el árbol */
  startAt?: string;
}) {
  const { t } = useTranslation();
  const [cards, setCards] = useState<Map<string, CardRow> | null>(null);
  const [cardsError, setCardsError] = useState<string | null>(null);
  useEffect(() => {
    if (!repertoireId) return;
    loadCards().then(setCards).catch((e) => {
      setCards(null);
      setCardsError(t('explorador.errorRepasos', { error: e instanceof Error ? e.message : String(e) }));
    });
  }, [repertoireId, t]);
  const [introducing, setIntroducing] = useState(false);
  const [pending, setPending] = useState<Added[]>([]);
  const [confirm, setConfirm] = useState<Added | null>(null);
  const [saving, setSaving] = useState(false);
  const shown = useMemo(() => withMoves(rep, pending), [rep, pending]);
  const pendingKeys = useMemo(() => new Set(pending.map((p) => moveKey(p.move))), [pending]);
  const tree = useMemo(() => buildTree(shown), [shown]);
  const [current, setCurrent] = useState(() => {
    if (!startAt) return '';
    for (const n of tree.byId.values()) if (n.epd === startAt && n.transposedTo === undefined) return n.id;
    return '';
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // recoloca el tablero tras una jugada fuera de libro

  const node = tree.byId.get(current) ?? tree.root;
  // En una transposición, la continuación está en el nodo donde se despliega la posición.
  const base = node.transposedTo !== undefined ? tree.byId.get(node.transposedTo)! : node;
  const fen = shown.positions.get(node.epd)!;
  const lastMove = node.move ? ([node.move.uci.slice(0, 2), node.move.uci.slice(2, 4)] as [string, string]) : undefined;

  function select(id: string) {
    setNotice(null);
    setCurrent(id);
  }

  // Una línea nueva no puede quedarse en una jugada del rival: falta nuestra respuesta.
  const openEnds = useMemo(
    () => [...tree.byId.values()].filter((n) =>
      n.move && !n.move.ours && pendingKeys.has(moveKey(n.move)) && !n.transposedTo && n.children.length === 0),
    [tree, pendingKeys],
  );

  // ¿Hay posiciones tuyas desde aquí? (sin límite de profundidad)
  const hasCardsBelow = useMemo(
    () => buildPlan(tree, new Map(), { maxDepth: 999, now: new Date(0), branch: base.id }).order.length > 0,
    [tree, base.id],
  );

  const childId = (uci: string) => (base.id ? `${base.id} ${uci}` : uci);
  const resetBoard = () => setTick((t) => t + 1);

  function play(orig: string, dest: string) {
    const made = boardMove(fen, orig, dest, rep.color);
    if (!made) return resetBoard();
    const child = base.children.find((c) => c.move!.to === made.move.to);
    if (child) return select(child.id);
    if (!introducing) {
      setNotice(t('explorador.fueraLibro'));
      return resetBoard();
    }
    // Lo normal es una sola jugada propia por posición: si ya hay otra, se pregunta.
    if (made.move.ours && base.children.some((c) => c.move!.ours)) return setConfirm(made);
    add(made);
  }

  function add(made: Added) {
    setPending((p) => [...p, made]);
    select(childId(made.move.uci));
  }

  function discard() {
    // Vuelve a la última posición que sigue existiendo sin las provisionales.
    const saved = buildTree(rep);
    let id = current;
    while (id && !saved.byId.has(id)) id = parentId(id);
    setPending([]);
    select(id);
  }

  async function save() {
    if (!onSave) return;
    setSaving(true);
    try {
      await onSave(pending.map((p) => p.move));
      setPending([]);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  // Avisa antes de cerrar la pestaña con jugadas sin guardar.
  useEffect(() => {
    if (pending.length === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending.length]);

  // Flechas del teclado: ← atrás, → adelante si solo hay una continuación.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowLeft' && current) select(parentId(current));
      if (e.key === 'ArrowRight' && base.children.length === 1) select(base.children[0].id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
    <main>
      <div className="board-wrap">
        <Board reset={tick} fen={fen} orientation={rep.color} lastMove={lastMove} onMove={play} />
        <GamePanel tree={tree} current={current} base={base} notice={notice} onSelect={select} pending={pendingKeys}>
          {onSave && (
            <div className="introduce">
              <button className={introducing ? 'primary' : ''} aria-pressed={introducing}
                disabled={(introducing && pending.length > 0) || (!canEdit && !introducing)}
                title={introducing && pending.length > 0 ? t('explorador.guardaAntes') : !canEdit ? t('comun.necesitaConexion') : undefined}
                onClick={() => { setIntroducing(!introducing); setNotice(null); }}>
                {t('explorador.introducir')}
              </button>
              {introducing && pending.length === 0 && <span className="muted">{t('explorador.mueve')}</span>}
              {pending.length > 0 && (
                <>
                  <button className="primary" disabled={saving || openEnds.length > 0} onClick={save}>
                    {saving ? t('comun.guardando') : t('explorador.guardarN', { count: pending.length })}
                  </button>
                  <button disabled={saving} onClick={discard}>{t('explorador.descartar')}</button>
                  {openEnds.length > 0 && (
                    <span className="error">
                      {t('explorador.lineasAcaban', { count: openEnds.length })}{' '}
                      {!openEnds.some((n) => n.id === current) && (
                        <button className="link" onClick={() => select(openEnds[0].id)}>{t('explorador.ir')}</button>
                      )}
                    </span>
                  )}
                </>
              )}
            </div>
          )}
          {/* Los datos son de tu jugada: de la posición desde la que la juegas. */}
          {cardsError && node.move?.ours && <p className="error">{cardsError}</p>}
          {repertoireId && cards && node.move?.ours && <PositionStats san={node.move.san} epd={node.move.from} to={node.move.to} card={cards.get(cardKey(node.move.from, node.move.to))} />}
          {onTrainBranch && current && hasCardsBelow && pending.length === 0 && (
            <button className="train-branch with-ico" onClick={() => onTrainBranch(base.id)}><Icon name="play" />{t('explorador.entrenarRama')}</button>
          )}
        </GamePanel>
      </div>
      <aside>
        <TreeView tree={tree} current={current} onSelect={select} pending={pendingKeys} />

      </aside>
      {confirm && (
        <Modal
          title={t('explorador.alternativa')}
          onClose={() => { setConfirm(null); resetBoard(); }}
          footer={<>
            <button onClick={() => { setConfirm(null); resetBoard(); }}>{t('comun.cancelar')}</button>
            <button className="primary" onClick={() => { add(confirm); setConfirm(null); }}>{t('comun.anadir')}</button>
          </>}
        >
          <p>
            {t('explorador.yaJuegas', { moves: base.children.filter((c) => c.move!.ours).map((c) => c.move!.san).join(', '), move: confirm.move.san })}
          </p>
        </Modal>
      )}
    </main>
    </>
  );
}
