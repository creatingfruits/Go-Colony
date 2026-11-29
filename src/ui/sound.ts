/** Avisos sonoros simples (sem arquivos de áudio). Só tocam depois do primeiro toque do jogador. */
let ctx: AudioContext | null = null;
let muted = false;
try {
  muted = localStorage.getItem('colony-mute') === '1';
} catch {
  /* sem armazenamento: segue com som */
}

export function unlockSound(): void {
  if (ctx) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AC) ctx = new AC();
  } catch {
    ctx = null;
  }
}

export const isMuted = (): boolean => muted;

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem('colony-mute', m ? '1' : '0');
  } catch {
    /* ignora */
  }
}

const SEQ: Record<string, Array<[number, number]>> = {
  warn: [[440, 0.16], [330, 0.2]],
  raid: [[520, 0.14], [390, 0.14], [520, 0.14], [390, 0.2]],
  good: [[520, 0.1], [660, 0.14]],
};

export function beep(kind: 'warn' | 'raid' | 'good'): void {
  if (muted || !ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  let t = ctx.currentTime;
  for (const [f, d] of SEQ[kind]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = kind === 'raid' ? 'sawtooth' : 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + d + 0.02);
    t += d;
  }
}
