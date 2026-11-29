/** Configurações do aplicativo (volumes, gráficos, interface). Ficam no aparelho (localStorage). */
export type Quality = 'auto' | 'high' | 'medium' | 'low';
export type Effects = 'full' | 'reduced' | 'minimal';

export interface Settings {
  /** Volumes de 0 a 1. */
  master: number;
  music: number;
  sfx: number;
  ambient: number;
  /** Silencia tudo. */
  muted: boolean;
  quality: Quality;
  effects: Effects;
  showFps: boolean;
  showNames: boolean;
  showBars: boolean;
  showBubbles: boolean;
  showWeather: boolean;
  /** Mostra os avisos de texto (toasts). */
  toasts: boolean;
  /** Pausa o jogo enquanto um menu está aberto. */
  pauseOnModal: boolean;
  /** Intervalo do salvamento automático, em segundos (0 = desligado). */
  autosave: number;
  /** Vibra em avisos importantes (celulares). */
  vibrate: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  master: 0.8,
  music: 0.5,
  sfx: 0.8,
  ambient: 0.6,
  muted: false,
  quality: 'auto',
  effects: 'full',
  showFps: false,
  showNames: true,
  showBars: true,
  showBubbles: true,
  showWeather: true,
  toasts: true,
  pauseOnModal: false,
  autosave: 20,
  vibrate: true,
};

const KEY = 'colony-settings-v1';
type Listener = () => void;
const listeners = new Set<Listener>();

const clamp01 = (n: unknown, d: number): number => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : d);

/** Valida o que veio do armazenamento (valores estranhos voltam ao padrão). */
export function sanitize(raw: unknown): Settings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  const bool = (k: keyof Settings): boolean => (typeof o[k] === 'boolean' ? (o[k] as boolean) : (d[k] as boolean));
  const oneOf = <T extends string>(k: keyof Settings, list: readonly T[]): T => (list.includes(o[k] as T) ? (o[k] as T) : (d[k] as T));
  return {
    master: clamp01(o.master, d.master),
    music: clamp01(o.music, d.music),
    sfx: clamp01(o.sfx, d.sfx),
    ambient: clamp01(o.ambient, d.ambient),
    muted: bool('muted'),
    quality: oneOf('quality', ['auto', 'high', 'medium', 'low'] as const),
    effects: oneOf('effects', ['full', 'reduced', 'minimal'] as const),
    showFps: bool('showFps'),
    showNames: bool('showNames'),
    showBars: bool('showBars'),
    showBubbles: bool('showBubbles'),
    showWeather: bool('showWeather'),
    toasts: bool('toasts'),
    pauseOnModal: bool('pauseOnModal'),
    autosave: [0, 10, 20, 60, 120].includes(o.autosave as number) ? (o.autosave as number) : d.autosave,
    vibrate: bool('vibrate'),
  };
}

function load(): Settings {
  try {
    const txt = localStorage.getItem(KEY);
    return sanitize(txt ? JSON.parse(txt) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Objeto único e mutável: quem lê sempre vê o valor atual. */
export const settings: Settings = load();

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  for (const l of listeners) l();
}

export function resetSettings(): void {
  Object.assign(settings, DEFAULT_SETTINGS);
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignora */
  }
  for (const l of listeners) l();
}

export function onSettings(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
