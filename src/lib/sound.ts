import { useSyncExternalStore } from 'react';

// Sonidos de la app, generados con Web Audio: sin archivos (nada que descargar
// ni licencias de terceros). Se pueden silenciar en Ajustes; se guarda en este
// dispositivo.

export type SoundKind = 'move' | 'capture' | 'check' | 'correct' | 'wrong';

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
function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  // Los navegadores arrancan el audio parado hasta que tocas algo: se reanuda en cada sonido.
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Golpe de madera: un ruido corto filtrado y un tono grave que se apaga deprisa. */
function knock(a: AudioContext, t: number, { freq, gain, len }: { freq: number; gain: number; len: number }) {
  const noise = a.createBuffer(1, Math.ceil(a.sampleRate * len), a.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
  const src = a.createBufferSource();
  src.buffer = noise;
  const band = a.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = freq * 6;
  band.Q.value = 1.2;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(band).connect(g).connect(a.destination);
  src.start(t);

  const osc = a.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + len);
  const og = a.createGain();
  og.gain.setValueAtTime(gain * 0.8, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + len);
  osc.connect(og).connect(a.destination);
  osc.start(t);
  osc.stop(t + len);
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
    case 'move': knock(a, t, { freq: 220, gain: 0.35, len: 0.07 }); break;
    case 'capture': knock(a, t, { freq: 160, gain: 0.5, len: 0.1 }); knock(a, t + 0.03, { freq: 260, gain: 0.25, len: 0.06 }); break;
    case 'check': knock(a, t, { freq: 220, gain: 0.35, len: 0.07 }); tone(a, t + 0.04, 880, 0.12, 'triangle', 0.08); break;
    // Acierto: dos notas que suben (mi y la). Fallo: dos que bajan, graves y suaves.
    case 'correct': tone(a, t + 0.08, 659, 0.12, 'sine', 0.12); tone(a, t + 0.18, 880, 0.18, 'sine', 0.12); break;
    case 'wrong': tone(a, t + 0.05, 220, 0.16, 'triangle', 0.14); tone(a, t + 0.17, 175, 0.24, 'triangle', 0.14); break;
  }
}

/** Qué sonido toca tras una jugada: captura si hay una pieza menos, jaque si lo hay. */
export function moveSound(prevFen: string, fen: string, check: boolean): SoundKind {
  if (check) return 'check';
  const pieces = (f: string) => f.split(' ')[0].replace(/[^a-zA-Z]/g, '').length;
  return pieces(fen) < pieces(prevFen) ? 'capture' : 'move';
}
