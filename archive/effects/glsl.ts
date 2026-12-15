/** Pieces of GPU code shared by the effects. */

export const HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

export const FULLSCREEN_VS = `${HEADER}
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const NOISE = `
float hash1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1, 0)), u.x),
             mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = r * p * 2.03; a *= 0.5; }
  return v;
}
float fbm3(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = r * p * 2.03; a *= 0.5; }
  return v / 0.875;
}`;

/** Needs NOISE before it. */
export const PINES = `
// A row of pines. Each is a stack of drooping tiers, not a plain triangle.
float pines(vec2 p, float base, float scale, float seed) {
  float inside = smoothstep(0.004, -0.004, p.y - base);
  float cellX = p.x * scale;
  float n = floor(cellX);
  for (int i = -1; i <= 1; i++) {
    float id = n + float(i);
    float r = hash1(vec2(id, seed));
    float r2 = hash1(vec2(id, seed + 3.0));
    float h = mix(0.75, 1.75, r * r) / scale * 1.5;
    float cx = (id + 0.5 + (r2 - 0.5) * 0.7) / scale;
    float dy = (p.y - base) / h;
    if (dy < 0.0 || dy > 1.0) continue;
    float tiers = 5.0 + floor(r2 * 3.0);
    float saw = fract(dy * tiers);
    float cone = (1.0 - dy) * 0.4 + 0.012;
    float width = cone * (0.68 + 0.42 * (1.0 - saw)) * h;
    float rough = (vnoise(vec2(p.y * 210.0, id)) - 0.5) * 0.002;
    float dist = abs(p.x - cx + rough) - width;
    inside = max(inside, smoothstep(0.0012, -0.0012, dist));
  }
  return inside;
}
`;

/** Tiny invisible grain: stops soft dark gradients breaking into visible bands. */
export const FINISH = `
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec4 finish(vec3 linear) {
  vec3 c = linear * (2.51 * linear + 0.03) / (linear * (2.43 * linear + 0.59) + 0.14);
  c = sqrt(clamp(c, 0.0, 1.0));
  return vec4(c + (grain(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;

/** Uniforms every scene receives. */
export const COMMON = `
in vec2 vUv;
out vec4 o;
uniform sampler2D uBake;
uniform float uTime, uProgress, uCalm;
uniform vec2 uAspect;
uniform vec3 uTaps[6]; // x, y (screen 0..1), seconds since the tap (large means unused)
`;
