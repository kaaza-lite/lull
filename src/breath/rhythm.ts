/**
 * "Longer exhale" breathing: 4 seconds in, 6 seconds out, no holds. Every feeling
 * uses this one rhythm for now. The circle, the words and the sound all read from
 * one clock in main.ts, so they can't drift apart.
 */
export const IN_SECONDS = 4;
export const OUT_SECONDS = 6;

/** Where in the breath we are: 'in' or 'out', and how full, from 0 to 1. */
export function breathAt(seconds: number): { phase: 'in' | 'out'; fill: number } {
  const t = seconds % (IN_SECONDS + OUT_SECONDS);
  const ease = (x: number) => 0.5 - 0.5 * Math.cos(x * Math.PI);
  return t < IN_SECONDS
    ? { phase: 'in', fill: ease(t / IN_SECONDS) }
    : { phase: 'out', fill: 1 - ease((t - IN_SECONDS) / OUT_SECONDS) };
}

/** How long the cue takes to fade in at the start of a phase, and out at its end. */
const CUE_FADE_SECONDS = 0.8;

/**
 * How visible the cue is, from 0 to 1. It is fully gone at the moment the breath
 * turns, so the words change while nobody can see them.
 */
export function cueOpacity(seconds: number): number {
  const t = seconds % (IN_SECONDS + OUT_SECONDS);
  const position = t < IN_SECONDS ? t : t - IN_SECONDS;
  const length = t < IN_SECONDS ? IN_SECONDS : OUT_SECONDS;
  const soft = (x: number) => {
    const k = Math.max(0, Math.min(1, x / CUE_FADE_SECONDS));
    return k * k * (3 - 2 * k);
  };
  return soft(position) * soft(length - position);
}

/** Session lengths on offer, in minutes. Each is a whole number of breaths, so it ends on an out-breath. */
export const SESSION_MINUTES = [1, 2, 5] as const;
export type SessionMinutes = (typeof SESSION_MINUTES)[number];
export const DEFAULT_SESSION_MINUTES: SessionMinutes = 2;
