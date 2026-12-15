/**
 * Paints the glowing circle. WebGL is used because it can add a tiny invisible
 * grain, which keeps these very soft dark gradients from breaking into bands.
 *
 * Each colour is a soft pool of light inside the circle. One feeling gives one
 * solid colour. Several feelings flow into each other.
 */

export type Rgb = [number, number, number];

export const MAX_COLORS = 8;

export interface ColorPool {
  color: Rgb;
  /** Position inside the circle, where 1 is the rim. */
  x: number;
  y: number;
  /** 0 is absent, 1 is fully present. */
  weight: number;
}

export interface CircleFrame {
  background: Rgb;
  pools: ColorPool[];
  /** How visible the circle is, 0 to 1. */
  presence: number;
  /** How full the breath is, 0 to 1. */
  fill: number;
  /** Centre of the circle in pixels from the top of the canvas, and its largest radius in pixels. */
  centerY: number;
  maxRadius: number;
  time: number;
  gentle: boolean;
}

const VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform vec3 uBackground;
uniform vec3 uColors[${MAX_COLORS}];
uniform vec3 uPools[${MAX_COLORS}]; // x, y, weight
uniform vec2 uAspect, uCenter;
uniform float uFill, uPresence, uRMax, uGentle, uTime;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float cloud(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03; a *= 0.5; }
  return v / 0.875;
}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// The colour at a point: every pool contributes, more strongly the nearer it is.
vec3 tone(vec2 q) {
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < ${MAX_COLORS}; i++) {
    float w = uPools[i].z;
    if (w < 0.001) continue;
    vec2 d = q - uPools[i].xy;
    float k = w * (exp(-dot(d, d) * 2.2) + 0.002);
    sum += uColors[i] * k;
    total += k;
  }
  return total > 0.0 ? sum / total : vec3(0.0);
}

void main() {
  vec2 P = (vUv - uCenter) * uAspect;
  float d = length(P);
  float fill = uFill;
  float low = uRMax * 0.43;
  float r = low + (uRMax - low) * fill * mix(1.0, 0.6, uGentle);
  // Everything is measured against the circle, so it looks the same at any size.
  float unit = 0.3 / uRMax;

  // Colours stay put as the circle grows, and the halo takes the colour of its nearest edge.
  vec2 q = P / r;
  float reach = length(q);
  if (reach > 1.1) q *= 1.1 / reach;
  q += (vec2(cloud(q * 1.3 + uTime * 0.02), cloud(q * 1.3 + 7.0 - uTime * 0.015)) - 0.5) * 0.5;
  vec3 tint = tone(q);

  vec3 col = uBackground;
  col += tint * 0.067 * (0.5 + fill * 0.8) * exp(-d * unit * 1.6) * uPresence;

  // A wide, soft halo of light around the circle.
  float outer = max(d - r, 0.0) * unit;
  col += tint * 0.46 * exp(-outer * outer * 40.0) * (0.42 + 0.42 * fill) * uPresence;
  col += tint * 0.20 * exp(-outer * 5.0) * (0.34 + 0.3 * fill) * uPresence;

  // The body, a little deeper in the middle, with a soft rim all the way round.
  float inside = smoothstep(r + 0.03 / unit, r - 0.045 / unit, d);
  float depth = clamp(d / r, 0.0, 1.0);
  vec3 inner = mix(tint * 0.8, tint, depth * depth);
  inner *= 0.82 + 0.34 * cloud(P * unit * 3.8 + vec2(uTime * 0.03, -uTime * 0.02));
  col = mix(col, inner * (0.7 + 0.3 * fill), inside * uPresence);

  vec2 V = vUv - 0.5;
  col *= 1.0 - dot(V, V) * 0.5;

  // A soft film-like curve, then the grain.
  vec3 c = col * (2.51 * col + 0.03) / (col * (2.43 * col + 0.59) + 0.14);
  c = sqrt(clamp(c, 0.0, 1.0));
  o = vec4(c + (grain(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

/** The same curve the shader ends with. */
const curve = (x: number) => Math.sqrt(Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));

/** Converts a hex colour so that it appears on screen as exactly that colour. */
export function hexToLight(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  const solve = (value: number) => {
    let a = 0;
    let b = 8;
    for (let i = 0; i < 24; i++) {
      const m = (a + b) / 2;
      if (curve(m) < value) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  return [solve(((n >> 16) & 255) / 255), solve(((n >> 8) & 255) / 255), solve((n & 255) / 255)];
}

export class BreathCircle {
  private program!: WebGLProgram;
  private vao!: WebGLVertexArrayObject | null;
  private u = new Map<string, WebGLUniformLocation | null>();
  private colors = new Float32Array(MAX_COLORS * 3);
  private pools = new Float32Array(MAX_COLORS * 3);
  private cssWidth = 1;
  private cssHeight = 1;

  private constructor(
    private canvas: HTMLCanvasElement,
    private gl: WebGL2RenderingContext,
  ) {
    this.build();
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.build());
    this.resize();
  }

  /** Returns null where WebGL isn't available, so the app can use a CSS circle instead. */
  static create(canvas: HTMLCanvasElement): BreathCircle | null {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: import.meta.env.DEV,
    });
    if (!gl) return null;
    try {
      return new BreathCircle(canvas, gl);
    } catch (error) {
      console.warn('Using the CSS circle instead.', error);
      return null;
    }
  }

  private build(): void {
    const gl = this.gl;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('Could not create shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader failed');
      return shader;
    };
    const program = gl.createProgram();
    if (!program) throw new Error('Could not create program');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'Link failed');
    this.program = program;
    this.vao = gl.createVertexArray();
    this.u.clear();
    gl.useProgram(program);
    gl.bindVertexArray(this.vao);
  }

  private loc(name: string): WebGLUniformLocation | null {
    if (!this.u.has(name)) this.u.set(name, this.gl.getUniformLocation(this.program, name));
    return this.u.get(name) ?? null;
  }

  resize(): void {
    this.cssWidth = this.canvas.clientWidth || innerWidth;
    this.cssHeight = this.canvas.clientHeight || innerHeight;
    // The picture is very soft, so full phone resolution would cost battery for nothing.
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    // Setting these wipes the picture, so only do it when the size really changed:
    // this runs on every frame while the controls below are growing.
    const width = Math.round(this.cssWidth * ratio);
    const height = Math.round(this.cssHeight * ratio);
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  draw(f: CircleFrame): void {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    const short = Math.min(this.cssWidth, this.cssHeight);
    f.pools.forEach((pool, i) => {
      this.colors.set(pool.color, i * 3);
      this.pools.set([pool.x, pool.y, pool.weight], i * 3);
    });
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform3fv(this.loc('uBackground'), f.background);
    gl.uniform3fv(this.loc('uColors'), this.colors);
    gl.uniform3fv(this.loc('uPools'), this.pools);
    gl.uniform2f(this.loc('uAspect'), this.cssWidth / short, this.cssHeight / short);
    gl.uniform2f(this.loc('uCenter'), 0.5, 1 - f.centerY / this.cssHeight);
    gl.uniform1f(this.loc('uFill'), f.fill);
    gl.uniform1f(this.loc('uPresence'), f.presence);
    gl.uniform1f(this.loc('uRMax'), f.maxRadius / short);
    gl.uniform1f(this.loc('uGentle'), f.gentle ? 1 : 0);
    gl.uniform1f(this.loc('uTime'), f.gentle ? 0 : f.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
