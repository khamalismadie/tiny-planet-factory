// Lightweight procedural Web Audio synthesizer — zero external audio files.
// Lazy-imported after user interaction so the main bundle stays under budget.

export type SfxKind = 'terrain' | 'geography' | 'water' | 'vegetation' | 'wildlife' | 'undo' | 'click' | 'celebrate';

const MUTE_KEY = 'tpf.sfx.muted';

let ctx: AudioContext | null = null;
let muted = false;

try {
  muted = localStorage.getItem(MUTE_KEY) === '1';
} catch {
  muted = false;
}

function getContext(): AudioContext | null {
  if (muted) return null;
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx;
}

function tone(
  audio: AudioContext,
  freqStart: number,
  freqEnd: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'triangle',
  delay = 0,
): void {
  const now = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function isSfxMuted(): boolean {
  return muted;
}

export function setSfxMuted(next: boolean): void {
  muted = next;
  try {
    localStorage.setItem(MUTE_KEY, next ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function playSfx(kind: SfxKind): void {
  const audio = getContext();
  if (!audio) return;
  switch (kind) {
    case 'terrain':
      tone(audio, 190, 125, 0.14, 0.11, 'triangle');
      break;
    case 'geography':
      tone(audio, 150, 92, 0.18, 0.13, 'triangle');
      tone(audio, 220, 180, 0.1, 0.04, 'sine', 0.02);
      break;
    case 'water':
      tone(audio, 420, 620, 0.14, 0.08, 'sine');
      tone(audio, 560, 760, 0.12, 0.05, 'sine', 0.05);
      break;
    case 'vegetation':
      tone(audio, 340, 440, 0.12, 0.08, 'triangle');
      tone(audio, 520, 660, 0.11, 0.05, 'sine', 0.04);
      break;
    case 'wildlife':
      tone(audio, 480, 720, 0.1, 0.07, 'sine');
      tone(audio, 720, 620, 0.09, 0.05, 'sine', 0.06);
      break;
    case 'undo':
      tone(audio, 320, 190, 0.12, 0.08, 'triangle');
      break;
    case 'click':
      tone(audio, 520, 440, 0.055, 0.045, 'triangle');
      break;
    case 'celebrate':
      tone(audio, 523.25, 523.25, 0.22, 0.08, 'triangle', 0);
      tone(audio, 659.25, 659.25, 0.24, 0.08, 'triangle', 0.08);
      tone(audio, 783.99, 783.99, 0.36, 0.09, 'sine', 0.16);
      break;
  }
}
