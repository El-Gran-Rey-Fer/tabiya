import { useTranslation } from 'react-i18next';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from './Modal';
import { parseGames, playerNames, speedLabel, type ParsedGame, type Speed } from '../lib/games';
import i18n from '../i18n';
import {
  addAccount, DEFAULT_LICHESS, fetchLichessGames, type LichessOptions, importGames, listAccounts, removeAccount, usePositionsProgress,
  type Account, type ImportResult,
} from '../lib/gamesStore';
import { supabase } from '../lib/supabase';
import { needsOnline, useOnline } from '../lib/useOnline';
import { fmtSan } from '../lib/notation';
import { onSettingsPulled, readSetting, saveSetting } from '../lib/settingsSync';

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

/** Cuentas y partidas (en Ajustes): conectar cuentas, descargar de Lichess y subir PGN. Las partidas ya no se listan. */
export function Cuentas() {
  const { t } = useTranslation();
  const online = useOnline();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<(ImportResult & { from: string }) | null>(null);
  const [pick, setPick] = useState<{ parsed: ParsedGame[] } | null>(null);
  const [dlFor, setDlFor] = useState<Account | null>(null);
  const [toReview, setToReview] = useState(() => readSetting('tabiya-desviaciones-al-repaso') !== '0');
  useEffect(() => onSettingsPulled(() => setToReview(readSetting('tabiya-desviaciones-al-repaso') !== '0')), []);

  const refresh = async () => {
    try { setAccounts(await listAccounts()); } catch (e) { setError(msg(e)); }
  };
  useEffect(() => { void refresh(); }, []);

  // Mientras se rellenan las posiciones de las partidas antiguas se enseña el aviso.
  const fill = usePositionsProgress();

  const identities = useMemo(() => (accounts ?? []).map((a) => a.value), [accounts]);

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

  const offline = online ? undefined : needsOnline();

  return (
    <div className="games">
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
    </div>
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
