import { COMMON, FINISH, HEADER, NOISE } from '../glsl';
import type { Scene } from '../shaderStage';

/** What's outside the window: an out-of-focus evening street. Painted once. */
const BAKE = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform vec2 uAspect;
${NOISE}
void main() {
  vec2 p = vUv * uAspect;
  vec3 col = mix(vec3(0.030, 0.062, 0.078), vec3(0.135, 0.215, 0.255), smoothstep(0.1, 1.0, vUv.y));
  col += vec3(0.09, 0.07, 0.05) * exp(-pow((vUv.y - 0.40) * 5.0, 2.0));
  col *= 0.75 + 0.5 * fbm(p * 1.3);

  // Dark rooflines against the sky.
  float roof = 0.42 + 0.10 * floor(vnoise(vec2(p.x * 5.0, 1.0)) * 5.0) / 5.0;
  col = mix(col, vec3(0.018, 0.032, 0.042), smoothstep(roof + 0.01, roof - 0.01, vUv.y));

  // Far-away lights, melted into soft discs.
  for (int i = 0; i < 54; i++) {
    float f = float(i);
    vec2 r = hash2(vec2(f, 3.1));
    vec2 c = vec2(r.x * uAspect.x, (0.06 + 0.56 * pow(hash1(vec2(f, 9.7)), 1.3)) * uAspect.y);
    float rad = mix(0.022, 0.082, pow(hash1(vec2(f, 5.3)), 2.0));
    float t = hash1(vec2(f, 1.9));
    vec3 tint = t < 0.42 ? vec3(0.95, 0.66, 0.36) : t < 0.72 ? vec3(0.42, 0.74, 0.76) : t < 0.9 ? vec3(0.72, 0.78, 0.82) : vec3(0.86, 0.46, 0.34);
    float d = length(p - c);
    float disc = smoothstep(rad, rad * 0.62, d) * (0.72 + 0.28 * smoothstep(rad * 0.3, rad, d));
    col += tint * disc * mix(0.07, 0.30, hash1(vec2(f, 7.7)));
  }
  o = vec4(sqrt(clamp(col, 0.0, 1.0)) + (hash1(gl_FragCoord.xy) - 0.5) * 2.0 / 255.0, 1.0);
}`;

const FRAGMENT = `${HEADER}
${COMMON}
${NOISE}
${FINISH}

// One sheet of running drops. Returns how far to bend the view, and how much
// fog the drop has cleared from the glass along its path.
vec3 sheet(vec2 uv, float t, float size, float seed) {
  const float TALL = 3.0;
  vec2 st = uv * size * vec2(1.0, TALL);
  float lane = floor(st.x);
  st.y += t * 0.14 + hash1(vec2(lane, seed)) * 11.0;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  vec2 r = hash2(id + seed);
  if (r.y > 0.42) return vec3(0.0);

  // Water sticks to glass, then lets go: a long pause, then a slide.
  float life = fract(t * (0.06 + 0.08 * r.x) + r.x * 13.0);
  float slide = smoothstep(0.0, 0.86, life) * smoothstep(1.0, 0.86, life);
  float y = -0.20 + 0.40 * slide;
  float wander = sin(st.y * 3.0 + r.x * 20.0) * 0.05 + sin(st.y * 7.3) * 0.016;
  float x = (r.x - 0.5) * 0.48 + wander;

  vec2 m = vec2(f.x - x, (f.y - y) / TALL);
  float radius = mix(0.055, 0.105, r.y / 0.42);
  // Rounder below, drawn out a little above, like a real hanging drop.
  float dist = length(vec2(m.x, m.y * mix(1.0, 0.68, smoothstep(0.0, radius, m.y))));
  float drop = smoothstep(radius, radius * 0.74, dist);

  // The clear trail it leaves above itself, broken into tiny beads.
  float above = f.y - y;
  float inCell = smoothstep(0.5, 0.36, f.y);
  float trail = smoothstep(radius * 0.72, radius * 0.2, abs(m.x)) * smoothstep(0.0, 0.03, above) * inCell * (1.0 - above * 1.1);
  vec2 bg = vec2(m.x, (fract(st.y * 6.0 + r.x) - 0.5) / 6.0 / TALL * 1.2);
  float bead = smoothstep(0.024, 0.012, length(bg)) * trail;

  // A drop is a small lens, so the world appears upside down inside it.
  vec2 bend = -m / radius * drop * 0.15 - bg / 0.024 * bead * 0.05;
  return vec3(bend, max(max(drop, trail * 0.6), bead));
}

// Fine still condensation on the glass.
vec3 mist(vec2 uv, float t) {
  vec2 st = uv * 30.0 + vnoise(uv * 8.0) * 1.3;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  vec2 r = hash2(id);
  vec2 m = f - (r - 0.5) * 0.56;
  float rad = 0.05 + 0.13 * r.y * r.y;
  float d = smoothstep(rad, rad * 0.5, length(m)) * step(0.62, r.x);
  return vec3(-m / rad * d * 0.05, d);
}

// Four nearby reads, so heavy blur stays round and never looks blocky.
vec3 soft(vec2 uv, float lod) {
  vec2 k = vec2(pow(2.0, lod) / 720.0) * 0.5 / uAspect;
  vec3 c = textureLod(uBake, uv + k * vec2(1.0, 0.4), lod).rgb + textureLod(uBake, uv + k * vec2(-0.4, 1.0), lod).rgb
         + textureLod(uBake, uv + k * vec2(-1.0, -0.4), lod).rgb + textureLod(uBake, uv + k * vec2(0.4, -1.0), lod).rgb;
  return c * 0.25;
}

void main() {
  vec2 uv = vUv * uAspect;
  float t = uTime;

  vec3 a = sheet(uv, t, 2.7, 1.0);
  vec3 b = sheet(uv + 0.37, t * 1.12, 4.3, 7.0);
  vec3 c = sheet(uv + 0.71, t * 0.9, 7.0, 13.0);
  vec3 d = mist(uv, t);
  vec2 bend = a.xy + b.xy + c.xy + d.xy;
  float clear = max(max(a.z, b.z), max(c.z, d.z * 0.8));

  // A finger on the glass wipes the fog away. It slowly mists back over.
  for (int i = 0; i < 6; i++) {
    float age = uTaps[i].z;
    if (age > 40.0) continue;
    float grow = 1.0 - exp(-age * 3.5);
    float dist = length((vUv - uTaps[i].xy) * uAspect);
    float edge = fbm3(vUv * uAspect * 14.0) * 0.05;
    float wipe = smoothstep(0.17 * grow, 0.10 * grow, dist + edge) * smoothstep(40.0, 16.0, age);
    clear = max(clear, wipe);
  }

  // Fog blurs the street behind it. Where it's been cleared, you see through.
  float lod = mix(4.2, 1.4, clear);
  vec3 street = soft(vUv + bend / uAspect, lod);
  street *= street;

  // The fogged glass itself holds a little pale light.
  vec3 glass = vec3(0.016, 0.027, 0.033) * (0.9 + 0.3 * fbm3(uv * 1.7 + t * 0.008));
  vec3 col = mix(street * 0.92 + glass, street * 1.3, clear);

  // Each drop: a gently shaded rim and one soft point of light.
  float mag = length(bend);
  col = mix(col, col * 0.8 + glass * 1.4, smoothstep(0.08, 0.15, mag) * 0.7);
  float spec = smoothstep(0.03, 0.09, dot(bend, normalize(vec2(0.55, -0.8))));
  col += vec3(0.75, 0.86, 0.9) * spec * smoothstep(0.15, 0.08, mag) * 0.055;

  vec2 P = vUv - 0.5;
  col *= 1.0 - dot(P, P) * 0.72;
  o = finish(col * 1.05);
}`;

export function createRain(): Scene {
  return {
    id: 'rain',
    fragment: FRAGMENT,
    bake: BAKE,
    maxScale: 1.5,
    sound: { ambient: 0.4, tap: 0.3, every: [2.5, 7], everyGain: 0.16 },
  };
}
