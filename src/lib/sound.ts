import { useSyncExternalStore } from 'react';

// Sonidos de la app. Jugada, captura y enroque: grabaciones de PyChess (GPL 3.0,
// ver public/sounds/CREDITOS.md). Acierto y fallo: notas generadas con Web Audio.
// Se pueden silenciar en Ajustes; se guarda en este dispositivo.

export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'correct' | 'wrong';

// Dos grabaciones de jugada y dos de captura: se alternan al azar para que no suene siempre igual.
const FILES: Record<'move' | 'capture' | 'castle', string[]> = {
  move: ['/sounds/move-1.wav', '/sounds/move-2.wav'],
  capture: ['/sounds/capture-1.wav', '/sounds/capture-2.wav'],
  castle: ['/sounds/castle.wav'],
};
const buffers = new Map<string, AudioBuffer>();
let loading: Promise<void> | null = null;

/** Descarga y prepara las grabaciones (una vez). */
export function preloadSounds() {
  const a = audio(false);
  if (!a || loading) return;
  loading = Promise.all(Object.values(FILES).flat().map(async (url) => {
    try {
      const res = await fetch(url);
      buffers.set(url, await a.decodeAudioData(await res.arrayBuffer()));
    } catch { /* sin ese sonido: no pasa nada */ }
  })).then(() => {});
}

function sample(a: AudioContext, kind: 'move' | 'capture' | 'castle', t: number, gain = 1) {
  const list = FILES[kind];
  const buf = buffers.get(list[Math.floor(Math.random() * list.length)]);
  if (!buf) { preloadSounds(); return; }
  const src = a.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = 1 + (Math.random() - 0.5) * 0.06; // un pelín distinto cada vez
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(g).connect(a.destination);
  src.start(t);
}

const KEY = 'tabiya-sonido';
const listeners = new Set<() => void>();

function read(): boolean {
  try { return localStorage.getItem(KEY) !== '0'; } catch { return true; }
}
let enabled = read();

export function setSoundEnabled(on: boolean) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* vale para esta sesión */ }
  enabled = on;
  listeners.forEach((l) => l());
  if (on) play('move'); // para oír cómo suena
}

export function useSoundEnabled(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => enabled);
  return [on, setSoundEnabled];
}

let ctx: AudioContext | null = null;
function audio(resume = true): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  // Los navegadores arrancan el audio parado hasta que tocas algo: se reanuda en cada sonido.
  if (resume && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Nota suave (para acierto y fallo). */
function tone(a: AudioContext, t: number, freq: number, len: number, type: OscillatorType, gain: number) {
  const osc = a.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + len + 0.02);
}

export function play(kind: SoundKind) {
  if (!enabled) return;
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.01;
  switch (kind) {
    case 'move': sample(a, 'move', t); break;
    case 'capture': sample(a, 'capture', t); break;
    case 'castle': sample(a, 'castle', t); break;
    // Jaque: el sonido de una jugada normal, sin "bombo".
    case 'check': sample(a, 'move', t, 1.15); break;
    // Acierto: dos notas que suben (mi y la). Fallo: dos que bajan, graves y suaves.
    case 'correct': tone(a, t + 0.08, 659, 0.12, 'sine', 0.12); tone(a, t + 0.18, 880, 0.18, 'sine', 0.12); break;
    case 'wrong': tone(a, t + 0.05, 220, 0.16, 'triangle', 0.14); tone(a, t + 0.17, 175, 0.24, 'triangle', 0.14); break;
  }
}

/** Qué sonido toca tras una jugada: jaque, captura (una pieza menos), enroque (el rey se mueve dos columnas o a su torre) o jugada. */
export function moveSound(prevFen: string, fen: string, check: boolean, lastMove?: [string, string]): SoundKind {
  if (check) return 'check';
  const pieces = (f: string) => f.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
  if (pieces(fen) < pieces(prevFen)) return 'capture';
  if (lastMove && isCastle(prevFen, lastMove)) return 'castle';
  return 'move';
}

function pieceAt(fen: string, sq: string): string | undefined {
  const rows = fen.split(' ')[0].split('/');
  const row = rows[8 - Number(sq[1])];
  if (!row) return undefined;
  let file = 0;
  for (const ch of row) {
    if (/\d/.test(ch)) file += Number(ch);
    else { if (file === sq.charCodeAt(0) - 97) return ch; file++; }
  }
  return undefined;
}

function isCastle(prevFen: string, [orig, dest]: [string, string]) {
  const p = pieceAt(prevFen, orig);
  if (p !== 'K' && p !== 'k') return false;
  const target = pieceAt(prevFen, dest);
  return Math.abs(orig.charCodeAt(0) - dest.charCodeAt(0)) >= 2 || target === (p === 'K' ? 'R' : 'r');
}
