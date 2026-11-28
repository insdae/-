import { Game } from './core/Game.js';

const canvas = document.getElementById('game');
const fill = document.getElementById('load-fill');
const text = document.getElementById('load-text');

async function boot() {
  const game = new Game(canvas);
  window.game = game;
  window.THREE_V = (await import('three')).Vector3;
  try {
    await game.init((p, msg) => {
      fill.style.width = `${Math.round(p * 100)}%`;
      text.textContent = msg;
    });
  } catch (e) {
    console.error(e);
    text.textContent = 'Ошибка запуска: ' + e.message + '. Нужен браузер с поддержкой WebGL2.';
    return;
  }
  let ui = null;
  try {
    const mod = await import('./ui/UI.js');
    ui = new mod.UI(game);
    game.ui = ui;
  } catch (e) {
    console.warn('UI unavailable', e);
  }
  document.getElementById('loading').classList.add('hidden');
  game.start();
  if (ui) ui.showMainMenu();
}

boot();
