import soundFiles from 'virtual:sound-manifest';
import { makeBreathPad } from './synth';

const MASTER = 0.9;

/**
 * Plays the quiet tone under the breathing. It uses a real file if one exists,
 * otherwise the generated one. Nothing plays until unlock() runs inside a tap,
 * which is the browser's rule.
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private breath: GainNode | null = null;
  private loop: Promise<AudioBuffer> | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private token = 0;
  private muted = false;
  private holding = false;

  /** Call from inside a tap or click. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER;
      this.master.connect(this.ctx.destination);
      this.breath = this.ctx.createGain();
      this.breath.connect(this.master);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private load(ctx: AudioContext): Promise<AudioBuffer> {
    this.loop ??= (async () => {
      const file = (soundFiles.breath ?? []).find((name) => /^ambient/i.test(name));
      if (file) {
        try {
          const response = await fetch(`${import.meta.env.BASE_URL}sounds/breath/${encodeURIComponent(file)}`);
          if (response.ok) return await ctx.decodeAudioData(await response.arrayBuffer());
        } catch {
          // Falls through to the generated tone.
        }
      }
      return makeBreathPad(ctx);
    })();
    return this.loop;
  }

  /** Slowly fades the tone in. Does nothing if it's already playing. */
  async start(level = 0.3, fadeSeconds = 3.5): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.breath || this.source) return;
    const token = ++this.token;
    const buffer = await this.load(ctx);
    if (token !== this.token) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(level, ctx.currentTime + fadeSeconds);
    source.connect(gain).connect(this.breath);
    source.start();
    this.source = source;
    this.gain = gain;
  }

  /** Swells the tone with the breath. Called from the same clock as the circle and words. */
  setBreath(fill: number): void {
    if (!this.ctx || !this.breath || this.holding) return;
    const now = this.ctx.currentTime;
    this.breath.gain.cancelScheduledValues(now);
    this.breath.gain.setTargetAtTime(0.62 + 0.38 * fill, now, 0.08);
  }

  /** Fades the tone out gently while the session is paused, and lets it return. */
  setHold(hold: boolean): void {
    this.holding = hold;
    if (!this.ctx || !this.breath) return;
    const now = this.ctx.currentTime;
    this.breath.gain.cancelScheduledValues(now);
    this.breath.gain.setTargetAtTime(hold ? 0 : 0.62, now, hold ? 0.25 : 0.2);
  }

  /**
   * While the page is hidden, nothing draws frames, so the swell can't follow the circle.
   * Instead the whole rest of the session's swell is handed to the audio system at once:
   * `level(t)` gives the breath, from 0 to 1, t seconds from now. After `seconds` the tone
   * fades away, as the session has ended.
   */
  followBreath(level: (t: number) => number, seconds: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.breath || this.holding || seconds <= 0.1) return;
    const STEP = 0.05;
    const count = Math.max(2, Math.ceil(seconds / STEP) + 1);
    const curve = new Float32Array(count);
    for (let i = 0; i < count; i++) curve[i] = 0.62 + 0.38 * level((i / (count - 1)) * seconds);
    const start = ctx.currentTime + 0.02;
    this.breath.gain.cancelScheduledValues(ctx.currentTime);
    this.breath.gain.setValueAtTime(this.breath.gain.value, ctx.currentTime);
    this.breath.gain.setValueCurveAtTime(curve, start, seconds);
    this.breath.gain.setTargetAtTime(0, start + seconds, 0.6);
  }

  /** The page is back: the circle takes over the swell again from where it is. */
  stopFollowing(): void {
    const ctx = this.ctx;
    if (!ctx || !this.breath) return;
    const now = ctx.currentTime;
    const value = this.breath.gain.value;
    this.breath.gain.cancelScheduledValues(now);
    this.breath.gain.setValueAtTime(value, now);
  }

  /** Holds the sound while the page is hidden and no session is breathing. */
  setPaused(paused: boolean): void {
    if (!this.ctx) return;
    void (paused ? this.ctx.suspend() : this.ctx.resume());
  }

  /** Slowly fades the tone out. */
  stop(fadeSeconds = 1.8): void {
    this.token++;
    const ctx = this.ctx;
    const source = this.source;
    const gain = this.gain;
    this.source = null;
    this.gain = null;
    if (!ctx || !source || !gain) return;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
    source.stop(now + fadeSeconds + 0.05);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(muted ? 0 : MASTER, now, 0.18);
  }

  get isMuted(): boolean {
    return this.muted;
  }
}

export const audio = new AudioEngine();
