export const TICKS_PER_SECOND = 10;
/** Multiplicador de cada botão de velocidade (índice = game.speed): 1x, 2x e 4x do ritmo-base de 30 ticks/s. */
export const SPEED_MULT = [0, 3, 6, 12];
/** Ticks simulados por segundo real nesta velocidade (pausado conta como 1x, para estimativas). */
export const ticksPerSecond = (speed: number): number => TICKS_PER_SECOND * SPEED_MULT[Math.max(1, Math.min(3, speed))];
export const MOVE_TICKS = 4;
/** Um dia dura 4800 ticks: cerca de 2 min 40 s a 1x (30 ticks/s), 80 s a 2x e 40 s a 4x. */
export const DAY_TICKS = 4800;
export const DAYS_PER_MONTH = 3;
export const TICKS_PER_MONTH = DAY_TICKS * DAYS_PER_MONTH;
export const START_YEAR = 920;
export const MAX_COLONISTS = 12;
export const CHOP_WORK = 70;
export const MINE_WORK = 85;
export const FISH_WORK = 60;

export const manhattan = (ax: number, ay: number, bx: number, by: number): number =>
  Math.abs(ax - bx) + Math.abs(ay - by);

export const monthOf = (tick: number): number => Math.floor(tick / TICKS_PER_MONTH) % 12;
export const seasonOf = (tick: number): number => Math.floor(monthOf(tick) / 3);
/** Época de plantio: primavera e verão. */
export const isPlantingSeason = (tick: number): boolean => seasonOf(tick) <= 1;
export const isWinter = (tick: number): boolean => seasonOf(tick) === 3;
/** Hora do dia (0..24). O jogo começa às 06:00. */
export const hourOf = (tick: number): number => (6 + ((tick % DAY_TICKS) / DAY_TICKS) * 24) % 24;
export const isNight = (tick: number): boolean => {
  const h = hourOf(tick);
  return h >= 21 || h < 5;
};
export const dayNumber = (tick: number): number => Math.floor((tick + DAY_TICKS / 4) / DAY_TICKS) + 1;
export const skillLevel = (xp: number): number => Math.min(10, Math.floor(xp / 60));

export function formatDate(tick: number): string {
  const year = START_YEAR + Math.floor(tick / (TICKS_PER_MONTH * 12));
  return `${String(monthOf(tick) + 1).padStart(2, '0')}/${year}`;
}

export function formatClock(tick: number): string {
  const h = hourOf(tick);
  return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
}
