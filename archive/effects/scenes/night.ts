import { COMMON, FINISH, HEADER, NOISE, PINES } from '../glsl';
import type { Scene } from '../shaderStage';

/** The still landscape: stars, a soft band of sky, a far ridge and a tree line. Painted once. */
const BAKE = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform vec2 uAspect;
${NOISE}
${PINES}
float stars(vec2 p, float scale, float seed) {
  vec2 st = p * scale + seed;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  vec2 r = hash2(id + seed);
  if (r.x > 0.20) return 0.0;
  vec2 q = f - (r - 0.5) * 0.74;
  float size = mix(0.018, 0.075, pow(r.y, 4.0));
  return smoothstep(size, 0.0, length(q)) * (0.25 + r.y);
}
void main() {
  vec2 p = vUv * uAspect;
  float y = vUv.y;
  vec3 col = mix(vec3(0.020, 0.052, 0.066), vec3(0.004, 0.011, 0.030), smoothstep(0.22, 0.9, y));

  // The faint river of the galaxy, crossing diagonally.
  float band = dot(p - uAspect * 0.5, normalize(vec2(0.55, -0.83)));
  float dust = fbm(p * 3.0 + 2.0) * fbm(p * 7.0);
  float milky = exp(-band * band * 14.0);
  col += vec3(0.028, 0.034, 0.048) * milky * (0.5 + 1.8 * dust);

  float s = stars(p, 42.0, 1.0) * 0.8 + stars(p, 86.0, 5.0) * 0.55 + stars(p, 170.0, 9.0) * 0.4 * (0.4 + milky);
  col += vec3(0.76, 0.84, 0.92) * s * smoothstep(0.26, 0.5, y);

  // A low mist of light near the horizon.
  col += vec3(0.020, 0.044, 0.046) * exp(-pow((y - 0.33) * 4.5, 2.0));

  vec2 q = vec2(p.x, y);
  float far = 0.29 + 0.03 * fbm(vec2(p.x * 1.2, 3.0));
  float farTrees = pines(q, far, 26.0, 3.0);
  col = mix(col, vec3(0.012, 0.034, 0.042), farTrees);
  // Mist settles between the two rows of trees.
  col += vec3(0.008, 0.019, 0.021) * exp(-pow((y - far) * 18.0, 2.0));
  float near = 0.215 + 0.022 * fbm(vec2(p.x * 1.6, 11.0));
  float nearTrees = pines(q + vec2(4.0, 0.0), near, 11.0, 11.0);
  col = mix(col, vec3(0.004, 0.012, 0.016), nearTrees);

  // The meadow, in front of everything.
  float ground = 0.215 + 0.03 * fbm(vec2(p.x * 2.0, 8.0));
  col = mix(col, vec3(0.005, 0.015, 0.016) * (0.8 + 0.6 * fbm(p * 15.0)), smoothstep(ground + 0.003, ground - 0.003, y));

  o = vec4(sqrt(clamp(col, 0.0, 1.0)) + (hash1(gl_FragCoord.xy) - 0.5) * 2.0 / 255.0, 1.0);
}`;

const COUNT = 26;

const FRAGMENT = `${HEADER}
${COMMON}
${NOISE}
${FINISH}
uniform vec4 uFlies[${COUNT}]; // x, y (screen units), brightness, size

void main() {
  vec2 p = vUv * uAspect;
  vec3 col = texture(uBake, vUv).rgb;
  col *= col;
  col *= 1.0 + 0.08 * sin(uTime * 0.04);

  vec3 light = vec3(0.0);
  for (int i = 0; i < ${COUNT}; i++) {
    vec4 f = uFlies[i];
    vec2 d = p - f.xy;
    float r2 = dot(d, d);
    float scale = f.w;
    float core = exp(-r2 / (0.000026 * scale * scale));
    float halo = exp(-r2 / (0.0017 * scale * scale)) * 0.30;
    float wide = exp(-r2 / (0.016 * scale * scale)) * 0.055;
    light += (core * 1.9 + halo + wide) * f.z;
  }
  col += light * vec3(0.66, 0.82, 0.27) * 0.8;
  // The glow lends a little colour to the mist.
  col += vec3(0.015, 0.03, 0.01) * smoothstep(0.0, 1.4, length(light));

  vec2 P = vUv - 0.5;
  col *= 1.0 - dot(P, P) * 0.56;
  o = finish(col * 1.0);
}`;

export function createNight(): Scene {
  const random = (a: number, b: number) => a + Math.random() * (b - a);
  const short = () => Math.min(innerWidth, innerHeight);
  const ax = () => innerWidth / short();
  const ay = () => innerHeight / short();

  const flies = Array.from({ length: COUNT }, () => ({
    x: Math.random(),
    y: Math.pow(Math.random(), 1.25) * 0.62 + 0.11,
    wobbleX: random(0.03, 0.09),
    wobbleY: random(0.02, 0.06),
    speedA: random(0.05, 0.14),
    speedB: random(0.09, 0.2),
    phase: random(0, 100),
    glow: random(0.14, 0.3),
    glowPhase: random(0, 100),
    size: random(0.7, 1.35) * (Math.random() < 0.2 ? 1.5 : 1),
    pull: 0,
  }));
  const data = new Float32Array(COUNT * 4);
  let tapX = 0.5;
  let tapY = 0.5;
  let drift = 0;

  return {
    id: 'night',
    fragment: FRAGMENT,
    bake: BAKE,
    maxScale: 1.5,
    sound: { ambient: 0.26, tap: 0.3, every: [9, 22], everyGain: 0.1 },
    frame({ time, dt, setVec4Array }) {
      drift += dt * 0.006;
      flies.forEach((f, i) => {
        f.pull = Math.max(0, f.pull - dt * 0.09);
        const baseX = f.x + drift + Math.sin(time * f.speedA + f.phase) * f.wobbleX + Math.sin(time * f.speedB * 1.7 + f.phase * 2) * f.wobbleX * 0.4;
        const baseY = f.y + Math.sin(time * f.speedB + f.phase * 3) * f.wobbleY + Math.cos(time * f.speedA * 2.3 + f.phase) * f.wobbleY * 0.5;
        const k = f.pull * f.pull * (3 - 2 * f.pull);
        const wrapped = ((baseX % 1.2) + 1.2) % 1.2 - 0.1;
        const x = wrapped + (tapX + Math.sin(time * f.speedB * 3 + f.phase) * 0.07 - wrapped) * k;
        const y = baseY + (tapY + Math.cos(time * f.speedA * 4 + f.phase) * 0.05 - baseY) * k;
        // Fireflies glow in slow waves, with long rests of dark between.
        const wave = 0.5 + 0.5 * Math.sin(time * f.glow + f.glowPhase);
        const bright = Math.pow(wave, 3) * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(time * 0.31 + f.glowPhase)));
        data[i * 4] = x * ax();
        data[i * 4 + 1] = y * ay();
        data[i * 4 + 2] = Math.max(bright, k * 0.75);
        data[i * 4 + 3] = f.size;
      });
      setVec4Array('uFlies', data);
    },
    tap(x, y) {
      tapX = x;
      tapY = y;
      // The closest few wander over to see, then slowly drift away.
      const nearest = [...flies].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).slice(0, 5);
      nearest.forEach((f) => (f.pull = 1));
    },
  };
}
