import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board } from './Board';
import { GamePanel } from './GamePanel';
import { boardMove, type RepMove, type Repertoire } from '../lib/repertoire';
import { grade, previewed, type CardRow } from '../lib/srs';
import { loadCards, saveReview } from '../lib/store';
import { buildPlan, canonical, continueLine, counts, nextTarget, reviewAhead, type Plan } from '../lib/study';
import { buildTree, pathTo } from '../lib/tree';
import { useStudySettings } from '../lib/useStudySettings';

type Phase = 'loading' | 'auto' | 'answer' | 'fix' | 'end' | 'done';

const STEP_MS = 450; // ritmo de las jugadas automáticas

/** Flecha de una jugada (el enroque se dibuja hasta la casilla final del rey). */
function arrowOf(m: RepMove) {
  const orig = m.uci.slice(0, 2);
  let dest = m.uci.slice(2, 4);
  if (m.san.startsWith('O-O')) dest = (m.san.startsWith('O-O-O') ? 'c' : 'g') + orig[1];
  return { orig, dest, brush: 'green' as 'green' | 'blue' };
}

/**
 * Repaso del repertorio: la app juega hasta la posición que toca y tú haces tu
 * jugada. Acierto o fallo se puntúa solo; la línea sigue mientras haya algo
 * pendiente debajo. El árbol no se ve.
 */
export function Study({ repertoireId, rep, onExit, branch, only, onFinished }: {
  repertoireId: string; rep: Repertoire; onExit: () => void;
  /** Entrenar solo esta rama (id del nodo donde empieza) */
  branch?: string;
  /** Solo lo que toca hoy, o solo lo nuevo (para practicar varios repertorios seguidos). Sin esto: todo, y si no queda nada se adelanta. */
  only?: 'due' | 'new';
  /** Se llama cuando ya no queda nada de lo pedido en este repertorio. */
  onFinished?: () => void;
}) {
  const tree = useMemo(() => buildTree(rep), [rep]);
  const [settings, setSettings] = useStudySettings();
  const [cards, setCards] = useState<Map<string, CardRow> | null>(null);
  const [nodeId, setNodeIdRaw] = useState('');
  // Jugadas por las que se ha llegado, en orden (con transposiciones, no coincide con el camino del árbol).
  const [lineIds, setLineIds] = useState<string[]>([]);
  const setNodeId = useCallback((id: string) => {
    setNodeIdRaw(id);
    setLineIds((prev) => {
      if (id === '') return [];
      const i = prev.indexOf(id);
      return i >= 0 ? prev.slice(0, i + 1) : [...prev, id];
    });
  }, []);
  const [phase, setPhase] = useState<Phase>('loading');
  const [preview, setPreview] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // recoloca el tablero tras una jugada no válida
  const [clock, setClock] = useState(() => Date.now()); // hora con la que se calculan los contadores

  const [ahead, setAhead] = useState<Date | null>(null); // repaso adelantado: cuándo tocaba
  const [atTarget, setAtTarget] = useState(false);
  // Cambio de camino: tu jugada era buena, pero el repaso pendiente va por otra.
  const [detourNote, setDetourNote] = useState<{ played: string; via: string; arrow: ReturnType<typeof arrowOf> } | null>(null);
  const cardsRef = useRef<Map<string, CardRow>>(new Map());
  const pathRef = useRef<string[]>([]); // camino que queda hasta la posición objetivo
  const targetRef = useRef<string | null>(null);
  const timers = useRef<number[]>([]);
  const startedAt = useRef(0);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const plan = useCallback(
    (c = cardsRef.current): Plan => buildPlan(tree, c, { maxDepth: settingsRef.current.maxDepth, now: new Date(), branch, only }),
    [tree, branch, only],
  );
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);

  const node = tree.byId.get(nodeId) ?? tree.root;
  const here = canonical(tree, node);
  const ours = here.children.filter((c) => c.move!.ours);

  // Llega a una posición y decide: pedir jugada, seguir solo o acabar la línea.
  const arrive = useCallback(function arriveAt(id: string, p: Plan) {
    const n = canonical(tree, tree.byId.get(id)!);
    const status = p.statusOf.get(n.id);
    // Se pide la jugada si toca, si es nueva, si es el objetivo adelantado o si aún no te la sabes bien.
    if (status === 'due' || status === 'new' || targetRef.current === n.id || p.weak.has(n.id)) {
      setAtTarget(targetRef.current === n.id);
      if (targetRef.current === n.id) targetRef.current = null;
      setPreview(status === 'new');
      setPhase('answer');
      startedAt.current = performance.now();
      return;
    }
    const nextId = pathRef.current.shift();
    const next = nextId !== undefined ? tree.byId.get(nextId) : continueLine(tree, p, n);
    if (!next) {
      // Practicando varios repertorios: si en este ya no queda nada de lo pedido, al siguiente sin pausa.
      if (onFinishedRef.current && only && !p.order.some((o) => o.status === only)) {
        setPhase('auto');
        timers.current.push(window.setTimeout(() => onFinishedRef.current?.(), 900));
        return;
      }
      if (settingsRef.current.pauseAtEnd) setPhase('end');
      else timers.current.push(window.setTimeout(() => startNextRef.current(), 600));
      return;
    }
    setPhase('auto');
    timers.current.push(window.setTimeout(() => { setNodeId(next.id); arriveAt(next.id, p); }, STEP_MS));
  }, [tree, setNodeId, only]);

  const startNext = useCallback(() => {
    clearTimers();
    setFeedback(null);
    setClock(Date.now());
    const p = plan();
    let target = only ? p.order.find((o) => o.status === only)?.node : nextTarget(p);
    // Si no toca nada, se adelanta la que antes vaya a tocar: siempre hay algo que repasar.
    const early = target || only ? undefined : reviewAhead(p);
    if (early) target = early.node;
    setAhead(early ? new Date(early.due) : null);
    if (!target && onFinishedRef.current) { clearTimers(); onFinishedRef.current(); return; }
    if (!target) { setNodeId(''); setPhase('done'); return; }
    targetRef.current = target.id;
    pathRef.current = p.routeOf.get(target.id) ?? pathTo(tree, target.id).map((n) => n.id);
    setNodeId('');
    setPhase('auto');
    timers.current.push(window.setTimeout(() => arrive('', p), STEP_MS));
  }, [plan, tree, arrive, setNodeId, only]);
  const startNextRef = useRef(startNext);
  startNextRef.current = startNext;

  useEffect(() => {
    loadCards(repertoireId)
      .then((c) => { cardsRef.current = c; setCards(c); startNextRef.current(); })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [repertoireId]);

  function record(correct: boolean, source: 'learn' | 'review') {
    const now = new Date();
    const row = source === 'learn' ? previewed(here.epd, now) : grade(cardsRef.current.get(here.epd), here.epd, correct, now);
    const next = new Map(cardsRef.current).set(here.epd, row);
    cardsRef.current = next;
    setCards(next);
    saveReview(repertoireId, row, { correct, source, responseMs: performance.now() - startedAt.current, log: source === 'review' })
      .catch((e) => setError(`No se pudo guardar el repaso: ${e instanceof Error ? e.message : e}`));
  }

  function goOn(childId: string) {
    // Si has jugado otra jugada tuya válida distinta de la del camino, se sigue por la tuya.
    if (pathRef.current[0] === childId) pathRef.current.shift();
    else { pathRef.current = []; targetRef.current = null; }
    setNodeId(childId);
    timers.current.push(window.setTimeout(() => arrive(childId, plan()), STEP_MS));
  }

  function onMove(orig: string, dest: string) {
    const made = boardMove(rep.positions.get(here.epd)!, orig, dest, rep.color);
    const hit = made && ours.find((c) => c.move!.uci === made.move.uci);
    if (phase === 'answer' && preview) {
      if (!hit) { // en una posición nueva hay que jugar la de la flecha
        setFeedback({ ok: false, text: 'Esa no: juega la de la flecha.' });
        return setTick((t) => t + 1);
      }
      record(true, 'learn');
      setFeedback({ ok: true, text: '✓ Correcto' });
      return goOn(hit.id);
    }
    if (phase === 'answer') {
      if (!made) return setTick((t) => t + 1);
      record(!!hit, 'review');
      if (hit) {
        // Otra jugada tuya válida, pero el repaso pendiente está por la del camino: se sigue por esa.
        const pathNext = pathRef.current[0];
        const detour = pathNext && pathNext !== hit.id ? ours.find((o) => o.id === pathNext) : undefined;
        if (detour) {
          // Se ve tu jugada, luego se deshace y se juega la del camino con una flecha azul, sin prisa.
          const parentId = here.id;
          setFeedback(null);
          setPhase('auto');
          setNodeId(hit.id);
          setDetourNote({ played: made!.move.san, via: detour.move!.san, arrow: { ...arrowOf(detour.move!), brush: 'blue' as const } });
          timers.current.push(window.setTimeout(() => setNodeId(parentId), 1400));
          timers.current.push(window.setTimeout(() => goOn(detour.id), 2400));
          timers.current.push(window.setTimeout(() => setDetourNote(null), 4200));
          return;
        }
        setFeedback({ ok: true, text: '✓ Correcto' });
        return goOn(hit.id);
      }
      setFeedback({ ok: false, text: `✗ Era ${ours.map((c) => c.move!.san).join(' o ')}. Juégala para seguir.` });
      setPhase('fix');
      return setTick((t) => t + 1);
    }
    if (phase === 'fix') {
      if (!hit) return setTick((t) => t + 1);
      const pathNext = pathRef.current[0];
      return goOn(pathNext && ours.some((o) => o.id === pathNext) ? pathNext : hit.id);
    }
  }

  const c = useMemo(() => (cards ? counts(buildPlan(tree, cards, { maxDepth: settings.maxDepth, now: new Date(Math.max(clock, Date.now())), branch })) : null), [cards, tree, settings.maxDepth, clock, branch]);
  const showArrows = (phase === 'answer' && preview) || phase === 'fix';
  const arrows = useMemo(
    () => (showArrows ? ours.map((o) => arrowOf(o.move!)) : detourNote ? [detourNote.arrow] : undefined),
    [showArrows, here.id, detourNote], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const lastMove = node.move ? ([node.move.uci.slice(0, 2), node.move.uci.slice(2, 4)] as [string, string]) : undefined;

  return (
    <div className="study">
      <div className="study-bar">
        {c && (
          <span className="muted">
            Por repasar: <strong>{c.due}</strong> · Aprendidas: {c.learned} · Aprendiendo: {c.learning} · Sin ver: {c.unseen}
          </span>
        )}
        <label className="muted" title={branch ? 'En una rama, cuenta desde su primera jugada' : undefined}>{branch ? 'Jugadas desde el inicio de la rama' : 'Profundidad máx.'}{' '}
          <input type="number" min={1} max={60} value={settings.maxDepth}
            onChange={(e) => setSettings({ maxDepth: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
        <label className="muted"><input type="checkbox" checked={settings.pauseAtEnd} onChange={(e) => setSettings({ pauseAtEnd: e.target.checked })} /> Pausa al final de línea</label>
      </div>
      <div className="board-wrap">
        {detourNote && (
          <div className="detour" role="status">
            <strong>✓ {detourNote.played} también es tuya.</strong> Pero lo que toca repasar va por <strong>{detourNote.via}</strong>: seguimos por ahí.
          </div>
        )}
        <Board reset={tick} fen={rep.positions.get(node.epd)!} orientation={rep.color} lastMove={lastMove}
          interactive={phase === 'answer' || phase === 'fix'} arrows={arrows} onMove={onMove} />
        <div className="study-status">
          {phase === 'loading' && !error && <span className="muted">Cargando…</span>}
          {phase === 'answer' && preview && <span>{feedback && !feedback.ok ? <span className="error">{feedback.text}</span> : 'Posición nueva: juega la jugada de la flecha.'}</span>}
          {phase === 'answer' && feedback?.ok && <span className="ok">{feedback.text}</span>}
          {phase === 'answer' && !preview && <span>Tu jugada.{ahead && atTarget && <span className="muted"> Repaso adelantado: tocaba el {ahead.toLocaleDateString('es-ES')}.</span>}</span>}
          {feedback && phase !== 'answer' && <span className={feedback.ok ? 'ok' : 'error'}>{feedback.text}</span>}
          {phase === 'end' && <><span>Línea terminada.</span> <button className="primary" autoFocus onClick={startNext}>Siguiente</button></>}
          {phase === 'done' && <span>{branch ? 'Esta rama' : 'Este repertorio'} no tiene posiciones tuyas hasta esta profundidad.</span>}
          {error && <span className="error">{error}</span>}
        </div>
        <GamePanel tree={tree} current={nodeId} base={here} notice={null} onSelect={() => {}} readOnly
          line={lineIds.map((id) => tree.byId.get(id)!)} />
        <button className="study-exit" onClick={() => { clearTimers(); onExit(); }}>Salir al repertorio</button>
      </div>
    </div>
  );
}
