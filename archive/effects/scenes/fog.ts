import { COMMON, FINISH, HEADER, NOISE, PINES } from '../glsl';
import type { Scene } from '../shaderStage';

/** The valley the fog is hiding: layered ridges and pines at dawn. Painted once. */
const BAKE = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform vec2 uAspect;
${NOISE}
${PINES}
void main() {
  vec2 p = vUv * uAspect;
  float y = vUv.y;
  float yy = p.y / uAspect.y;

  vec3 col = mix(vec3(0.70, 0.66, 0.54), vec3(0.34, 0.47, 0.52), smoothstep(0.32, 1.0, y));
  vec2 sun = vec2(uAspect.x * 0.66, uAspect.y * 0.60);
  float dsun = length(p - sun);
  col += vec3(0.46, 0.36, 0.20) * exp(-dsun * 3.0);
  col = mix(col, vec3(0.68, 0.70, 0.64), smoothstep(0.5, 0.75, fbm(p * vec2(1.5, 5.0) + 6.0)) * 0.34);

  // Ridges, each paler the further away it is.
  for (int i = 0; i < 6; i++) {
    float k = float(i) / 5.0;
    float seed = 3.0 + k * 19.0;
    float base = mix(0.64, 0.10, k);
    float h = base + mix(0.14, 0.09, k) * (fbm(vec2(p.x * mix(1.1, 2.2, k) + seed, seed)) - 0.3);
    vec3 far = vec3(0.50, 0.58, 0.58);
    vec3 close = vec3(0.022, 0.066, 0.070);
    vec3 ridge = mix(far, close, pow(k, 1.1));
    float mask = smoothstep(h + 0.002, h - 0.002, y);
    if (i >= 2) mask = max(mask, pines(vec2(p.x + seed, y), h - 0.005, mix(46.0, 12.0, k), seed));
    // Valleys hold pale air at the foot of each ridge.
    float air = smoothstep(h - 0.16, h, y) * (1.0 - k) * 0.24;
    col = mix(col, ridge + air, mask);
  }
  o = vec4(sqrt(clamp(col, 0.0, 1.0)) + (hash1(gl_FragCoord.xy) - 0.5) * 2.0 / 255.0, 1.0);
}`;

const FRAGMENT = `${HEADER}
${COMMON}
${NOISE}
${FINISH}

void main() {
  vec2 p = vUv * uAspect;
  float t = uTime;

  vec3 land = texture(uBake, vUv).rgb;
  land *= land;

  // Two slow sheets of cloud, each folding through the other.
  vec2 drift = vec2(t * 0.012, t * 0.003);
  vec2 warp = vec2(fbm3(p * 0.9 + drift), fbm3(p * 0.9 - drift * 0.7 + 4.0));
  float far = fbm(p * vec2(0.6, 1.7) + warp * 0.55 + drift);
  float near = fbm(p * vec2(0.95, 2.9) + warp * 0.75 - drift * 1.7 + 9.0);
  float body = far * 0.58 + near * 0.62;

  // uProgress runs from all fog to nearly clear. Fog clears upward last from
  // the valley floor, where it would really linger.
  float clear = uProgress;
  float settle = (1.0 - vUv.y) * 0.17;
  float level = mix(0.28, 0.98, clear); // never quite clear: a few wisps always stay

  // A tap opens a soft window in the fog that slowly drifts closed.
  float hole = 0.0;
  for (int i = 0; i < 6; i++) {
    float age = uTaps[i].z;
    if (age > 38.0) continue;
    float open = (1.0 - exp(-age * 0.8)) * smoothstep(38.0, 12.0, age);
    float dist = length((vUv - uTaps[i].xy) * uAspect);
    float rough = (near - 0.5) * 0.28;
    hole = max(hole, smoothstep(0.42, 0.06, dist + rough) * open);
  }

  float density = smoothstep(level - 0.34, level + 0.26, body + settle);
  density = min(density, 0.93) * mix(1.0, 0.36, clear * clear);
  density *= 1.0 - hole * 0.92;

  // Billows: thick parts are shaded, thin edges catch the light from the low sun.
  vec2 sunward = normalize(vec2(0.3, 0.8));
  float lit = fbm3(p * vec2(0.95, 2.9) + warp * 0.75 - drift * 1.7 + 9.0 + sunward * 0.09) - near;
  vec3 pale = vec3(0.50, 0.57, 0.565);
  vec3 heavy = vec3(0.145, 0.195, 0.215);
  vec3 fog = mix(pale, heavy, smoothstep(0.42, 0.86, body));
  fog += vec3(0.20, 0.18, 0.13) * clamp(-lit * 3.2, 0.0, 1.0);
  fog *= 0.74 + 0.36 * vUv.y;
  vec3 col = mix(land, fog, clamp(density, 0.0, 1.0));

  vec2 P = vUv - 0.5;
  col *= 1.0 - dot(P, P) * 0.5;
  o = finish(col * 0.58);
}`;

const CLEAR_SECONDS = 120;

export function createFog(): Scene {
  let clear = 0;
  let nudge = 0;
  return {
    id: 'fog',
    fragment: FRAGMENT,
    bake: BAKE,
    maxScale: 1,
    sound: { ambient: 0.4, tap: 0.3, every: [14, 30], everyGain: 0.1 },
    frame({ dt, setProgress }) {
      // Always clears, with or without touch. A touch only helps it along.
      nudge *= Math.exp(-dt * 0.2);
      clear = Math.min(1, clear + (dt / CLEAR_SECONDS) * (1 + nudge));
      setProgress(clear * clear * (3 - 2 * clear));
    },
    tap() {
      nudge = Math.min(nudge + 0.8, 3);
    },
  };
}
