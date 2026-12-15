/**
 * The quiet tone under the breathing, generated in code. It's replaced by a file
 * if one exists in public/sounds/breath/ (see the README in that folder).
 */
const TAU = Math.PI * 2;

export function makeBreathPad(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  // Whole-number cycles across these 10 seconds, so the loop joins up perfectly.
  const length = rate * 10;
  const out = ctx.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c++) {
    const d = out.getChannelData(c);
    const detune = c === 0 ? 0 : 0.2;
    let peak = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      d[i] =
        Math.sin(t * TAU * (110 + detune)) * 0.5 +
        Math.sin(t * TAU * (164.8 + detune)) * 0.28 +
        Math.sin(t * TAU * (220.2 - detune)) * 0.12;
      peak = Math.max(peak, Math.abs(d[i]));
    }
    for (let i = 0; i < length; i++) d[i] *= 0.32 / peak;
  }
  return out;
}
