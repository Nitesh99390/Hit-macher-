import { MUZZLE, VIEW } from './config.js';
import { loadGameAssets } from './assets.js';
import { createAudio } from './audio.js';
import { Game, STATE } from './game.js';
import { createRenderer } from './render.js';
import { createUI } from './ui.js';
import { clamp } from './utils.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');

const ui = createUI();
const audio = createAudio();

let renderer = null;
let ready = false; // true once assets are loaded and the menu is up
let booting = false;
let loopStarted = false;
let lastFrame = 0;
let keyboardInput = false; // last input was a key press (not a pointer)

const game = new Game({
  audio,
  onStateChange: (state) => ui.setScreen(state, { focus: keyboardInput }),
  onKillsChange: (kills) => ui.setKills(kills),
});

// ---- Fullscreen -------------------------------------------------------------

const fullscreenElement = () =>
  document.fullscreenElement || document.webkitFullscreenElement || null;

function enterFullscreen() {
  const root = document.documentElement;
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (!request || fullscreenElement()) return;
  try {
    Promise.resolve(request.call(root)).catch(() => {});
  } catch {
    // Not supported here (iPhone Safari, for example). The game stays windowed.
  }
}

function exitFullscreen() {
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (!exit) return;
  try {
    Promise.resolve(exit.call(document)).catch(() => {});
  } catch {
    // Nothing to exit.
  }
}

function toggleFullscreen() {
  if (fullscreenElement()) exitFullscreen();
  else enterFullscreen();
}

// ---- Layout -----------------------------------------------------------------

// The game is authored at 1080×1920. Taller screens get extra space above the
// bed, and the bed and muzzle shift down to stay anchored at the bottom.
function computeLayout(width, height) {
  const scale = width / VIEW.width;
  const virtH = Math.max(VIEW.height, height / scale);
  const bedOffset = virtH - VIEW.height;
  return {
    scale,
    virtH,
    bedOffset,
    origin: { x: MUZZLE.x, y: MUZZLE.y + bedOffset },
  };
}

function resize() {
  const rect = stage.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  game.setLayout(computeLayout(canvas.width, canvas.height));
}

// Converts a pointer event into game (virtual) coordinates.
function toVirtual(event) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !game.layout) return null;
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
    y: ((event.clientY - rect.top) / rect.height) * game.layout.virtH,
  };
}

// ---- Input ------------------------------------------------------------------

const ARROWS = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};
const heldArrows = new Set();

function updateKeyAim() {
  let x = 0;
  let y = 0;
  for (const code of heldArrows) {
    x += ARROWS[code].x;
    y += ARROWS[code].y;
  }
  game.setKeyAim(clamp(x, -1, 1), clamp(y, -1, 1));
}

function togglePause() {
  if (game.state === STATE.PLAYING) game.pause();
  else if (game.state === STATE.PAUSED) game.resume();
}

// Space or Enter: start from the menu, fire while playing, resume when paused.
function primaryAction() {
  if (game.state === STATE.MENU) {
    audio.unlock();
    enterFullscreen();
    game.start();
  } else if (game.state === STATE.PLAYING) {
    audio.unlock();
    game.fire();
  } else if (game.state === STATE.PAUSED) {
    game.resume();
  }
}

function onKeyDown(event) {
  keyboardInput = true;
  if (!ready) return;

  if (event.code in ARROWS) {
    if (game.state === STATE.PLAYING) {
      event.preventDefault();
      heldArrows.add(event.code);
      updateKeyAim();
    }
    return;
  }

  switch (event.code) {
    case 'KeyF':
      event.preventDefault();
      toggleFullscreen();
      break;
    case 'KeyP':
    case 'Escape':
      event.preventDefault();
      togglePause();
      break;
    case 'KeyM':
      if (game.state === STATE.PAUSED) game.toMenu();
      break;
    case 'Space':
    case 'Enter':
      // A focused button handles its own Space and Enter. Don't act twice.
      if (event.target instanceof HTMLButtonElement) break;
      event.preventDefault();
      if (!event.repeat) primaryAction(); // holding Space shouldn't machine-gun
      break;
    default:
      break;
  }
}

function bindInput() {
  stage.addEventListener('pointerdown', (event) => {
    keyboardInput = false;
    // Only the game field starts audio here. Tapping a paused screen must not
    // resume the sound, or the buzz would play during the pause.
    if (game.state === STATE.PLAYING) audio.unlock();
    if (!ready || event.target.closest('button')) return;
    const point = toVirtual(event);
    if (point) game.beginAim(event.pointerId, point);
  });
  stage.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') game.setHovering(true);
  });
  stage.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') game.setHovering(false);
  });
  stage.addEventListener('contextmenu', (event) => event.preventDefault());

  window.addEventListener('pointermove', (event) => {
    const point = toVirtual(event);
    if (point) game.moveAim(event.pointerId, point, event.pointerType === 'mouse');
  });
  window.addEventListener('pointerup', (event) => game.endAim(event.pointerId));
  window.addEventListener('pointercancel', (event) =>
    game.endAim(event.pointerId, { cancelled: true }),
  );

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (event) => {
    if (event.code in ARROWS) {
      heldArrows.delete(event.code);
      updateKeyAim();
    }
  });

  // Pause whenever the player leaves the game: tab switch, app switch, etc.
  window.addEventListener('blur', () => {
    game.pause();
    heldArrows.clear();
    updateKeyAim();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.pause();
  });

  for (const name of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(name, () => {
      ui.setFullscreen(Boolean(fullscreenElement()));
      resize();
    });
  }

  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize', resize);

  // A phone held sideways is too short to play on. Show a prompt and pause.
  const landscapePhone = window.matchMedia(
    '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)',
  );
  landscapePhone.addEventListener('change', (event) => {
    if (event.matches) game.pause();
  });
}

ui.bind({
  play: () => {
    if (!ready) return;
    audio.unlock();
    enterFullscreen();
    game.start();
  },
  pause: () => game.pause(),
  fullscreen: toggleFullscreen,
  resume: () => game.resume(),
  menu: () => game.toMenu(),
  continueGame: () => game.acceptApology(),
  forgive: () => game.forgive(),
  retry: () => boot(),
});

// ---- Loop and boot ----------------------------------------------------------

function frame(now) {
  const dt = clamp((now - lastFrame) / 1000, 0, 0.05);
  lastFrame = now;
  game.update(dt);
  if (game.state !== STATE.MENU) renderer.draw(game);
  ui.setHint(game.state === STATE.PLAYING && game.hintLeft > 0);
  requestAnimationFrame(frame);
}

function startLoop() {
  if (loopStarted) return;
  loopStarted = true;
  lastFrame = performance.now();
  requestAnimationFrame(frame);
}

async function boot() {
  if (booting) return;
  booting = true;
  ui.resetLoader();
  try {
    const { images, sounds } = await loadGameAssets({ onProgress: ui.setProgress });
    audio.setBuffers(sounds);
    renderer = createRenderer(canvas, images);
    resize();
    ready = true;
    ui.hideLoader();
    ui.setKills(game.kills);
    ui.setScreen(game.state);
    startLoop();
  } catch (error) {
    console.error(error);
    ui.showLoadError('Game files load nahi ho payi. Connection check karke dobara try karo.');
  } finally {
    booting = false;
  }
}

bindInput();
resize();
boot();
