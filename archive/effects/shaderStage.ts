import type { EffectId } from '../config/emotions';
import { bindTexture, createProgram, createTarget, deleteTarget, type Program, type Target } from './gl';
import { FULLSCREEN_VS } from './glsl';

export interface Frame {
  time: number;
  dt: number;
  /** Sets a named value on the GPU program. */
  setFloat: (name: string, value: number) => void;
  setVec4Array: (name: string, values: Float32Array) => void;
  setProgress: (value: number) => void;
}

export interface SoundPlan {
  /** Loudness of the background loop, 0..1. */
  ambient: number;
  /** Loudness of the sound a tap makes. 0 means taps are silent. */
  tap: number;
  /** A soft sound now and then, between these many seconds apart. */
  every?: [number, number];
  everyGain?: number;
}

/** One full-screen effect. Each lives in its own file in effects/scenes/. */
export interface Scene {
  id: EffectId;
  fragment: string;
  /** Painted once, then available to the effect as a picture. */
  bake?: string;
  /** Upper limit on pixel density: soft effects look the same at less cost. */
  maxScale: number;
  /** Keeps real-time speed under reduced motion (the breathing pace must stay true). */
  fixedPace?: boolean;
  sound: SoundPlan;
  frame?: (f: Frame) => void;
  tap?: (x: number, y: number) => void;
}

const LEVELS = [1, 0.8, 0.64, 0.5, 0.4];
const MAX_TAPS = 6;

/** Runs one scene at a time on its own canvas, keeping it smooth on slow devices. */
export class ShaderStage {
  private programs = new Map<EffectId, Program>();
  private bakes = new Map<EffectId, Target>();
  private vao: WebGLVertexArrayObject | null;
  private locations = new Map<string, WebGLUniformLocation | null>();
  private scene: Scene | null = null;
  private program: Program | null = null;
  private raf = 0;
  private running = false;
  private last = 0;
  private time = 0;
  private taps: { x: number; y: number; at: number }[] = [];
  private tapData = new Float32Array(MAX_TAPS * 3);
  private level = 0;
  private frames = 0;
  private spent = 0;
  private settleUntil = 0;
  private cssWidth = 1;
  private cssHeight = 1;
  private bakedRatio = 0;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  onQualityChange: ((level: number) => void) | null = null;

  private constructor(
    private canvas: HTMLCanvasElement,
    private gl: WebGL2RenderingContext,
  ) {
    this.vao = gl.createVertexArray();
    window.addEventListener('resize', this.resize);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      cancelAnimationFrame(this.raf);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.programs.clear();
      this.bakes.clear();
      this.vao = gl.createVertexArray();
      const scene = this.scene;
      if (scene && this.running) {
        this.running = false;
        this.run(scene);
      }
    });
    window
      .matchMedia('(prefers-reduced-motion: reduce)')
      .addEventListener('change', (e) => (this.reducedMotion = e.matches));
    this.resize();
  }

  static create(canvas: HTMLCanvasElement): ShaderStage | null {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: import.meta.env.DEV,
    });
    return gl ? new ShaderStage(canvas, gl) : null;
  }

  private resize = (): void => {
    this.cssWidth = this.canvas.clientWidth || innerWidth;
    this.cssHeight = this.canvas.clientHeight || innerHeight;
    this.applySize();
    const ratio = this.cssWidth / this.cssHeight;
    if (Math.abs(ratio - this.bakedRatio) / (this.bakedRatio || 1) > 0.02) {
      this.bakes.forEach((t) => deleteTarget(this.gl, t));
      this.bakes.clear();
      this.bakedRatio = ratio;
      if (this.scene && this.running) this.ensureBake(this.scene);
    }
  };

  private applySize(): void {
    const max = this.scene?.maxScale ?? 1;
    const ratio = Math.min(window.devicePixelRatio || 1, max) * LEVELS[this.level];
    this.canvas.width = Math.max(2, Math.round(this.cssWidth * ratio));
    this.canvas.height = Math.max(2, Math.round(this.cssHeight * ratio));
  }

  private get aspect(): [number, number] {
    const short = Math.min(this.cssWidth, this.cssHeight);
    return [this.cssWidth / short, this.cssHeight / short];
  }

  private ensureBake(scene: Scene): void {
    if (!scene.bake || this.bakes.has(scene.id)) return;
    const gl = this.gl;
    const [ax, ay] = this.aspect;
    const short = 720;
    const w = Math.min(Math.round(short * ax), 2048);
    const h = Math.min(Math.round(short * ay), 2048);
    const target = createTarget(gl, w, h, {
      internal: gl.RGBA8,
      format: gl.RGBA,
      type: gl.UNSIGNED_BYTE,
      wrap: gl.MIRRORED_REPEAT,
    });
    const program = createProgram(gl, FULLSCREEN_VS, scene.bake);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, w, h);
    gl.useProgram(program.handle);
    gl.uniform2f(program.u.uAspect ?? null, ax, ay);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.deleteProgram(program.handle);
    this.bakes.set(scene.id, target);
  }

  run(scene: Scene): void {
    const gl = this.gl;
    this.scene = scene;
    this.time = 0;
    this.taps = [];
    this.locations.clear();
    this.applySize();
    this.ensureBake(scene);
    let program = this.programs.get(scene.id);
    if (!program) {
      program = createProgram(gl, FULLSCREEN_VS, scene.fragment);
      this.programs.set(scene.id, program);
    }
    this.program = program;
    this.settleUntil = 1;
    this.frames = 0;
    this.spent = 0;
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  tap(x: number, y: number): void {
    this.taps.push({ x, y, at: this.time });
    if (this.taps.length > MAX_TAPS) this.taps.shift();
    this.scene?.tap?.(x, y);
  }

  private location(name: string): WebGLUniformLocation | null {
    if (!this.locations.has(name)) {
      this.locations.set(name, this.program ? this.gl.getUniformLocation(this.program.handle, name) : null);
    }
    return this.locations.get(name) ?? null;
  }

  private tick(dt: number): void {
    const scene = this.scene;
    const program = this.program;
    if (!scene || !program) return;
    const gl = this.gl;
    const pace = this.reducedMotion && !scene.fixedPace ? 0.35 : 1;
    this.time += dt * pace;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(program.handle);
    const [ax, ay] = this.aspect;
    gl.uniform2f(this.location('uAspect'), ax, ay);
    gl.uniform1f(this.location('uTime'), this.time);
    gl.uniform1f(this.location('uCalm'), this.reducedMotion ? 1 : 0);
    for (let i = 0; i < MAX_TAPS; i++) {
      const tap = this.taps[i];
      this.tapData[i * 3] = tap?.x ?? 0;
      this.tapData[i * 3 + 1] = tap?.y ?? 0;
      this.tapData[i * 3 + 2] = tap ? this.time - tap.at : 1e4;
    }
    gl.uniform3fv(this.location('uTaps'), this.tapData);
    const bake = this.bakes.get(scene.id);
    if (bake) bindTexture(gl, 0, bake.texture, this.location('uBake'));

    scene.frame?.({
      time: this.time,
      dt: dt * pace,
      setFloat: (name, value) => gl.uniform1f(this.location(name), value),
      setVec4Array: (name, values) => gl.uniform4fv(this.location(name), values),
      setProgress: (value) => gl.uniform1f(this.location('uProgress'), value),
    });
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private loop = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000;
    this.last = now;
    this.tick(Math.min(raw, 1 / 20));

    if (this.time < this.settleUntil || raw > 0.25) return;
    this.spent += raw;
    this.frames++;
    if (this.frames < 50 && this.spent < 0.8) return;
    const average = this.spent / this.frames;
    this.frames = 0;
    this.spent = 0;
    if (average > 1 / 48 && this.level < LEVELS.length - 1) {
      this.level = Math.min(this.level + (average > 1 / 24 ? 2 : 1), LEVELS.length - 1);
      this.applySize();
      this.settleUntil = this.time + 0.4;
      this.onQualityChange?.(this.level);
    }
  };

  /** Test hook: jumps time forward and draws one frame. */
  advance(seconds: number): void {
    const step = 1 / 30;
    for (let t = 0; t < seconds; t += step) this.tick(step);
  }

  get quality(): number {
    return this.level;
  }
}
