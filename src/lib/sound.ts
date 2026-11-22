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

/**
 * Pieza de mármol que choca contra el tablero, en tres capas:
 * - el chasquido del contacto: ruido de 3 ms, solo agudos;
 * - el cuerpo de la piedra: parciales inarmónicos que se apagan deprisa;
 * - el tablero: un golpe grave y apagado.
 * Cada golpe varía un poco de tono para que no suene a máquina.
 */
const STONE = [1, 2.32, 4.25, 6.63]; // proporciones de los modos de una piedra (inarmónicas)
function marble(a: AudioContext, t: number, { pitch = 1, gain = 1 }: { pitch?: number; gain?: number } = {}) {
  const jitter = 1 + (Math.random() - 0.5) * 0.08;
  const base = 1150 * pitch * jitter;
  const out = a.createGain();
  out.gain.value = 0.55 * gain;
  out.connect(a.destination);

  // Chasquido
  const len = Math.ceil(a.sampleRate * 0.004);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const click = a.createBufferSource();
  click.buffer = buf;
  const hp = a.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 3500;
  const cg = a.createGain();
  cg.gain.value = 0.9;
  click.connect(hp).connect(cg).connect(out);
  click.start(t);

  // Cuerpo de piedra
  STONE.forEach((ratio, i) => {
    const osc = a.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = base * ratio;
    const g = a.createGain();
    const peak = 0.32 / (i + 1);
    const decay = 0.07 / (1 + i * 0.6); // los agudos se apagan antes
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.01);
  });

  // Tablero
  const thud = a.createOscillator();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(170 * jitter, t);
  thud.frequency.exponentialRampToValueAtTime(110, t + 0.06);
  const tg = a.createGain();
  tg.gain.setValueAtTime(0.45, t);
  tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  thud.connect(tg).connect(out);
  thud.start(t);
  thud.stop(t + 0.08);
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
    case 'move': marble(a, t); break;
    // Captura: la pieza golpea a la otra (más agudo y flojo) y luego se apoya, más fuerte.
    case 'capture': marble(a, t, { pitch: 1.35, gain: 0.55 }); marble(a, t + 0.045, { pitch: 0.92, gain: 1.15 }); break;
    // Jaque: el golpe normal, un poco más firme y grave; sin pitidos.
    case 'check': marble(a, t, { pitch: 0.85, gain: 1.25 }); break;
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
