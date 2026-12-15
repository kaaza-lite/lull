import soundFiles from 'virtual:sound-manifest';
import { makeReverbImpulse, synthKits } from './synth';

interface ElementSounds {
  oneShots: AudioBuffer[];
  ambient: AudioBuffer | null;
  lastIndex: number;
}

export interface TriggerOptions {
  /** 0..1, multiplied with the slight random variation. */
  gain?: number;
  /** -1 left, 1 right. */
  pan?: number;
}

const MAX_VOICES = 10;

/**
 * All sound goes through here. It looks for real files first, falls back to
 * generated sounds, and varies every trigger so no two sound identical.
 * Nothing plays until unlock() runs inside a tap, which is the browser's rule.
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private loaded = new Map<string, Promise<ElementSounds>>();
  private voices = 0;
  private ambientSource: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientToken = 0;
  private muted = false;

  /** Call from inside a tap or click handler. */
  unlock(): void {
    if (!this.ctx) this.build();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  private build(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.9;

    // A safety net: nothing can jump out loud, however many drops overlap.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.knee.value = 18;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.006;
    limiter.release.value = 0.28;
    master.connect(limiter).connect(ctx.destination);

    const dry = ctx.createGain();
    dry.gain.value = 0.5;
    dry.connect(master);

    const reverb = ctx.createConvolver();
    reverb.buffer = makeReverbImpulse(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.16;
    wet.connect(reverb).connect(master);

    this.ctx = ctx;
    this.master = master;
    this.dry = dry;
    this.wet = wet;
  }

  /** Real files for this element where they exist, generated sounds for the rest. */
  private load(element: string): Promise<ElementSounds> {
    const existing = this.loaded.get(element);
    if (existing) return existing;
    const promise = this.loadFresh(element);
    this.loaded.set(element, promise);
    return promise;
  }

  private async loadFresh(element: string): Promise<ElementSounds> {
    const ctx = this.ctx;
    if (!ctx) throw new Error('Audio is not ready');
    const files = soundFiles[element] ?? [];
    const decode = async (name: string): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}sounds/${element}/${encodeURIComponent(name)}`);
        if (!response.ok) return null;
        return await ctx.decodeAudioData(await response.arrayBuffer());
      } catch {
        return null;
      }
    };
    const isAmbient = (name: string) => /^ambient/i.test(name);
    const present = (b: AudioBuffer | null): b is AudioBuffer => b !== null;

    const oneShots = (await Promise.all(files.filter((n) => !isAmbient(n)).map(decode))).filter(present);
    const ambients = (await Promise.all(files.filter(isAmbient).map(decode))).filter(present);

    const kit = synthKits[element];
    return {
      oneShots: oneShots.length ? oneShots : (kit?.oneShots(ctx) ?? []),
      ambient: ambients[0] ?? kit?.ambient(ctx) ?? null,
      lastIndex: -1,
    };
  }

  /** Prepares an element ahead of time so its first sound isn't late. */
  preload(element: string): void {
    if (this.ctx) void this.load(element);
  }

  /** Plays one random variation with a slight change of pitch and volume. */
  async trigger(element: string, options: TriggerOptions = {}): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.dry || !this.wet || this.voices >= MAX_VOICES) return;
    const sounds = await this.load(element);
    if (!sounds.oneShots.length) return;

    // Random, but never the same sample twice in a row.
    let index = Math.floor(Math.random() * sounds.oneShots.length);
    if (index === sounds.lastIndex && sounds.oneShots.length > 1) {
      index = (index + 1) % sounds.oneShots.length;
    }
    sounds.lastIndex = index;

    const source = ctx.createBufferSource();
    source.buffer = sounds.oneShots[index];
    source.playbackRate.value = Math.pow(2, (Math.random() * 2 - 1) * (1.5 / 12)); // up to 1.5 semitones

    const gain = ctx.createGain();
    gain.gain.value = (options.gain ?? 1) * (0.72 + Math.random() * 0.28);

    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, options.pan ?? 0));

    source.connect(gain).connect(pan);
    pan.connect(this.dry);
    pan.connect(this.wet);

    this.voices++;
    source.onended = () => {
      this.voices--;
      gain.disconnect();
      pan.disconnect();
    };
    source.start();
  }

  /** Slowly fades in an element's background loop. */
  async startAmbient(element: string, level = 0.5, fadeSeconds = 3.5): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.stopAmbient(1.2);
    const token = ++this.ambientToken;
    const sounds = await this.load(element);
    if (token !== this.ambientToken || !sounds.ambient) return;

    const source = ctx.createBufferSource();
    source.buffer = sounds.ambient;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(level, ctx.currentTime + fadeSeconds);
    source.connect(gain).connect(this.master);
    source.start();
    this.ambientSource = source;
    this.ambientGain = gain;
  }

  /** Slowly fades out whatever loop is playing. */
  stopAmbient(fadeSeconds = 1.8): void {
    this.ambientToken++;
    const ctx = this.ctx;
    const source = this.ambientSource;
    const gain = this.ambientGain;
    this.ambientSource = null;
    this.ambientGain = null;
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
    this.master.gain.setTargetAtTime(muted ? 0 : 0.9, now, 0.18);
  }

  get isMuted(): boolean {
    return this.muted;
  }
}

export const audio = new AudioEngine();
