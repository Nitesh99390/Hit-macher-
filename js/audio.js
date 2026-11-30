import { CUES } from './config.js';

const NOISE_SECONDS = 1;

// Game sound effects. Plays the original audio cues when they loaded, and
// falls back to synthesized sounds when they didn't.
export function createAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  let buffers = { main: null, machar: null };
  let context = null;
  let master = null;
  let noise = null;
  let voice = null; // buffer source for the mosquito buzz
  let synthBuzz = null; // handle for the synthesized buzz

  // Browsers only allow audio after a user gesture, so call this from input handlers.
  function unlock() {
    if (!AudioContextClass) return;
    if (!context) {
      context = new AudioContextClass();
      master = context.createGain();
      master.gain.value = 0.9;
      master.connect(context.destination);
      noise = createNoiseBuffer(context);
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  const isRunning = () => Boolean(context) && context.state === 'running';

  function createNoiseBuffer(ctx) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * NOISE_SECONDS, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function playSegment(buffer, offset, duration) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(master);
    source.start(0, offset, duration);
    return source;
  }

  // Short band-passed burst of noise, used for slaps and whooshes.
  function noiseBurst(time, duration, { from, to, q, gain }) {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = q;
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(to, time + duration);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(gain, time);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    source.connect(filter).connect(envelope).connect(master);
    source.start(time, Math.random() * (NOISE_SECONDS - duration));
    source.stop(time + duration + 0.05);
  }

  function synthSlap(time) {
    const body = context.createOscillator();
    const envelope = context.createGain();
    body.frequency.setValueAtTime(190, time);
    body.frequency.exponentialRampToValueAtTime(55, time + 0.16);
    envelope.gain.setValueAtTime(0.8, time);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
    body.connect(envelope).connect(master);
    body.start(time);
    body.stop(time + 0.2);
    noiseBurst(time, 0.09, { from: 2200, to: 900, q: 0.8, gain: 0.6 });
  }

  function synthWhoosh(time) {
    noiseBurst(time, 0.3, { from: 1500, to: 350, q: 1.2, gain: 0.35 });
  }

  function startSynthBuzz(time) {
    const tone = context.createOscillator();
    tone.type = 'sawtooth';
    tone.frequency.value = 410;
    const flutter = context.createOscillator(); // wing-beat wobble
    flutter.frequency.value = 14;
    const depth = context.createGain();
    depth.gain.value = 22;
    flutter.connect(depth).connect(tone.frequency);
    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 1400;
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.exponentialRampToValueAtTime(0.06, time + 0.08);
    tone.connect(lowpass).connect(envelope).connect(master);
    tone.start(time);
    flutter.start(time);
    return { tone, flutter, envelope };
  }

  function stopSynthBuzz({ tone, flutter, envelope }) {
    const now = context.currentTime;
    envelope.gain.cancelScheduledValues(now);
    envelope.gain.setTargetAtTime(0.0001, now, 0.03);
    tone.stop(now + 0.15);
    flutter.stop(now + 0.15);
  }

  function stopBuzz() {
    if (voice) {
      try {
        voice.stop();
      } catch {
        // Already finished.
      }
      voice = null;
    }
    if (synthBuzz) {
      stopSynthBuzz(synthBuzz);
      synthBuzz = null;
    }
  }

  // Starts the mosquito buzz for one flight leg. Calling it again restarts it.
  function startBuzz(leg) {
    stopBuzz();
    if (!isRunning()) return;
    if (buffers.machar) voice = playSegment(buffers.machar, leg.soundOffset, leg.duration);
    else synthBuzz = startSynthBuzz(context.currentTime);
  }

  return {
    unlock,

    setBuffers(next) {
      buffers = { main: next?.main || null, machar: next?.machar || null };
    },

    hit() {
      if (!isRunning()) return;
      if (buffers.main) playSegment(buffers.main, CUES.hit.offset, CUES.hit.duration);
      else synthSlap(context.currentTime);
    },

    miss() {
      if (!isRunning()) return;
      if (buffers.main) playSegment(buffers.main, CUES.miss.offset, CUES.miss.duration);
      else synthWhoosh(context.currentTime);
    },

    startBuzz,
    stopBuzz,

    pause() {
      if (context && context.state === 'running') context.suspend().catch(() => {});
    },

    resume() {
      if (context && context.state === 'suspended') context.resume().catch(() => {});
    },
  };
}
