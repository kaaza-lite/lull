import { COMMON, FINISH, HEADER, NOISE } from '../glsl';
import type { Scene } from '../shaderStage';

export const IN_SECONDS = 4;
export const OUT_SECONDS = 6;

/** Where in the breath we are: 'in' or 'out', and how full, from 0 to 1. */
export function breathAt(time: number): { phase: 'in' | 'out'; fill: number } {
  const t = time % (IN_SECONDS + OUT_SECONDS);
  const ease = (x: number) => 0.5 - 0.5 * Math.cos(x * Math.PI);
  return t < IN_SECONDS
    ? { phase: 'in', fill: ease(t / IN_SECONDS) }
    : { phase: 'out', fill: 1 - ease((t - IN_SECONDS) / OUT_SECONDS) };
}

const FRAGMENT = `${HEADER}
${COMMON}
${NOISE}
${FINISH}
void main() {
  vec2 P = (vUv - vec2(0.5, 0.56)) * uAspect;
  float d = length(P);
  float fill = uProgress;
  float range = mix(1.0, 0.6, uCalm);
  float r = 0.13 + 0.17 * fill * range;

  vec3 col = mix(vec3(0.005, 0.012, 0.018), vec3(0.007, 0.010, 0.022), vUv.y);
  col += vec3(0.009, 0.013, 0.024) * (0.5 + fill * 0.8) * exp(-d * 1.6);

  // A wide, soft halo of light around the circle.
  float outer = max(d - r, 0.0);
  col += vec3(0.060, 0.076, 0.135) * exp(-outer * outer * 40.0) * (0.42 + 0.42 * fill);
  col += vec3(0.024, 0.042, 0.066) * exp(-outer * 5.0) * (0.34 + 0.3 * fill);

  // The body: deep inside and lighter toward a soft rim, so words stay readable on it.
  float inside = smoothstep(r + 0.03, r - 0.045, d);
  float depth = clamp(d / r, 0.0, 1.0);
  vec3 inner = mix(vec3(0.105, 0.135, 0.235), vec3(0.135, 0.150, 0.270), depth * depth);
  float slow = fbm3(P * 3.8 + vec2(uTime * 0.03, -uTime * 0.02));
  inner *= 0.82 + 0.34 * slow;
  col = mix(col, inner * (0.7 + 0.3 * fill), inside);

  vec2 V = vUv - 0.5;
  col *= 1.0 - dot(V, V) * 0.5;
  o = finish(col);
}`;

export function createBreath(): Scene {
  return {
    id: 'breath',
    fragment: FRAGMENT,
    maxScale: 1.25,
    fixedPace: true,
    sound: { ambient: 0.3, tap: 0 },
    frame({ time, setProgress }) {
      setProgress(breathAt(time).fill);
    },
  };
}
