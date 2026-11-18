import { useEffect, useMemo, useState } from 'react';
import { Board } from './Board';
import { GamePanel } from './GamePanel';
import { TreeView } from './TreeView';
import { Modal } from './Modal';
import { PositionStats } from './PositionStats';
import type { CardRow } from '../lib/srs';
import { loadCards } from '../lib/store';
import { buildPlan, counts } from '../lib/study';
import { boardMove, findDeviation, withMoves, type Deviation, type RepMove, type Repertoire } from '../lib/repertoire';
import { buildTree, moveKey } from '../lib/tree';

type Added = NonNullable<ReturnType<typeof boardMove>>;

const KIND_LABEL: Record<Deviation['kind'], string> = {
  mine: 'Me desvié yo',
  gap: 'Hueco en el libro: el rival jugó algo que no tengo',
  end: 'Fin de la línea preparada',
};

const parentId = (id: string) => id.split(' ').slice(0, -1).join(' ');

/**
 * Tablero sincronizado con el árbol del repertorio, y comprobación de una partida.
 * Con onSave se puede activar el modo introducir: las jugadas que no están en el
 * libro se añaden como provisionales hasta que se guardan o se descartan.
 */
export function Explorer({ rep, onSave, repertoireId, onTrainBranch, canEdit = true }: {
  rep: Repertoire; onSave?: (moves: RepMove[]) => Promise<void>;
  /** Con repertorio guardado: se cargan tus datos de repaso de cada posición */
  repertoireId?: string;
  /** Entrenar solo la rama de la posición actual */
  onTrainBranch?: (id: string) => void;
  /** false = sin conexión: no se pueden introducir jugadas */
  canEdit?: boolean;
}) {
  const [cards, setCards] = useState<Map<string, CardRow> | null>(null);
  useEffect(() => {
    if (!repertoireId) return;
    loadCards(repertoireId).then(setCards).catch(() => setCards(null));
  }, [repertoireId]);
  const [introducing, setIntroducing] = useState(false);
  const [pending, setPending] = useState<Added[]>([]);
  const [confirm, setConfirm] = useState<Added | null>(null);
  const [saving, setSaving] = useState(false);
  const shown = useMemo(() => withMoves(rep, pending), [rep, pending]);
  const pendingKeys = useMemo(() => new Set(pending.map((p) => moveKey(p.move))), [pending]);
  const tree = useMemo(() => buildTree(shown), [shown]);
  const [current, setCurrent] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // recoloca el tablero tras una jugada fuera de libro
  const [gamePgn, setGamePgn] = useState('');
  const [deviation, setDeviation] = useState<Deviation | null | undefined>(undefined);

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
    const child = base.children.find((c) => c.move!.uci === made.move.uci);
    if (child) return select(child.id);
    if (!introducing) {
      setNotice('Fuera de libro');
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

  // Resumen del repertorio guardado, sin límite de profundidad.
  const summary = useMemo(() => {
    if (!cards) return null;
    const plan = buildPlan(buildTree(rep), cards, { maxDepth: 999, now: new Date() });
    return { ...counts(plan), total: plan.order.length };
  }, [rep, cards]);

  return (
    <>
    {repertoireId && summary && summary.total > 0 && (
      <p className="rep-summary" title="Posiciones donde te toca mover, en todo el repertorio">
        <span><strong>{summary.learned}</strong> {summary.learned === 1 ? 'aprendida' : 'aprendidas'}</span>
        <span><strong>{summary.learning}</strong> aprendiendo</span>
        <span><strong>{summary.unseen}</strong> sin ver</span>
        <span className="muted">de {summary.total} {summary.total === 1 ? 'posición' : 'posiciones'}</span>
        {summary.due > 0 && <span className="due-badge">{summary.due} por repasar hoy</span>}
      </p>
    )}
    <main>
      <div className="board-wrap">
        <Board reset={tick} fen={fen} orientation={rep.color} lastMove={lastMove} onMove={play} />
        <GamePanel tree={tree} current={current} base={base} notice={notice} onSelect={select} pending={pendingKeys}>
          {onSave && (
            <div className="introduce">
              <button className={introducing ? 'primary' : ''} aria-pressed={introducing}
                disabled={(introducing && pending.length > 0) || (!canEdit && !introducing)}
                title={introducing && pending.length > 0 ? 'Guarda o descarta las jugadas nuevas antes de salir' : !canEdit ? 'Necesita conexión: sin conexión solo se puede ver y estudiar' : undefined}
                onClick={() => { setIntroducing(!introducing); setNotice(null); }}>
                ✚ Introducir
              </button>
              {introducing && pending.length === 0 && <span className="muted">Mueve en el tablero para añadir jugadas.</span>}
              {pending.length > 0 && (
                <>
                  <button className="primary" disabled={saving || openEnds.length > 0} onClick={save}>
                    {saving ? 'Guardando…' : `Guardar ${pending.length} ${pending.length === 1 ? 'jugada' : 'jugadas'}`}
                  </button>
                  <button disabled={saving} onClick={discard}>Descartar</button>
                  {openEnds.length > 0 && (
                    <span className="error">
                      {openEnds.length === 1 ? 'Una línea acaba' : `${openEnds.length} líneas acaban`} en una jugada del rival: añade tu respuesta.{' '}
                      {!openEnds.some((n) => n.id === current) && (
                        <button className="link" onClick={() => select(openEnds[0].id)}>Ir</button>
                      )}
                    </span>
                  )}
                </>
              )}
            </div>
          )}
          {/* Los datos son de tu jugada: de la posición desde la que la juegas. */}
          {repertoireId && cards && node.move?.ours && <PositionStats san={node.move.san} card={cards.get(node.move.from)} />}
          {onTrainBranch && current && hasCardsBelow && pending.length === 0 && (
            <button className="train-branch" onClick={() => onTrainBranch(base.id)}>🎯 Entrenar esta rama</button>
          )}
        </GamePanel>
      </div>
      <aside>
        <TreeView tree={tree} current={current} onSelect={select} pending={pendingKeys} />

        <details className="check-game">
          <summary>Comprobar una partida</summary>
          <textarea rows={4} placeholder="Pega aquí el PGN de una partida" value={gamePgn} onChange={(e) => setGamePgn(e.target.value)} />
          <button onClick={() => setDeviation(findDeviation(rep, gamePgn) ?? null)}>Analizar</button>
          {deviation === null && <p className="muted">La partida no sale del libro.</p>}
          {deviation && (
            <p>
              <strong>{KIND_LABEL[deviation.kind]}</strong> en la jugada {Math.ceil(deviation.ply / 2)}
              {deviation.ply % 2 ? '.' : '...'} {deviation.played}
              {deviation.expected.length > 0 && <> (libro: {deviation.expected.join(', ')})</>}
            </p>
          )}
        </details>
      </aside>
      {confirm && (
        <Modal
          title="¿Añadir una alternativa?"
          onClose={() => { setConfirm(null); resetBoard(); }}
          footer={<>
            <button onClick={() => { setConfirm(null); resetBoard(); }}>Cancelar</button>
            <button className="primary" onClick={() => { add(confirm); setConfirm(null); }}>Añadir</button>
          </>}
        >
          <p>
            En esta posición ya juegas {base.children.filter((c) => c.move!.ours).map((c) => c.move!.san).join(', ')}.
            ¿Quieres añadir también {confirm.move.san}?
          </p>
        </Modal>
      )}
    </main>
    </>
  );
}
