import { Trans, useTranslation } from 'react-i18next';
import { fecha, numero } from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board } from './Board';
import { GamePanel } from './GamePanel';
import { boardMove, type PositionNote, type RepMove, type Repertoire } from '../lib/repertoire';
import { cardKey, grade, previewed, type CardRow } from '../lib/srs';
import { loadCards, loadMoveTotalsFor, saveReview } from '../lib/store';
import { answerCountView, sumTotals } from '../lib/positionStatsView';
import { buildPlan, canonical, continueLine, counts, firstNew, marksOf, nextTarget, reachOf, reviewAhead, postponedOthers, stepDelay, STEP_NORMAL_MS, type Plan, type PlanOptions } from '../lib/study';
import { type TreeNode, buildTree, pathTo } from '../lib/tree';
import { useStudySettings } from '../lib/useStudySettings';
import { LimitButton } from './LimitControl';
import { fetchMissing, loadCached, rivalPositions, type ExplorerData, type FetchStop } from '../lib/explorer';
import { play } from '../lib/sound';
import { moveNumber } from '../lib/tree';
import { Icon } from './Icon';
import { fmtSan } from '../lib/notation';
import { canEditNoteIn, pausesForNote, planNotesOf, shapesToDraw } from '../lib/studyNotes';
import { NoteEditor } from './NoteEditor';
import { tapSquare, type Brush, type TapState } from '../lib/noteEdit';
import { useOnline } from '../lib/useOnline';

type Phase = 'loading' | 'auto' | 'answer' | 'fix' | 'note' | 'end' | 'done';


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
export function Study({ repertoireId, rep, onExit, branch, only, onFinished, title, subtitle, onShowTree, onlyImportant, onSaveNote, ask, progress, onAnswered }: {
  repertoireId: string; rep: Repertoire; onExit: () => void;
  /** Encabezado de la sesión ("Estudiar", "Practicar todo"…) y debajo, el repertorio o la rama */
  title: string; subtitle?: string;
  /** Botón "Ver árbol" (no está practicando varios repertorios) */
  onShowTree?: () => void;
  /** Entrenar solo esta rama (id del nodo donde empieza) */
  branch?: string;
  /** Solo lo que toca hoy, o solo lo nuevo (para practicar varios repertorios seguidos). Sin esto: todo, y si no queda nada se adelanta. */
  only?: 'due' | 'new';
  /** Se llama cuando ya no queda nada de lo pedido en este repertorio. */
  onFinished?: () => void;
  /** Solo lo importante (⭐): la línea hasta cada una y lo que cuelga de ella */
  onlyImportant?: boolean;
  /** Guardar la nota del plan de una posición (una nota vacía la borra) y recargar el repertorio */
  onSaveNote?: (epd: string, note: PositionNote) => Promise<void>;
  /** Sesión de hoy: solo se piden estas posiciones (EPD), una vez cada una */
  ask?: string[];
  /** Avance de toda la sesión ("7 de 20") */
  progress?: { done: number; total: number };
  /** Se ha respondido (bien o mal) una de las de `ask` */
  onAnswered?: () => void;
}) {
  const { t } = useTranslation();
  const tree = useMemo(() => buildTree(rep), [rep]);
  const marks = useMemo(() => marksOf(tree), [tree]);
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
  const [animMs, setAnimMs] = useState(200); // animación de las piezas: más corta cuando va deprisa
  const [preview, setPreview] = useState(false);
  // `plan`: posiciones cuyas notas se enseñan junto al aviso (la de la pregunta y la que sigue a la jugada correcta).
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string; plan?: { from: string; to?: string } } | null>(null);
  // Veces que has llegado a la posición de la pregunta y tu % (se pide al verla; null = no mostrar).
  const [positionCount, setPositionCount] = useState<{ epd: string; ok: number; total: number; pct: number } | null>(null);
  useEffect(() => { if (feedback) play(feedback.ok ? 'correct' : 'wrong'); }, [feedback]);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // recoloca el tablero tras una jugada no válida
  const [clock, setClock] = useState(() => Date.now()); // hora con la que se calculan los contadores
  const [session, setSession] = useState({ ok: 0, fail: 0 }); // aciertos y fallos de esta sesión
  const [showSettings, setShowSettings] = useState(false);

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
  const limitKey = `${settings.limit} ${settings.limit === 'depth' ? settings.maxDepth : settings.limit === 'freq' ? settings.minSharePct : ''}`;

  // Datos de Lichess (qué juegan los rivales) si se ordena por frecuencia o se pone un mínimo.
  const wantsLichess = settings.order === 'frequent' || settings.limit === 'freq';
  const [lichess, setLichess] = useState<Map<string, ExplorerData>>(new Map());
  const [lichessState, setLichessState] = useState<{ done: number; total: number; stop?: FetchStop } | null>(null);
  // La primera línea espera a lo que ya hay guardado de Lichess (rápido); lo que falta llega mientras estudias.
  const lichessReadyRef = useRef<Promise<unknown>>(Promise.resolve());
  const reachRef = useRef<Map<string, number> | undefined>(undefined);
  useEffect(() => {
    if (!wantsLichess) return;
    const ctrl = new AbortController();
    // Primero las posiciones más cercanas al principio: son las que más pesan.
    const plyOf = new Map<string, number>();
    for (const n of tree.byId.values()) if (!plyOf.has(n.epd)) plyOf.set(n.epd, n.ply);
    const epds = rivalPositions(rep).sort((a, b) => (plyOf.get(a) ?? 99) - (plyOf.get(b) ?? 99));
    lichessReadyRef.current = loadCached(epds).then((have) => {
      if (ctrl.signal.aborted) return;
      reachRef.current = reachOf(tree, (epd) => have.get(epd));
      setLichess(new Map(have));
      const missing = epds.filter((e) => !have.has(e));
      setLichessState(missing.length ? { done: have.size, total: epds.length } : null);
      if (!missing.length) return;
      // Se van guardando y el orden se recalcula de vez en cuando, no con cada posición.
      let batch = new Map<string, ExplorerData>();
      const flush = () => { const b = batch; batch = new Map(); setLichess((m) => new Map([...m, ...b])); };
      fetchMissing(missing, (epd, d) => {
        batch.set(epd, d);
        if (batch.size >= 20) flush();
        setLichessState((s) => (s ? { ...s, done: s.done + 1 } : s));
      }, ctrl.signal).then((stop) => {
        if (ctrl.signal.aborted) return;
        flush();
        setLichessState((s) => (s && stop !== 'hecho' ? { ...s, stop } : null));
      });
    });
    return () => ctrl.abort();
  }, [wantsLichess, rep, tree]);
  const reach = useMemo(() => (wantsLichess && lichess.size ? reachOf(tree, (epd) => lichess.get(epd)) : undefined), [wantsLichess, lichess, tree]);
  if (reach || !wantsLichess) reachRef.current = reach;
  const askRef = useRef(ask ? new Set(ask) : undefined);
  const planOpts = (s: typeof settings, now: Date): PlanOptions => ({
    // En la sesión de hoy el límite no quita nada: son posiciones ya estudiadas o falladas en partidas.
    maxDepth: s.limit === 'depth' && !ask ? s.maxDepth : 0, now, branch, only, reach: reachRef.current, marks, onlyImportant: onlyImportant && marks.any,
    byFrequency: s.order === 'frequent', minShare: s.limit === 'freq' && !ask ? s.minSharePct / 100 : 0, list: askRef.current,
  });
  const planOptsRef = useRef(planOpts);
  planOptsRef.current = planOpts;
  const plan = useCallback(
    (c = cardsRef.current): Plan => buildPlan(tree, c, planOptsRef.current(settingsRef.current, new Date())),
    [tree],
  );
  const countSources = useMemo(() => [{ tree, marks, rival: rivalPositions(rep), branch, onlyImportant }], [tree, marks, rep, branch, onlyImportant]);
  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);

  const node = tree.byId.get(nodeId) ?? tree.root;
  const here = canonical(tree, node);
  const answering = phase === 'answer';
  useEffect(() => {
    if (!answering || !settings.showAnswerCount) return;
    let live = true;
    const epd = here.epd;
    void loadMoveTotalsFor(epd).then((m) => {
      if (!live || !m) return;
      const view = answerCountView(sumTotals(m.values()), settings.gamesCountAsReview);
      setPositionCount(view ? { epd, ...view } : null);
    });
    return () => { live = false; };
  }, [here.epd, answering, settings.showAnswerCount, settings.gamesCountAsReview]); // eslint-disable-line react-hooks/exhaustive-deps
  // Al terminar una línea se puede avanzar y retroceder en el tablero para ver cómo sigue.
  const [browse, setBrowse] = useState<{ line: string[]; at: number } | null>(null);
  useEffect(() => { setBrowse(phase === 'end' ? { line: lineIds, at: lineIds.length - 1 } : null); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownId = browse ? (browse.at >= 0 ? browse.line[browse.at] : '') : nodeId;
  const shown = tree.byId.get(shownId) ?? tree.root;
  const browseBack = () => setBrowse((b) => (b && b.at >= 0 ? { ...b, at: b.at - 1 } : b));
  const nextOf = (b: { line: string[]; at: number }) => {
    if (b.at < b.line.length - 1) return { ...b, at: b.at + 1 };
    const from = b.at >= 0 ? tree.byId.get(b.line[b.at])! : tree.root;
    const child = canonical(tree, from).children[0];
    return child ? { line: [...b.line.slice(0, b.at + 1), child.id], at: b.at + 1 } : b;
  };
  const browseForward = () => setBrowse((b) => (b ? nextOf(b) : b));
  const canForward = !!browse && nextOf(browse) !== browse;
  const ours = here.children.filter((c) => c.move!.ours);
  // Nota del plan: ver (antes de responder) y crear o editar la de la posición que se ve.
  const online = useOnline();
  const editEpd = canonical(tree, shown).epd;
  const noteHere = rep.notes?.get(editEpd);
  const [planShown, setPlanShown] = useState(false);
  const [noteEditing, setNoteEditing] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [draft, setDraft] = useState<TapState>({ shapes: [] });
  const [brush, setBrush] = useState<Brush>('green');
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  // Cambiar de fase o de posición oculta el plan y cancela la edición.
  useEffect(() => { setPlanShown(false); setNoteEditing(false); setNoteError(null); }, [phase, editEpd]);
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
      await onSaveNote(editEpd, { text: noteText.trim(), shapes: draft.shapes });
      setNoteEditing(false);
    } catch (e) {
      setNoteError(e instanceof Error ? e.message : String(e));
    } finally {
      setNoteSaving(false);
    }
  }
  // Con varias jugadas tuyas, la que toca: la del camino al repaso pendiente,
  // si no la que vence o es nueva aquí, si no la que tiene algo pendiente debajo, y si no la primera.
  const guideOf = useCallback((n: TreeNode, p: Plan) => {
    const own = n.children.filter((c) => c.move!.ours);
    if (own.length < 2) return own[0];
    return own.find((o) => o.id === pathRef.current[0])
      ?? own.find((o) => o.id === p.pendingMove.get(n.id))
      ?? own.find((o) => p.pendingBelow.has(canonical(tree, o).id))
      ?? own[0];
  }, [tree]);
  const guide = useMemo(() => guideOf(here, plan()), [here.id, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Se pide la jugada si la que toca vence, es nueva o aún no te la sabes bien, o si es el objetivo adelantado.
  const asksAt = useCallback((n: TreeNode, p: Plan) => {
    const g = guideOf(n, p);
    if (!g) return false; // le toca al rival
    if (targetRef.current === n.id) return true;
    const info = p.moveInfo.get(g.id);
    return !!info && (info.status === 'due' || info.status === 'new' || info.weak);
  }, [guideOf]);

  // Cuántas jugadas automáticas quedan después de `next` hasta la siguiente parada
  // (una pregunta o el final de la línea). La velocidad depende de esto, no de lo
  // que falte hasta el objetivo: por el camino puede haber paradas antes.
  const movesBeforeStop = useCallback((next: TreeNode, p: Plan) => {
    const path = [...pathRef.current];
    let cur = next;
    for (let count = 0; count < 60; count++) {
      const c = canonical(tree, cur);
      if (asksAt(c, p)) return count;
      const nid = path.shift();
      const nn = nid !== undefined ? tree.byId.get(nid) : continueLine(tree, p, c);
      if (!nn) return count;
      cur = nn;
    }
    return 60;
  }, [tree, asksAt]);

  // Llega a una posición y decide: pedir jugada, seguir solo o acabar la línea.
  const arrive = useCallback(function arriveAt(id: string, p: Plan) {
    const n = canonical(tree, tree.byId.get(id)!);
    if (asksAt(n, p)) {
      setAtTarget(targetRef.current === n.id);
      if (targetRef.current === n.id) targetRef.current = null;
      // Con flecha si la jugada que toca es nueva para ti (en cualquier repertorio).
      const g = guideOf(n, p);
      setPreview(!!g && p.moveInfo.get(g.id)?.status === 'new');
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
    const delay = stepDelay(movesBeforeStop(next, p));
    setAnimMs(Math.min(200, Math.round(delay * 0.7)));
    timers.current.push(window.setTimeout(() => { setNodeId(next.id); arriveAt(next.id, p); }, delay));
  }, [tree, setNodeId, only, asksAt, guideOf, movesBeforeStop]);

  const startNext = useCallback(() => {
    clearTimers();
    setFeedback(null);
    setClock(Date.now());
    const p = plan();
    let target = only === 'new' ? firstNew(p) : only ? p.order.find((o) => o.status === only)?.node : nextTarget(p);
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
    timers.current.push(window.setTimeout(() => arrive('', p), STEP_NORMAL_MS));
  }, [plan, tree, arrive, setNodeId, only]);
  const startNextRef = useRef(startNext);
  startNextRef.current = startNext;

  useEffect(() => {
    // Lo de Lichess no retrasa el estudio más de 2 s (con una red que no responde).
    const lichess = Promise.race([lichessReadyRef.current, new Promise((ok) => setTimeout(ok, 2000))]);
    Promise.all([loadCards(), lichess])
      .then(([c]) => { cardsRef.current = c; setCards(c); startNextRef.current(); })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [repertoireId]);

  // Al cambiar el límite se empieza otra línea con él (al entrar no: eso lo hace la carga).
  const limitSeen = useRef(limitKey);
  useEffect(() => {
    if (limitSeen.current === limitKey) return;
    limitSeen.current = limitKey;
    setDetourNote(null);
    if (cards) startNextRef.current();
  }, [limitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Puntúa la tarjeta de una jugada tuya (`move`: el nodo al que lleva). `played`: lo que jugaste si fallaste. */
  function record(correct: boolean, source: 'learn' | 'review', move: TreeNode, played?: string) {
    const now = new Date();
    const to = move.move!.to;
    const k = cardKey(here.epd, to);
    const prev = cardsRef.current.get(k);
    const row = source === 'learn' ? previewed(here.epd, now, prev, to) : grade(prev, here.epd, correct, now, to);
    const next = new Map(cardsRef.current).set(k, row);
    cardsRef.current = next;
    setCards(next);
    // Verla con la flecha no es un acierto ni va al historial, pero se guarda que la has visto:
    // a los 10 minutos (aquí o en otro dispositivo) te la pregunta sin flecha.
    if (source === 'learn') {
      saveReview(repertoireId, row, { correct: true, source, responseMs: 0, log: false })
        .catch((e) => setError(t('estudio.errorGuardar', { error: e instanceof Error ? e.message : String(e) })));
      return;
    }
    setSession((s) => (correct ? { ...s, ok: s.ok + 1 } : { ...s, fail: s.fail + 1 }));
    if (askRef.current?.delete(here.epd)) onAnswered?.();
    saveReview(repertoireId, row, { correct, source, responseMs: performance.now() - startedAt.current, log: source === 'review', played })
      .catch((e) => setError(t('estudio.errorGuardar', { error: e instanceof Error ? e.message : String(e) })));
    if (correct) postponeOthers(move, row.due!);
  }

  /** Al acertar `move`, aplaza tus otras jugadas de la posición (ver postponedOthers). */
  function postponeOthers(move: TreeNode, until: string) {
    for (const card of postponedOthers(plan(), here, move, cardsRef.current, until)) {
      cardsRef.current = new Map(cardsRef.current).set(cardKey(card.epd, card.to), card);
      setCards(cardsRef.current);
      saveReview(repertoireId, card, { correct: true, source: 'review', responseMs: 0, log: false })
        .catch((e) => setError(t('estudio.errorGuardar', { error: e instanceof Error ? e.message : String(e) })));
    }
  }

  /** La caja del plan se quita al seguir: no se queda durante la siguiente pregunta. */
  const clearPlan = () => setFeedback((f) => (f ? { ...f, plan: undefined } : f));
  /** Continuar tras la pausa con la nota del plan. */
  const resumeRef = useRef<(() => void) | null>(null);
  const resume = () => {
    const go = resumeRef.current;
    if (!go) return;
    resumeRef.current = null;
    clearPlan();
    go();
  };

  /** `pause`: tras acertar, parar a enseñar la nota del plan hasta pulsar Continuar. */
  function goOn(childId: string, pause = false) {
    // Si has jugado otra jugada tuya válida distinta de la del camino, se sigue por la tuya.
    if (pathRef.current[0] === childId) pathRef.current.shift();
    else { pathRef.current = []; targetRef.current = null; }
    setNodeId(childId);
    if (pause) {
      resumeRef.current = () => arrive(childId, plan());
      setPhase('note');
      return;
    }
    timers.current.push(window.setTimeout(() => arrive(childId, plan()), STEP_NORMAL_MS));
  }

  function onMove(orig: string, dest: string) {
    const made = boardMove(rep.positions.get(here.epd)!, orig, dest, rep.color);
    const hit = made && ours.find((c) => c.move!.to === made.move.to);
    if (phase === 'answer' && preview) {
      if (!hit || (guide && hit.id !== guide.id)) { // en una posición nueva hay que jugar la de la flecha
        setFeedback({ ok: false, text: hit ? t('estudio.tambienTuya', { san: fmtSan(hit.move!.san) }) : t('estudio.esaNo') });
        return setTick((t) => t + 1);
      }
      record(true, 'learn', hit);
      setFeedback({ ok: true, text: t('estudio.correcto', { san: fmtSan(hit.move!.san) }), plan: { from: here.epd, to: hit.move!.to } });
      return goOn(hit.id, pausesForNote(settings.stopOnNote, planNotesOf(rep, here.epd, hit.move!.to)));
    }
    if (phase === 'answer') {
      if (!made) return setTick((t) => t + 1);
      // Acierto: cuenta para la jugada tuya que has hecho. Fallo: para la que tocaba, con lo que jugaste.
      if (hit) record(true, 'review', hit);
      else if (guide) record(false, 'review', guide, made.move.san);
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
          setDetourNote({ played: fmtSan(made!.move.san), via: fmtSan(detour.move!.san), arrow: { ...arrowOf(detour.move!), brush: 'blue' as const } });
          timers.current.push(window.setTimeout(() => setNodeId(parentId), 1400));
          timers.current.push(window.setTimeout(() => goOn(detour.id), 2400));
          timers.current.push(window.setTimeout(() => setDetourNote(null), 4200));
          return;
        }
        setFeedback({ ok: true, text: t('estudio.correcto', { san: fmtSan(hit.move!.san) }), plan: { from: here.epd, to: hit.move!.to } });
        return goOn(hit.id, pausesForNote(settings.stopOnNote, planNotesOf(rep, here.epd, hit.move!.to)));
      }
      setFeedback({ ok: false, text: t('estudio.era', { moves: [...new Set(ours.map((c) => fmtSan(c.move!.san)))].join(t('estudio.o')) }), plan: { from: here.epd, to: guide?.move!.to } });
      setPhase('fix');
      return setTick((t) => t + 1);
    }
    if (phase === 'fix') {
      if (!hit) return setTick((t) => t + 1);
      const pathNext = pathRef.current[0];
      clearPlan();
      return goOn(pathNext && ours.some((o) => o.id === pathNext) ? pathNext : hit.id);
    }
  }

  const c = useMemo(() => (cards ? counts(buildPlan(tree, cards, { ...planOpts(settings, new Date(Math.max(clock, Date.now()))), only: undefined })) : null), [cards, tree, settings, clock, branch, reach]); // eslint-disable-line react-hooks/exhaustive-deps
  const showArrows = (phase === 'answer' && preview) || phase === 'fix';
  // "Ver plan": la nota de la posición de la pregunta, a petición, antes de responder.
  const hereNotes = useMemo(() => planNotesOf(rep, here.epd), [rep, here.epd]);
  const canViewPlan = phase === 'answer' && hereNotes.length > 0 && !noteEditing;
  const viewingPlan = canViewPlan && planShown;
  // Notas del plan: tras responder (el aviso las trae) o a petición. Sus formas se dibujan en la posición que se ve.
  const planNotes = useMemo(() => {
    if (noteEditing) return [];
    if (viewingPlan) return hereNotes;
    return settings.stopOnNote && feedback?.plan ? planNotesOf(rep, feedback.plan.from, feedback.plan.to) : [];
  }, [rep, feedback, settings.stopOnNote, noteEditing, viewingPlan, hereNotes]);
  const arrows = useMemo(() => {
    const guideArrow = showArrows && guide ? [arrowOf(guide.move!)] : undefined;
    if (noteEditing) {
      const drawn = [...(guideArrow ?? []), ...(draft.first ? [{ orig: draft.first, brush }] : [])];
      return drawn.length ? drawn : undefined;
    }
    if (!guideArrow && detourNote) return [detourNote.arrow];
    const drawn = [...(guideArrow ?? []), ...shapesToDraw(planNotes, shown.epd, guideArrow)];
    return drawn.length ? drawn : undefined;
  }, [showArrows, here.id, detourNote, guide, planNotes, shown.epd, noteEditing, draft, brush]); // eslint-disable-line react-hooks/exhaustive-deps
  const planTexts = noteEditing ? [] : planNotes.filter((n) => n.note.text);
  const lastMove = shown.move ? ([shown.move.uci.slice(0, 2), shown.move.uci.slice(2, 4)] as [string, string]) : undefined;

  // Atajos: Espacio o Intro, siguiente línea; A, ver el árbol.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (t?.closest('[role="dialog"], .limit-button')) return; // los botones de la ventana hacen lo suyo
      if (noteEditing && (e.key === ' ' || e.key === 'Enter')) return; // editando la nota: Continuar y Siguiente esperan
      if ((e.key === ' ' || e.key === 'Enter') && phase === 'end') { e.preventDefault(); startNext(); }
      if ((e.key === ' ' || e.key === 'Enter') && phase === 'note') { e.preventDefault(); resume(); }
      if (e.key === 'ArrowLeft' && phase === 'end') { e.preventDefault(); browseBack(); }
      if (e.key === 'ArrowRight' && phase === 'end') { e.preventDefault(); browseForward(); }
      if ((e.key === 'a' || e.key === 'A') && onShowTree && !e.metaKey && !e.ctrlKey) { clearTimers(); onShowTree(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, startNext, onShowTree, noteEditing]); // eslint-disable-line react-hooks/exhaustive-deps

  // En el móvil, el estudio ocupa la pantalla: sin cabecera ni barra de abajo.
  useEffect(() => {
    document.body.classList.add('focus');
    return () => document.body.classList.remove('focus');
  }, []);

  const exit = () => { clearTimers(); onExit(); };
  const rivalMove = node.move && !node.move.ours ? node.move : undefined;
  const rivalLabel = rivalMove && (() => {
    const m = moveNumber(node.ply, tree.blackStarts);
    return `${m.number}${m.white ? '.' : '...'}${fmtSan(rivalMove.san)}`;
  })();
  const done = session.ok + session.fail;
  const left = c?.due ?? 0;
  const pct = progress ? (100 * progress.done) / (progress.total || 1) : done + left > 0 ? (100 * done) / (done + left) : 0;

  // Varias jugadas tuyas en la misma posición: cualquiera vale.
  const options = new Set(ours.map((c) => c.move!.san)).size;
  const several = options > 1 ? t('estudio.varias', { count: options }) : null;
  const chip = subtitle ? t('estudio.chip', { subtitle, juegas: t(`color.juegasCon.${rep.color}`) }) : t(`color.juegasCon.${rep.color}`);
  let prompt: string = '', hint: string | null = null;
  if (phase === 'loading') prompt = t('comun.cargando');
  if (phase === 'auto') { prompt = t('estudio.miraLinea'); hint = t('estudio.miraLineaHint'); }
  else if (phase === 'answer' && preview) { prompt = t('estudio.nueva'); hint = several ? t('estudio.nuevaVarias', { count: options }) : t('estudio.nuevaHint'); }
  else if (phase === 'answer') {
    prompt = t('estudio.pregunta');
    hint = [rivalLabel ? t('estudio.rivalJugo', { move: rivalLabel }) : null, several].filter(Boolean).join(' ') || null;
  }
  else if (phase === 'fix') { prompt = t('estudio.corrige'); hint = t('estudio.corrigeHint'); }
  else if (phase === 'note') { prompt = t('estudio.plan'); hint = t('estudio.planHint'); }
  else if (phase === 'end') { prompt = t('estudio.fin'); hint = t('estudio.finHint'); }
  else if (phase === 'done') { prompt = t('estudio.nada'); hint = branch ? t('estudio.nadaRama') : t('estudio.nadaRepertorio'); }
  const aheadNote = phase === 'answer' && !preview && ahead && atTarget ? t('estudio.adelantado', { date: fecha(ahead) }) : null;

  return (
    <div className="study">
      <header className="study-top">
        <button className="with-ico study-exit" title={t('estudio.terminar')} onClick={exit}><Icon name="back" />{t('estudio.salir')}</button>
        <div className="study-progress">
          <div className="study-progress-row">
            <span className="study-title">{title}</span>
            {/* En el móvil, arriba va el repertorio (y la etiqueta de debajo se oculta): una línea menos. */}
            <span className="study-title-mobile">{chip}</span>
            {progress ? <span className="muted">{t('estudio.sesion', progress)}</span> : c && <span className="muted">{done > 0 ? t('estudio.hechas', { count: done }) : ''}{t('estudio.porRepasar', { count: left })}</span>}
          </div>
          <div className="study-track" aria-hidden="true"><div style={{ width: `${pct}%` }} /></div>
        </div>
        {onShowTree && <button className="icon study-tree-top" aria-label={t('estudio.verArbol')} title={t('estudio.verArbol')} onClick={() => { clearTimers(); onShowTree(); }}><Icon name="tree" /></button>}
        <button className="icon" aria-label={t('estudio.ajustes')} aria-expanded={showSettings} title={t('estudio.ajustes')} onClick={() => setShowSettings((v) => !v)}><Icon name="gear" /></button>
      </header>

      {showSettings && (
        <div className="study-settings">
          <label>{t('estudio.orden')}{' '}
            <select value={settings.order} onChange={(e) => setSettings({ order: e.target.value as 'book' | 'frequent' })}>
              <option value="book">{t('estudio.ordenLibro')}</option>
              <option value="frequent">{t('estudio.ordenFrecuente')}</option>
            </select>
          </label>
          <label><input type="checkbox" checked={settings.stopOnNote} onChange={(e) => setSettings({ stopOnNote: e.target.checked })} /> {t('estudio.pausarComentarios')}</label>
          <label><input type="checkbox" checked={settings.pauseAtEnd} onChange={(e) => setSettings({ pauseAtEnd: e.target.checked })} /> {t('estudio.pausa')}</label>
          {lichessState && (
            <p className="muted small">{lichessState.stop === 'sin_token' ? t('lichess.sinToken') : lichessState.stop ? t('lichess.noResponde')
              : t('lichess.cargando', { done: lichessState.done, total: lichessState.total })}</p>
          )}
        </div>
      )}

      <div className="study-body">
        <div className="board-wrap">
          {/* Siempre presente, de alto fijo: el tablero no salta al aparecer o desaparecer la línea. */}
          <p className="muted study-count" aria-hidden={!positionCount}>
            {answering && settings.showAnswerCount && positionCount?.epd === here.epd ? t('estudio.vecesAciertas', { total: positionCount.total, pct: positionCount.pct }) : '\u00a0'}
          </p>
          {detourNote && (
            <div className="detour" role="status">
              <Trans i18nKey="estudio.desvio" values={{ played: detourNote.played, via: detourNote.via }} components={{ strong: <strong /> }} />
            </div>
          )}
          <Board reset={tick} fen={rep.positions.get(shown.epd)!} orientation={rep.color} lastMove={lastMove}
            interactive={(phase === 'answer' || phase === 'fix') && !noteEditing} arrows={arrows} onMove={onMove}
              editShapes={noteEditing ? draft.shapes : undefined} onShapes={(shapes) => setDraft({ shapes })}
              onSquareTap={noteEditing ? (sq) => setDraft((d) => tapSquare(d, sq, brush)) : undefined}
              animationMs={phase === 'auto' ? animMs : 200} />
        </div>

        <div className="study-ask" aria-live="polite">
          <span className="study-chip">{chip}</span>
          <h2>{prompt}</h2>
          {/* Siempre presente y de alto fijo en el móvil: que el tablero no se mueva al cambiar el texto. */}
          <p className="muted study-hint">{[hint, aheadNote].filter(Boolean).join(' ')}</p>
          {only !== 'due' && (
            <LimitButton value={settings} branch={!!branch} sources={countSources} onChange={(l) => setSettings(l)} />
          )}
        </div>

        <section className="study-panel">

          {feedback && (
            <div className={`study-feedback ${feedback.ok ? 'ok' : 'bad'}`} role="status">
              <Icon name={feedback.ok ? 'check' : 'alert'} size={24} />
              <strong>{feedback.text}</strong>
            </div>
          )}
          {planTexts.length > 0 && (
            <section className="study-plan" aria-label={t('estudio.plan')}>
              <p className="study-plan-title">{t('estudio.plan')}</p>
              {planTexts.map((n) => <p key={n.epd} className="study-plan-text">{n.note.text}</p>)}
            </section>
          )}
          {onSaveNote && canEditNoteIn(phase) && (
            <NoteEditor note={noteHere} editing={noteEditing} text={noteText} onText={setNoteText} brush={brush} onBrush={setBrush}
              saving={noteSaving} error={noteError} canEdit={online} hideText
              onEdit={startNote} onCancel={() => { setNoteEditing(false); setNoteError(null); }} onSave={() => void saveNoteHere()} />
          )}
          {error && <p className="error">{error}</p>}

          <div className="study-actions">
            {canViewPlan && <button onClick={() => setPlanShown((v) => !v)}>{planShown ? t('estudio.ocultarPlan') : t('estudio.verPlan')}</button>}
            {phase === 'note' && <button className="primary" autoFocus disabled={noteEditing} onClick={resume}>{t('estudio.continuar')}</button>}
            {phase === 'end' && <button className="primary" autoFocus disabled={noteEditing} onClick={startNext}>{t('estudio.siguiente')}</button>}
            {phase === 'end' && <>
              <button className="icon" aria-label={t('estudio.atras')} title={t('estudio.atras')} disabled={!browse || browse.at < 0} onClick={browseBack}><Icon name="prev" /></button>
              <button className="icon" aria-label={t('estudio.adelante')} title={t('estudio.adelante')} disabled={!canForward} onClick={browseForward}><Icon name="next" /></button>
            </>}
            {onShowTree && <button className="with-ico study-tree-btn" onClick={() => { clearTimers(); onShowTree(); }}><Icon name="tree" />{t('estudio.verArbol')}</button>}
          </div>

          <GamePanel tree={tree} current={shownId} base={canonical(tree, shown)} notice={null} onSelect={() => {}} readOnly
            line={(browse ? browse.line : lineIds).map((id) => tree.byId.get(id)!)} />

          {c && (
            <div className="study-stats">
              <p className="study-stats-title">{branch ? t('estudio.enRama') : t('estudio.enRepertorio')}</p>
              <dl>
                <div><dt>{t('estudio.porRepasarCorto')}</dt><dd>{numero(c.due)}</dd></div>
                <div><dt>{t('estudio.aprendiendo')}</dt><dd>{numero(c.learning)}</dd></div>
                <div><dt>{t('estudio.aprendidas')}</dt><dd className="ok">{numero(c.learned)}</dd></div>
                <div><dt>{t('estudio.sinVer')}</dt><dd>{numero(c.unseen)}</dd></div>
              </dl>
              {done > 0 && <p className="muted study-session">{t('estudio.sesion', { ok: session.ok, fail: session.fail })}</p>}
            </div>
          )}
          <p className="study-keys muted"><Trans i18nKey="estudio.atajos" components={{ kbd: <kbd /> }} />{onShowTree && <Trans i18nKey="estudio.atajosArbol" components={{ kbd: <kbd /> }} />}</p>
        </section>
      </div>
    </div>
  );
}
