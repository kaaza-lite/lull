/**
 * The breathing pace. A technique is a list of phases, played in a loop. The
 * techniques themselves, and which feeling gets which, are in
 * src/config/techniques.ts. The circle, the words and the sound all read from
 * one clock in main.ts, so they can't drift apart.
 */

/** in: breathe in. more: a short second breath in, on top. hold: stay still. out: breathe out. */
export type PhaseKind = 'in' | 'more' | 'hold' | 'out';

export interface Phase {
  kind: PhaseKind;
  seconds: number;
  /** How full the lungs, and the circle, are when this phase ends: 0 empty, 1 full. */
  to: number;
}

export interface Rhythm {
  /** One breath. It starts and ends empty, so techniques can follow one another smoothly. */
  phases: readonly Phase[];
}

export interface BreathState {
  kind: PhaseKind;
  /** How full, from 0 to 1. */
  fill: number;
  /** Seconds into the current phase, and the phase's length. */
  position: number;
  length: number;
}

const ease = (x: number) => 0.5 - 0.5 * Math.cos(x * Math.PI);

export function cycleSeconds(rhythm: Rhythm): number {
  return rhythm.phases.reduce((sum, phase) => sum + phase.seconds, 0);
}

/** Where in the breath we are, `seconds` after this rhythm began. */
export function breathAt(rhythm: Rhythm, seconds: number): BreathState {
  let t = Math.max(0, seconds) % cycleSeconds(rhythm);
  let from = 0;
  for (const phase of rhythm.phases) {
    if (t < phase.seconds) {
      const k = phase.kind === 'hold' ? 0 : ease(t / phase.seconds);
      return { kind: phase.kind, fill: from + (phase.to - from) * k, position: t, length: phase.seconds };
    }
    t -= phase.seconds;
    from = phase.to;
  }
  return { kind: 'out', fill: 0, position: 0, length: 1 };
}

/**
 * The next moment, at or after `seconds`, when the lungs have just emptied at the end
 * of an out-breath. Switching technique, or ending a session, waits for this moment,
 * so the circle never jumps.
 */
export function nextRestAfter(rhythm: Rhythm, seconds: number): number {
  const cycle = cycleSeconds(rhythm);
  const start = Math.floor(Math.max(0, seconds) / cycle) * cycle;
  for (let lap = 0; lap < 2; lap++) {
    let t = start + lap * cycle;
    for (const phase of rhythm.phases) {
      t += phase.seconds;
      if (phase.kind === 'out' && phase.to === 0 && t >= seconds) return t;
    }
  }
  return start + cycle;
}

/** How long the cue takes to fade in at the start of a phase, and out at its end. */
const CUE_FADE_SECONDS = 0.8;

/**
 * How visible the cue is, from 0 to 1. It is fully gone at the moment a phase turns,
 * so the words change while nobody can see them. Short phases fade faster.
 */
export function cueOpacity(state: BreathState): number {
  const fade = Math.min(CUE_FADE_SECONDS, state.length * 0.3);
  const soft = (x: number) => {
    const k = Math.max(0, Math.min(1, x / fade));
    return k * k * (3 - 2 * k);
  };
  return soft(state.position) * soft(state.length - state.position);
}

/** Session lengths on offer, in minutes. A session always ends after a full out-breath. */
export const SESSION_MINUTES = [1, 2, 5] as const;
export type SessionMinutes = (typeof SESSION_MINUTES)[number];
export const DEFAULT_SESSION_MINUTES: SessionMinutes = 2;
