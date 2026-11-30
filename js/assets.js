import { ASSETS } from './config.js';
import { wait, withTimeout } from './utils.js';

const IMAGE_ATTEMPTS = 3;
const DECODE_TIMEOUT_MS = 2000;
const FONT_TIMEOUT_MS = 4000;
const SOUND_TIMEOUT_MS = 6000;

function fetchImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  }).then(async (img) => {
    // Decode ahead so the first frame doesn't stall. This is an optimization,
    // so never wait long for it.
    if (typeof img.decode === 'function') {
      await withTimeout(img.decode(), DECODE_TIMEOUT_MS).catch(() => {});
    }
    return img;
  });
}

async function loadImage(src) {
  let lastError = null;
  for (let attempt = 1; attempt <= IMAGE_ATTEMPTS; attempt += 1) {
    try {
      return await fetchImage(src);
    } catch (error) {
      lastError = error;
      if (attempt < IMAGE_ATTEMPTS) await wait(300 * attempt);
    }
  }
  throw lastError;
}

async function loadFonts() {
  if (!document.fonts) return;
  try {
    await withTimeout(
      Promise.all([
        document.fonts.load('400 64px Bangers'),
        document.fonts.load('700 24px Caveat'),
      ]),
      FONT_TIMEOUT_MS,
    );
  } catch {
    // A fallback font is fine. The game still plays.
  }
}

async function decodeSound(url, context) {
  const response = await withTimeout(fetch(url), SOUND_TIMEOUT_MS);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return context.decodeAudioData(await response.arrayBuffer());
}

// Sound is optional. Any failure just means the synthesized fallback plays.
async function loadSounds() {
  const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineContext) return { main: null, machar: null };
  try {
    // Decoding doesn't need a running AudioContext, so this is safe before any tap.
    const context = new OfflineContext(1, 1, 44100);
    const [main, machar] = await Promise.all([
      decodeSound(ASSETS.mainSound, context).catch(() => null),
      decodeSound(ASSETS.macharSound, context).catch(() => null),
    ]);
    return { main: main || null, machar: machar || null };
  } catch {
    return { main: null, machar: null };
  }
}

// Images are required (the game can't run without them), so a failure is
// reported to the player. Fonts and sounds are best-effort and never hold the
// loader for long.
export async function loadGameAssets({ onProgress = () => {} } = {}) {
  const imageKeys = ['bed', 'machar', 'menu', 'apology'];
  const total = imageKeys.length + 2; // plus fonts and sounds
  let done = 0;
  const step = () => {
    done += 1;
    onProgress(done / total);
  };

  const imageTasks = imageKeys.map((key) =>
    loadImage(ASSETS[key]).then((img) => {
      step();
      return [key, img];
    }),
  );
  const fontTask = loadFonts().then(step);
  const soundTask = loadSounds().then((sounds) => {
    step();
    return sounds;
  });

  const images = Object.fromEntries(await Promise.all(imageTasks));
  const sounds = await soundTask;
  await fontTask;
  return { images, sounds };
}
