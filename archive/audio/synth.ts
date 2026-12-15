/**
 * Placeholder sounds generated in code, used when public/sounds/<element>/ has
 * no real files. Each element supplies short one-shots and a loop.
 *
 * Everything here is deliberately low, round and quiet. No pitch glides and no
 * bright noise bursts: those read as "UFO" and "scratching", not as nature.
 */

export interface SynthKit {
  oneShots: (ctx: BaseAudioContext) => AudioBuffer[];
  ambient: (ctx: BaseAudioContext) => AudioBuffer;
}

const TAU = Math.PI * 2;

function normalize(data: Float32Array, peak: number): void {
  let max = 0;
  for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
  if (max === 0) return;
  const k = peak / max;
  for (let i = 0; i < data.length; i++) data[i] *= k;
}

function fadeEnd(data: Float32Array, rate: number, seconds = 0.03): void {
  const n = Math.floor(rate * seconds);
  for (let i = 0; i < n; i++) data[data.length - 1 - i] *= i / n;
}

/** A soft decaying tone. The pitch stays almost still, and starts gently with no click. */
function addTone(
  data: Float32Array,
  rate: number,
  start: number,
  freq: number,
  attack: number,
  decay: number,
  amp: number,
  drift = 0,
): void {
  const from = Math.floor(start * rate);
  let phase = 0;
  for (let i = from; i < data.length; i++) {
    const t = (i - from) / rate;
    const rise = Math.min(t / attack, 1);
    const env = rise * rise * (3 - 2 * rise) * Math.exp(-t / decay);
    if (env < 1e-4 && t > attack) break;
    phase += (TAU * freq * (1 + drift * (1 - Math.exp(-t / 0.06)))) / rate;
    data[i] += Math.sin(phase) * env * amp;
  }
}

/** Soft noise through a low filter, for wind-like and fire-like sounds. */
function addSoftNoise(
  data: Float32Array,
  rate: number,
  start: number,
  length: number,
  smoothing: number,
  amp: number,
): void {
  const from = Math.floor(start * rate);
  const n = Math.min(Math.floor(length * rate), data.length - from);
  let a = 0;
  let b = 0;
  for (let i = 0; i < n; i++) {
    a += (Math.random() * 2 - 1 - a) * smoothing;
    b += (a - b) * smoothing;
    data[from + i] += b * Math.sin((i / n) * Math.PI) ** 2 * amp;
  }
}

function buffer(ctx: BaseAudioContext, seconds: number, fill: (d: Float32Array, rate: number) => void, peak = 0.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const out = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
  const d = out.getChannelData(0);
  fill(d, rate);
  normalize(d, peak);
  fadeEnd(d, rate);
  return out;
}

// ---------------------------------------------------------------- one-shots

/** A low, round "bloop", with a smaller one following quietly after it. */
function waterDrop(ctx: BaseAudioContext, v: number): AudioBuffer {
  const presets = [
    { f: 196, decay: 0.11, second: 1.32 },
    { f: 233, decay: 0.095, second: 1.26 },
    { f: 174, decay: 0.13, second: 1.4 },
    { f: 262, decay: 0.085, second: 1.25 },
    { f: 208, decay: 0.105, second: 1.34 },
    { f: 156, decay: 0.14, second: 1.5 },
  ];
  const p = presets[v % presets.length];
  return buffer(ctx, 0.8, (d, rate) => {
    addTone(d, rate, 0, p.f, 0.009, p.decay, 1, 0.07);
    addTone(d, rate, 0, p.f * 0.5, 0.012, p.decay * 1.3, 0.55);
    addTone(d, rate, 0.17 + (v % 3) * 0.03, p.f * p.second, 0.008, p.decay * 0.5, 0.2, 0.05);
  }, 0.5);
}

function rainDrip(ctx: BaseAudioContext, v: number): AudioBuffer {
  const f = [247, 277, 220, 311, 196][v % 5];
  return buffer(ctx, 0.5, (d, rate) => {
    addTone(d, rate, 0, f, 0.007, 0.05, 1, 0.03);
    addTone(d, rate, 0, f * 0.5, 0.01, 0.07, 0.5);
  }, 0.4);
}

function fireCrackle(ctx: BaseAudioContext, v: number): AudioBuffer {
  return buffer(ctx, 0.55, (d, rate) => {
    const pops = 2 + (v % 3);
    for (let i = 0; i < pops; i++) {
      const at = 0.02 + Math.random() * 0.32;
      addSoftNoise(d, rate, at, 0.012 + Math.random() * 0.03, 0.2, 1 - i * 0.14);
      addTone(d, rate, at, 90 + Math.random() * 80, 0.003, 0.03, 0.2);
    }
  }, 0.4);
}

function softBell(ctx: BaseAudioContext, v: number): AudioBuffer {
  const f = [196, 220, 262, 294, 330][v % 5];
  return buffer(ctx, 2.6, (d, rate) => {
    addTone(d, rate, 0, f, 0.05, 0.75, 1);
    addTone(d, rate, 0, f * 2, 0.04, 0.35, 0.14);
    addTone(d, rate, 0, f * 0.5, 0.08, 0.9, 0.4);
  }, 0.3);
}

function softSwell(ctx: BaseAudioContext, v: number, seconds: number, smoothing: number): AudioBuffer {
  return buffer(ctx, seconds + (v % 3) * 0.4, (d, rate) => {
    addSoftNoise(d, rate, 0, seconds + (v % 3) * 0.4, smoothing, 1);
  }, 0.45);
}

// ------------------------------------------------------------------- ambient

/**
 * Builds a seamless stereo loop: each channel is generated with some overlap,
 * and the ends are blended so there is no audible seam.
 */
function makeLoop(
  ctx: BaseAudioContext,
  seconds: number,
  peak: number,
  sample: (white: number, t: number, channel: number, state: number[]) => number,
): AudioBuffer {
  const rate = ctx.sampleRate;
  const overlap = Math.floor(rate * 2);
  const length = Math.floor(rate * seconds);
  const total = length + overlap;
  const out = ctx.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c++) {
    const raw = new Float32Array(total);
    const state = [0, 0, 0, Math.random() * TAU];
    for (let i = 0; i < total; i++) raw[i] = sample(Math.random() * 2 - 1, i / rate, c, state);
    const d = out.getChannelData(c);
    for (let i = 0; i < length; i++) d[i] = raw[i];
    for (let i = 0; i < overlap; i++) {
      const k = i / overlap;
      d[i] = raw[length + i] * Math.cos((k * Math.PI) / 2) + raw[i] * Math.sin((k * Math.PI) / 2);
    }
    normalize(d, peak);
  }
  return out;
}

const pool = (ctx: BaseAudioContext) =>
  makeLoop(ctx, 12, 0.45, (w, t, _c, s) => {
    s[0] = (s[0] + w * 0.02) * 0.997;
    s[1] += (w - s[1]) * 0.018;
    return (s[0] * 2.2 + s[1] * 0.6) * (0.72 + 0.28 * Math.sin(t * TAU * 0.09 + s[3]));
  });

const rainfall = (ctx: BaseAudioContext) =>
  makeLoop(ctx, 12, 0.42, (w, t, _c, s) => {
    s[0] += (w - s[0]) * 0.16;
    s[1] += (s[0] - s[1]) * 0.012;
    return (s[0] - s[1]) * 0.55 * (0.85 + 0.15 * Math.sin(t * TAU * 0.13 + s[3]));
  });

const hearth = (ctx: BaseAudioContext) =>
  makeLoop(ctx, 12, 0.5, (w, t, _c, s) => {
    s[0] = (s[0] + w * 0.02) * 0.998;
    return s[0] * (0.7 + 0.3 * Math.sin(t * TAU * 0.17 + s[3]) * Math.sin(t * TAU * 0.05));
  });

const nightAir = (ctx: BaseAudioContext) =>
  makeLoop(ctx, 14, 0.3, (w, t, _c, s) => {
    s[0] = (s[0] + w * 0.015) * 0.998;
    return s[0] * (0.8 + 0.2 * Math.sin(t * TAU * 0.06 + s[3]));
  });

const fogDrone = (ctx: BaseAudioContext) =>
  makeLoop(ctx, 15, 0.34, (w, t, _c, s) => {
    s[0] = (s[0] + w * 0.012) * 0.999;
    const tone = Math.sin(t * TAU * 55) * 0.05 + Math.sin(t * TAU * 82.5) * 0.025;
    return (s[0] + tone) * (0.76 + 0.24 * Math.sin(t * TAU * 0.05 + s[3]));
  });

const breeze = (ctx: BaseAudioContext) =>
  makeLoop(ctx, 16, 0.42, (w, t, _c, s) => {
    // A soft filter whose opening rises and falls, which is what makes noise sound like wind.
    const gust = 0.5 + 0.5 * Math.sin(t * TAU * 0.08 + s[3]) * Math.sin(t * TAU * 0.031);
    const cut = 0.012 + 0.03 * gust;
    s[0] += (w - s[0]) * cut;
    s[1] += (s[0] - s[1]) * 0.004;
    return (s[0] - s[1]) * (0.35 + 0.65 * gust);
  });

const breathPad = (ctx: BaseAudioContext) =>
  // Whole-number frequencies across the 10-second loop, so it joins up perfectly.
  makeLoop(ctx, 10, 0.32, (_w, t, c) => {
    const detune = c === 0 ? 0 : 0.2;
    return (
      Math.sin(t * TAU * (110 + detune)) * 0.5 +
      Math.sin(t * TAU * (164.8 + detune)) * 0.28 +
      Math.sin(t * TAU * (220.2 - detune)) * 0.12
    );
  });

const many = (n: number, make: (ctx: BaseAudioContext, v: number) => AudioBuffer) => (ctx: BaseAudioContext) =>
  Array.from({ length: n }, (_, i) => make(ctx, i));

export const synthKits: Record<string, SynthKit> = {
  water: { oneShots: many(6, waterDrop), ambient: pool },
  rain: { oneShots: many(5, rainDrip), ambient: rainfall },
  fire: { oneShots: many(6, fireCrackle), ambient: hearth },
  night: { oneShots: many(5, softBell), ambient: nightAir },
  fog: { oneShots: many(4, (c, v) => softSwell(c, v, 2.4, 0.02)), ambient: fogDrone },
  wind: { oneShots: many(4, (c, v) => softSwell(c, v, 2.8, 0.05)), ambient: breeze },
  breath: { oneShots: () => [], ambient: breathPad },
};

/** A generated room: makes drops sound as if they fall in a quiet stone space. */
export function makeReverbImpulse(ctx: BaseAudioContext, seconds = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const out = ctx.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c++) {
    const d = out.getChannelData(c);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Higher sounds die sooner than low ones, as in a real room.
      const smoothing = 0.3 - 0.26 * t;
      low += (Math.random() * 2 - 1 - low) * smoothing;
      d[i] = low * Math.pow(1 - t, 3.2) * Math.min(i / (rate * 0.012), 1);
    }
  }
  return out;
}
