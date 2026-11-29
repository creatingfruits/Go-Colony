import type { FxEvent } from '../sim/game';
import { onSettings, setSetting, settings } from './settings';

/**
 * Áudio 100% sintetizado (sem arquivos): efeitos sonoros, música procedural que muda com a hora,
 * a estação, o subsolo e as invasões, e sons ambientes (vento, chuva, grilos, pássaros, gotas).
 * Os volumes vêm de `settings` (mestre, música, efeitos, ambiente).
 */

export type MusicMode = 'day' | 'autumn' | 'winter' | 'night' | 'cave' | 'danger';

export interface AudioState {
  raid: boolean;
  cave: boolean;
  night: boolean;
  /** 0 primavera, 1 verão, 2 outono, 3 inverno. */
  season: number;
  weather: 'clear' | 'rain' | 'snow';
}

/** Escolhe o clima musical: perigo > subsolo > noite > estação. */
export function pickMusicMode(s: AudioState): MusicMode {
  if (s.raid) return 'danger';
  if (s.cave) return 'cave';
  if (s.night) return 'night';
  return s.season === 3 ? 'winter' : s.season === 2 ? 'autumn' : 'day';
}

export type SfxName =
  | 'click' | 'chop' | 'pick' | 'plant' | 'hammer' | 'smelt' | 'water' | 'treefall' | 'rockbreak'
  | 'pickup' | 'deliver' | 'built' | 'hit' | 'hitfoe' | 'death' | 'shot' | 'crash'
  | 'spell_fire' | 'spell_ice' | 'spell_storm' | 'spell_nature' | 'spell_light' | 'spell_shadow'
  | 'heal' | 'buff' | 'summon' | 'shift' | 'warn' | 'raid' | 'good';

/** Qual som cada efeito visual da simulação toca (e onde). */
export function sfxForFx(e: FxEvent): { name: SfxName; x: number; y: number } | null {
  const at = (name: SfxName) => ({ name, x: e.x, y: e.y });
  switch (e.k) {
    case 'hit':
      return at(e.mat === 'wood' ? 'chop' : e.mat === 'stone' ? 'pick' : e.mat === 'plant' ? 'plant' : e.mat === 'water' ? 'water' : e.mat === 'smelt' ? 'smelt' : 'hammer');
    case 'break':
      return at(e.mat === 'wood' ? 'treefall' : 'rockbreak');
    case 'gain':
      return at('pickup');
    case 'deliver':
      return at('deliver');
    case 'built':
      return at('built');
    case 'damage':
      return at(e.foe ? 'hitfoe' : 'hit');
    case 'death':
      return at('death');
    case 'shot':
      return at('shot');
    case 'crash':
      return at('crash');
    case 'spell':
      if (e.kind === 'heal') return at('heal');
      if (e.kind === 'buff') return at('buff');
      if (e.kind === 'summon' || e.kind === 'raise') return at('summon');
      if (e.kind === 'shift') return at('shift');
      if (e.kind === 'aoe' && e.r === undefined) return null;
      return at((`spell_${['fire', 'ice', 'storm', 'nature', 'light', 'shadow'].includes(e.el) ? e.el : 'light'}`) as SfxName);
    default:
      return null;
  }
}

/** Volume de um som a `dist` tiles do centro da tela (0 = sem som, fora de alcance). */
export function distanceGain(dist: number): number {
  if (dist >= 34) return 0;
  return Math.max(0, 1 - dist / 34) ** 1.4;
}

// ------------------------------------------------------------------ motor

let ac: AudioContext | null = null;
let master: GainNode;
let musicBus: GainNode;
let sfxBus: GainNode;
let ambBus: GainNode;
let reverb: ConvolverNode;
let reverbSend: GainNode;
let noiseBuf: AudioBuffer;
let state: AudioState = { raid: false, cave: false, night: false, season: 0, weather: 'clear' };
let lastMode: MusicMode | null = null;
let nextBar = 0;
const lastPlayed = new Map<string, number>();

const midi = (n: number): number => 440 * 2 ** ((n - 69) / 12);

export function unlockSound(): void {
  if (ac) {
    if (ac.state === 'suspended') void ac.resume();
    return;
  }
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    buildGraph(ac);
    applyVolumes();
    startAmbient();
    setInterval(schedulerTick, 300);
    document.addEventListener('visibilitychange', () => {
      if (!ac) return;
      if (document.hidden) void ac.suspend();
      else void ac.resume();
    });
  } catch {
    ac = null;
  }
}

function buildGraph(c: AudioContext): void {
  master = c.createGain();
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  master.connect(comp).connect(c.destination);
  musicBus = c.createGain();
  sfxBus = c.createGain();
  ambBus = c.createGain();
  musicBus.connect(master);
  sfxBus.connect(master);
  ambBus.connect(master);
  // Ruído branco em loop (base de vento, chuva, percussão).
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // Reverberação sintética (cauda de ruído decrescente).
  reverb = c.createConvolver();
  const len = Math.floor(c.sampleRate * 2.6);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
  }
  reverb.buffer = ir;
  reverbSend = c.createGain();
  reverbSend.gain.value = 0.38;
  reverbSend.connect(reverb).connect(musicBus);
}

export function applyVolumes(): void {
  if (!ac) return;
  const t = ac.currentTime;
  const m = settings.muted ? 0 : settings.master;
  master.gain.setTargetAtTime(m, t, 0.05);
  musicBus.gain.setTargetAtTime(settings.music * 0.9, t, 0.1);
  sfxBus.gain.setTargetAtTime(settings.sfx, t, 0.05);
  ambBus.gain.setTargetAtTime(settings.ambient * 0.8, t, 0.2);
}
onSettings(applyVolumes);

export const isMuted = (): boolean => settings.muted;
export function setMuted(m: boolean): void {
  setSetting('muted', m);
}

// ------------------------------------------------------------------ síntese básica

interface ToneOpts {
  type?: OscillatorType;
  vol?: number;
  slideTo?: number;
  attack?: number;
  delay?: number;
  pan?: number;
}

function tone(freq: number, dur: number, o: ToneOpts = {}, bus: AudioNode = sfxBus): void {
  if (!ac) return;
  const t0 = ac.currentTime + (o.delay ?? 0);
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slideTo), t0 + dur);
  const a = o.attack ?? 0.008;
  const v = o.vol ?? 0.15;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let out: AudioNode = g;
  osc.connect(g);
  if (o.pan) {
    const p = ac.createStereoPanner();
    p.pan.value = o.pan;
    g.connect(p);
    out = p;
  }
  out.connect(bus);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

interface NoiseOpts {
  vol?: number;
  type?: BiquadFilterType;
  freq?: number;
  freqTo?: number;
  q?: number;
  delay?: number;
  attack?: number;
  pan?: number;
}

function noise(dur: number, o: NoiseOpts = {}, bus: AudioNode = sfxBus): void {
  if (!ac) return;
  const t0 = ac.currentTime + (o.delay ?? 0);
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = o.type ?? 'lowpass';
  f.frequency.setValueAtTime(o.freq ?? 1000, t0);
  if (o.freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.freqTo), t0 + dur);
  f.Q.value = o.q ?? 0.8;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol ?? 0.15), t0 + (o.attack ?? 0.006));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g);
  let out: AudioNode = g;
  if (o.pan) {
    const p = ac.createStereoPanner();
    p.pan.value = o.pan;
    g.connect(p);
    out = p;
  }
  out.connect(bus);
  src.start(t0, Math.random() * 1.5);
  src.stop(t0 + dur + 0.05);
}

// ------------------------------------------------------------------ efeitos sonoros

const MIN_GAP: Partial<Record<SfxName, number>> = { chop: 0.12, pick: 0.12, hammer: 0.1, plant: 0.15, pickup: 0.08, hit: 0.07, hitfoe: 0.06, shot: 0.08, click: 0.03, smelt: 0.4, water: 0.15 };

const RECIPES: Record<SfxName, (v: number, p: number) => void> = {
  click: (v) => tone(900, 0.03, { type: 'square', vol: 0.05 * v }),
  chop: (v, p) => {
    noise(0.09, { type: 'lowpass', freq: 1200, freqTo: 300, vol: 0.2 * v, pan: p });
    tone(150, 0.1, { type: 'sine', vol: 0.18 * v, slideTo: 80, pan: p });
  },
  pick: (v, p) => {
    tone(1900 + Math.random() * 300, 0.07, { type: 'triangle', vol: 0.12 * v, pan: p });
    noise(0.04, { type: 'highpass', freq: 3000, vol: 0.12 * v, pan: p });
  },
  plant: (v, p) => noise(0.12, { type: 'bandpass', freq: 2400, q: 1.2, vol: 0.1 * v, attack: 0.03, pan: p }),
  hammer: (v, p) => {
    tone(240, 0.06, { type: 'square', vol: 0.1 * v, slideTo: 160, pan: p });
    noise(0.04, { type: 'bandpass', freq: 1800, vol: 0.12 * v, pan: p });
  },
  smelt: (v, p) => noise(0.35, { type: 'lowpass', freq: 600, freqTo: 250, vol: 0.06 * v, attack: 0.1, pan: p }),
  water: (v, p) => {
    noise(0.1, { type: 'bandpass', freq: 1400, q: 2, vol: 0.1 * v, pan: p });
    tone(620, 0.12, { type: 'sine', vol: 0.06 * v, slideTo: 980, pan: p });
  },
  treefall: (v, p) => {
    noise(0.7, { type: 'lowpass', freq: 700, freqTo: 120, vol: 0.28 * v, attack: 0.05, pan: p });
    tone(130, 0.6, { type: 'sine', vol: 0.2 * v, slideTo: 50, delay: 0.25, pan: p });
  },
  rockbreak: (v, p) => {
    noise(0.35, { type: 'lowpass', freq: 2200, freqTo: 300, vol: 0.28 * v, pan: p });
    tone(90, 0.3, { type: 'sine', vol: 0.2 * v, slideTo: 40, pan: p });
  },
  pickup: (v, p) => tone(880, 0.09, { type: 'sine', vol: 0.07 * v, slideTo: 1320, pan: p }),
  deliver: (v, p) => tone(520, 0.08, { type: 'triangle', vol: 0.08 * v, slideTo: 640, pan: p }),
  built: (v, p) => [523, 659, 784].forEach((f, i) => tone(f, 0.28, { type: 'triangle', vol: 0.11 * v, delay: i * 0.08, pan: p })),
  hit: (v, p) => {
    noise(0.08, { type: 'lowpass', freq: 800, vol: 0.2 * v, pan: p });
    tone(110, 0.1, { type: 'sine', vol: 0.18 * v, slideTo: 60, pan: p });
  },
  hitfoe: (v, p) => {
    noise(0.07, { type: 'lowpass', freq: 1400, vol: 0.18 * v, pan: p });
    tone(170, 0.08, { type: 'triangle', vol: 0.14 * v, slideTo: 90, pan: p });
  },
  death: (v, p) => tone(320, 0.45, { type: 'sawtooth', vol: 0.09 * v, slideTo: 70, pan: p }),
  shot: (v, p) => {
    noise(0.14, { type: 'highpass', freq: 1500, freqTo: 5000, vol: 0.1 * v, pan: p });
    tone(650, 0.09, { type: 'triangle', vol: 0.06 * v, slideTo: 320, pan: p });
  },
  crash: (v, p) => {
    noise(0.5, { type: 'lowpass', freq: 1600, freqTo: 200, vol: 0.3 * v, pan: p });
    tone(80, 0.4, { type: 'sine', vol: 0.22 * v, slideTo: 35, pan: p });
  },
  spell_fire: (v, p) => {
    noise(0.28, { type: 'bandpass', freq: 900, freqTo: 2600, q: 0.9, vol: 0.18 * v, pan: p });
    tone(300, 0.2, { type: 'sawtooth', vol: 0.06 * v, slideTo: 900, pan: p });
  },
  spell_ice: (v, p) => [2093, 2637, 3136].forEach((f, i) => tone(f, 0.22, { type: 'sine', vol: 0.06 * v, delay: i * 0.04, pan: p })),
  spell_storm: (v, p) => {
    noise(0.12, { type: 'highpass', freq: 2500, vol: 0.2 * v, pan: p });
    tone(180, 0.18, { type: 'square', vol: 0.07 * v, slideTo: 60, pan: p });
  },
  spell_nature: (v, p) => {
    noise(0.3, { type: 'bandpass', freq: 600, freqTo: 1200, q: 1, vol: 0.1 * v, attack: 0.08, pan: p });
    tone(520, 0.25, { type: 'sine', vol: 0.06 * v, slideTo: 760, pan: p });
  },
  spell_light: (v, p) => [1318, 1760].forEach((f, i) => tone(f, 0.3, { type: 'sine', vol: 0.07 * v, delay: i * 0.07, pan: p })),
  spell_shadow: (v, p) => {
    tone(140, 0.4, { type: 'sawtooth', vol: 0.07 * v, slideTo: 90, pan: p });
    tone(147, 0.4, { type: 'sawtooth', vol: 0.05 * v, slideTo: 95, pan: p });
  },
  heal: (v, p) => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { type: 'sine', vol: 0.07 * v, delay: i * 0.06, pan: p })),
  buff: (v, p) => [659, 880].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.07 * v, delay: i * 0.08, pan: p })),
  summon: (v, p) => {
    tone(110, 0.6, { type: 'sawtooth', vol: 0.08 * v, slideTo: 330, attack: 0.2, pan: p });
    noise(0.5, { type: 'bandpass', freq: 500, freqTo: 3000, q: 1.5, vol: 0.1 * v, attack: 0.2, pan: p });
  },
  shift: (v, p) => {
    noise(0.45, { type: 'bandpass', freq: 3000, freqTo: 400, q: 1, vol: 0.14 * v, pan: p });
    tone(220, 0.4, { type: 'triangle', vol: 0.08 * v, slideTo: 110, pan: p });
  },
  // Alarmes
  warn: (v) => [[440, 0], [330, 0.17]].forEach(([f, d]) => tone(f, 0.2, { type: 'triangle', vol: 0.14 * v, delay: d })),
  raid: (v) => [[520, 0], [390, 0.15], [520, 0.3], [390, 0.45]].forEach(([f, d]) => tone(f, 0.18, { type: 'sawtooth', vol: 0.12 * v, delay: d })),
  good: (v) => [[520, 0], [660, 0.1]].forEach(([f, d]) => tone(f, 0.14, { type: 'triangle', vol: 0.12 * v, delay: d })),
};

/** Toca um efeito (com limite de repetição). `pan` de -1 a 1; `vol` de 0 a 1. */
export function sfx(name: SfxName, vol = 1, pan = 0): void {
  if (!ac || settings.muted || settings.sfx <= 0.001 || vol <= 0.02) return;
  const now = ac.currentTime;
  const gap = MIN_GAP[name] ?? 0.05;
  if (now - (lastPlayed.get(name) ?? -9) < gap) return;
  lastPlayed.set(name, now);
  RECIPES[name](Math.min(1, vol), Math.max(-0.8, Math.min(0.8, pan)));
}

/** Compatível com os avisos antigos (alarme de invasão, viajante...). */
export function beep(kind: 'warn' | 'raid' | 'good'): void {
  sfx(kind, 1, 0);
}

/** Toca os efeitos da simulação, mais fracos conforme a distância ao centro da tela. */
export function playFx(events: FxEvent[], cam: { x: number; y: number; cave: boolean }): void {
  if (!ac || settings.muted) return;
  for (const e of events) {
    const s = sfxForFx(e);
    if (!s) continue;
    if (e.x >= 192 !== cam.cave) continue; // outro andar: não se ouve
    const dx = e.x - cam.x;
    const g = distanceGain(Math.hypot(dx, e.y - cam.y));
    if (g > 0) sfx(s.name, g, Math.max(-1, Math.min(1, dx / 22)));
  }
}

// ------------------------------------------------------------------ música

type Chord = [number, number[]];
const PROG: Record<MusicMode, Chord[]> = {
  day: [[48, [0, 4, 7, 11]], [45, [0, 3, 7, 10]], [41, [0, 4, 7, 11]], [43, [0, 4, 7]]],
  autumn: [[50, [0, 3, 7, 10]], [46, [0, 4, 7, 11]], [53, [0, 4, 7]], [48, [0, 4, 7, 10]]],
  winter: [[45, [0, 3, 7]], [41, [0, 4, 7]], [48, [0, 4, 7]], [43, [0, 4, 7]]],
  night: [[45, [0, 3, 7, 10]], [41, [0, 4, 7, 11]], [43, [0, 4, 7]], [40, [0, 3, 7, 10]]],
  cave: [[38, [0, 7]], [38, [0, 7, 13]], [36, [0, 7]], [38, [0, 6, 7]]],
  danger: [[45, [0, 3, 7]], [41, [0, 4, 7]], [43, [0, 4, 7]], [40, [0, 3, 7]]],
};
const BAR: Record<MusicMode, number> = { day: 6, autumn: 6.5, winter: 8, night: 8, cave: 7, danger: 3 };
const PENT_MAJ = [0, 2, 4, 7, 9];
const PENT_MIN = [0, 3, 5, 7, 10];
let barIndex = 0;

export const musicModeNow = (): MusicMode => pickMusicMode(state);

function pad(freq: number, t0: number, dur: number, mode: MusicMode): void {
  if (!ac) return;
  const dangerous = mode === 'danger';
  const cutoff = { day: 1500, autumn: 1100, winter: 1000, night: 700, cave: 450, danger: 1000 }[mode];
  const f = ac.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  const g = ac.createGain();
  const att = dangerous ? 0.12 : 1.4;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(dangerous ? 0.05 : 0.045, t0 + att);
  g.gain.setValueAtTime(dangerous ? 0.05 : 0.045, t0 + dur - 0.1);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur + (dangerous ? 0.4 : 2.2));
  f.connect(g);
  g.connect(musicBus);
  g.connect(reverbSend);
  for (const det of [-5, 4]) {
    const o = ac.createOscillator();
    o.type = dangerous ? 'sawtooth' : mode === 'cave' ? 'sine' : 'triangle';
    o.frequency.value = freq;
    o.detune.value = det;
    o.connect(f);
    o.start(t0);
    o.stop(t0 + dur + (dangerous ? 0.5 : 2.4));
  }
}

function pluck(freq: number, t0: number, vol: number, bell: boolean): void {
  if (!ac) return;
  const g = ac.createGain();
  const o = ac.createOscillator();
  o.type = bell ? 'sine' : 'triangle';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + (bell ? 2.4 : 1.1));
  o.connect(g);
  g.connect(musicBus);
  g.connect(reverbSend);
  o.start(t0);
  o.stop(t0 + (bell ? 2.5 : 1.2));
  if (bell) {
    const h = ac.createOscillator();
    const hg = ac.createGain();
    h.type = 'sine';
    h.frequency.value = freq * 2.76;
    hg.gain.setValueAtTime(vol * 0.4, t0);
    hg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
    h.connect(hg);
    hg.connect(musicBus);
    h.start(t0);
    h.stop(t0 + 1);
  }
}

function bass(freq: number, t0: number, dur: number, saw: boolean): void {
  if (!ac) return;
  const o = ac.createOscillator();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  o.type = saw ? 'sawtooth' : 'sine';
  o.frequency.value = freq;
  f.type = 'lowpass';
  f.frequency.value = saw ? 260 : 400;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(saw ? 0.12 : 0.09, t0 + (saw ? 0.02 : 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(f).connect(g).connect(musicBus);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function scheduleBar(t0: number, mode: MusicMode): void {
  if (!ac) return;
  const prog = PROG[mode];
  const [root, ints] = prog[barIndex % prog.length];
  const len = BAR[mode];
  barIndex++;
  const octave = mode === 'cave' ? 12 : mode === 'danger' ? 12 : 24;
  for (const i of ints) pad(midi(root + octave + i), t0, len, mode);
  bass(midi(root), t0, len * (mode === 'danger' ? 0.4 : 0.95), mode === 'danger');
  const minor = mode === 'night' || mode === 'winter' || mode === 'cave' || mode === 'danger' || mode === 'autumn';
  const scale = minor ? PENT_MIN : PENT_MAJ;
  const step = len / 8;
  if (mode === 'danger') {
    // Pulso grave em colcheias, caixa/prato e estocadas nos tempos fortes.
    for (let k = 0; k < 8; k++) {
      const t = t0 + k * step;
      bass(midi(root - (k % 4 === 3 ? 5 : 0)), t, step * 0.8, true);
      if (k % 2 === 1) noise(0.05, { type: 'highpass', freq: 6000, vol: 0.05, delay: t - ac.currentTime }, musicBus);
      if (k % 4 === 0) {
        tone(130, 0.22, { type: 'sine', vol: 0.2, slideTo: 40, delay: t - ac.currentTime }, musicBus);
        noise(0.12, { type: 'bandpass', freq: 220, vol: 0.06, delay: t - ac.currentTime }, musicBus);
      }
    }
    return;
  }
  const density = { day: 0.6, autumn: 0.5, winter: 0.38, night: 0.28, cave: 0.22, danger: 0 }[mode];
  for (let k = 0; k < 8; k++) {
    if (Math.random() > density) continue;
    const n = scale[Math.floor(Math.random() * scale.length)] + (Math.random() < 0.35 ? 12 : 0);
    const note = root + (mode === 'cave' ? 36 : mode === 'night' ? 36 : 36) + n;
    pluck(midi(note), t0 + k * step + Math.random() * 0.08, mode === 'cave' ? 0.03 : 0.045, mode === 'night' || mode === 'cave' || mode === 'winter');
  }
}

function schedulerTick(): void {
  if (!ac || ac.state !== 'running') return;
  const audible = !settings.muted && settings.master > 0.01 && settings.music > 0.01;
  if (!audible) {
    nextBar = 0;
    return;
  }
  const mode = pickMusicMode(state);
  if (lastMode !== mode) {
    // Perigo entra na hora; os outros esperam o compasso terminar.
    if (mode === 'danger' || nextBar === 0) nextBar = ac.currentTime + 0.15;
    lastMode = mode;
    barIndex = 0;
  }
  if (nextBar === 0) nextBar = ac.currentTime + 0.2;
  while (nextBar < ac.currentTime + 1.6) {
    scheduleBar(nextBar, mode);
    nextBar += BAR[mode];
  }
}

// ------------------------------------------------------------------ ambiente

let windG: GainNode;
let rainG: GainNode;
let caveG: GainNode;

function loopNoise(filterType: BiquadFilterType, freq: number, q = 0.7): GainNode {
  const c = ac!;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = 0;
  src.connect(f).connect(g).connect(ambBus);
  src.start();
  return g;
}

function startAmbient(): void {
  windG = loopNoise('lowpass', 420);
  rainG = loopNoise('bandpass', 3200, 0.4);
  caveG = loopNoise('lowpass', 110);
  setInterval(ambientTick, 700);
}

function ambientTick(): void {
  if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime;
  const outside = !state.cave;
  windG.gain.setTargetAtTime(outside ? (state.weather === 'snow' ? 0.5 : 0.22) : 0, t, 0.8);
  rainG.gain.setTargetAtTime(outside && state.weather === 'rain' ? 0.5 : 0, t, 0.8);
  caveG.gain.setTargetAtTime(state.cave ? 0.7 : 0, t, 0.8);
  if (settings.ambient < 0.02 || settings.muted) return;
  const r = Math.random();
  if (outside && !state.night && state.weather === 'clear' && !state.raid && r < 0.28) {
    // pássaro: pio curto com glissando
    const f = 2200 + Math.random() * 1400;
    for (let k = 0; k < 2 + Math.floor(Math.random() * 2); k++) tone(f, 0.09, { type: 'sine', vol: 0.05, slideTo: f * 1.35, delay: k * 0.13, pan: Math.random() * 1.2 - 0.6 }, ambBus);
  } else if (outside && state.night && state.weather !== 'rain' && r < 0.5) {
    // grilos
    const base = 4200 + Math.random() * 200;
    for (let k = 0; k < 5; k++) tone(base, 0.05, { type: 'sine', vol: 0.025, delay: k * 0.07, pan: Math.random() - 0.5 }, ambBus);
  } else if (state.cave && r < 0.3) {
    // gota d'água
    tone(1100 + Math.random() * 500, 0.35, { type: 'sine', vol: 0.05, slideTo: 700, pan: Math.random() - 0.5 }, ambBus);
  }
}

/** A interface informa o contexto do jogo (hora, estação, andar, invasão, clima). */
export function setAudioState(s: AudioState): void {
  state = s;
}

/** Ajusta o volume de uma categoria (0..1), salvando nas configurações. */
export function setVolume(kind: 'master' | 'music' | 'sfx' | 'ambient', v: number): void {
  setSetting(kind, Math.min(1, Math.max(0, v)));
}
