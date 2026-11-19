import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from './Modal';
import { outcome, parseGames, playerNames, SPEED_LABEL, type ParsedGame, type Speed } from '../lib/games';
import {
  addAccount, fetchLichessGames, importGames, listAccounts, listGames, loadAllRepertoires, recomputeDeviations, removeAccount,
  type Account, type ImportResult, type StoredGame,
} from '../lib/gamesStore';
import { listRepertoires, type RepertoireSummary } from '../lib/store';
import { supabase } from '../lib/supabase';
import { NEEDS_ONLINE, useOnline } from '../lib/useOnline';

const KIND_TEXT = { mine: 'Te saliste', gap: 'Se salió el rival', end: 'Fin de tu preparación', inside: 'Dentro del libro' } as const;
const OUTCOME_LABEL = { win: 'Victoria', draw: 'Tablas', loss: 'Derrota' } as const;
const TO_REVIEW_KEY = 'tabiya-desviaciones-al-repaso';
const FIRST_SYNC_MAX = 1000; // primera descarga de una cuenta de Lichess: las últimas 1000

/** "7.Bg5" o "7...Bh4" a partir del número de medio movimiento. */
export const moveLabel = (ply: number, san: string) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'}${san}`;

export function deviationText(d: StoredGame['deviation']): string {
  if (!d) return 'Sin repertorio';
  if (d.kind === 'inside') return `Dentro del libro hasta el final (${Math.ceil(d.bookPlies / 2)} jugadas)`;
  if (d.kind === 'end') return `Fin de tu preparación; luego ${moveLabel(d.ply, d.played ?? '')}`;
  const book = d.expected.map((s) => moveLabel(d.ply, s)).join(' o ');
  return `${KIND_TEXT[d.kind]}: ${moveLabel(d.ply, d.played ?? '')} (libro: ${book})`;
}

interface Filters { account: string; speed: string; year: string; rep: string; result: string; kind: string }
const ALL: Filters = { account: '', speed: '', year: '', rep: '', result: '', kind: '' };

/** Tus partidas: cuentas, importar, lista con filtros y dónde se salió del libro cada una. */
export function Games({ onOpenAt }: { onOpenAt: (repertoireId: string, epd: string) => void }) {
  const online = useOnline();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [games, setGames] = useState<StoredGame[] | null>(null);
  const [reps, setReps] = useState<RepertoireSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<(ImportResult & { from: string }) | null>(null);
  const [pick, setPick] = useState<{ parsed: ParsedGame[] } | null>(null);
  const [filters, setFilters] = useState<Filters>(ALL);
  const [shown, setShown] = useState(100);
  const [toReview, setToReview] = useState(() => { try { return localStorage.getItem(TO_REVIEW_KEY) !== '0'; } catch { return true; } });

  const refresh = useCallback(async () => {
    try {
      const [a, g, r] = await Promise.all([listAccounts(), listGames(), listRepertoires()]);
      setAccounts(a); setGames(g); setReps(r);
    } catch (e) { setError(msg(e)); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const identities = useMemo(() => (accounts ?? []).map((a) => a.value), [accounts]);
  const repName = useMemo(() => new Map(reps.map((r) => [r.id, r.name])), [reps]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setError(null);
    try { await fn(); await refresh(); } catch (e) { setError(msg(e)); } finally { setBusy(null); }
  }

  async function doImport(parsed: ParsedGame[], ids: string[], source: 'pgn' | 'lichess', from: string) {
    const loaded = await loadAllRepertoires(reps);
    const r = await importGames(parsed, ids, loaded, { source, toReview });
    setLast({ ...r, from });
  }

  function onFile(file: File) {
    run('Leyendo el PGN…', async () => {
      const parsed = parseGames(await file.text());
      if (!parsed.length) throw new Error('El archivo no tiene partidas.');
      // Si ninguna partida es tuya según tus nombres, se pregunta cuál eres.
      const known = parsed.some((g) => identities.some((id) => [g.white, g.black].some((n) => n.toLowerCase() === id.toLowerCase())));
      if (!known) { setPick({ parsed }); return; }
      setBusy('Importando…');
      await doImport(parsed, identities, 'pgn', file.name);
    });
  }

  function syncLichess(a: Account) {
    run(`Descargando de Lichess (${a.value})…`, async () => {
      const since = a.synced_at ? new Date(a.synced_at) : undefined;
      const text = await fetchLichessGames(a.value, {
        since, max: since ? undefined : FIRST_SYNC_MAX,
        onProgress: (n) => setBusy(`Descargando de Lichess (${a.value}): ${n} partidas…`),
      });
      const parsed = parseGames(text);
      setBusy('Importando…');
      await doImport(parsed, [a.value], 'lichess', `Lichess (${a.value})`);
      const newest = parsed.map((g) => g.playedAt).filter(Boolean).sort().pop();
      if (newest) await supabase!.from('player_accounts').update({ synced_at: newest }).eq('kind', 'lichess').eq('value', a.value);
    });
  }

  const years = useMemo(() => [...new Set((games ?? []).map((g) => g.played_at?.slice(0, 4)).filter(Boolean) as string[])].sort().reverse(), [games]);
  const speeds = useMemo(() => [...new Set((games ?? []).map((g) => g.speed).filter(Boolean) as Speed[])], [games]);
  const gameAccounts = useMemo(() => [...new Set((games ?? []).map((g) => g.account).filter(Boolean) as string[])], [games]);

  const filtered = useMemo(() => (games ?? []).filter((g) =>
    (!filters.account || g.account === filters.account) &&
    (!filters.speed || g.speed === filters.speed) &&
    (!filters.year || g.played_at?.startsWith(filters.year)) &&
    (!filters.rep || (filters.rep === '-' ? !g.deviation : g.deviation?.repertoire_id === filters.rep)) &&
    (!filters.result || (g.user_color && outcome(g.result ?? undefined, g.user_color) === filters.result)) &&
    (!filters.kind || g.deviation?.kind === filters.kind)), [games, filters]);

  const sum = useMemo(() => {
    const s = { win: 0, draw: 0, loss: 0, mine: 0, gap: 0, end: 0, inside: 0 };
    for (const g of filtered) {
      const o = g.user_color && outcome(g.result ?? undefined, g.user_color);
      if (o) s[o]++;
      if (g.deviation) s[g.deviation.kind]++;
    }
    return s;
  }, [filtered]);

  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLSelectElement>) => { setFilters({ ...filters, [k]: e.target.value }); setShown(100); };
  const offline = online ? undefined : NEEDS_ONLINE;

  return (
    <section className="games">
      <h2>Partidas</h2>

      <div className="games-accounts">
        <h3>Tus cuentas y nombres</h3>
        <p className="muted">Sirven para saber qué partidas son tuyas y con qué color jugaste: tu usuario de Lichess y el nombre con el que sales en tus PGN (por ejemplo "Apellidos, Nombre").</p>
        <ul className="chips">
          {(accounts ?? []).map((a) => (
            <li key={a.kind + a.value} className="chip">
              <span className="muted">{a.kind === 'lichess' ? 'Lichess' : 'Nombre'}</span> {a.value}
              {a.kind === 'lichess' && (
                <button disabled={!online || !!busy} title={offline ?? (a.synced_at ? `Última descarga hasta ${new Date(a.synced_at).toLocaleString('es-ES')}` : `Primera descarga: las últimas ${FIRST_SYNC_MAX}`)} onClick={() => syncLichess(a)}>
                  ⟳ {a.synced_at ? 'Actualizar' : 'Descargar partidas'}
                </button>
              )}
              <button className="link" disabled={!online} title={offline ?? 'Quitar'} onClick={() => run('Quitando…', () => removeAccount(a.kind, a.value))}>quitar</button>
            </li>
          ))}
        </ul>
        <AddAccount disabled={!online || !!busy} onAdd={(k, v) => run('Guardando…', () => addAccount(k, v))} />
      </div>

      <div className="games-actions">
        <label className={`button primary${!online || busy ? ' disabled' : ''}`} title={offline}>
          Subir PGN
          <input type="file" accept=".pgn,text/plain" hidden disabled={!online || !!busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        </label>
        <label className="muted"><input type="checkbox" checked={toReview} onChange={(e) => { setToReview(e.target.checked); try { localStorage.setItem(TO_REVIEW_KEY, e.target.checked ? '1' : '0'); } catch { /* */ } }} /> Si te saliste del libro, que esa posición vuelva al repaso</label>
        <button disabled={!online || !!busy || !games?.length} title={offline ?? 'Tras cambiar tus repertorios, vuelve a mirar dónde se sale cada partida'}
          onClick={() => run('Recalculando…', async () => recomputeDeviations(await loadAllRepertoires(reps), (d, t) => setBusy(`Recalculando… ${d}/${t}`)))}>
          Recalcular con mis repertorios
        </button>
      </div>

      {busy && <p className="muted">{busy}</p>}
      {error && <p className="error">{error}</p>}
      {last && !busy && (
        <p className="ok">
          {last.from}: {last.added} {last.added === 1 ? 'partida nueva' : 'partidas nuevas'}
          {last.duplicates > 0 && ` · ${last.duplicates} ya estaban`}
          {last.notMine > 0 && ` · ${last.notMine} no eran tuyas (revisa tus nombres)`}
          {` · ${last.withRepertoire} con repertorio`}
          {last.toReview > 0 && ` · ${last.toReview} ${last.toReview === 1 ? "posición vuelve" : "posiciones vuelven"} al repaso`}
        </p>
      )}

      {games && games.length > 0 && (
        <>
          <div className="games-filters">
            <select value={filters.account} onChange={set('account')}><option value="">Todas las cuentas</option>{gameAccounts.map((a) => <option key={a}>{a}</option>)}</select>
            <select value={filters.speed} onChange={set('speed')}><option value="">Todos los ritmos</option>{speeds.map((s) => <option key={s} value={s}>{SPEED_LABEL[s]}</option>)}</select>
            <select value={filters.year} onChange={set('year')}><option value="">Todos los años</option>{years.map((y) => <option key={y}>{y}</option>)}</select>
            <select value={filters.rep} onChange={set('rep')}><option value="">Todos los repertorios</option>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}<option value="-">Sin repertorio</option></select>
            <select value={filters.result} onChange={set('result')}><option value="">Todos los resultados</option>{(['win', 'draw', 'loss'] as const).map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}</select>
            <select value={filters.kind} onChange={set('kind')}><option value="">Toda salida del libro</option>{(['mine', 'gap', 'end', 'inside'] as const).map((k) => <option key={k} value={k}>{KIND_TEXT[k]}</option>)}</select>
            {JSON.stringify(filters) !== JSON.stringify(ALL) && <button className="link" onClick={() => setFilters(ALL)}>quitar filtros</button>}
          </div>
          <p className="games-summary">
            <strong>{filtered.length}</strong> partidas · <span className="ok">+{sum.win}</span> ={sum.draw} <span className="error">−{sum.loss}</span>
            {' · '}te saliste {sum.mine} · se salió el rival {sum.gap} · fin de preparación {sum.end} · dentro del libro {sum.inside}
          </p>
          <ul className="games-list">
            {filtered.slice(0, shown).map((g) => {
              const o = g.user_color ? outcome(g.result ?? undefined, g.user_color) : undefined;
              const d = g.deviation;
              return (
                <li key={g.id} className="game-row">
                  <span className="muted">{g.played_at ?? 'sin fecha'}</span>
                  <span className={`badge ${g.user_color ?? ''}`}>{g.user_color === 'white' ? 'B' : g.user_color === 'black' ? 'N' : '?'}</span>
                  <span className="game-opp">{g.opponent ?? '?'}{g.opponent_elo ? ` (${g.opponent_elo})` : ''}</span>
                  <span className="muted">{g.speed ? SPEED_LABEL[g.speed] : ''}</span>
                  <span className={o === 'win' ? 'ok' : o === 'loss' ? 'error' : 'muted'}>{o ? OUTCOME_LABEL[o] : g.result ?? ''}</span>
                  <span className="muted">{d ? repName.get(d.repertoire_id) : ''}</span>
                  <span className={`game-dev ${d?.kind ?? ''}`}>{deviationText(d)}</span>
                  {d && repName.has(d.repertoire_id) && <button className="link" onClick={() => onOpenAt(d.repertoire_id, d.epd)}>ver en el repertorio</button>}
                  {g.source === 'lichess' && g.source_id && <a className="muted" href={`https://lichess.org/${g.source_id}`} target="_blank" rel="noreferrer">Lichess ↗</a>}
                </li>
              );
            })}
          </ul>
          {filtered.length > shown && <button onClick={() => setShown(shown + 200)}>Ver más ({filtered.length - shown})</button>}
        </>
      )}
      {games && games.length === 0 && !busy && <p className="muted">Aún no tienes partidas. Añade tu usuario de Lichess y pulsa "Descargar partidas", o sube un PGN.</p>}

      {pick && (
        <PickNames parsed={pick.parsed} onClose={() => setPick(null)} onPick={(names) => {
          const parsed = pick.parsed;
          setPick(null);
          run('Importando…', async () => {
            for (const n of names) await addAccount('name', n);
            await doImport(parsed, [...identities, ...names], 'pgn', 'PGN');
          });
        }} />
      )}
    </section>
  );
}

function AddAccount({ disabled, onAdd }: { disabled: boolean; onAdd: (k: Account['kind'], v: string) => void }) {
  const [kind, setKind] = useState<Account['kind']>('lichess');
  const [value, setValue] = useState('');
  return (
    <form className="add-account" onSubmit={(e) => { e.preventDefault(); if (value.trim()) { onAdd(kind, value); setValue(''); } }}>
      <select value={kind} onChange={(e) => setKind(e.target.value as Account['kind'])}>
        <option value="lichess">Usuario de Lichess</option>
        <option value="name">Nombre en mis PGN</option>
      </select>
      <input value={value} placeholder={kind === 'lichess' ? 'tu_usuario' : 'Apellidos, Nombre'} onChange={(e) => setValue(e.target.value)} />
      <button type="submit" disabled={disabled || !value.trim()}>Añadir</button>
    </form>
  );
}

function PickNames({ parsed, onClose, onPick }: { parsed: ParsedGame[]; onClose: () => void; onPick: (names: string[]) => void }) {
  const names = useMemo(() => playerNames(parsed).slice(0, 12), [parsed]);
  const [chosen, setChosen] = useState<string[]>(names[0] ? [names[0].name] : []);
  return (
    <Modal title="¿Cuál eres tú?" onClose={onClose} footer={<>
      <button onClick={onClose}>Cancelar</button>
      <button className="primary" disabled={!chosen.length} onClick={() => onPick(chosen)}>Importar</button>
    </>}>
      <p>En este PGN ({parsed.length} partidas) no aparece ninguno de tus nombres. Marca con qué nombre sales tú; se guardará para las próximas veces.</p>
      <ul className="pick-names">
        {names.map((n) => (
          <li key={n.name}><label>
            <input type="checkbox" checked={chosen.includes(n.name)} onChange={(e) => setChosen(e.target.checked ? [...chosen, n.name] : chosen.filter((c) => c !== n.name))} />
            {' '}{n.name} <span className="muted">({n.count} partidas)</span>
          </label></li>
        ))}
      </ul>
    </Modal>
  );
}

const msg = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));
