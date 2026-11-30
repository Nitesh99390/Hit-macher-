export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Rejects if `promise` hasn't settled within `ms` milliseconds.
export function withTimeout(promise, ms) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// localStorage can be missing or throw (private browsing, storage disabled).
// The game should keep working either way, so every access is guarded.
export const store = {
  readNumber(key) {
    try {
      return Number(globalThis.localStorage.getItem(key)) || 0;
    } catch {
      return 0;
    }
  },

  readFlag(key) {
    try {
      return globalThis.localStorage.getItem(key) === 'true';
    } catch {
      return false;
    }
  },

  write(key, value) {
    try {
      globalThis.localStorage.setItem(key, String(value));
    } catch {
      // Progress just won't persist in this browser. Nothing else to do.
    }
  },
};
