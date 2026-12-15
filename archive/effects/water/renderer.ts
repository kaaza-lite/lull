import { bindTexture, createProgram, createTarget, deleteTarget, type Program, type Target } from '../gl';
import {
  BLUR_FS,
  CAUSTIC_FS,
  CAUSTIC_VS,
  CROWN_FS,
  CROWN_VS,
  DROPLET_FS,
  DROPLET_VS,
  FLOOR_FS,
  FULLSCREEN_VS,
  IMPULSE_FS,
  IMPULSE_VS,
  SIM_FS,
  SKY_FS,
  WATER_FS,
} from './shaders';

/** Quality levels, best first. The app steps down by itself if a device struggles. */
export interface Tier {
  /** Sharpness of the wave simulation (cells across the short side). */
  sim: number;
  /** Screen pixels per CSS pixel, before capping to the device's own. */
  pixelRatio: number;
  /** Density of the light-ray net. */
  rays: number;
  caustic: number;
  dispersion: boolean;
}

export const TIERS: Tier[] = [
  { sim: 384, pixelRatio: 2, rays: 170, caustic: 420, dispersion: true },
  { sim: 320, pixelRatio: 1.6, rays: 140, caustic: 384, dispersion: true },
  { sim: 320, pixelRatio: 1.25, rays: 110, caustic: 320, dispersion: false },
  { sim: 256, pixelRatio: 1, rays: 90, caustic: 256, dispersion: false },
  { sim: 192, pixelRatio: 0.75, rays: 64, caustic: 200, dispersion: false },
];

const REF_SIM = 384;
const REF_STEPS_PER_SECOND = 240;

export interface Crown {
  x: number;
  y: number;
  radius: number;
  wall: number;
  spike: number;
  alpha: number;
  seed: number;
}

export interface Sprite {
  x: number;
  y: number;
  /** Radius in short-side units. */
  size: number;
  alpha: number;
  blur: number;
}

export class WaterRenderer {
  readonly gl: WebGL2RenderingContext;
  private programs!: Record<'sim' | 'impulse' | 'caustic' | 'blur' | 'water' | 'floor' | 'sky' | 'droplet' | 'crown', Program>;
  private vao!: WebGLVertexArrayObject;
  private rayVao: WebGLVertexArrayObject | null = null;
  private rayBuffers: WebGLBuffer[] = [];
  private rayIndexCount = 0;
  private spriteVao!: WebGLVertexArrayObject;
  private spriteBuffer!: WebGLBuffer;
  private spriteData = new Float32Array(5 * 256);
  private state: [Target, Target] | null = null;
  private causticRaw: Target | null = null;
  private caustic: Target | null = null;
  private floor: Target | null = null;
  private sky: Target | null = null;
  private detail: WebGLTexture | null = null;

  private aspect: [number, number] = [1, 1];
  private cssWidth = 1;
  private cssHeight = 1;
  private accumulator = 0;

  tier: Tier;
  /** Lets ambient mode render softer and cheaper without changing the tier. */
  scaleFactor = 1;
  /** Ripples move this fast relative to real time (lower for reduced motion). */
  timeScale = 1;

  constructor(
    readonly canvas: HTMLCanvasElement,
    tierIndex: number,
  ) {
    this.tier = TIERS[tierIndex];
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: import.meta.env.DEV,
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.init();
  }

  /** Builds everything on the graphics card. Also runs again if the phone drops the context. */
  init(): void {
    const gl = this.gl;
    const hasFloat = gl.getExtension('EXT_color_buffer_float');
    const hasHalf = gl.getExtension('EXT_color_buffer_half_float');
    if (!hasFloat && !hasHalf) throw new Error('Floating-point render targets are not available');

    this.programs = {
      sim: createProgram(gl, FULLSCREEN_VS, SIM_FS),
      impulse: createProgram(gl, IMPULSE_VS, IMPULSE_FS),
      caustic: createProgram(gl, CAUSTIC_VS, CAUSTIC_FS, ['aPos']),
      blur: createProgram(gl, FULLSCREEN_VS, BLUR_FS),
      water: createProgram(gl, FULLSCREEN_VS, WATER_FS),
      floor: createProgram(gl, FULLSCREEN_VS, FLOOR_FS),
      sky: createProgram(gl, FULLSCREEN_VS, SKY_FS),
      droplet: createProgram(gl, DROPLET_VS, DROPLET_FS, ['aPos', 'aData']),
      crown: createProgram(gl, CROWN_VS, CROWN_FS),
    };
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('Could not create vertex array');
    this.vao = vao;

    const spriteVao = gl.createVertexArray();
    const spriteBuffer = gl.createBuffer();
    if (!spriteVao || !spriteBuffer) throw new Error('Could not create sprite buffers');
    this.spriteVao = spriteVao;
    this.spriteBuffer = spriteBuffer;
    gl.bindVertexArray(spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.spriteData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
    gl.bindVertexArray(null);

    this.detail = this.bakeDetail();
    this.sky = this.bake('sky', 512, 512);
    this.resize(this.cssWidth, this.cssHeight, true);
    this.buildRays();
  }

  /** Called when the window changes size. Only rebuilds the waves if the shape really changed. */
  resize(cssWidth: number, cssHeight: number, force = false): void {
    const gl = this.gl;
    const oldRatio = this.cssWidth / this.cssHeight;
    const newRatio = cssWidth / cssHeight;
    const shapeChanged = Math.abs(oldRatio - newRatio) / oldRatio > 0.02;
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.applyCanvasSize();

    if (!force && !shapeChanged && this.state) return;

    const short = Math.min(cssWidth, cssHeight);
    this.aspect = [cssWidth / short, cssHeight / short];
    this.allocateSim();
    this.allocateCaustic();

    // Painted once for this screen shape; a little larger on bigger screens.
    deleteTarget(gl, this.floor);
    const floorShort = Math.min(1024, Math.max(720, Math.round(short * 1.6)));
    this.floor = this.bake(
      'floor',
      Math.round(floorShort * this.aspect[0]),
      Math.round(floorShort * this.aspect[1]),
      gl.MIRRORED_REPEAT,
    );
  }

  /** Steps quality down to the given level. */
  setTier(index: number): void {
    const next = TIERS[index];
    const simChanged = next.sim !== this.tier.sim;
    const causticChanged = next.caustic !== this.tier.caustic;
    const raysChanged = next.rays !== this.tier.rays;
    this.tier = next;
    this.applyCanvasSize();
    if (simChanged) this.allocateSim();
    if (causticChanged) this.allocateCaustic();
    if (raysChanged) this.buildRays();
  }

  private applyCanvasSize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, this.tier.pixelRatio) * this.scaleFactor;
    const w = Math.max(2, Math.round(this.cssWidth * ratio));
    const h = Math.max(2, Math.round(this.cssHeight * ratio));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  setScaleFactor(scale: number): void {
    this.scaleFactor = scale;
    this.applyCanvasSize();
  }

  private allocateSim(): void {
    const gl = this.gl;
    if (this.state) {
      deleteTarget(gl, this.state[0]);
      deleteTarget(gl, this.state[1]);
    }
    const w = Math.round(this.tier.sim * this.aspect[0]);
    const h = Math.round(this.tier.sim * this.aspect[1]);
    const opts = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
    this.state = [createTarget(gl, w, h, opts), createTarget(gl, w, h, opts)];
  }

  private allocateCaustic(): void {
    const gl = this.gl;
    deleteTarget(gl, this.caustic);
    deleteTarget(gl, this.causticRaw);
    const short = this.tier.caustic;
    const w = Math.round(short * this.aspect[0]);
    const h = Math.round(short * this.aspect[1]);
    const make = () => {
      try {
        return createTarget(gl, w, h, { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT });
      } catch {
        return createTarget(gl, w, h, { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
      }
    };
    this.causticRaw = make();
    this.caustic = make();
  }

  private buildRays(): void {
    const gl = this.gl;
    this.rayBuffers.forEach((b) => gl.deleteBuffer(b));
    if (this.rayVao) gl.deleteVertexArray(this.rayVao);

    const n = this.tier.rays;
    const margin = 0.14;
    const positions = new Float32Array((n + 1) * (n + 1) * 2);
    let p = 0;
    for (let y = 0; y <= n; y++) {
      for (let x = 0; x <= n; x++) {
        positions[p++] = -margin + (x / n) * (1 + margin * 2);
        positions[p++] = -margin + (y / n) * (1 + margin * 2);
      }
    }
    const indices = new Uint32Array(n * n * 6);
    let i = 0;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const a = y * (n + 1) + x;
        const b = a + 1;
        const c = a + n + 1;
        const d = c + 1;
        indices[i++] = a;
        indices[i++] = b;
        indices[i++] = c;
        indices[i++] = b;
        indices[i++] = d;
        indices[i++] = c;
      }
    }
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vao || !vbo || !ibo) throw new Error('Could not create ray buffers');
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.rayVao = vao;
    this.rayBuffers = [vbo, ibo];
    this.rayIndexCount = indices.length;
  }

  private bake(which: 'sky' | 'floor', w: number, h: number, wrap?: number): Target {
    const gl = this.gl;
    const target = createTarget(gl, w, h, {
      internal: gl.RGBA8,
      format: gl.RGBA,
      type: gl.UNSIGNED_BYTE,
      wrap: wrap ?? gl.MIRRORED_REPEAT,
    });
    const program = this.programs[which];
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(program.handle);
    if (program.u.uAspect) gl.uniform2f(program.u.uAspect, this.aspect[0], this.aspect[1]);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return target;
  }

  /** Fine tileable ripple slopes for the ever-present gentle movement of the water. */
  private bakeDetail(): WebGLTexture {
    const gl = this.gl;
    const size = 256;
    const data = new Float32Array(size * size * 4);
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const waves = Array.from({ length: 64 }, () => {
      const k = 2 + Math.pow(rand(), 1.7) * 22;
      const angle = rand() * Math.PI * 2;
      // Integer wave numbers make the pattern repeat without a seam.
      const kx = Math.round(Math.cos(angle) * k);
      const ky = Math.round(Math.sin(angle) * k);
      const m = Math.hypot(kx, ky) || 1;
      return { kx, ky, amp: Math.pow(m, -0.85), phase: rand() * Math.PI * 2 };
    }).filter((w) => w.kx !== 0 || w.ky !== 0);

    let sum = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let dx = 0;
        let dy = 0;
        for (const w of waves) {
          const c = Math.cos(((w.kx * x + w.ky * y) / size) * Math.PI * 2 + w.phase) * w.amp;
          dx += c * w.kx;
          dy += c * w.ky;
        }
        const i = (y * size + x) * 4;
        data[i] = dx;
        data[i + 1] = dy;
        sum += dx * dx + dy * dy;
      }
    }
    const rms = Math.sqrt(sum / (size * size)) || 1;
    for (let i = 0; i < data.length; i += 4) {
      data[i] /= rms;
      data[i + 1] /= rms;
    }

    const texture = gl.createTexture();
    if (!texture) throw new Error('Could not create detail texture');
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size, size, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return texture;
  }

  private get stepsPerSecond(): number {
    return (this.tier.sim / REF_SIM) * REF_STEPS_PER_SECOND;
  }

  /** Moves the waves forward by dt seconds. */
  simulate(dt: number): void {
    this.accumulator += dt * this.timeScale * this.stepsPerSecond;
    let steps = Math.floor(this.accumulator);
    this.accumulator -= steps;
    steps = Math.min(steps, 12);
    if (!steps || !this.state) return;

    const gl = this.gl;
    const sps = this.stepsPerSecond;
    const ratio = this.tier.sim / REF_SIM;
    const speedRatio = REF_STEPS_PER_SECOND / sps;
    const p = this.programs.sim;
    gl.useProgram(p.handle);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);
    gl.uniform2f(p.u.uTexel, 1 / this.state[0].width, 1 / this.state[0].height);
    gl.uniform2f(p.u.uAspect, this.aspect[0], this.aspect[1]);
    gl.uniform1f(p.u.uC2, 0.12);
    gl.uniform1f(p.u.uDisperse, 2.6);
    gl.uniform1f(p.u.uVisc, 0.0032 * ratio * ratio * speedRatio);
    gl.uniform1f(p.u.uDamp, Math.exp(-0.16 / sps));
    gl.uniform1f(p.u.uEdgeDamp, 0.03 * speedRatio);
    gl.uniform1f(p.u.uEdgeWidth, 0.13);
    let [src, dst] = this.state;
    for (let i = 0; i < steps; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.framebuffer);
      gl.viewport(0, 0, dst.width, dst.height);
      bindTexture(gl, 0, src.texture, p.u.uState);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      [src, dst] = [dst, src];
    }
    this.state = [src, dst];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * Pushes on the surface. x, y are 0..1. radius is in short-side units.
   * height shifts the surface right now; velocity gives it a shove.
   */
  impulse(x: number, y: number, radius: number, height: number, velocity: number): void {
    if (!this.state) return;
    const gl = this.gl;
    const target = this.state[0];
    const p = this.programs.impulse;
    const spread = 2.8; // the patch reaches this many radii, where the shape is near zero
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(p.handle);
    gl.uniform2f(p.u.uCenter, x, y);
    gl.uniform2f(p.u.uHalf, (radius * spread) / this.aspect[0], (radius * spread) / this.aspect[1]);
    gl.uniform1f(p.u.uSpread, spread);
    gl.uniform1f(p.u.uAmpH, height);
    gl.uniform1f(p.u.uAmpV, velocity);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private setSharedWaveUniforms(p: Program, time: number, ambient: number): void {
    const gl = this.gl;
    if (!this.state || !this.detail) return;
    bindTexture(gl, 0, this.state[0].texture, p.u.uState);
    bindTexture(gl, 1, this.detail, p.u.uDetail);
    gl.uniform2f(p.u.uTexel, 1 / this.state[0].width, 1 / this.state[0].height);
    gl.uniform2f(p.u.uAspect, this.aspect[0], this.aspect[1]);
    // A wave's slope must look the same at any simulation sharpness.
    gl.uniform1f(p.u.uSlope, 7.5 * (this.tier.sim / REF_SIM));
    gl.uniform1f(p.u.uTime, time);
    gl.uniform1f(p.u.uAmbient, ambient);
  }

  render(time: number, ambient: number, crowns: Crown[], sprites: Sprite[]): void {
    if (!this.state || !this.caustic || !this.causticRaw || !this.floor || !this.sky) return;
    const gl = this.gl;

    // 1. Trace light onto the floor.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.causticRaw.framebuffer);
    gl.viewport(0, 0, this.causticRaw.width, this.causticRaw.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    let p = this.programs.caustic;
    gl.useProgram(p.handle);
    this.setSharedWaveUniforms(p, time, ambient);
    gl.uniform1f(p.u.uRefract, 0.15);
    gl.uniform1f(p.u.uAmbientLight, 6.0);
    gl.bindVertexArray(this.rayVao);
    gl.drawElements(gl.TRIANGLES, this.rayIndexCount, gl.UNSIGNED_INT, 0);
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.caustic.framebuffer);
    p = this.programs.blur;
    gl.useProgram(p.handle);
    bindTexture(gl, 0, this.causticRaw.texture, p.u.uTex);
    gl.uniform2f(p.u.uTexel, 1 / this.caustic.width, 1 / this.caustic.height);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // 2. Paint the water.
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    p = this.programs.water;
    gl.useProgram(p.handle);
    this.setSharedWaveUniforms(p, time, ambient);
    bindTexture(gl, 2, this.caustic.texture, p.u.uCaustic);
    bindTexture(gl, 3, this.floor.texture, p.u.uFloor);
    bindTexture(gl, 4, this.sky.texture, p.u.uSky);
    gl.uniform1f(p.u.uRefract, 0.07);
    gl.uniform1f(p.u.uDispersion, this.tier.dispersion ? 0.1 : 0.0);
    gl.uniform1f(p.u.uGlint, 1.4);
    gl.uniform1f(p.u.uReflect, 10.0);
    gl.uniform1f(p.u.uCausticGain, 1.0);
    gl.uniform1f(p.u.uExposure, 1.3);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3. The splash, floating above the surface.
    if (crowns.length || sprites.length) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.drawCrowns(crowns);
      this.drawSprites(sprites);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
  }

  private drawCrowns(crowns: Crown[]): void {
    if (!crowns.length) return;
    const gl = this.gl;
    const p = this.programs.crown;
    gl.useProgram(p.handle);
    gl.bindVertexArray(this.vao);
    for (const c of crowns) {
      const half = c.radius + c.wall * 3 + c.spike + 0.01;
      gl.uniform2f(p.u.uCenter, c.x, c.y);
      gl.uniform2f(p.u.uHalf, half / this.aspect[0], half / this.aspect[1]);
      gl.uniform1f(p.u.uRadius, c.radius / half);
      gl.uniform1f(p.u.uWall, c.wall / half);
      gl.uniform1f(p.u.uSpike, c.spike / half);
      gl.uniform1f(p.u.uAlpha, c.alpha);
      gl.uniform1f(p.u.uSeed, c.seed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  private drawSprites(sprites: Sprite[]): void {
    if (!sprites.length) return;
    const gl = this.gl;
    const pixelsPerUnit = Math.min(this.canvas.width, this.canvas.height);
    const count = Math.min(sprites.length, 256);
    for (let i = 0; i < count; i++) {
      const s = sprites[i];
      const o = i * 5;
      this.spriteData[o] = s.x;
      this.spriteData[o + 1] = s.y;
      this.spriteData[o + 2] = Math.max(2, s.size * 2 * pixelsPerUnit);
      this.spriteData[o + 3] = s.alpha;
      this.spriteData[o + 4] = s.blur;
    }
    gl.useProgram(this.programs.droplet.handle);
    gl.bindVertexArray(this.spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.spriteData.subarray(0, count * 5));
    gl.drawArrays(gl.POINTS, 0, count);
  }

  get aspectRatio(): [number, number] {
    return this.aspect;
  }
}
