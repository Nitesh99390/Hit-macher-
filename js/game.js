import {
  AIM_KEY_SPEED,
  APOLOGY_EVERY,
  BED,
  HINT_SECONDS,
  MACHAR,
  START_DELAY,
  STORAGE_KEYS,
  VIEW,
} from './config.js';
import { clamp, store } from './utils.js';

export const STATE = Object.freeze({
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  APOLOGY: 'apology',
});

const TAU = Math.PI * 2;
const SPARK_COLORS = ['#ff3b30', '#d90429', '#17130f', '#2b2521', '#ff8c00', '#ffd23f'];

const random = (min, max) => min + Math.random() * (max - min);

// Unit vector from the muzzle toward the aim point. It points straight up when
// the aim sits on the muzzle, so a fresh game always has a direction.
export function aimDirection(origin, aim) {
  const dx = aim.x - origin.x;
  const dy = aim.y - origin.y;
  const length = Math.hypot(dx, dy);
  if (length < 10) return { x: 0, y: -1 };
  return { x: dx / length, y: dy / length };
}

// Where a ray from `origin` along `dir` leaves a width × height rectangle.
export function rayEnd(origin, dir, width, height) {
  let t = Infinity;
  if (dir.x > 1e-6) t = Math.min(t, (width - origin.x) / dir.x);
  else if (dir.x < -1e-6) t = Math.min(t, -origin.x / dir.x);
  if (dir.y > 1e-6) t = Math.min(t, (height - origin.y) / dir.y);
  else if (dir.y < -1e-6) t = Math.min(t, -origin.y / dir.y);
  if (!Number.isFinite(t) || t < 0) t = 0;
  return { x: origin.x + dir.x * t, y: origin.y + dir.y * t };
}

export class Game {
  constructor({ audio, onStateChange = () => {}, onKillsChange = () => {} }) {
    this.audio = audio;
    this.onStateChange = onStateChange;
    this.onKillsChange = onKillsChange;

    this.state = STATE.MENU;
    this.kills = store.readNumber(STORAGE_KEYS.kills);
    this.layout = null; // set through setLayout() on every resize

    this.time = 0; // game clock, advances only while playing
    this.enemy = null;
    this.spawnAt = 0;
    this.hintLeft = 0;
    this.shake = 0;
    this.bed = { firing: false, idleT: 0, fireT: 0 };
    this.lasers = [];
    this.particles = [];
    this.rings = [];
    this.pops = [];

    this.aim = { x: 540, y: 600 }; // virtual coordinates
    this.pointerId = null; // the pointer currently holding the aim
    this.hovering = false; // a mouse is over the stage
    this.keyAim = { x: 0, y: 0 }; // arrow-key direction, each axis -1, 0 or 1
    this.keyboardAimed = false;
  }

  setLayout(layout) {
    this.layout = layout;
  }

  // The aim guide is only useful while playing and someone is aiming.
  get aimGuideVisible() {
    return (
      this.state === STATE.PLAYING &&
      (this.pointerId !== null || this.hovering || this.keyboardAimed)
    );
  }

  setState(next) {
    if (next === this.state) return;
    this.state = next;
    this.onStateChange(next);
  }

  // ---- Screen transitions ---------------------------------------------------

  start() {
    if (this.state !== STATE.MENU) return;
    this.resetRound();
    this.spawnAt = this.time + START_DELAY;
    this.hintLeft = HINT_SECONDS;
    if (store.readFlag(STORAGE_KEYS.apology)) this.openApology();
    else this.setState(STATE.PLAYING);
  }

  pause() {
    if (this.state !== STATE.PLAYING) return;
    this.cancelAim();
    this.setState(STATE.PAUSED);
    this.audio.pause();
  }

  resume() {
    if (this.state !== STATE.PAUSED) return;
    this.setState(STATE.PLAYING);
    this.audio.resume();
  }

  toMenu() {
    this.cancelAim();
    this.resetRound();
    this.hintLeft = 0;
    this.setState(STATE.MENU);
  }

  openApology() {
    this.cancelAim();
    this.audio.stopBuzz();
    // Stays set until the player picks "Abhi Maroga!", so the apology returns on the next play.
    store.write(STORAGE_KEYS.apology, true);
    this.setState(STATE.APOLOGY);
  }

  // "Abhi Maroga!": keep playing.
  acceptApology() {
    if (this.state !== STATE.APOLOGY) return;
    store.write(STORAGE_KEYS.apology, false);
    this.spawnAt = this.time + MACHAR.respawnDelay;
    this.setState(STATE.PLAYING);
  }

  // "Maaf Kia": back to the menu.
  forgive() {
    if (this.state !== STATE.APOLOGY) return;
    this.toMenu();
  }

  resetRound() {
    this.audio.stopBuzz();
    this.enemy = null;
    this.lasers = [];
    this.particles = [];
    this.rings = [];
    this.pops = [];
    this.shake = 0;
    this.bed = { firing: false, idleT: 0, fireT: 0 };
  }

  // ---- Input ----------------------------------------------------------------

  beginAim(pointerId, point) {
    if (this.state !== STATE.PLAYING) return;
    this.pointerId = pointerId;
    this.setAim(point);
  }

  // A mouse always moves the aim (hover). A touch only moves it while held.
  moveAim(pointerId, point, isMouse) {
    if (isMouse || pointerId === this.pointerId) this.setAim(point);
  }

  endAim(pointerId, { cancelled = false } = {}) {
    if (this.pointerId !== pointerId) return;
    this.pointerId = null;
    if (!cancelled) this.fire();
  }

  cancelAim() {
    this.pointerId = null;
  }

  setHovering(isHovering) {
    this.hovering = isHovering;
  }

  setKeyAim(x, y) {
    this.keyAim.x = x;
    this.keyAim.y = y;
    if (x !== 0 || y !== 0) this.keyboardAimed = true;
  }

  setAim(point) {
    this.aim.x = point.x;
    this.aim.y = point.y;
    this.keyboardAimed = false;
  }

  // ---- Shooting -------------------------------------------------------------

  fire() {
    if (this.state !== STATE.PLAYING || !this.layout) return;
    const { origin, virtH } = this.layout;
    const dir = aimDirection(origin, this.aim);
    this.bed.firing = true;
    this.bed.fireT = 0;

    const target = this.targetAlong(origin, dir);
    const end = target ? { x: target.x, y: target.y } : rayEnd(origin, dir, VIEW.width, virtH);
    this.lasers.push({ x: end.x, y: end.y, t: 0, duration: 0.2, hit: Boolean(target) });

    if (target) this.kill(target);
    else this.audio.miss();
  }

  // Returns the mosquito if the laser ray passes close enough to its centre.
  targetAlong(origin, dir) {
    const enemy = this.enemy;
    if (!enemy) return null;
    if (enemy.x <= -enemy.size * 0.3 || enemy.x >= VIEW.width + enemy.size * 0.3) return null;
    const along = (enemy.x - origin.x) * dir.x + (enemy.y - origin.y) * dir.y;
    if (along <= 0) return null;
    const px = origin.x + dir.x * along;
    const py = origin.y + dir.y * along;
    return Math.hypot(enemy.x - px, enemy.y - py) < enemy.hitRadius ? enemy : null;
  }

  kill(enemy) {
    this.audio.stopBuzz();
    this.burst(enemy.x, enemy.y);
    this.rings.push({ x: enemy.x, y: enemy.y, t: 0, duration: 0.42 });
    this.pops.push({ x: enemy.x, y: enemy.y - 60, t: 0, text: '+1' });
    this.shake = 12;
    this.enemy = null;

    this.kills += 1;
    store.write(STORAGE_KEYS.kills, this.kills);
    this.onKillsChange(this.kills);
    this.audio.hit();

    if (this.kills % APOLOGY_EVERY === 0) this.openApology();
    else this.spawnAt = this.time + MACHAR.respawnDelay;
  }

  burst(x, y) {
    for (let i = 0; i < 24; i += 1) {
      const angle = Math.random() * TAU;
      const speed = 220 + Math.random() * 780;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 250,
        life: 0,
        max: 0.42 + Math.random() * 0.55,
        size: 9 + Math.random() * 20,
        color: SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)],
        square: Math.random() < 0.5,
        rot: Math.random() * TAU,
        spin: (Math.random() * 2 - 1) * 8,
      });
    }
  }

  // ---- Simulation -----------------------------------------------------------

  update(dt) {
    if (this.state !== STATE.PLAYING || !this.layout) return;
    this.time += dt;
    this.hintLeft = Math.max(0, this.hintLeft - dt);
    this.shake = Math.max(0, this.shake - dt * 45);
    this.moveKeyAim(dt);
    this.updateBed(dt);
    this.updateEffects(dt);
    this.updateEnemy();
  }

  moveKeyAim(dt) {
    const { x, y } = this.keyAim;
    if (x === 0 && y === 0) return;
    const step = AIM_KEY_SPEED * dt;
    this.aim.x = clamp(this.aim.x + x * step, 0, VIEW.width);
    this.aim.y = clamp(this.aim.y + y * step, 0, this.layout.virtH);
  }

  updateBed(dt) {
    if (this.bed.firing) {
      this.bed.fireT += dt;
      if (this.bed.fireT >= BED.fireFrames / BED.fireFps) {
        this.bed.firing = false;
        this.bed.idleT = 0;
      }
    } else {
      this.bed.idleT += dt;
    }
  }

  // Index into the bed sheet: 0–11 idle, 12–15 firing.
  bedFrame() {
    if (this.bed.firing) return BED.idleFrames + Math.floor(this.bed.fireT * BED.fireFps);
    return Math.floor(this.bed.idleT * BED.idleFps) % BED.idleFrames;
  }

  updateEffects(dt) {
    this.lasers = this.lasers.filter((laser) => {
      laser.t += dt;
      return laser.t < laser.duration;
    });
    this.rings = this.rings.filter((ring) => {
      ring.t += dt;
      return ring.t < ring.duration;
    });
    this.pops = this.pops.filter((pop) => {
      pop.t += dt;
      pop.y -= 90 * dt;
      return pop.t < 0.8;
    });
    const drag = Math.pow(0.99, dt * 60); // frame-rate independent
    this.particles = this.particles.filter((p) => {
      p.life += dt;
      p.vy += 1600 * dt;
      p.vx *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      return p.life < p.max && p.y < VIEW.height + 80;
    });
  }

  updateEnemy() {
    const enemy = this.enemy;
    if (!enemy) {
      if (this.time >= this.spawnAt) this.spawnEnemy();
      return;
    }

    let leg = MACHAR.legs[enemy.leg];
    let elapsed = this.time - enemy.legStart;
    while (elapsed >= leg.duration) {
      const next = (enemy.leg + 1) % MACHAR.legs.length;
      this.startLeg(enemy, next, enemy.legStart + leg.duration);
      leg = MACHAR.legs[enemy.leg];
      elapsed = this.time - enemy.legStart;
    }

    const from = leg.dir === 1 ? enemy.offLeftX : enemy.offRightX;
    const to = leg.dir === 1 ? enemy.offRightX : enemy.offLeftX;
    if (elapsed < leg.moveStart) {
      enemy.x = from;
    } else if (elapsed <= leg.moveEnd) {
      const progress = (elapsed - leg.moveStart) / (leg.moveEnd - leg.moveStart);
      enemy.x = from + (to - from) * progress;
    } else {
      enemy.x = to;
    }

    enemy.y =
      enemy.baseY +
      Math.sin(this.time * enemy.freq + enemy.phase) * enemy.amp +
      Math.sin(this.time * enemy.freq2 + enemy.phase2) * enemy.amp2;
  }

  startLeg(enemy, index, startTime) {
    const leg = MACHAR.legs[index];
    enemy.leg = index;
    enemy.legStart = startTime;
    enemy.facing = leg.dir;
    enemy.x = leg.dir === 1 ? enemy.offLeftX : enemy.offRightX;
    this.audio.startBuzz(leg);
  }

  spawnEnemy() {
    const size = MACHAR.baseSize + Math.random() * MACHAR.sizeJitter;
    const margin = size * 0.65; // how far off-screen each pass starts and ends
    const { bedOffset } = this.layout;
    const top = MACHAR.bandTop + bedOffset * 0.25;
    const bottom = MACHAR.bandBottom + bedOffset * 0.35;
    const baseY = random(top, bottom);

    this.enemy = {
      size,
      hitRadius: size * MACHAR.hitRadius,
      offLeftX: -margin,
      offRightX: VIEW.width + margin,
      x: -margin,
      y: baseY,
      baseY,
      facing: 1,
      leg: 0,
      legStart: this.time,
      animStart: this.time,
      phase: random(0, TAU),
      freq: random(2.5, 4),
      amp: random(18, 34),
      phase2: random(0, TAU),
      freq2: random(5, 7),
      amp2: random(6, 14),
    };
    this.startLeg(this.enemy, 0, this.time);
  }
}
