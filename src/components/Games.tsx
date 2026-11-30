import { Trans, useTranslation } from 'react-i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './Modal';
import { outcome, parseGames, playerNames, speedLabel, type ParsedGame, type Speed } from '../lib/games';
import i18n, { t as tr } from '../i18n';
import {
  addAccount, DEFAULT_LICHESS, fetchLichessGames, type LichessOptions, importGames, listAccounts, gamesPage, gamesFacets, removeAccount, usePositionsProgress,
  type Account, type ImportResult, type StoredGame, type GamesPage,
} from '../lib/gamesStore';
import { listRepertoires, type RepertoireSummary } from '../lib/store';
import { supabase } from '../lib/supabase';
import { needsOnline, useOnline } from '../lib/useOnline';
import { fmtSan } from '../lib/notation';
import { onSettingsPulled, readSetting, saveSetting } from '../lib/settingsSync';
import { MiniBoard } from './MiniBoard';
import { useOpenAt } from './PickRepertoire';
import { GameViewer } from './GameViewer';
import { epdToFen } from '../lib/store';

const kindText = (k: 'mine' | 'gap' | 'end' | 'inside') => tr(`partidas.tipo.${k}`);
const outcomeLabel = (o: 'win' | 'draw' | 'loss') => tr(`partidas.resultado.${o}`);
const optsKey = (u: string) => `tabiya-lichess-${u.toLowerCase()}`;
function readOpts(u: string): LichessOptions | null {
  try {
    const v = localStorage.getItem(optsKey(u));
    if (!v) return null;
    const o = JSON.parse(v);
    if ('ratedOnly' in o) { o.rated = true; o.casual = !o.ratedOnly; delete o.ratedOnly; } // opciones guardadas con la versión anterior
    return { ...DEFAULT_LICHESS, ...o };
  } catch { return null; }
}
function saveOpts(u: string, o: LichessOptions) { try { localStorage.setItem(optsKey(u), JSON.stringify(o)); } catch { /* */ } }

/** "7.Bg5" o "7...Bh4" a partir del número de medio movimiento. */
export const moveLabel = (ply: number, san: string) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'}${fmtSan(san)}`;

export function deviationText(d: StoredGame['deviation']): string {
  if (!d) return tr('partidas.sinRepertorio');
  if (d.kind === 'inside') return tr('partidas.dentroHastaFinal', { count: Math.ceil(d.bookPlies / 2) });
  if (d.kind === 'end') return tr('partidas.finLuego', { move: moveLabel(d.ply, d.played ?? '') });
  const book = d.expected.map((s) => moveLabel(d.ply, s)).join(tr('partidas.o'));
  return tr('partidas.desviacion', { tipo: kindText(d.kind), move: moveLabel(d.ply, d.played ?? ''), book });
}

interface Filters { account: string; speed: string; year: string; rep: string; result: string; kind: string }
const ALL: Filters = { account: '', speed: '', year: '', rep: '', result: '', kind: '' };
/** Partidas por página: las primeras, y cada "ver más". */
const PAGE = 100;
const PAGE_MORE = 200;

/** Tus partidas: cuentas, importar, lista con filtros y dónde se salió del libro cada una. */
export function Games({ onOpenAt, onTrainAt }: { onOpenAt: (repertoireId: string, epd: string) => void; onTrainAt?: (repertoireId: string, epd: string) => void }) {
  const { t } = useTranslation();
  const online = useOnline();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  // La lista se pide al servidor por páginas, ya filtrada y con su resumen.
  const [page, setPage] = useState<GamesPage | null>(null);
  const [facets, setFacets] = useState<{ accounts: string[]; speeds: Speed[]; years: string[] }>({ accounts: [], speeds: [], years: [] });
  const [loadingMore, setLoadingMore] = useState(false);
  const [viewing, setViewing] = useState<StoredGame | null>(null);
  const [reps, setReps] = useState<RepertoireSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<(ImportResult & { from: string }) | null>(null);
  const [pick, setPick] = useState<{ parsed: ParsedGame[] } | null>(null);
  const [dlFor, setDlFor] = useState<Account | null>(null);
  const [filters, setFilters] = useState<Filters>(ALL);
  const [toReview, setToReview] = useState(() => readSetting('tabiya-desviaciones-al-repaso') !== '0');
  useEffect(() => onSettingsPulled(() => setToReview(readSetting('tabiya-desviaciones-al-repaso') !== '0')), []);

  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  // Cada carga de la lista (filtros nuevos, recarga del relleno, importación) es una "consulta": solo la última manda.
  // Una respuesta vieja (incluida la de "ver más") se descarta en vez de mezclarse con la lista nueva.
  const queryRef = useRef(0);
  const loadedRef = useRef(0);
  /** keep: recarga sin volver a la primera página (se piden tantas filas como ya se enseñaban) */
  const loadPage = useCallback(async (f: Filters, keep = false) => {
    const token = ++queryRef.current;
    const p = await gamesPage(f, 0, keep ? Math.max(PAGE, loadedRef.current) : PAGE);
    if (queryRef.current === token) setPage(p);
  }, []);
  const refresh = useCallback(async () => {
    // Las cuentas y los repertorios llegan enseguida; las partidas, aparte.
    const rest = Promise.all([listAccounts(), listRepertoires()]).then(([a, r]) => { setAccounts(a); setReps(r); });
    const g = Promise.all([loadPage(filtersRef.current, true), gamesFacets().then(setFacets)]);
    try { await Promise.all([rest, g]); } catch (e) { setError(msg(e)); }
  }, [loadPage]);
  useEffect(() => { refresh(); }, [refresh]);

  // Mientras se rellenan las posiciones de las partidas antiguas, la lista cambia: se recarga sola cada tanto y al acabar.
  const fill = usePositionsProgress();
  const seenReloads = useRef(fill.reloads);
  useEffect(() => {
    if (fill.reloads === seenReloads.current) return;
    seenReloads.current = fill.reloads;
    void refresh();
  }, [fill.reloads, refresh]);

  const identities = useMemo(() => (accounts ?? []).map((a) => a.value), [accounts]);
  // La posición puede estar en varios repertorios del color de la partida: con uno se abre, con varios se pregunta.
  const { go, picker } = useOpenAt({
    open: (r, e) => { setViewing(null); onOpenAt(r, e); },
    train: onTrainAt ? (r, e) => { setViewing(null); onTrainAt(r, e); } : undefined,
  });

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setError(null);
    try { await fn(); await refresh(); } catch (e) { setError(msg(e)); } finally { setBusy(null); }
  }

  async function doImport(parsed: ParsedGame[], ids: string[], source: 'pgn' | 'lichess', from: string) {
    const r = await importGames(parsed, ids, { source, toReview });
    setLast({ ...r, from });
  }

  function onFile(file: File) {
    run(t('partidas.leyendo'), async () => {
      const parsed = parseGames(await file.text());
      if (!parsed.length) throw new Error(t('partidas.sinPartidas'));
      // Si ninguna partida es tuya según tus nombres, se pregunta cuál eres.
      const known = parsed.some((g) => identities.some((id) => [g.white, g.black].some((n) => n.toLowerCase() === id.toLowerCase())));
      if (!known) { setPick({ parsed }); return; }
      setBusy(t('partidas.importando'));
      await doImport(parsed, identities, 'pgn', file.name);
    });
  }

  /**
   * Descarga de Lichess. Con opciones nuevas (o la primera vez) se aplica lo
   * elegido; "Actualizar" usa las opciones guardadas y solo trae lo posterior a
   * la última descarga.
   */
  function syncLichess(a: Account, chosen?: LichessOptions) {
    const o = chosen ?? readOpts(a.value);
    if (!o) { setDlFor(a); return; }
    if (chosen) saveOpts(a.value, chosen);
    run(t('partidas.descargando', { account: a.value }), async () => {
      const update = !chosen && a.synced_at;
      const since = update ? new Date(a.synced_at!) : o.amount === 'since' && o.sinceDate ? new Date(`${o.sinceDate}T00:00:00Z`) : undefined;
      const text = await fetchLichessGames(a.value, {
        since, max: !update && o.amount === 'last' ? o.last : undefined, speeds: o.speeds, rated: o.rated, casual: o.casual,
        onProgress: (n) => setBusy(t('partidas.descargandoN', { account: a.value, count: n })),
      });
      const parsed = parseGames(text);
      setBusy(t('partidas.importando'));
      await doImport(parsed, [a.value], 'lichess', t('partidas.origenLichess', { account: a.value }));
      const newest = parsed.map((g) => g.playedAt).filter(Boolean).sort().pop();
      if (newest && (!a.synced_at || newest > a.synced_at)) await supabase!.from('player_accounts').update({ synced_at: newest }).eq('kind', 'lichess').eq('value', a.value);
    });
  }

  const years = facets.years;
  const speeds = facets.speeds;
  const gameAccounts = facets.accounts;
  const sum = page?.sum ?? { win: 0, draw: 0, loss: 0, mine: 0, gap: 0, end: 0, inside: 0 };
  const games = page?.rows ?? null;
  loadedRef.current = page?.rows.length ?? 0;
  const filtered = JSON.stringify(filters) !== JSON.stringify(ALL);
  async function more() {
    if (!page) return;
    setLoadingMore(true);
    try {
      const token = queryRef.current;
      const next = await gamesPage(filtersRef.current, page.rows.length, PAGE_MORE);
      // Si mientras tanto llegó otra consulta (filtros, recarga del relleno), estas filas son de la lista vieja.
      if (queryRef.current === token) setPage((p) => (p ? { ...p, rows: [...p.rows, ...next.rows] } : p));
    } catch (e) { setError(msg(e)); } finally { setLoadingMore(false); }
  }

  const applyFilters = (f: Filters) => { setFilters(f); filtersRef.current = f; setPage(null); loadPage(f).catch((e) => setError(msg(e))); };
  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLSelectElement>) => applyFilters({ ...filters, [k]: e.target.value });
  const offline = online ? undefined : needsOnline();

  return (
    <section className="games">
      <h2>{t('partidas.titulo')}</h2>
      {error && <p className="error">{error}</p>}

      <div className="games-accounts">
        <h3>{t('partidas.cuentas')}</h3>
        <p className="muted">{t('partidas.cuentasNota')}</p>
        <ul className="chips">
          {(accounts ?? []).map((a) => (
            <li key={a.kind + a.value} className="chip">
              <span className="muted">{a.kind === 'lichess' ? t('partidas.lichess') : t('partidas.nombre')}</span> {a.value}
              {a.kind === 'lichess' && (<>
                <button disabled={!online || !!busy} title={offline ?? (a.synced_at ? t('partidas.traePosteriores', { date: new Date(a.synced_at).toLocaleString(i18n.language) }) : t('partidas.elegirQue'))} onClick={() => (a.synced_at ? syncLichess(a) : setDlFor(a))}>
                  {a.synced_at ? t('partidas.actualizar') : t('partidas.descargarPartidas')}
                </button>
                {a.synced_at && <button className="link" disabled={!online || !!busy} onClick={() => setDlFor(a)}>{t('partidas.queDescargar')}</button>}
              </>)}
              <button className="link" disabled={!online} title={offline ?? t('partidas.quitarTitulo')} onClick={() => run(t('partidas.quitando'), () => removeAccount(a.kind, a.value))}>{t('partidas.quitar')}</button>
            </li>
          ))}
        </ul>
        <AddAccount disabled={!online || !!busy} onAdd={(k, v) => run(t('comun.guardando'), () => addAccount(k, v))} />
      </div>

      <div className="games-actions">
        <label className={`button primary${!online || busy ? ' disabled' : ''}`} title={offline}>
          {t('partidas.subirPgn')}
          <input type="file" accept=".pgn,text/plain" hidden disabled={!online || !!busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        </label>
        <label className="muted"><input type="checkbox" checked={toReview} onChange={(e) => { setToReview(e.target.checked); saveSetting('tabiya-desviaciones-al-repaso', e.target.checked ? '1' : '0'); }} /> {t('partidas.alRepaso')}</label>
      </div>

      {fill.running && <p className="muted preparando">{t('partidas.preparando', { done: fill.done, total: fill.total })}</p>}
      {fill.error && <p className="error">{fill.error}</p>}
      {busy && <p className="muted">{busy}</p>}
      {last && !busy && (
        <p className="ok">
          {t('partidas.nuevas', { from: last.from, count: last.added })}
          {last.duplicates > 0 && t('partidas.yaEstaban', { count: last.duplicates })}
          {last.notMine > 0 && t('partidas.noTuyas', { count: last.notMine })}
          {t('partidas.conRepertorio', { count: last.withRepertoire })}
          {last.toReview > 0 && t('partidas.vuelven', { count: last.toReview })}
        </p>
      )}

      {page && (page.total > 0 || filtered) && (
        <>
          <div className="games-filters">
            <select value={filters.account} onChange={set('account')}><option value="">{t('partidas.todasCuentas')}</option>{gameAccounts.map((a) => <option key={a}>{a}</option>)}</select>
            <select value={filters.speed} onChange={set('speed')}><option value="">{t('partidas.todosRitmos')}</option>{speeds.map((s) => <option key={s} value={s}>{speedLabel(s)}</option>)}</select>
            <select value={filters.year} onChange={set('year')}><option value="">{t('partidas.todosAnos')}</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
            <select value={filters.rep} onChange={set('rep')}><option value="">{t('partidas.todosRepertorios')}</option>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}<option value="-">{t('partidas.sinRepertorio')}</option></select>
            <select value={filters.result} onChange={set('result')}><option value="">{t('partidas.todosResultados')}</option>{(['win', 'draw', 'loss'] as const).map((o) => <option key={o} value={o}>{outcomeLabel(o)}</option>)}</select>
            <select value={filters.kind} onChange={set('kind')}><option value="">{t('partidas.todaSalida')}</option>{(['mine', 'gap', 'end', 'inside'] as const).map((k) => <option key={k} value={k}>{kindText(k)}</option>)}</select>
            {filtered && <button className="link" onClick={() => applyFilters(ALL)}>{t('partidas.quitarFiltros')}</button>}
          </div>
          <p className="games-summary">
            <Trans i18nKey="partidas.resumenN" values={{ count: page?.total ?? 0 }} components={{ strong: <strong /> }} /><span className="ok">+{sum.win}</span> ={sum.draw} <span className="error">−{sum.loss}</span>
            {t('partidas.resumenSalidas', { mine: sum.mine, gap: sum.gap, end: sum.end, inside: sum.inside })}
          </p>
          <ul className="games-list">
            {(games ?? []).map((g) => {
              const o = g.user_color ? outcome(g.result ?? undefined, g.user_color) : undefined;
              const d = g.deviation;
              return (
                <li key={g.id} className="game-row">
                  {d && <MiniBoard fen={epdToFen(d.epd)} orientation={g.user_color ?? 'white'} label={t('visor.ampliar')}
                    arrows={[...d.expected.map((san) => ({ san, brush: 'green' as const })), ...(d.played ? [{ san: d.played, brush: 'red' as const }] : [])]} />}
                  <span className="muted">{g.played_at ?? t('partidas.sinFecha')}</span>
                  <span className={`badge ${g.user_color ?? ''}`}>{g.user_color === 'white' ? t('partidas.blancasCorto') : g.user_color === 'black' ? t('partidas.negrasCorto') : '?'}</span>
                  <span className="game-opp">{g.opponent ?? '?'}{g.opponent_elo ? ` (${g.opponent_elo})` : ''}</span>
                  <span className="muted">{g.speed ? speedLabel(g.speed) : ''}</span>
                  <span className={o === 'win' ? 'ok' : o === 'loss' ? 'error' : 'muted'}>{o ? outcomeLabel(o) : g.result ?? ''}</span>
                  <span className={`game-dev ${d?.kind ?? ''}`}>{deviationText(d)}</span>
                  <button className="link" onClick={() => setViewing(g)}>{t('visor.verPartida')}</button>
                  {d && g.user_color && <button className="link" onClick={() => void go('open', d.epd, g.user_color!, d.repertoire_id)}>{t('partidas.verEnRepertorio')}</button>}
                  {g.source === 'lichess' && g.source_id && <a className="muted" href={`https://lichess.org/${g.source_id}`} target="_blank" rel="noreferrer">{t('partidas.lichessEnlace')}</a>}
                </li>
              );
            })}
          </ul>
          {page && page.total > page.rows.length && <button disabled={loadingMore} onClick={() => void more()}>{t('partidas.verMas', { count: page.total - page.rows.length })}</button>}
        </>
      )}
      {games === null && !error && (
        <div className="games-loading" aria-busy="true">
          <p className="muted">{t('partidas.cargando')}</p>
          <ul className="games-list">{Array.from({ length: 6 }, (_, i) => <li key={i} className="game-row skeleton" />)}</ul>
        </div>
      )}
      {page && page.total === 0 && !filtered && !busy && <p className="muted">{t('partidas.vacio')}</p>}

      {viewing && <GameViewer game={viewing} onClose={() => setViewing(null)}
        onOpenAt={(epd, color, hint) => void go('open', epd, color, hint)} onTrainAt={onTrainAt ? (epd, color, hint) => void go('train', epd, color, hint) : undefined} />}
      {picker}
      {dlFor && (
        <LichessModal account={dlFor.value} initial={readOpts(dlFor.value) ?? DEFAULT_LICHESS} onClose={() => setDlFor(null)}
          onGo={(o) => { const a = dlFor; setDlFor(null); syncLichess(a, o); }} />
      )}
      {pick && (
        <PickNames parsed={pick.parsed} onClose={() => setPick(null)} onPick={(names) => {
          const parsed = pick.parsed;
          setPick(null);
          run(t('partidas.importando'), async () => {
            for (const n of names) await addAccount('name', n);
            await doImport(parsed, [...identities, ...names], 'pgn', 'PGN');
          });
        }} />
      )}
    </section>
  );
}

function AddAccount({ disabled, onAdd }: { disabled: boolean; onAdd: (k: Account['kind'], v: string) => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Account['kind']>('lichess');
  const [value, setValue] = useState('');
  return (
    <form className="add-account" onSubmit={(e) => { e.preventDefault(); if (value.trim()) { onAdd(kind, value); setValue(''); } }}>
      <select value={kind} onChange={(e) => setKind(e.target.value as Account['kind'])}>
        <option value="lichess">{t('partidas.usuarioLichess')}</option>
        <option value="name">{t('partidas.nombrePgn')}</option>
      </select>
      <input value={value} placeholder={kind === 'lichess' ? t('partidas.placeholderUsuario') : t('partidas.placeholderNombre')} onChange={(e) => setValue(e.target.value)} />
      <button type="submit" disabled={disabled || !value.trim()}>{t('comun.anadir')}</button>
    </form>
  );
}

function PickNames({ parsed, onClose, onPick }: { parsed: ParsedGame[]; onClose: () => void; onPick: (names: string[]) => void }) {
  const { t } = useTranslation();
  const names = useMemo(() => playerNames(parsed).slice(0, 12), [parsed]);
  const [chosen, setChosen] = useState<string[]>(names[0] ? [names[0].name] : []);
  return (
    <Modal title={t('partidas.cualEres')} onClose={onClose} footer={<>
      <button onClick={onClose}>{t('comun.cancelar')}</button>
      <button className="primary" disabled={!chosen.length} onClick={() => onPick(chosen)}>{t('partidas.importar')}</button>
    </>}>
      <p>{t('partidas.cualEresNota', { count: parsed.length })}</p>
      <ul className="pick-names">
        {names.map((n) => (
          <li key={n.name}><label>
            <input type="checkbox" checked={chosen.includes(n.name)} onChange={(e) => setChosen(e.target.checked ? [...chosen, n.name] : chosen.filter((c) => c !== n.name))} />
            {' '}{n.name} <span className="muted">{t('partidas.nPartidas', { count: n.count })}</span>
          </label></li>
        ))}
      </ul>
    </Modal>
  );
}

export const msg = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));

const SPEEDS: Speed[] = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence'];

function LichessModal({ account, initial, onClose, onGo }: { account: string; initial: LichessOptions; onClose: () => void; onGo: (o: LichessOptions) => void }) {
  const { t } = useTranslation();
  const [o, setO] = useState<LichessOptions>(initial);
  const set = (p: Partial<LichessOptions>) => setO({ ...o, ...p });
  const ok = o.speeds.length > 0 && (o.rated || o.casual) && (o.amount !== 'since' || !!o.sinceDate) && (o.amount !== 'last' || o.last > 0);
  return (
    <Modal title={t('partidas.descargarDe', { account })} onClose={onClose} footer={<>
      <button onClick={onClose}>{t('comun.cancelar')}</button>
      <button className="primary" disabled={!ok} onClick={() => onGo(o)}>{t('partidas.descargar')}</button>
    </>}>
      <fieldset className="column">
        <legend>{t('partidas.cuantas')}</legend>
        <label><input type="radio" checked={o.amount === 'last'} onChange={() => set({ amount: 'last' })} /> {t('partidas.ultimas')}{' '}
          <input type="number" min={1} max={20000} value={o.last} style={{ width: '6em' }} onChange={(e) => set({ amount: 'last', last: Number(e.target.value) || 0 })} /></label>
        <label><input type="radio" checked={o.amount === 'since'} onChange={() => set({ amount: 'since' })} /> {t('partidas.desdeEl')}{' '}
          <input type="date" value={o.sinceDate} onChange={(e) => set({ amount: 'since', sinceDate: e.target.value })} /></label>
        <label><input type="radio" checked={o.amount === 'all'} onChange={() => set({ amount: 'all' })} /> {t('partidas.todas')}</label>
      </fieldset>
      <fieldset>
        <legend>{t('partidas.ritmos')}</legend>
        {SPEEDS.map((sp) => (
          <label key={sp}><input type="checkbox" checked={o.speeds.includes(sp)}
            onChange={(e) => set({ speeds: e.target.checked ? [...o.speeds, sp] : o.speeds.filter((x) => x !== sp) })} /> {speedLabel(sp)}</label>
        ))}
      </fieldset>
      <fieldset>
        <legend>{t('partidas.tipoTitulo')}</legend>
        <label><input type="checkbox" checked={o.rated} onChange={(e) => set({ rated: e.target.checked })} /> {t('partidas.porPuntos')}</label>
        <label><input type="checkbox" checked={o.casual} onChange={(e) => set({ casual: e.target.checked })} /> {t('partidas.amistosas')}</label>
      </fieldset>
      <p className="muted">{t('partidas.recuerda')}</p>
    </Modal>
  );
}
