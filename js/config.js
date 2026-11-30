// Tuning values, asset paths and copy live here. Gameplay runs in a fixed
// 1080×1920 "virtual" space, and the canvas scales that space to any screen.

export const VIEW = Object.freeze({ width: 1080, height: 1920 });

// Where the laser leaves the bed, in virtual pixels (before the tall-screen offset).
export const MUZZLE = Object.freeze({ x: 545, y: 1410 });

// Every sprite sheet is a 4×4 grid of equal-sized frames.
export const SHEET_COLUMNS = 4;

export const BED = Object.freeze({
  idleFrames: 12, // frames 0–11 loop while the sleeper breathes
  fireFrames: 4, // frames 12–15 play when you shoot
  idleFps: 10,
  fireFps: 12,
});

export const MACHAR = Object.freeze({
  frames: 16, // wing-flap frames
  fps: 24,
  baseSize: 240,
  sizeJitter: 30,
  bandTop: 340, // flight band, before the tall-screen offset
  bandBottom: 660,
  hitRadius: 0.35, // fraction of the sprite size
  respawnDelay: 0.45, // seconds between a kill and the next mosquito
  // A mosquito makes two passes per loop: left → right, then right → left.
  // soundOffset and duration point into sounds_machar.mp3.
  legs: Object.freeze([
    { dir: 1, duration: 3.82, soundOffset: 0, moveStart: 0.35, moveEnd: 2.0 },
    { dir: -1, duration: 4.67, soundOffset: 4, moveStart: 0.5, moveEnd: 1.7 },
  ]),
});

export const APOLOGY_EVERY = 15; // kills between mosquito apologies
export const HINT_SECONDS = 3.5; // how long the "hold to aim" hint stays up
export const START_DELAY = 0.25; // seconds before the first mosquito
export const AIM_KEY_SPEED = 900; // virtual pixels per second, arrow keys
export const DIALOGUE_MS = 2400; // menu speech bubble interval

// Cue positions inside sounds_main.mp3: the slap and the whoosh.
export const CUES = Object.freeze({
  hit: { offset: 83, duration: 1.48 },
  miss: { offset: 85, duration: 1.49 },
});

// Same keys as the live site, so existing kill totals carry over.
export const STORAGE_KEYS = Object.freeze({
  kills: 'hitmachar_total',
  apology: 'hitmachar_mafi',
});

const asset = (path) => new URL(`../assets/${path}`, import.meta.url).href;

export const ASSETS = Object.freeze({
  bed: asset('bed_sprite.webp'),
  machar: asset('machar_sprite.webp'),
  menu: asset('menu_character.webp'),
  apology: asset('machar_mafi.webp'),
  mainSound: asset('sounds_main.mp3'),
  macharSound: asset('sounds_machar.mp3'),
});

// Lines the menu character says, in order. Copy kept as written in the original.
export const DIALOGUE = Object.freeze([
  'Tumhari Maa ka bharosaaaa!',
  'Rishty mein ham tumhary baap ha',
  "i'm master cuter",
  'hila hila ky maar dogaaaa!',
  'amitab mera naam hilana mera kaam!',
  'aaaaaagg!',
  'hilao tension door bhagaooo!',
]);
