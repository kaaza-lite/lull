import { TIERS, WaterRenderer, type Crown, type Sprite } from './renderer';

export type WaterMode = 'ambient' | 'active';

export interface ImpactInfo {
  /** 0 left of screen, 1 right. */
  x: number;
  /** 0 soft, 1 full. */
  strength: number;
}

interface Scheduled {
  at: number;
  run: () => void;
}

interface Droplet {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  rippleSize: number;
}

interface LiveCrown {
  x: number;
  y: number;
  born: number;
  strength: number;
  seed: number;
}

interface Faller {
  x: number;
  y: number;
  born: number;
  strength: number;
}

const FALL_TIME = 0.15;
const CROWN_LIFE = 0.34;
const GRAVITY = 3.2;
/** Height at which an airborne drop reads as this much closer to the camera. */
const LENS = 0.62;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * The behaviour of the water: when drops fall, what each impact does over time,
 * and how the picture stays smooth on a slow phone.
 *
 * A real drop isn't a single event. It digs a cavity with a raised crown, the
 * cavity collapses and throws up a thin column (the Worthington jet), and the
 * column sheds a droplet that falls back. Each step here makes its own ring,
 * which is why one drop leaves a soft train of ripples.
 */
export class WaterEffect {
  private renderer: WaterRenderer;
  private raf = 0;
  private running = false;
  private lastFrame = 0;
  private clock = 0;
  private scheduled: Scheduled[] = [];
  private droplets: Droplet[] = [];
  private crowns: LiveCrown[] = [];
  private fallers: Faller[] = [];
  private mode: WaterMode = 'ambient';
  private reducedMotion = false;

  /** Rises with each tap and fades slowly. Drives how often drops fall on their own. */
  private energy = 0;
  private nextAutoDrop = 0;

  // Quality watching
  private tierIndex: number;
  private tierPinned = false;
  private frameTimes = 0;
  private frameCount = 0;
  private settleUntil = 0;

  /** Runs when a drop touches the water, so sound lines up with sight. */
  onImpact: ((info: ImpactInfo) => void) | null = null;
  onQualityChange: ((level: number) => void) | null = null;

  private constructor(
    private canvas: HTMLCanvasElement,
    tierIndex: number,
    pinned: boolean,
  ) {
    this.tierIndex = tierIndex;
    this.tierPinned = pinned;
    this.renderer = new WaterRenderer(canvas, tierIndex);
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.setReducedMotion(media.matches);
    media.addEventListener('change', (e) => this.setReducedMotion(e.matches));
  }

  /** Returns null if this device can't run it, so the app can use the quiet fallback. */
  static create(canvas: HTMLCanvasElement): WaterEffect | null {
    const forced = new URLSearchParams(location.search).get('quality');
    const pinned = forced !== null && import.meta.env.DEV;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    const initial = pinned ? Number(forced) : coarse ? 1 : 0;
    try {
      return new WaterEffect(canvas, initial, pinned);
    } catch (error) {
      console.warn('Water effect unavailable, using the fallback.', error);
      return null;
    }
  }

  private setReducedMotion(on: boolean): void {
    this.reducedMotion = on;
    this.renderer.timeScale = on ? 0.4 : 1;
  }

  private handleResize = (): void => {
    this.renderer.resize(this.canvas.clientWidth || innerWidth, this.canvas.clientHeight || innerHeight);
    this.settleUntil = this.clock + 1;
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    cancelAnimationFrame(this.raf);
    this.scheduled = [];
    this.droplets = [];
    this.crowns = [];
    this.fallers = [];
  };

  private handleContextRestored = (): void => {
    this.renderer.init();
    if (this.running) {
      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  };

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    this.settleUntil = this.clock + 1.2;
    this.raf = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** 'ambient' is the dim, cheap background on the home screen. 'active' is the full effect. */
  setMode(mode: WaterMode): void {
    this.mode = mode;
    this.renderer.setScaleFactor(mode === 'ambient' ? 0.75 : 1);
    this.settleUntil = this.clock + 1;
    this.frameCount = 0;
    this.frameTimes = 0;
    if (mode === 'ambient') {
      this.energy = 0;
      this.nextAutoDrop = this.clock + rand(3, 6);
    } else {
      this.nextAutoDrop = this.clock + 7;
    }
  }

  /**
   * The person tapped. A drop lands where they touched, and the water becomes a
   * little busier: more taps mean more frequent drops, which fade back to quiet.
   */
  tap(x: number, y: number): void {
    this.drop(x, y, rand(0.8, 1));
    this.energy = Math.min(1, this.energy + 0.15);
    this.nextAutoDrop = Math.min(this.nextAutoDrop, this.clock + this.autoInterval());
  }

  private autoInterval(): number {
    const quiet = this.reducedMotion ? 11 : 7.5;
    const busy = this.reducedMotion ? 3 : 0.42;
    const e = Math.pow(this.energy, 1.2);
    return (quiet + (busy - quiet) * e) * rand(0.72, 1.28);
  }

  /** A drop starts falling toward x, y (0..1, with y measured from the bottom). */
  drop(x: number, y: number, strength = 0.9): void {
    this.fallers.push({ x, y, born: this.clock, strength });
    this.after(FALL_TIME, () => this.impact(x, y, strength));
  }

  private after(delay: number, run: () => void): void {
    this.scheduled.push({ at: this.clock + delay, run });
  }

  private impact(x: number, y: number, strength: number): void {
    const r = this.renderer;
    const s = strength;

    // The drop digs a cavity. Its lip rises around it.
    r.impulse(x, y, 0.024 * (0.8 + 0.3 * s), -0.34 * s, -0.021 * s);
    // A sharper, smaller push on top: this is what sends out the finest leading rings.
    r.impulse(x, y, 0.0105, -0.12 * s, -0.012 * s);
    this.crowns.push({ x, y, born: this.clock, strength: s, seed: Math.random() * 10 });

    // The cavity collapses and the centre springs back up.
    this.after(0.17, () => r.impulse(x, y, 0.017, 0.26 * s, 0.012 * s));

    if (!this.reducedMotion) {
      this.spawnSpray(x, y, s);
      this.after(0.19, () => this.spawnJet(x, y, s));
    }

    this.onImpact?.({ x, strength: s });
  }

  /** Fine droplets thrown off the crown rim. */
  private spawnSpray(x: number, y: number, s: number): void {
    const [ax, ay] = this.renderer.aspectRatio;
    const count = Math.round(rand(7, 12) * s);
    for (let i = 0; i < count; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(0.1, 0.34) * s;
      const start = rand(0.022, 0.038);
      this.droplets.push({
        x: x + (Math.cos(angle) * start) / ax,
        y: y + (Math.sin(angle) * start) / ay,
        z: 0.02,
        vx: (Math.cos(angle) * speed) / ax,
        vy: (Math.sin(angle) * speed) / ay,
        vz: rand(0.42, 1.0) * s,
        size: rand(0.0024, 0.0062),
        rippleSize: rand(0.005, 0.009),
      });
    }
  }

  /** The Worthington jet: seen from above, a bead rising toward the camera, then falling back. */
  private spawnJet(x: number, y: number, s: number): void {
    const [ax, ay] = this.renderer.aspectRatio;
    this.droplets.push({
      x,
      y,
      z: 0.01,
      vx: rand(-0.004, 0.004) / ax,
      vy: rand(-0.004, 0.004) / ay,
      vz: rand(0.95, 1.2) * s,
      size: rand(0.0072, 0.0098),
      rippleSize: 0.0135,
    });
  }

  private tick(dt: number): void {
    this.clock += dt;

    if (this.scheduled.length) {
      const due = this.scheduled.filter((e) => e.at <= this.clock);
      if (due.length) {
        this.scheduled = this.scheduled.filter((e) => e.at > this.clock);
        due.forEach((e) => e.run());
      }
    }

    // Busyness fades by half about every seven seconds.
    this.energy *= Math.pow(0.5, dt / 7);
    if (this.clock >= this.nextAutoDrop) {
      this.autoDrop();
      this.nextAutoDrop = this.clock + this.autoInterval();
    }

    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i];
      d.vz -= GRAVITY * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.z <= 0) {
        this.renderer.impulse(d.x, d.y, d.rippleSize, -0.1 * (d.rippleSize / 0.01), -0.0025);
        this.droplets.splice(i, 1);
      }
    }
    this.crowns = this.crowns.filter((c) => this.clock - c.born < CROWN_LIFE);
    this.fallers = this.fallers.filter((f) => this.clock - f.born < FALL_TIME);

    this.renderer.simulate(dt);
  }

  private autoDrop(): void {
    if (this.mode === 'ambient') {
      if (this.reducedMotion) return;
      this.drop(rand(0.14, 0.86), rand(0.3, 0.92), rand(0.34, 0.5));
      this.nextAutoDrop = this.clock + rand(6, 11);
      return;
    }
    // Around the middle, spreading out as the water gets busier.
    const spread = 0.13 + 0.17 * this.energy;
    const x = 0.5 + gaussian() * spread;
    const y = 0.5 + gaussian() * spread;
    this.drop(clamp(x, 0.05, 0.95), clamp(y, 0.05, 0.95), rand(0.5, 0.82));
  }

  private crownsToDraw(): Crown[] {
    return this.crowns.map((c) => {
      const t = (this.clock - c.born) / CROWN_LIFE;
      const rise = 1 - Math.pow(1 - t, 2.6);
      const s = c.strength;
      return {
        x: c.x,
        y: c.y,
        seed: c.seed,
        radius: (0.018 + 0.047 * rise) * (0.72 + 0.34 * s),
        wall: (0.0052 * (1 - t) + 0.0016) * (0.72 + 0.34 * s),
        spike: 0.009 * s * Math.sin(Math.min(t * 1.6, 1) * Math.PI),
        alpha: Math.min(t * 16, 1) * Math.pow(1 - t, 1.3) * 0.95,
      };
    });
  }

  private spritesToDraw(): Sprite[] {
    const sprites: Sprite[] = [];
    for (const f of this.fallers) {
      // Falling from near the camera: large and out of focus, then small and sharp.
      const t = (this.clock - f.born) / FALL_TIME;
      const z = (1 - t) * (1 - t);
      sprites.push({
        x: f.x,
        y: f.y,
        size: (0.0085 + z * 0.052) * (0.8 + 0.3 * f.strength),
        alpha: (0.25 + 0.75 * t) * Math.min(t * 7, 1),
        blur: z * 0.9,
      });
    }
    for (const d of this.droplets) {
      const scale = 1 + d.z * LENS;
      sprites.push({
        x: 0.5 + (d.x - 0.5) * scale,
        y: 0.5 + (d.y - 0.5) * scale,
        size: d.size * scale,
        alpha: 0.95,
        blur: Math.min(d.z * 0.34, 0.5),
      });
    }
    return sprites;
  }

  private ambient(): number {
    return this.mode === 'ambient' ? 0.024 : 0.021;
  }

  private draw(): void {
    const pace = this.reducedMotion ? 0.3 : 1;
    this.renderer.render(this.clock * pace, this.ambient(), this.crownsToDraw(), this.spritesToDraw());
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(raw, 1 / 20);
    this.tick(dt);
    this.draw();
    this.watchQuality(raw);
  };

  /** If frames are arriving late, quietly step down so the motion stays smooth. */
  private watchQuality(frameSeconds: number): void {
    if (this.tierPinned || this.clock < this.settleUntil || frameSeconds > 0.25) return;
    this.frameTimes += frameSeconds;
    this.frameCount++;
    // Judge after 50 frames, or sooner if frames are so slow that waiting would be noticeable.
    if (this.frameCount < 50 && this.frameTimes < 0.8) return;
    const average = this.frameTimes / this.frameCount;
    this.frameTimes = 0;
    this.frameCount = 0;
    if (average > 1 / 48 && this.tierIndex < TIERS.length - 1) {
      // Far too slow: skip a level rather than crawling down one at a time.
      const jump = average > 1 / 24 ? 2 : 1;
      this.tierIndex = Math.min(this.tierIndex + jump, TIERS.length - 1);
      this.renderer.setTier(this.tierIndex);
      this.settleUntil = this.clock + 0.4;
      this.onQualityChange?.(this.tierIndex);
    }
  }

  /** Test hook: jumps time forward, then renders one frame. */
  advance(seconds: number): void {
    const step = 1 / 60;
    for (let t = 0; t < seconds - 1e-6; t += step) this.tick(step);
    this.draw();
  }

  get quality(): number {
    return this.tierIndex;
  }

  get busyness(): number {
    return this.energy;
  }
}

function gaussian(): number {
  return (Math.random() + Math.random() + Math.random() - 1.5) / 0.87;
}

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}
