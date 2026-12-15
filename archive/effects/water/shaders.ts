/**
 * The GPU programs behind the water. In plain terms:
 *   SIM      moves the waves forward one tiny step in time
 *   IMPULSE  pushes on the surface where something lands
 *   CAUSTIC  traces light through the moving surface onto the pool floor
 *   WATER    paints what you see: floor, light, reflection, glints
 *   FLOOR, SKY  are painted once at start-up, then reused as pictures
 *   DROPLET, CROWN  draw the splash that rises above the surface
 */

const HEADER = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

/** A single triangle that covers the whole screen. */
export const FULLSCREEN_VS = `${HEADER}
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * Wave physics. Each point of the surface feels:
 *  - tension pulling it level with its neighbours. Blending a near and a far
 *    neighbour ring makes tiny ripples travel faster than big ones, which gives
 *    the fine leading rings seen in photos of real drops. This form can't
 *    become unstable, however long it runs.
 *  - viscosity, so fine detail dies first and rings fade naturally
 * R = height, G = velocity.
 */
export const SIM_FS = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform sampler2D uState;
uniform vec2 uTexel;
uniform float uC2, uDisperse, uVisc, uDamp, uEdgeDamp, uEdgeWidth;
uniform vec2 uAspect;
void main() {
  vec2 c = texture(uState, vUv).rg;
  vec2 n = texture(uState, vUv + vec2(0.0, uTexel.y)).rg;
  vec2 s = texture(uState, vUv - vec2(0.0, uTexel.y)).rg;
  vec2 e = texture(uState, vUv + vec2(uTexel.x, 0.0)).rg;
  vec2 w = texture(uState, vUv - vec2(uTexel.x, 0.0)).rg;
  float n2 = texture(uState, vUv + vec2(0.0, uTexel.y * 2.0)).r;
  float s2 = texture(uState, vUv - vec2(0.0, uTexel.y * 2.0)).r;
  float e2 = texture(uState, vUv + vec2(uTexel.x * 2.0, 0.0)).r;
  float w2 = texture(uState, vUv - vec2(uTexel.x * 2.0, 0.0)).r;

  float near = n.r + s.r + e.r + w.r - 4.0 * c.r;
  float far = (n2 + s2 + e2 + w2 - 4.0 * c.r) * 0.25;
  float lap = uDisperse * near + (1.0 - uDisperse) * far;
  float vlap = n.g + s.g + e.g + w.g - 4.0 * c.g;

  float v = c.g + uC2 * lap + uVisc * vlap;
  v *= uDamp;

  // A soft shoreline: waves lose most of their energy near the edge,
  // so only a faint echo comes back.
  vec2 d = min(vUv, 1.0 - vUv) * uAspect;
  float edge = 1.0 - smoothstep(0.0, uEdgeWidth, min(d.x, d.y));
  v *= 1.0 - uEdgeDamp * edge * edge;

  float h = (c.r + v) * 0.99988;
  o = vec4(h, v, 0.0, 1.0);
}`;

/** A small patch drawn additively on the surface. */
export const IMPULSE_VS = `${HEADER}
uniform vec2 uCenter, uHalf;
out vec2 vQ;
void main() {
  vec2 p = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vQ = p;
  gl_Position = vec4((uCenter + p * uHalf) * 2.0 - 1.0, 0.0, 1.0);
}`;

/** "Mexican hat" shape: a dip with a raised lip, so no water appears from nowhere. */
export const IMPULSE_FS = `${HEADER}
in vec2 vQ;
out vec4 o;
uniform float uSpread, uAmpH, uAmpV;
void main() {
  float r2 = dot(vQ, vQ) * uSpread * uSpread;
  float p = (1.0 - r2) * exp(-r2);
  float fade = 1.0 - smoothstep(0.75, 1.0, length(vQ));
  o = vec4(uAmpH * p * fade, uAmpV * p * fade, 0.0, 0.0);
}`;

const AMBIENT_GLSL = `
uniform sampler2D uDetail;
uniform float uTime, uAmbient;
vec2 ambientSlope(vec2 p) {
  float t = uTime;
  vec2 a = textureLod(uDetail, p * 0.31 + vec2(0.0090, 0.0061) * t, 0.0).rg;
  vec2 b = textureLod(uDetail, vec2(p.y, -p.x) * 0.53 + vec2(-0.0127, 0.0094) * t, 0.0).rg;
  vec2 c = textureLod(uDetail, vec2(-p.x, p.y) * 1.13 + vec2(0.0151, -0.0173) * t, 0.0).rg;
  return (a + b * 0.62 + c * 0.30) * uAmbient;
}
// Light rays use only the broader ripples. The finest ones are smaller than the
// net of rays and would show up as stripes on the floor.
vec2 ambientSlopeBroad(vec2 p) {
  float t = uTime;
  vec2 a = textureLod(uDetail, p * 0.31 + vec2(0.0090, 0.0061) * t, 0.0).rg;
  vec2 b = textureLod(uDetail, vec2(p.y, -p.x) * 0.53 + vec2(-0.0127, 0.0094) * t, 0.0).rg;
  return (a + b * 0.62) * uAmbient;
}`;

/**
 * Light rays. A fine net of points is bent by the surface and lands on the
 * floor. Where the net bunches up, light concentrates: those are the caustics.
 * This is the technique from Evan Wallace's WebGL Water.
 */
export const CAUSTIC_VS = `${HEADER}
in vec2 aPos;
uniform sampler2D uState;
uniform vec2 uTexel, uAspect;
uniform float uSlope, uRefract, uAmbientLight;
out vec2 vOld;
out vec2 vNew;
${AMBIENT_GLSL}
void main() {
  vec2 uv = aPos;
  float hx = textureLod(uState, uv + vec2(uTexel.x, 0.0), 0.0).r - textureLod(uState, uv - vec2(uTexel.x, 0.0), 0.0).r;
  float hy = textureLod(uState, uv + vec2(0.0, uTexel.y), 0.0).r - textureLod(uState, uv - vec2(0.0, uTexel.y), 0.0).r;
  vec2 slope = vec2(hx, hy) * uSlope + ambientSlopeBroad(uv * uAspect) * uAmbientLight;
  vec2 pos = uv * uAspect;
  vec2 hit = pos - slope * uRefract;
  vOld = pos;
  vNew = hit;
  gl_Position = vec4(hit / uAspect * 2.0 - 1.0, 0.0, 1.0);
}`;

export const CAUSTIC_FS = `${HEADER}
in vec2 vOld;
in vec2 vNew;
out vec4 o;
void main() {
  vec2 ox = dFdx(vOld), oy = dFdy(vOld);
  vec2 nx = dFdx(vNew), ny = dFdy(vNew);
  float oldArea = abs(ox.x * oy.y - ox.y * oy.x);
  float newArea = abs(nx.x * ny.y - nx.y * ny.x);
  float i = oldArea / max(newArea, 1e-9);
  o = vec4(vec3(min(i, 7.0) * 0.25), 1.0);
}`;

/** Softens the traced light slightly, because the sun is a disc rather than a point. */
export const BLUR_FS = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uTexel;
void main() {
  vec2 a = uTexel * vec2(1.25, 0.5);
  vec2 b = uTexel * vec2(-0.5, 1.25);
  vec4 c = texture(uTex, vUv) * 0.2;
  c += (texture(uTex, vUv + a) + texture(uTex, vUv - a) + texture(uTex, vUv + b) + texture(uTex, vUv - b)) * 0.2;
  o = c;
}`;

/** The surface you actually see. All light is added up, then gently tone-mapped. */
export const WATER_FS = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform sampler2D uState, uCaustic, uFloor, uSky;
uniform vec2 uTexel, uAspect;
uniform float uSlope, uRefract, uDispersion, uGlint, uReflect, uCausticGain, uExposure;
${AMBIENT_GLSL}

// Interleaved gradient noise: a tiny, invisible grain that stops dark
// gradients from breaking into visible bands.
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// The small blur bias softens the stones, as water does when you look through it.
vec3 floorAt(vec2 uv) { vec3 c = texture(uFloor, uv, 1.3).rgb; return c * c; }

void main() {
  vec2 uv = vUv;
  vec2 P = (uv - 0.5) * uAspect;

  float hx = texture(uState, uv + vec2(uTexel.x, 0.0)).r - texture(uState, uv - vec2(uTexel.x, 0.0)).r;
  float hy = texture(uState, uv + vec2(0.0, uTexel.y)).r - texture(uState, uv - vec2(0.0, uTexel.y)).r;
  vec2 waves = vec2(hx, hy) * uSlope;
  vec2 ambient = ambientSlope(uv * uAspect);
  vec2 slope = waves + ambient;

  vec3 N = normalize(vec3(-slope, 1.0));
  // A slight lens: the camera is overhead, but the edges of view lean outward.
  vec3 V = normalize(vec3(-P * 0.22, 1.0));

  // --- Looking down through the water ---
  vec2 bend = slope * uRefract / uAspect;
  vec2 fUv = uv - bend;
  vec3 ground;
  vec3 light;
  if (uDispersion > 0.0) {
    // Each colour bends by a slightly different amount, like a real prism.
    vec2 spread = bend * uDispersion;
    ground = vec3(
      floorAt(fUv - spread).r,
      floorAt(fUv).g,
      floorAt(fUv + spread).b
    );
    light = vec3(
      texture(uCaustic, uv - bend * 0.25 - spread * 0.6).r,
      texture(uCaustic, uv - bend * 0.25).g,
      texture(uCaustic, uv - bend * 0.25 + spread * 0.6).b
    );
  } else {
    ground = floorAt(fUv);
    light = texture(uCaustic, uv - bend * 0.25).rgb;
  }
  light *= 4.0; // back to real brightness; 1.0 means undisturbed water

  // Bright lines are compressed, so the light stays soft and never flickers hard.
  vec3 sunlit = light * 1.3 / (1.0 + 0.3 * light);
  vec3 col = ground * (vec3(0.16, 0.20, 0.21) + vec3(0.88, 0.98, 0.90) * sunlit * uCausticGain);

  // Water absorbs red first, then green, which gives its colour.
  // The middle of view is a touch shallower than the edges.
  float depth = 1.0 + dot(P, P) * 0.32;
  vec3 absorb = exp(-vec3(2.15, 0.78, 0.66) * depth);
  vec3 body = vec3(0.0030, 0.0150, 0.0200);
  col = col * absorb * 0.66 + body;

  // --- Looking at the surface: mirror of the sky ---
  vec3 R = reflect(-V, N);
  vec2 skyUv = 0.5 + R.xy * 0.72;
  vec3 sky = texture(uSky, skyUv).rgb;
  sky *= sky;
  float cosV = max(dot(N, V), 0.0);
  float fresnel = 0.022 + 0.978 * pow(1.0 - cosV, 5.0);
  float amount = clamp(fresnel * uReflect, 0.0, 1.0);
  col = mix(col, sky, amount);

  // --- The low sun: small bright glints on moving slopes ---
  // It sits far enough to the side that still water stays dark, and only a
  // moving ring tilts enough to catch it.
  vec3 L = normalize(vec3(-0.30, 0.40, 1.0));
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0);
  float glint = pow(nh, 1400.0);
  col += vec3(1.0, 0.97, 0.88) * glint * uGlint;

  // Gathers the eye toward the middle.
  float vig = smoothstep(1.35, 0.25, length(P / max(uAspect.x, uAspect.y) * 1.65));
  col *= mix(0.42, 1.0, vig);

  // Filmic curve: highlights roll off softly, nothing clips harshly.
  col *= uExposure;
  col = col * (2.51 * col + 0.03) / (col * (2.43 * col + 0.59) + 0.14);
  col = sqrt(clamp(col, 0.0, 1.0));
  col = mix(vec3(dot(col, vec3(0.3, 0.55, 0.15))), col, 0.84);

  col += (grain(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(col, 1.0);
}`;

const NOISE_GLSL = `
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
  for (int i = 0; i < 6; i++) { v += a * vnoise(p); p = r * p * 2.03; a *= 0.5; }
  return v;
}`;

/**
 * The pool floor: river pebbles, painted once at start-up. Each stone is placed
 * one by one with its own shape, colour and shadow, in layers from fine gravel
 * up to large stones, the way a real stream bed settles.
 */
export const FLOOR_FS = `${HEADER}
in vec2 vUv;
out vec4 o;
uniform vec2 uAspect;
${NOISE_GLSL}

struct Stone { float d; vec2 n; float id; float nearest; };

// The stone covering this point in one layer. d < 1 means inside it.
Stone stones(vec2 p, float scale, float density, float seed) {
  vec2 x = p * scale + seed;
  vec2 cell = floor(x), f = fract(x);
  Stone best = Stone(9.0, vec2(0.0), 0.0, 9.0);
  float nearest = 9.0;
  float bestTop = -1.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 id2 = cell + g;
    float id = hash1(id2 + 3.7);
    if (hash1(id2 + 19.1) > density) continue;
    vec2 q = g + hash2(id2) - f;
    float ang = hash1(id2 + 7.3) * 6.2832;
    float ca = cos(ang), sa = sin(ang);
    q = vec2(ca * q.x + sa * q.y, -sa * q.x + ca * q.y);
    vec2 axes = vec2(mix(0.46, 0.70, hash1(id2 + 11.0)), mix(0.34, 0.50, hash1(id2 + 13.0)));
    vec2 e = q / axes;
    float th = atan(e.y, e.x);
    float wobble = 1.0 + 0.10 * sin(th * 2.0 + id * 40.0) + 0.05 * sin(th * 3.0 + id * 70.0) + 0.025 * sin(th * 5.0 + id * 21.0);
    float d = length(e) / wobble;
    nearest = min(nearest, d);
    if (d < 1.0 && id > bestTop) {
      bestTop = id;
      float z = sqrt(max(1.0 - d * d, 0.02));
      vec2 n = (e / axes) * 0.5 / z;
      float ca2 = ca, sa2 = -sa;
      best = Stone(d, vec2(ca2 * n.x + sa2 * n.y, -sa2 * n.x + ca2 * n.y), id, 9.0);
    } else if (bestTop < 0.0 && d < best.d) {
      best.d = d;
    }
  }
  best.nearest = nearest;
  return best;
}

vec3 stoneColor(float id, vec2 p) {
  vec3 slate = vec3(0.34, 0.38, 0.40);
  vec3 sand  = vec3(0.62, 0.56, 0.44);
  vec3 ochre = vec3(0.52, 0.41, 0.29);
  vec3 dark  = vec3(0.15, 0.18, 0.19);
  vec3 pale  = vec3(0.72, 0.71, 0.65);
  vec3 c = id < 0.36 ? mix(slate, dark, id * 2.6)
         : id < 0.62 ? mix(sand, ochre, (id - 0.36) * 3.8)
         : id < 0.90 ? mix(slate, sand, (id - 0.62) * 3.4)
         : mix(pale, sand, (id - 0.90) * 8.0);
  float speck = fbm(p * 90.0 + id * 50.0);
  float bands = fbm(vec2(p.x * 14.0 + id * 30.0, p.y * 38.0 + id * 11.0));
  c *= 0.74 + 0.52 * mix(speck, bands, 0.45);
  return c;
}

const vec3 SUN_DIR = vec3(-0.42, 0.52, 0.74);
const vec2 SHADOW = vec2(0.30, -0.38);

// Lays one layer of stones over what's already there, with a soft cast shadow.
void layer(inout vec3 col, vec2 p, float scale, float density, float seed, float bright) {
  Stone shade = stones(p - SHADOW / scale, scale, density, seed);
  col *= mix(0.56, 1.0, smoothstep(0.72, 1.24, shade.nearest));

  Stone s = stones(p, scale, density, seed);
  if (s.d >= 1.0) return;
  vec3 n = normalize(vec3(s.n, 1.0));
  float sun = max(dot(n, normalize(SUN_DIR)), 0.0);
  vec3 c = stoneColor(s.id, p) * bright;
  c *= 0.56 + 0.56 * sun;
  float edge = smoothstep(1.0, 0.62, s.d);
  c *= mix(0.70, 1.0, edge);
  col = mix(col, c, smoothstep(1.0, 0.93, s.d));
}

void main() {
  vec2 p = vUv * uAspect;

  // Fine silt and sand at the very bottom.
  vec3 col = vec3(0.17, 0.17, 0.14) * (0.5 + 0.95 * fbm(p * 46.0));

  layer(col, p, 42.0, 0.98, 71.0, 0.62);
  layer(col, p, 25.0, 0.92, 53.0, 0.74);
  layer(col, p, 14.0, 0.82, 37.0, 0.88);
  layer(col, p, 8.5, 0.30, 11.0, 0.96);

  // Broad drifts of shade, so the bed isn't uniform.
  col *= 0.34 + 0.96 * smoothstep(0.28, 0.70, fbm(p * 1.5 + 3.0));
  // A little growth clinging to the stones.
  float algae = smoothstep(0.50, 0.70, fbm(p * 3.6 + 20.0));
  col = mix(col, col * vec3(0.52, 0.76, 0.54), algae * 0.6);

  // Muted, so the stones stay in the background and the water is what you see.
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(vec3(lum), col, 0.55);
  col = mix(vec3(0.09), col, 0.80);

  o = vec4(sqrt(clamp(col, 0.0, 1.0)), 1.0);
}`;
/**
 * The sky above, seen only as a reflection. It's a broad soft gradient, bright
 * toward the low sun and dark on the far side. A ripple tilts between the two,
 * so every ring shows a lit face and a shaded face, wherever it is on screen.
 */
export const SKY_FS = `${HEADER}
in vec2 vUv;
out vec4 o;
${NOISE_GLSL}
void main() {
  vec2 p = vUv - 0.5;
  float along = dot(p, normalize(vec2(-0.6, 0.8)));
  vec3 dim = vec3(0.02, 0.05, 0.065);
  vec3 mid = vec3(0.075, 0.15, 0.175);
  vec3 bright = vec3(0.72, 0.88, 0.88);
  vec3 col = mix(dim, mid, smoothstep(-0.20, 0.06, along));
  col = mix(col, bright, smoothstep(0.09, 0.40, along));

  // Very faint clouds, just enough for reflections to feel like sky.
  float w = fbm(p * 3.0 + 4.0);
  col *= 0.90 + 0.22 * fbm(p * 5.0 + w * 1.4 + 11.0);

  o = vec4(sqrt(clamp(col, 0.0, 1.0)), 1.0);
}`;

/** Airborne droplets: each is a tiny lens showing a flipped, bright sky. */
export const DROPLET_VS = `${HEADER}
in vec2 aPos;
in vec3 aData; // size in pixels, alpha, blur
out vec2 vData;
void main() {
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = aData.x;
  vData = aData.yz;
}`;

export const DROPLET_FS = `${HEADER}
in vec2 vData;
out vec4 o;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  p.y = -p.y;
  float r = length(p);
  float blur = vData.y;
  float mask = 1.0 - smoothstep(1.0 - max(blur, 0.22), 1.0, r);
  if (mask <= 0.0) discard;

  // Mostly clear. A lens gathers light on the side away from the sun, keeps a
  // faint edge, and carries one small sharp highlight.
  float z = sqrt(max(1.0 - r * r, 0.0));
  vec3 n = vec3(p, z);
  float lower = smoothstep(-0.1, 0.95, dot(n.xy, vec2(0.5, -0.66)));
  float rim = smoothstep(0.62, 1.0, r);
  float spec = pow(max(dot(n, normalize(vec3(-0.36, 0.48, 0.80))), 0.0), 40.0);

  vec3 glow = vec3(0.78, 0.93, 0.90) * lower * lower * 0.8;
  vec3 edge = vec3(0.30, 0.46, 0.47) * rim * 0.5;
  vec3 col = glow + edge + vec3(1.0, 0.99, 0.95) * spec * (1.0 - blur * 0.8);
  float a = mask * vData.x;
  float cover = 0.20 + 0.34 * rim + 0.5 * lower * lower + spec;
  o = vec4(col * a, min(cover, 1.0) * a);
}`;

/** The crown: the thin wall of water that rises in a ring just after impact. */
export const CROWN_VS = `${HEADER}
uniform vec2 uCenter, uHalf;
out vec2 vQ;
void main() {
  vec2 p = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vQ = p;
  gl_Position = vec4((uCenter + p * uHalf) * 2.0 - 1.0, 0.0, 1.0);
}`;

export const CROWN_FS = `${HEADER}
in vec2 vQ;
out vec4 o;
uniform float uRadius, uWall, uAlpha, uSeed, uSpike;
void main() {
  float r = length(vQ);
  float th = atan(vQ.y, vQ.x);

  // A thin, slightly uneven wall of water that starts to break into lobes.
  float a = sin(th * 7.0 + uSeed * 6.3);
  float b = sin(th * 13.0 - uSeed * 3.1 + a * 0.9);
  float c = sin(th * 23.0 + uSeed * 9.7 + b);
  float lobes = 0.5 + 0.28 * a + 0.22 * b;
  float rim = uRadius + uSpike * lobes + uWall * 0.2 * c;

  float d = (r - rim) / uWall;
  float band = exp(-d * d * 2.2);
  if (band < 0.01) discard;

  // Clear water shows only where it catches the sky: bright on the side facing
  // the sun, nearly nothing on the far side, with beads where lobes crest.
  vec2 radial = vQ / max(r, 1e-4);
  float facing = dot(radial, normalize(vec2(-0.6, 0.8)));
  float lit = smoothstep(-0.9, 0.9, facing);
  float beads = smoothstep(0.62, 0.95, lobes);
  float inner = smoothstep(0.2, -1.2, d);

  vec3 col = mix(vec3(0.46, 0.68, 0.70), vec3(0.97, 0.99, 0.96), lit * 0.75 + beads * 0.25);
  float alpha = band * uAlpha * (0.18 + 0.62 * lit * lit + 0.45 * beads);
  alpha *= 1.0 - inner * 0.45;
  o = vec4(col * alpha, alpha * 0.8);
}`;
