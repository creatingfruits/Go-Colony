import { describe, expect, it } from 'vitest';
import { distanceGain, pickMusicMode, sfxForFx } from './audio';
import { DEFAULT_SETTINGS, sanitize } from './settings';

const base = { raid: false, cave: false, night: false, season: 0, weather: 'clear' as const };

describe('áudio', () => {
  it('escolhe o clima musical por prioridade', () => {
    expect(pickMusicMode(base)).toBe('day');
    expect(pickMusicMode({ ...base, season: 2 })).toBe('autumn');
    expect(pickMusicMode({ ...base, season: 3 })).toBe('winter');
    expect(pickMusicMode({ ...base, night: true })).toBe('night');
    expect(pickMusicMode({ ...base, night: true, cave: true })).toBe('cave');
    expect(pickMusicMode({ ...base, cave: true, raid: true })).toBe('danger');
  });

  it('mapeia eventos da simulação em sons', () => {
    expect(sfxForFx({ k: 'hit', x: 1, y: 1, mat: 'wood' })?.name).toBe('chop');
    expect(sfxForFx({ k: 'break', x: 1, y: 1, mat: 'stone', dir: 1 })?.name).toBe('rockbreak');
    expect(sfxForFx({ k: 'damage', x: 1, y: 1, amount: 3, foe: true })?.name).toBe('hitfoe');
    expect(sfxForFx({ k: 'spell', x: 0, y: 0, tx: 1, ty: 1, el: 'fire', kind: 'bolt' })?.name).toBe('spell_fire');
    expect(sfxForFx({ k: 'spell', x: 0, y: 0, tx: 1, ty: 1, el: 'fire', kind: 'heal' })?.name).toBe('heal');
  });

  it('atenua com a distância', () => {
    expect(distanceGain(0)).toBe(1);
    expect(distanceGain(10)).toBeGreaterThan(distanceGain(20));
    expect(distanceGain(40)).toBe(0);
  });

  it('saneia configurações salvas', () => {
    expect(sanitize(null)).toEqual(DEFAULT_SETTINGS);
    const s = sanitize({ master: 5, music: -2, quality: 'xx', autosave: 7, showFps: true });
    expect(s.master).toBe(1);
    expect(s.music).toBe(0);
    expect(s.quality).toBe('auto');
    expect(s.showFps).toBe(true);
  });
});
