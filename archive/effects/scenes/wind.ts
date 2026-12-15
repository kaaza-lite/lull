import { COMMON, FINISH, HEADER, NOISE } from '../glsl';
import type { Scene } from '../shaderStage';

/** A hillside at the end of the day, softly out of focus. Painted once. */
const BAKE = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform vec2 uAspect;
${NOISE}
void main() {
  vec2 p = vUv * uAspect;
  float y = vUv.y;
  vec3 col = mix(vec3(0.60, 0.60, 0.48), vec3(0.15, 0.30, 0.36), smoothstep(0.30, 1.0, y));
  float d = length(p - uAspect * vec2(0.24, 0.50));
  col += vec3(0.42, 0.33, 0.17) * exp(-d * 2.7);
  float cloud = smoothstep(0.42, 0.75, fbm(p * vec2(0.9, 2.9) + vec2(2.0, 1.0)));
  col = mix(col, vec3(0.70, 0.67, 0.56), cloud * 0.32 * smoothstep(0.32, 0.75, y));

  float far = 0.42 + 0.075 * fbm(vec2(p.x * 1.1 + 3.0, 3.0));
  col = mix(col, vec3(0.20, 0.30, 0.31) * (0.8 + 0.45 * fbm(p * 3.0)), smoothstep(far + 0.012, far - 0.012, y));
  float mid = 0.33 + 0.09 * fbm(vec2(p.x * 0.9 + 9.0, 7.0));
  col = mix(col, vec3(0.115, 0.205, 0.175) * (0.75 + 0.5 * fbm(p * 6.0)), smoothstep(mid + 0.01, mid - 0.01, y));
  float near = 0.20 + 0.075 * fbm(vec2(p.x * 1.3 + 15.0, 11.0));
  col = mix(col, vec3(0.038, 0.098, 0.078) * (0.7 + 0.7 * fbm(p * 11.0)), smoothstep(near + 0.008, near - 0.008, y));
  o = vec4(sqrt(clamp(col, 0.0, 1.0)) + (hash1(gl_FragCoord.xy) - 0.5) * 2.0 / 255.0, 1.0);
}`;

const FRAGMENT = `${HEADER}
${COMMON}
${NOISE}
${FINISH}
uniform float uGust;

// A single dandelion seed: a small dark seed, a thin stalk and a fine parachute.
float seedShape(vec2 q, float blur) {
  float w = 0.018 + blur;

  float stalk = smoothstep(w, 0.0, abs(q.x)) * smoothstep(-1.02, -0.96, q.y) * step(q.y, 0.06);
  vec2 b = (q - vec2(0.0, -1.06)) / vec2(0.04 + blur, 0.12 + blur);
  float body = smoothstep(1.0, 0.45, dot(b, b));

  // The parachute: uneven threads spreading from the top of the stalk, like an umbrella's ribs.
  vec2 v = q - vec2(0.0, 0.05);
  float r = length(v);
  float a = atan(v.x, v.y);
  const float SPREAD = 1.36;
  const float N = 21.0;
  float s = a / (2.0 * SPREAD) * N;
  float id = floor(s + 0.5);
  float reach = 0.66 + 0.2 * fract(sin(id * 12.9898) * 43758.5453);
  float inFan = smoothstep(SPREAD, SPREAD - 0.12, abs(a));
  float thread = abs(fract(s + 0.5) - 0.5) * (2.0 * SPREAD / N) * r;
  float threads = smoothstep(0.012 + blur, 0.0, thread) * smoothstep(reach, reach - 0.12, r) * inFan;
  return clamp(max(max(stalk * 0.7, body * 0.9), threads * 0.72), 0.0, 1.0);
}

float seeds(vec2 p, float phase, float scale, float seed, float blur, float density) {
  vec2 st = p * scale;
  st.x -= phase;
  st.y += sin(st.x * 0.63 + seed) * 0.34 + sin(phase * 0.42 + seed + st.x * 0.2) * 0.26;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  vec2 r = hash2(id + seed);
  if (r.x > density) return 0.0;
  vec2 c = (hash2(id + seed + 5.0) - 0.5) * 0.28;
  float size = mix(0.19, 0.25, r.y);
  float tilt = -0.72 + (r.y - 0.5) * 0.9 + sin(phase * 0.6 + r.x * 25.0) * 0.32 - uGust * 0.3;
  float ca = cos(tilt), sa = sin(tilt);
  vec2 q = (f - c) / size;
  q = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
  q.y += 0.35;
  return seedShape(q, blur);
}

void main() {
  vec2 uv = vUv;
  vec2 p = uv * uAspect;
  float phase = uProgress;

  vec3 col = textureLod(uBake, uv, 1.0).rgb;
  col *= col;

  // Light moves slowly over the hill.
  col *= 0.94 + 0.12 * fbm3(p * 1.2 + vec2(phase * 0.05, 0.0));

  // Three depths. Far seeds are small and sharp, near ones large and soft.
  float far = seeds(p, phase * 1.0, 6.4, 2.0, 0.012, 0.24);
  float mid = seeds(p + 0.21, phase * 1.6, 3.3, 8.0, 0.004, 0.3);

  vec3 seedLight = vec3(1.05, 1.0, 0.86);
  col = mix(col, seedLight * 0.7, far * 0.55);
  col = mix(col, seedLight * 1.3, mid * 0.95);

  vec2 P = uv - 0.5;
  col *= 1.0 - dot(P, P) * 0.5;
  o = finish(col * 0.56);
}`;

export function createWind(): Scene {
  let phase = 0;
  let gust = 0;
  return {
    id: 'wind',
    fragment: FRAGMENT,
    bake: BAKE,
    maxScale: 1.5,
    sound: { ambient: 0.44, tap: 0.42, every: [10, 22], everyGain: 0.2 },
    frame({ dt, setProgress, setFloat }) {
      gust *= Math.exp(-dt * 0.42);
      phase += dt * (0.13 + gust * 0.62);
      setProgress(phase);
      setFloat('uGust', gust);
    },
    tap() {
      gust = Math.min(gust + 0.75, 1.6);
    },
  };
}
