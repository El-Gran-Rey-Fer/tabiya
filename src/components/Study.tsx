import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board } from './Board';
import { boardMove, type RepMove, type Repertoire } from '../lib/repertoire';
import { grade, previewed, type CardRow } from '../lib/srs';
import { loadCards, saveReview } from '../lib/store';
import { buildPlan, canonical, continueLine, counts, nextTarget, type Plan } from '../lib/study';
import { buildTree, pathTo } from '../lib/tree';
import { useStudySettings } from '../lib/useStudySettings';

type Phase = 'loading' | 'auto' | 'answer' | 'fix' | 'end' | 'done';

const STEP_MS = 450; // ritmo de las jugadas automáticas

/** Flecha de una jugada (el enroque se dibuja hasta la casilla final del rey). */
function arrowOf(m: RepMove) {
  const orig = m.uci.slice(0, 2);
  let dest = m.uci.slice(2, 4);
  if (m.san.startsWith('O-O')) dest = (m.san.startsWith('O-O-O') ? 'c' : 'g') + orig[1];
  return { orig, dest, brush: 'green' as const };
}

/**
 * Repaso del repertorio: la app juega hasta la posición que toca y tú haces tu
 * jugada. Acierto o fallo se puntúa solo; la línea sigue mientras haya algo
 * pendiente debajo. El árbol no se ve.
 */
export function Study({ repertoireId, rep, onExit }: { repertoireId: string; rep: Repertoire; onExit: () => void }) {
  const tree = useMemo(() => buildTree(rep), [rep]);
  const [settings, setSettings] = useStudySettings();
  const [cards, setCards] = useState<Map<string, CardRow> | null>(null);
  const [nodeId, setNodeId] = useState('');
  const [phase, setPhase] = useState<Phase>('loading');
  const [preview, setPreview] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // recoloca el tablero tras una jugada no válida
  const [clock, setClock] = useState(() => Date.now()); // hora con la que se calculan los contadores

  const cardsRef = useRef<Map<string, CardRow>>(new Map());
  const timers = useRef<number[]>([]);
  const startedAt = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const plan = useCallback(
    (c = cardsRef.current): Plan => buildPlan(tree, c, { maxDepth: settingsRef.current.maxDepth, now: new Date() }),
    [tree],
  );
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);

  const node = tree.byId.get(nodeId) ?? tree.root;
  const here = canonical(tree, node);
  const ours = here.children.filter((c) => c.move!.ours);

  // Llega a una posición y decide: pedir jugada, seguir solo o acabar la línea.
  const arrive = useCallback((id: string, p: Plan) => {
    const n = canonical(tree, tree.byId.get(id)!);
    const status = p.statusOf.get(n.id);
    if (status === 'due' || status === 'new') {
      setPreview(status === 'new');
      setPhase('answer');
      startedAt.current = performance.now();
      return;
    }
    const next = continueLine(tree, p, n);
    if (!next) {
      if (settingsRef.current.pauseAtEnd) setPhase('end');
      else timers.current.push(window.setTimeout(() => startNextRef.current(), 600));
      return;
    }
    setPhase('auto');
    timers.current.push(window.setTimeout(() => { setNodeId(next.id); arrive(next.id, p); }, STEP_MS));
  }, [tree]);

  const startNext = useCallback(() => {
    clearTimers();
    setFeedback(null);
    setClock(Date.now());
    const p = plan();
    const target = nextTarget(p);
    if (!target) { setNodeId(''); setPhase('done'); return; }
    const path = pathTo(tree, target.id);
    setNodeId('');
    setPhase('auto');
    if (path.length === 0) { arrive('', p); return; }
    path.forEach((n, i) => timers.current.push(window.setTimeout(() => {
      setNodeId(n.id);
      if (i === path.length - 1) arrive(n.id, p);
    }, STEP_MS * (i + 1))));
  }, [plan, tree, arrive]);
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
    setNodeId(childId);
    arrive(childId, plan());
  }

  function onMove(orig: string, dest: string) {
    const made = boardMove(rep.positions.get(here.epd)!, orig, dest, rep.color);
    const hit = made && ours.find((c) => c.move!.uci === made.move.uci);
    if (phase === 'answer' && preview) {
      if (!hit) return setTick((t) => t + 1); // en una posición nueva hay que jugar la de la flecha
      record(true, 'learn');
      setFeedback({ ok: true, text: 'Vista: te la pregunto en unos minutos' });
      return goOn(hit.id);
    }
    if (phase === 'answer') {
      if (!made) return setTick((t) => t + 1);
      record(!!hit, 'review');
      if (hit) {
        setFeedback({ ok: true, text: '✓ Correcto' });
        return goOn(hit.id);
      }
      setFeedback({ ok: false, text: `✗ Era ${ours.map((c) => c.move!.san).join(' o ')}. Juégala para seguir.` });
      setPhase('fix');
      return setTick((t) => t + 1);
    }
    if (phase === 'fix') {
      if (!hit) return setTick((t) => t + 1);
      return goOn(hit.id);
    }
  }

  const c = useMemo(() => (cards ? counts(buildPlan(tree, cards, { maxDepth: settings.maxDepth, now: new Date(Math.max(clock, Date.now())) })) : null), [cards, tree, settings.maxDepth, clock]);
  const showArrows = (phase === 'answer' && preview) || phase === 'fix';
  const arrows = useMemo(() => (showArrows ? ours.map((o) => arrowOf(o.move!)) : undefined), [showArrows, here.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const lastMove = node.move ? ([node.move.uci.slice(0, 2), node.move.uci.slice(2, 4)] as [string, string]) : undefined;

  return (
    <div className="study">
      <div className="study-bar">
        {c && <span className="muted">Por repasar: <strong>{c.due}</strong> · Nuevas: <strong>{c.fresh}</strong> · Para más tarde: {c.later}</span>}
        <label className="muted">Profundidad máx.{' '}
          <input type="number" min={1} max={60} value={settings.maxDepth}
            onChange={(e) => setSettings({ maxDepth: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
        <label className="muted"><input type="checkbox" checked={settings.pauseAtEnd} onChange={(e) => setSettings({ pauseAtEnd: e.target.checked })} /> Pausa al final de línea</label>
      </div>
      <div className="board-wrap">
        <Board key={tick} fen={rep.positions.get(node.epd)!} orientation={rep.color} lastMove={lastMove}
          interactive={phase === 'answer' || phase === 'fix'} arrows={arrows} onMove={onMove} />
        <div className="study-status">
          {phase === 'loading' && !error && <span className="muted">Cargando…</span>}
          {phase === 'answer' && preview && <span>Posición nueva: juega la jugada de la flecha.</span>}
          {phase === 'answer' && !preview && <span>Tu jugada.</span>}
          {feedback && phase !== 'answer' && <span className={feedback.ok ? 'ok' : 'error'}>{feedback.text}</span>}
          {phase === 'end' && <><span>Línea terminada.</span> <button className="primary" autoFocus onClick={startNext}>Siguiente</button></>}
          {phase === 'done' && <><span>No queda nada por repasar ahora. Vuelve más tarde o sube la profundidad máxima.</span> <button onClick={startNext}>Comprobar de nuevo</button></>}
          {error && <span className="error">{error}</span>}
        </div>
        <button onClick={() => { clearTimers(); onExit(); }}>Salir del estudio</button>
      </div>
    </div>
  );
}
