import { test } from 'node:test';
import assert from 'node:assert/strict';

// store.* reads globalThis.localStorage, so give the tests an in-memory version.
const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
};

const { Game, STATE, aimDirection, rayEnd } = await import('../js/game.js');
const { APOLOGY_EVERY, MUZZLE, STORAGE_KEYS, VIEW } = await import('../js/config.js');

function recordingAudio() {
  const calls = [];
  const audio = {};
  for (const name of ['hit', 'miss', 'startBuzz', 'stopBuzz', 'pause', 'resume', 'unlock']) {
    audio[name] = (...args) => calls.push([name, ...args]);
  }
  return { audio, calls };
}

function newGame({ kills = 0, apology = false } = {}) {
  memory.clear();
  memory.set(STORAGE_KEYS.kills, String(kills));
  if (apology) memory.set(STORAGE_KEYS.apology, 'true');
  const { audio, calls } = recordingAudio();
  const game = new Game({ audio });
  game.setLayout({
    scale: 1,
    virtH: VIEW.height,
    bedOffset: 0,
    origin: { x: MUZZLE.x, y: MUZZLE.y },
  });
  return { game, calls };
}

// Steps the simulation in 60 fps increments, like the real loop.
function advance(game, seconds) {
  const step = 1 / 60;
  for (let t = 0; t < seconds; t += step) game.update(step);
}

// Fires at the mosquito's current position, which is what a good player does.
function shootMosquito(game) {
  game.beginAim(1, { x: game.enemy.x, y: game.enemy.y });
  game.endAim(1);
}

test('aimDirection points at the aim point and defaults to straight up', () => {
  const origin = { x: 100, y: 100 };
  assert.deepEqual(aimDirection(origin, { x: 100, y: 0 }), { x: 0, y: -1 });
  assert.deepEqual(aimDirection(origin, { x: 100, y: 100 }), { x: 0, y: -1 });

  const diagonal = aimDirection(origin, { x: 200, y: 200 });
  assert.ok(Math.abs(diagonal.x - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(diagonal.y - Math.SQRT1_2) < 1e-9);
});

test('rayEnd stops at the top edge of the play field when aimed straight up', () => {
  const end = rayEnd({ x: 540, y: 1000 }, { x: 0, y: -1 }, VIEW.width, VIEW.height);
  assert.equal(end.x, 540);
  assert.equal(end.y, 0);
});

test('a mosquito flies in, and a well-aimed shot counts as a kill', () => {
  const { game, calls } = newGame();
  game.start();
  assert.equal(game.state, STATE.PLAYING);

  advance(game, 1.2); // spawns, then flies part of the first pass
  assert.ok(game.enemy, 'a mosquito should be flying');
  assert.ok(game.enemy.x > 0 && game.enemy.x < VIEW.width, 'mosquito should be on screen');

  shootMosquito(game);

  assert.equal(game.kills, 1);
  assert.equal(game.enemy, null);
  assert.equal(memory.get(STORAGE_KEYS.kills), '1');
  assert.ok(calls.some(([name]) => name === 'hit'));

  // The next mosquito arrives after the respawn delay.
  advance(game, 0.6);
  assert.ok(game.enemy, 'next mosquito should spawn after the respawn delay');
});

test('firing at empty air is a miss and does not count', () => {
  const { game, calls } = newGame();
  game.start();
  advance(game, 0.3); // mosquito is still off-screen here

  game.beginAim(1, { x: 0, y: 0 });
  game.endAim(1);

  assert.equal(game.kills, 0);
  assert.ok(calls.some(([name]) => name === 'miss'));
});

test('cancelling a touch does not fire', () => {
  const { game, calls } = newGame();
  game.start();
  advance(game, 1.2);
  game.beginAim(7, { x: game.enemy.x, y: game.enemy.y });
  game.endAim(7, { cancelled: true });

  assert.equal(game.kills, 0);
  assert.ok(game.enemy, 'mosquito should still be there');
  assert.equal(calls.filter(([name]) => name === 'hit').length, 0);
});

test('every 15th kill opens the apology, and accepting it resumes play', () => {
  const { game } = newGame({ kills: APOLOGY_EVERY - 1 });
  game.start();
  advance(game, 1.2);
  shootMosquito(game);

  assert.equal(game.kills, APOLOGY_EVERY);
  assert.equal(game.state, STATE.APOLOGY);
  assert.equal(memory.get(STORAGE_KEYS.apology), 'true');

  game.acceptApology(); // "Abhi Maroga!"
  assert.equal(game.state, STATE.PLAYING);
  assert.equal(memory.get(STORAGE_KEYS.apology), 'false');
});

test('"Maaf Kia" returns to the menu, and the apology comes back on the next play', () => {
  const { game } = newGame({ apology: true });
  game.start();
  assert.equal(game.state, STATE.APOLOGY);

  game.forgive(); // "Maaf Kia"
  assert.equal(game.state, STATE.MENU);

  game.start();
  assert.equal(game.state, STATE.APOLOGY);
});

test('pausing freezes the game clock until resume', () => {
  const { game, calls } = newGame();
  game.start();
  advance(game, 0.5);
  const frozenAt = game.time;

  game.pause();
  advance(game, 2);
  assert.equal(game.state, STATE.PAUSED);
  assert.equal(game.time, frozenAt);

  game.resume();
  advance(game, 0.2);
  assert.ok(game.time > frozenAt);
  assert.ok(calls.some(([name]) => name === 'pause'));
  assert.ok(calls.some(([name]) => name === 'resume'));
});

test('arrow keys move the aim point and stay inside the play field', () => {
  const { game } = newGame();
  game.start();

  game.setKeyAim(1, 0);
  game.update(0.1);
  assert.ok(Math.abs(game.aim.x - (540 + 90)) < 1e-6);

  game.update(10);
  assert.equal(game.aim.x, VIEW.width);
});

test('firing plays the four shot frames, then the bed goes back to breathing', () => {
  const { game } = newGame();
  game.start();
  game.fire(); // a miss, but the bed still reacts

  const shot = game.bedFrame();
  assert.ok(shot >= 12 && shot <= 15, `expected a shot frame, got ${shot}`);

  advance(game, 0.5);
  assert.ok(game.bedFrame() < 12, 'bed should return to the idle loop');
});
