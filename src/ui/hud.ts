import { formatDate, type Game } from '../sim/game';

/** Liga os botões do HTML (velocidade e menu lateral) à simulação. */
export function setupHud(game: Game): { update: () => void } {
  const date = document.getElementById('date')!;
  const toast = document.getElementById('toast')!;
  const speedButtons = document.querySelectorAll<HTMLButtonElement>('[data-speed]');
  let toastTimer = 0;

  speedButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      game.speed = Number(btn.dataset.speed);
    }),
  );

  document.querySelectorAll<HTMLButtonElement>('[data-menu]').forEach((btn) =>
    btn.addEventListener('click', () => {
      toast.textContent = `${btn.textContent} — em breve`;
      toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1500);
    }),
  );

  return {
    update() {
      date.textContent = formatDate(game.tick);
      speedButtons.forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === game.speed));
    },
  };
}
