import { COMMON, FINISH, HEADER, NOISE } from '../glsl';
import type { Scene } from '../shaderStage';

/** The bed of coals: cracked lumps, painted once. R is how hot a crack is, G is surface texture. */
const BAKE = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform vec2 uAspect;
${NOISE}
vec2 cracks(vec2 x) {
  vec2 n = floor(x), f = fract(x);
  vec2 mr = vec2(0.0), mg = vec2(0.0);
  float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + hash2(n + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  md = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j));
    vec2 r = g + hash2(n + g) - f;
    if (dot(mr - r, mr - r) > 1e-5) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return vec2(md, hash1(n + mg));
}
void main() {
  vec2 p = vUv * uAspect;
  vec2 warp = (vec2(fbm(p * 5.0), fbm(p * 5.0 + 5.0)) - 0.5) * 0.14;
  vec2 big = cracks((p + warp) * vec2(7.0, 11.0));
  vec2 small = cracks((p + warp) * vec2(17.0, 26.0) + 9.0);
  float seam = smoothstep(0.11, 0.0, big.x) + 0.5 * smoothstep(0.06, 0.0, small.x);
  float tex = fbm(p * 44.0) * (0.45 + 0.55 * big.y);
  o = vec4(clamp(seam, 0.0, 1.0), tex, big.y, 1.0);
}`;

const FRAGMENT = `${HEADER}
${COMMON}
${NOISE}
${FINISH}

// From dark red, through deep orange, to a little amber at the very hottest.
vec3 heatColor(float h) {
  h = clamp(h, 0.0, 1.2);
  vec3 c = vec3(0.34, 0.052, 0.008) * smoothstep(0.0, 0.5, h);
  c += vec3(0.42, 0.125, 0.014) * smoothstep(0.3, 0.85, h);
  c += vec3(0.16, 0.09, 0.025) * smoothstep(0.8, 1.2, h);
  return c;
}

float embers(vec2 p, float t, float scale, float speed, float seed, float boost) {
  vec2 st = p * scale;
  st.y -= t * speed;
  st.x += sin(st.y * 0.55 + t * 0.35 + seed) * 0.55 + sin(st.y * 1.7 + seed * 2.0) * 0.12;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  vec2 r = hash2(id + seed);
  if (r.x > 0.34 + boost) return 0.0;
  vec2 q = f - (r - 0.5) * 0.7;
  float life = 0.5 + 0.5 * sin(t * (0.7 + r.y) + r.x * 40.0);
  float size = mix(0.012, 0.03, r.y);
  float core = exp(-dot(q, q) / (size * size));
  float halo = exp(-dot(q, q) / (size * size * 7.0)) * 0.14;
  // Fades out before the edge of its cell, so a glow can never look square.
  float keep = smoothstep(0.5, 0.33, max(abs(f.x), abs(f.y)));
  return (core + halo) * keep * (0.2 + 0.8 * life);
}

void main() {
  vec2 uv = vUv;
  vec2 p = uv * uAspect;
  float t = uTime;
  float x = (uv.x - 0.5) * uAspect.x;

  // Height of the fire, as a share of the screen. Rises gently.
  float y = uv.y;

  // Tongues of flame: soft noise pulled upward and folded into itself.
  vec2 q = vec2(p.x * 1.55, p.y * 0.86 - t * 0.33);
  vec2 warp = vec2(fbm3(q * 1.3 + vec2(0.0, t * 0.05)), fbm3(q * 1.3 + vec2(5.2, -t * 0.04)));
  float n = fbm(q * 2.1 + warp * 2.1 + vec2(sin(t * 0.13) * 0.2, 0.0));
  float wisp = fbm3(vec2(p.x * 3.8, p.y * 2.2 - t * 0.62) + warp);
  float reach = 0.46 + 0.07 * sin(x * 1.6 + t * 0.16) + 0.04 * sin(x * 3.7 - t * 0.11);
  float rise = y / reach;
  float flame = (n * 1.0 + wisp * 0.30) - rise * 0.98 - 0.02;
  flame = smoothstep(0.0, 0.62, flame);
  flame *= flame * (3.0 - 2.0 * flame);

  // Deep warm dark behind it, with a slow glow rising off the fire.
  vec3 col = mix(vec3(0.010, 0.014, 0.018), vec3(0.003, 0.009, 0.015), smoothstep(0.1, 1.0, y));
  col += vec3(0.11, 0.024, 0.005) * exp(-y * 3.0) * (0.85 + 0.15 * sin(t * 0.37));

  col += heatColor(flame * (1.1 - y * 0.5)) * smoothstep(0.0, 0.2, flame);

  // Coals along the bottom, breathing slowly from dark to glowing.
  float bed = smoothstep(0.235, 0.09, y + (fbm3(vec2(p.x * 3.0, 3.0)) - 0.5) * 0.09);
  if (bed > 0.0) {
    // A blurred read of the cracks, so they glow softly instead of looking like lightning.
    vec4 c = textureLod(uBake, uv, 3.6);
    float slow = fbm3(p * 3.4 + vec2(t * 0.05, -t * 0.03));
    float seam = (0.22 + 0.34 * c.r) * smoothstep(0.32, 0.72, slow) * 1.1;
    vec3 rock = vec3(0.010, 0.008, 0.008) * (0.5 + 1.6 * c.g);
    vec3 coal = rock + heatColor(seam * 1.15) * 0.9 + vec3(0.13, 0.022, 0.003) * (0.15 + c.g * 0.4) * slow;
    col = mix(col, coal, bed * (1.0 - flame * 0.35));
  }

  // A tap throws up a few more sparks, and warms the air around it.
  float boost = 0.0;
  for (int i = 0; i < 6; i++) {
    float age = uTaps[i].z;
    if (age > 6.0) continue;
    vec2 dt = (uv - uTaps[i].xy) * uAspect;
    dt.y -= age * 0.09;
    float k = exp(-dot(dt, dt) * 9.0) * exp(-age * 0.75);
    boost += k * 0.72;
    col += vec3(0.20, 0.055, 0.012) * k * 0.5;
  }

  float fade = 1.0 - smoothstep(0.44, 1.0, y);
  float sparks = embers(p, t, 5.0, 0.42, 3.0, boost) * fade;
  sparks += embers(p + 0.31, t, 8.5, 0.34, 7.0, boost) * fade * 0.80;
  sparks += embers(p + 0.73, t, 14.0, 0.27, 13.0, boost) * fade * 0.55;
  col += vec3(0.95, 0.40, 0.09) * sparks;

  vec2 P = uv - 0.5;
  col *= 1.0 - dot(P, P) * 0.52;
  o = finish(col);
}`;

export function createFire(): Scene {
  return {
    id: 'fire',
    fragment: FRAGMENT,
    bake: BAKE,
    maxScale: 1.25,
    sound: { ambient: 0.45, tap: 0.42, every: [1.6, 5.5], everyGain: 0.24 },
  };
}
