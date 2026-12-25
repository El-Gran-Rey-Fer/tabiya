import { useTranslation } from 'react-i18next';
import { numero } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Board } from './Board';
import { GamePanel } from './GamePanel';
import { TreeView } from './TreeView';
import { Modal } from './Modal';
import { PositionStats } from './PositionStats';
import { totalsLookup, type MoveTotals } from '../lib/positionStatsView';
import { NoteEditor } from './NoteEditor';
import { BranchName } from './BranchName';
import { hitColor, recentPct } from '../lib/treeHits';
import { useStudySettings } from '../lib/useStudySettings';
import { tapSquare, type Brush, type TapState } from '../lib/noteEdit';
import { cardKey, type CardRow } from '../lib/srs';
import { bookMovesAt, bookPositionsAt, loadCards, loadMoveTotalsFor, loadRecentHits } from '../lib/store';
import { fetchMissing, gapsAt, lichessOrder, loadCached, rivalPositions, shareOf, type ExplorerData, type FetchStop } from '../lib/explorer';
import { buildPlan, marksOf } from '../lib/study';
import { boardMove, branchChainFor, epdAfter, pruneFrom, withMoves, type PositionNote, type RepMove, type Repertoire } from '../lib/repertoire';
import type { Color } from '../lib/repertoire';
import { Icon } from './Icon';
import { boardInView } from '../lib/saltoArbol';
import { branchStartId, buildTree, lineText, moveKey, moveLabel, type TreeNode } from '../lib/tree';
import { fmtSan } from '../lib/notation';
import { onSettingsPulled, readSetting, saveSetting } from '../lib/settingsSync';

type Added = NonNullable<ReturnType<typeof boardMove>>;

const parentId = (id: string) => id.split(' ').slice(0, -1).join(' ');

/**
 * Tablero sincronizado con el árbol del repertorio, y comprobación de una partida.
 * Con onSave se puede activar el modo introducir: las jugadas que no están en el
 * libro se añaden como provisionales hasta que se guardan o se descartan.
 */
export function Explorer({ rep, onSave, onDelete, onRestore, onPromote, onReorder, onMark, repertoireId, onTrainBranch, onBranchTarget, onSaveNote, onSaveBranchName, onOpenOther, canEdit = true, startAt }: {
  rep: Repertoire; onSave?: (moves: RepMove[]) => Promise<void>;
  /** Borrar una jugada y lo que cuelga de ella; devuelve lo borrado (para deshacer) */
  onDelete?: (move: RepMove) => Promise<RepMove[]>;
  /** Volver a poner lo borrado */
  onRestore?: (moves: RepMove[]) => Promise<void>;
  /** Hacer principal una jugada */
  onPromote?: (move: RepMove) => Promise<void>;
  /** Guardar la nueva prioridad de muchas jugadas a la vez (ordenar por Lichess) */
  onReorder?: (moves: RepMove[]) => Promise<void>;
  /** Marcar o desmarcar ⭐ importante o sin estudiar */
  onMark?: (move: RepMove, mark: { important?: boolean; noStudy?: boolean }) => Promise<void>;
  /** Con repertorio guardado: se cargan tus datos de repaso de cada posición */
  repertoireId?: string;
  /** Entrenar solo la rama de la posición actual */
  onTrainBranch?: (id: string) => void;
  /** Avisa de la rama que se entrenaría desde aquí (o null): el botón vive en la fila de arriba. */
  onBranchTarget?: (id: string | null) => void;
  /** Guardar la nota del plan de una posición (una nota vacía la borra) */
  onSaveNote?: (epd: string, note: PositionNote) => Promise<void>;
  /** Guardar el nombre de rama de una posición (un nombre vacío lo quita) */
  onSaveBranchName?: (epd: string, name: string) => Promise<void>;
  /** false = sin conexión: no se pueden introducir jugadas */
  canEdit?: boolean;
  /** Empezar en esta posición (EPD), si está en el árbol */
  startAt?: string;
  /** Abre otro repertorio tuyo en esa posición (desde «en «nombre»» de Lichess). */
  onOpenOther?: (repertoireId: string, epd: string) => void;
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
  // Jugadas acertadas en partidas (solo si el ajuste está encendido).
  const [studySettings] = useStudySettings();
  const gamesOn = studySettings.gamesCountAsReview;
  // Datos de Lichess (qué juegan los rivales): un extra que llega poco a poco.
  const [lichess, setLichess] = useState<Map<string, ExplorerData>>(new Map());
  const [lichessState, setLichessState] = useState<{ done: number; total: number; stop?: FetchStop } | null>(null);
  useEffect(() => {
    if (!repertoireId) return;
    const ctrl = new AbortController();
    // Primero las posiciones más cercanas al principio: son las que más se ven.
    const byDepth = rivalPositions(rep).map((epd) => ({ epd, ply: plyOf.get(epd) ?? 99 })).sort((a, b) => a.ply - b.ply).map((x) => x.epd);
    loadCached(byDepth).then((have) => {
      if (ctrl.signal.aborted) return;
      setLichess(new Map(have));
      const missing = byDepth.filter((e) => !have.has(e));
      setLichessState({ done: have.size, total: byDepth.length });
      if (!missing.length) return;
      fetchMissing(missing, (epd, d) => {
        setLichess((m) => new Map(m).set(epd, d));
        setLichessState((s) => (s ? { ...s, done: s.done + 1 } : s));
      }, ctrl.signal).then((stop) => { if (!ctrl.signal.aborted) setLichessState((s) => (s ? { ...s, stop } : s)); });
    });
    return () => ctrl.abort();
  }, [repertoireId, rep]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showShares, setShowSharesRaw] = useState(() => readSetting('tabiya-porcentajes') !== '0');
  useEffect(() => onSettingsPulled(() => setShowSharesRaw(readSetting('tabiya-porcentajes') !== '0')), []);
  const setShowShares = (v: boolean) => { setShowSharesRaw(v); saveSetting('tabiya-porcentajes', v ? '1' : '0'); };
  const [showNames, setShowNamesRaw] = useState(() => readSetting('tabiya-nombres-rama') !== '0');
  useEffect(() => onSettingsPulled(() => setShowNamesRaw(readSetting('tabiya-nombres-rama') !== '0')), []);
  const setShowNames = (v: boolean) => { setShowNamesRaw(v); saveSetting('tabiya-nombres-rama', v ? '1' : '0'); };
  // Aciertos en el árbol: apagado por defecto. Los datos se piden solo al encenderlo.
  const [showHits, setShowHitsRaw] = useState(() => readSetting('tabiya-arbol-aciertos') === '1');
  useEffect(() => onSettingsPulled(() => setShowHitsRaw(readSetting('tabiya-arbol-aciertos') === '1')), []);
  const setShowHits = (v: boolean) => { setShowHitsRaw(v); saveSetting('tabiya-arbol-aciertos', v ? '1' : '0'); };
  // undefined = cargando; null = no se pudo cargar (no se colorea: no saber no es "sin datos").
  const [hits, setHits] = useState<Map<string, number[]> | null | undefined>(undefined);
  useEffect(() => {
    setHits(undefined);
    if (!showHits || !repertoireId) return;
    let live = true;
    void loadRecentHits(repertoireId, gamesOn).then((m) => { if (live) setHits(m); });
    return () => { live = false; };
  }, [showHits, repertoireId, gamesOn]);
  const [nameFor, setNameFor] = useState<{ epd: string } | null>(null);
  const [nameText, setNameText] = useState('');
  const [nameSaving, setNameSaving] = useState(false);
  const [nameErr, setNameErr] = useState<string | null>(null);
  const canonicalOf = (n: TreeNode) => (n.transposedTo !== undefined ? tree.byId.get(n.transposedTo)! : n);
  const [introducing, setIntroducing] = useState(false);
  const [pending, setPending] = useState<Added[]>([]);
  const [confirm, setConfirm] = useState<Added | null>(null);
  const [saving, setSaving] = useState(false);
  const shown = useMemo(() => withMoves(rep, pending), [rep, pending]);
  const pendingKeys = useMemo(() => new Set(pending.map((p) => moveKey(p.move))), [pending]);
  const tree = useMemo(() => buildTree(shown), [shown]);
  const marks = useMemo(() => marksOf(tree), [tree]);
  const [current, setCurrent] = useState(() => {
    if (!startAt) return '';
    for (const n of tree.byId.values()) if (n.epd === startAt && n.transposedTo === undefined) return n.id;
    return '';
  });
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // recoloca el tablero tras una jugada fuera de libro

  // Profundidad de cada posición (para pedir antes las de arriba).
  const plyOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of tree.byId.values()) if (!m.has(n.epd) || m.get(n.epd)! > n.ply) m.set(n.epd, n.ply);
    return m;
  }, [tree]);
  const node = tree.byId.get(current) ?? tree.root;
  // En una transposición, la continuación está en el nodo donde se despliega la posición.
  const base = node.transposedTo !== undefined ? tree.byId.get(node.transposedTo)! : node;
  // Totales de partidas y estudio, pedidos solo de la posición que miras (null = falló la carga: sin datos).
  const [totalsCache, setTotalsCache] = useState<Map<string, Map<string, MoveTotals> | null>>(new Map());
  const totalsEpd = repertoireId && node.move?.ours ? node.move.from : null;
  useEffect(() => {
    if (!totalsEpd || totalsCache.has(totalsEpd)) return;
    let live = true;
    void loadMoveTotalsFor(totalsEpd).then((m) => { if (live) setTotalsCache((c) => new Map(c).set(totalsEpd, m)); });
    return () => { live = false; };
  }, [totalsEpd, totalsCache]);
  const fen = shown.positions.get(node.epd)!;
  const lastMove = node.move ? ([node.move.uci.slice(0, 2), node.move.uci.slice(2, 4)] as [string, string]) : undefined;

  // Nota del plan de la posición actual del libro (no en jugadas provisionales fuera de libro).
  const noteHere = node.move && pendingKeys.has(moveKey(node.move)) ? undefined : rep.notes?.get(base.epd);
  const noteAllowed = !(node.move && pendingKeys.has(moveKey(node.move)));
  // Cadena de nombres de rama del camino, de la raíz a la posición actual (incluida).
  const branchChain = useMemo(() => {
    const parts = base.id ? base.id.split(' ') : [];
    const path: string[] = [];
    for (let k = 0; k <= parts.length; k++) {
      const n = tree.byId.get(parts.slice(0, k).join(' '));
      if (n) path.push(n.epd);
    }
    return branchChainFor(rep, path);
  }, [rep, tree, base.id]);
  // Inicio de la rama de la jugada actual: ahí se guarda el nombre (salvo datos viejos con nombre en la propia posición).
  const startId = branchStartId(tree, base.id);
  const startEpd = startId !== undefined ? tree.byId.get(startId)!.epd : undefined;
  const nameEpd = rep.names?.has(base.epd) || startEpd === undefined ? base.epd : startEpd;
  const [noteEditing, setNoteEditing] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [draft, setDraft] = useState<TapState>({ shapes: [] });
  const [brush, setBrush] = useState<Brush>('green');
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  // Cambiar de posición, o ponerse a introducir jugadas, cancela la edición.
  useEffect(() => { setNoteEditing(false); setNoteError(null); }, [base.epd, introducing]);
  function startNote() {
    setNoteText(noteHere?.text ?? '');
    setDraft({ shapes: noteHere?.shapes ?? [] });
    setNoteError(null);
    setNoteEditing(true);
  }
  async function saveNoteHere() {
    if (!onSaveNote) return;
    setNoteSaving(true);
    setNoteError(null);
    try {
      await onSaveNote(base.epd, { text: noteText.trim(), shapes: draft.shapes });
      setNoteEditing(false);
    } catch (e) {
      setNoteError(e instanceof Error ? e.message : String(e));
    } finally {
      setNoteSaving(false);
    }
  }
  // Al editar, las formas del borrador las maneja el tablero (botón derecho); aquí solo va la casilla marcada con el dedo.
  const noteShapes = useMemo(() => {
    if (!noteEditing) return noteHere?.shapes;
    return draft.first ? [{ orig: draft.first, brush }] : undefined;
  }, [noteEditing, noteHere, draft, brush]);

  function select(id: string) {
    setNotice(null);
    setCurrent(id);
  }

  // Menú de cada jugada del árbol: promover, borrar (con deshacer) y copiar la línea.
  const [toDelete, setToDelete] = useState<{ node: TreeNode; ours: number; rival: number } | null>(null);
  const [undo, setUndo] = useState<{ moves: RepMove[]; ours: number; rival: number } | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [askOrder, setAskOrder] = useState(false);
  const lichessLoaded = !!lichessState && (lichessState.done >= lichessState.total || lichessState.stop !== undefined);
  useEffect(() => {
    if (!undo) return;
    const timer = window.setTimeout(() => setUndo(null), 15_000);
    return () => clearTimeout(timer);
  }, [undo]);
  const editable = (n: TreeNode) => canEdit && !introducing && !pendingKeys.has(moveKey(n.move!));
  const menuOf = (n: TreeNode) => {
    const items: { label: string; icon: 'promote' | 'tree' | 'trash' | 'copy' | 'star' | 'eyeOff' | 'eye'; onClick: () => void; danger?: boolean }[] = [];
    const siblings = canonicalOf(tree.byId.get(parentId(n.id)) ?? tree.root).children;
    if (onPromote && editable(n) && siblings[0]?.id !== n.id) {
      items.push({ label: t('arbol.promover'), icon: 'promote', onClick: () => run(() => onPromote(n.move!)) });
    }
    if (onMark && editable(n)) {
      const m = n.move!;
      items.push(m.important
        ? { label: t('arbol.quitarImportante'), icon: 'star', onClick: () => run(() => onMark(m, { important: false })) }
        : { label: t('arbol.marcarImportante'), icon: 'star', onClick: () => run(() => onMark(m, { important: true })) });
      items.push(m.noStudy
        ? { label: t('arbol.volverEstudiar'), icon: 'eye', onClick: () => run(() => onMark(m, { noStudy: false })) }
        : { label: t('arbol.noEstudiar'), icon: 'eyeOff', onClick: () => run(() => onMark(m, { noStudy: true })) });
    }
    if (onSaveBranchName && editable(n)) {
      const sid = branchStartId(tree, n.id);
      const epd = sid !== undefined ? tree.byId.get(sid)?.move?.to : undefined;
      if (epd) {
        const own = rep.names?.get(epd);
        items.push({ label: own ? t('rama.cambiar') : t('rama.poner'), icon: 'tree', onClick: () => {
          setNameText(own ?? ''); setNameErr(null); setNameFor({ epd });
        } });
      }
    }
    if (onDelete && editable(n)) {
      items.push({ label: t('arbol.borrarDesde'), icon: 'trash', danger: true, onClick: () => {
        const gone = pruneFrom(rep, n.move!);
        setToDelete({ node: n, ours: gone.filter((m) => m.ours).length, rival: gone.filter((m) => !m.ours).length });
      } });
    }
    items.push({ label: t('arbol.copiarLinea'), icon: 'copy', onClick: () => {
      navigator.clipboard?.writeText(lineText(tree, n.id)).then(() => setNotice(t('arbol.lineaCopiada')), () => setNotice(lineText(tree, n.id)));
    } });
    return items;
  };
  async function run(fn: () => Promise<void>) {
    setEditError(null);
    try { await fn(); } catch (e) { setEditError(t('arbol.errorEditar', { error: e instanceof Error ? e.message : String(e) })); }
  }
  async function saveName() {
    if (!nameFor || !onSaveBranchName) return;
    setNameSaving(true);
    setNameErr(null);
    try {
      await onSaveBranchName(nameFor.epd, nameText);
      setNameFor(null);
    } catch (e) {
      setNameErr(t('rama.error', { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setNameSaving(false);
    }
  }
  async function confirmDelete() {
    if (!toDelete || !onDelete) return;
    const { node, ours, rival } = toDelete;
    setToDelete(null);
    // Si estabas dentro de lo que se borra, al principio de lo borrado.
    if (current === node.id || current.startsWith(`${node.id} `)) select(parentId(node.id));
    await run(async () => { const moves = await onDelete(node.move!); setUndo({ moves, ours, rival }); });
  }

  async function confirmOrder() {
    setAskOrder(false);
    if (!onReorder) return;
    await run(async () => {
      const changed = lichessOrder(rep, lichess);
      if (!changed.length) return setNotice(t('arbol.yaOrdenado'));
      await onReorder(changed);
      setNotice(t('arbol.ordenadas', { count: new Set(changed.map((m) => m.from)).size }));
    });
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
      setIntroducing(false);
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

  // Al llegar a una posición concreta (desde Estadísticas, Partidas u Hoy), el tablero a la vista:
  // en el móvil la página se quedaba abajo, donde estaba el enlace.
  const boardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Sin posición concreta, arriba del todo: no heredar el scroll de la pantalla anterior.
    if (!startAt) { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); return; }
    const el = boardRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 8;
    window.scrollTo({ top: Math.max(0, top), behavior: 'instant' as ScrollBehavior });
  }, [startAt]);

  // Botón flotante del móvil: salta entre el tablero y el árbol.
  const [boardVisible, setBoardVisible] = useState(true);
  useEffect(() => {
    const update = () => {
      const el = boardRef.current;
      if (el) setBoardVisible(boardInView(el.getBoundingClientRect(), window.innerHeight));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => { window.removeEventListener('scroll', update); window.removeEventListener('resize', update); };
  }, []);
  const jump = () => {
    const el = boardRef.current;
    if (!el) return;
    if (boardInView(el.getBoundingClientRect(), window.innerHeight)) {
      const target = document.querySelector('aside .tree-move.current') ?? document.querySelector('aside');
      target?.scrollIntoView({ block: target.matches('.tree-move') ? 'center' : 'start', behavior: 'smooth' });
    } else {
      const top = el.getBoundingClientRect().top + window.scrollY - 8;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  };

  const branchTarget = onTrainBranch && current && hasCardsBelow && pending.length === 0 ? base.id : null;
  useEffect(() => { onBranchTarget?.(branchTarget); return () => onBranchTarget?.(null); }, [branchTarget, onBranchTarget]);

  return (
    <>
    <main>
      <div className="board-wrap" ref={boardRef}>
        <Board reset={tick} fen={fen} orientation={rep.color} lastMove={lastMove} onMove={play} arrows={noteShapes}
          editShapes={noteEditing ? draft.shapes : undefined} onShapes={(shapes) => setDraft({ shapes })}
          onSquareTap={noteEditing ? (sq) => setDraft((d) => tapSquare(d, sq, brush)) : undefined} />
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
          {repertoireId && cards && node.move?.ours && <PositionStats san={node.move.san} epd={node.move.from} to={node.move.to} card={cards.get(cardKey(node.move.from, node.move.to))} games={totalsLookup(totalsCache, node.move.from, cardKey(node.move.from, node.move.to)).totals} gamesUnknown={totalsLookup(totalsCache, node.move.from, cardKey(node.move.from, node.move.to)).unknown} gamesOn={gamesOn} />}
          {repertoireId && base.epd.split(' ')[1] !== (rep.color === 'white' ? 'w' : 'b') && (
            <LichessMoves data={lichess.get(base.epd)} book={base.children.map((c) => c.move!.san)} epd={base.epd} color={rep.color} repertoireId={repertoireId} onOpenOther={onOpenOther} />
          )}
          {onSaveBranchName && noteAllowed && (
            <BranchName own={rep.names?.get(nameEpd)} chain={branchChain} startLabel={startId ? moveLabel(tree, startId) : undefined} />
          )}
          {onSaveNote && noteAllowed && (
            <NoteEditor note={noteHere} editing={noteEditing} text={noteText} onText={setNoteText} brush={brush} onBrush={setBrush}
              saving={noteSaving} error={noteError} canEdit={canEdit} hideButton={introducing}
              onEdit={startNote} onCancel={() => { setNoteEditing(false); setNoteError(null); }} onSave={() => void saveNoteHere()} />
          )}
        </GamePanel>
      </div>
      <aside>
        {lichessState && <LichessProgress state={lichessState} />}
        {repertoireId && lichess.size > 0 && (
          <label className="muted small tree-share-toggle" title={t('lichess.porcentajesTitulo')}>
            <input type="checkbox" checked={showShares} onChange={(e) => setShowShares(e.target.checked)} /> {t('lichess.porcentajes')}
          </label>
        )}
        {onSaveBranchName && (
          <label className="muted small tree-share-toggle" title={t('rama.mostrarTitulo')}>
            <input type="checkbox" checked={showNames} onChange={(e) => setShowNames(e.target.checked)} /> {t('rama.mostrar')}
          </label>
        )}
        {repertoireId && (
          <label className="muted small tree-share-toggle" title={t('arbol.aciertosTitulo')}>
            <input type="checkbox" checked={showHits} onChange={(e) => setShowHits(e.target.checked)} /> {t('arbol.aciertos')}
          </label>
        )}
        {showHits && hits === null && <p className="muted small">{t('arbol.aciertosError')}</p>}
        {repertoireId && onReorder && (
          <button className="tree-order-btn" disabled={!canEdit || introducing || !lichessLoaded}
            title={!canEdit ? t('comun.necesitaConexion') : !lichessLoaded ? t('arbol.ordenarEspera') : t('arbol.ordenarLichessTitulo')}
            onClick={() => { setNotice(null); setAskOrder(true); }}>{t('arbol.ordenarLichess')}</button>
        )}
        <TreeView tree={tree} current={current} onSelect={select} pending={pendingKeys} menuOf={menuOf} marks={marks} hasNote={(n) => !!rep.notes?.has(n.move!.to)} nameOf={showNames ? (n) => rep.names?.get(n.move!.to) : undefined}
          colorOf={showHits && hits ? (n) => hitColor(recentPct(hits.get(cardKey(n.move!.from, n.move!.to)))) : undefined}
          shareOf={repertoireId && showShares ? (n) => {
            // Solo donde el rival tiene varias jugadas en tu libro: ahí es donde importa.
            const parent = tree.byId.get(n.id.split(' ').slice(0, -1).join(' ')) ?? tree.root;
            if (canonicalOf(parent).children.filter((c) => !c.move!.ours).length < 2) return undefined;
            return shareOf(lichess.get(n.move!.from), n.move!.san);
          } : undefined} />
        {showHits && hits && (
          <div className="tree-hits-legend muted small">
            <div className="tree-hits-scale" />
            <div className="tree-hits-ends"><span>0 %</span><span>50 %</span><span>100 %</span></div>
            <p>{t('arbol.aciertosLeyenda')}</p>
          </div>
        )}
        {editError && <p className="error small">{editError}</p>}
        {undo && (
          <div className="undo-bar" role="status">
            <span>{t('arbol.borradas', { ours: undo.ours, rival: undo.rival })}</span>
            <button className="link" onClick={() => { const moves = undo.moves; setUndo(null); if (onRestore) void run(() => onRestore(moves)); }}>{t('arbol.deshacer')}</button>
          </div>
        )}
      </aside>
      {askOrder && (
        <Modal
          title={t('arbol.ordenarTitulo')}
          onClose={() => setAskOrder(false)}
          footer={<>
            <button onClick={() => setAskOrder(false)}>{t('comun.cancelar')}</button>
            <button className="primary" onClick={() => void confirmOrder()}>{t('arbol.ordenarAplicar')}</button>
          </>}
        >
          <p>{t('arbol.ordenarTexto')}</p>
        </Modal>
      )}
      {nameFor && (
        <Modal
          title={t('rama.titulo')}
          onClose={() => { if (!nameSaving) setNameFor(null); }}
          footer={<>
            <button disabled={nameSaving} onClick={() => setNameFor(null)}>{t('comun.cancelar')}</button>
            <button className="primary" disabled={nameSaving} onClick={() => void saveName()}>{nameSaving ? t('comun.guardando') : t('comun.guardar')}</button>
          </>}
        >
          <input className="branch-name-input" aria-label={t('rama.campo')} value={nameText} maxLength={40} disabled={nameSaving} autoFocus
            onChange={(e) => setNameText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void saveName(); }} />
          {nameErr && <p className="error small">{nameErr}</p>}
        </Modal>
      )}
      {toDelete && (
        <Modal
          title={t('arbol.borrarTitulo')}
          onClose={() => setToDelete(null)}
          footer={<>
            <button onClick={() => setToDelete(null)}>{t('comun.cancelar')}</button>
            <button className="danger" onClick={() => void confirmDelete()}>{t('arbol.borrar')}</button>
          </>}
        >
          <p>{t('arbol.borrarTexto', { line: lineText(tree, toDelete.node.id), ours: toDelete.ours, rival: toDelete.rival })}</p>
          <p className="muted small">{t('arbol.borrarNota')}</p>
        </Modal>
      )}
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
            {t('explorador.yaJuegas', { moves: base.children.filter((c) => c.move!.ours).map((c) => fmtSan(c.move!.san)).join(', '), move: fmtSan(confirm.move.san) })}
          </p>
        </Modal>
      )}
    </main>
    {tree.root.children.length > 0 && (
      <button type="button" className="jump-fab" onClick={jump}
        aria-label={boardVisible ? t('arbol.irAlArbol') : t('arbol.irAlTablero')}
        title={boardVisible ? t('arbol.irAlArbol') : t('arbol.irAlTablero')}>
        <Icon name={boardVisible ? 'tree' : 'board'} size={22} />
      </button>
    )}
    </>
  );
}

/** Qué juegan los rivales de tu nivel en esta posición (Lichess), y los huecos de tu libro. */
function LichessMoves({ data, book, epd, color, repertoireId, onOpenOther }: {
  data: ExplorerData | undefined; book: string[]; epd: string; color: Color; repertoireId: string;
  onOpenOther?: (repertoireId: string, epd: string) => void;
}) {
  const { t } = useTranslation();
  // Lo que tienes en tus otros repertorios del mismo color: eso no es un hueco.
  // `epd` es la posición a la que lleva la jugada en ese otro repertorio (ahí se abre).
  const [elsewhere, setElsewhere] = useState<Map<string, { id: string; name: string; epd: string }>>(new Map());
  useEffect(() => {
    let on = true;
    setElsewhere(new Map());
    if (data && data.total >= 20) {
      // Cada jugada del rival lleva a una posición: si esa posición está en otro repertorio, no es hueco.
      const kids = new Map<string, string>();
      for (const x of data.moves) { const e = epdAfter(epd, x.san); if (e) kids.set(e, x.san); }
      Promise.all([bookMovesAt(epd, color), bookPositionsAt([...kids.keys()], color)]).then(([list, pos]) => {
        if (!on) return;
        const m = new Map<string, { id: string; name: string; epd: string }>();
        for (const x of list) {
          const dest = epdAfter(epd, x.san);
          if (dest && x.repertoireId !== repertoireId && !m.has(x.san)) m.set(x.san, { id: x.repertoireId, name: x.name, epd: dest });
        }
        for (const x of pos) {
          const san = kids.get(x.epd);
          if (san && x.repertoireId !== repertoireId && !m.has(san)) m.set(san, { id: x.repertoireId, name: x.name, epd: x.epd });
        }
        setElsewhere(m);
      });
    }
    return () => { on = false; };
  }, [epd, color, repertoireId, !!data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return null;
  if (data.total < 20) return <p className="muted lichess-moves">{t('lichess.pocas')}</p>;
  const gaps = new Set(gapsAt(data, [...book, ...elsewhere.keys()]).map((m) => m.san));
  const top = [...data.moves].sort((a, b) => b.n - a.n).slice(0, 6);
  return (
    <div className="lichess-moves">
      <p className="lichess-title">{t('lichess.titulo', { count: data.total })}</p>
      <ul>
        {top.map((m) => {
          const inBook = book.includes(m.san);
          const other = !inBook ? elsewhere.get(m.san) : undefined;
          return (
            <li key={m.san} className={inBook ? 'in-book' : other ? 'other' : gaps.has(m.san) ? 'gap' : ''} title={other?.name}>
              <span className="san">{fmtSan(m.san)}</span>
              <span className="bar" aria-hidden="true"><span style={{ width: `${(100 * m.n) / data.total}%` }} /></span>
              <span className="n">{numero(m.n)}</span>
              <span className="pct">{Math.round((100 * m.n) / data.total)}%</span>
              <span className="tag">{inBook ? t('lichess.enLibro') : other ? (onOpenOther ? <button className="link" onClick={() => onOpenOther(other.id, other.epd)}>{t('lichess.enOtro', { name: other.name })}</button> : t('lichess.enOtro', { name: other.name })) : gaps.has(m.san) ? t('lichess.hueco') : ''}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LichessProgress({ state }: { state: { done: number; total: number; stop?: FetchStop } }) {
  const { t } = useTranslation();
  if (state.stop === 'sin_token') return <p className="muted small">{t('lichess.sinToken')}</p>;
  if (state.stop === 'lichess') return <p className="muted small">{t('lichess.noResponde')}</p>;
  if (state.done >= state.total) return null;
  return <p className="muted small">{t('lichess.cargando', { done: state.done, total: state.total })}</p>;
}
