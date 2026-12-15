/**
 * The breathing techniques, and which feeling gets which. Edit this file to change
 * a count, or to give a feeling a different technique. Names and descriptions
 * are in src/i18n/strings.ts, under `techniques`.
 *
 * Each technique is one breath, played in a loop. `seconds` is how long a phase
 * lasts, and `to` is how full the circle is when it ends: 0 empty, 1 full.
 * Every breath must start and end empty.
 */
import type { Rhythm } from '../breath/rhythm';
import type { EmotionId } from './emotions';

export type TechniqueId = 'sigh' | 'exhale' | 'box' | 'relax' | 'even';

export const techniques: Record<TechniqueId, Rhythm> = {
  /**
   * Cyclic sighing: a breath in, a short second breath on top, then a long, slow
   * breath out. Calms fastest, and has no holds, which can feel like running out
   * of air during panic. (Balban et al., Cell Reports Medicine, 2023.)
   */
  sigh: {
    phases: [
      { kind: 'in', seconds: 2, to: 0.78 },
      { kind: 'more', seconds: 1, to: 1 },
      { kind: 'out', seconds: 6, to: 0 },
    ],
  },
  /** Longer exhale: the out-breath is longer than the in-breath, which slows the heart. */
  exhale: {
    phases: [
      { kind: 'in', seconds: 4, to: 1 },
      { kind: 'out', seconds: 6, to: 0 },
    ],
  },
  /** Box breathing: four equal sides. Counting gives the mind something steady to hold. */
  box: {
    phases: [
      { kind: 'in', seconds: 4, to: 1 },
      { kind: 'hold', seconds: 4, to: 1 },
      { kind: 'out', seconds: 4, to: 0 },
      { kind: 'hold', seconds: 4, to: 0 },
    ],
  },
  /** 4-7-8: a long hold, then a very long release, to let the body's tension go. */
  relax: {
    phases: [
      { kind: 'in', seconds: 4, to: 1 },
      { kind: 'hold', seconds: 7, to: 1 },
      { kind: 'out', seconds: 8, to: 0 },
    ],
  },
  /** Even breathing: in and out for the same time. Steady, without weighing a low mood down. */
  even: {
    phases: [
      { kind: 'in', seconds: 5, to: 1 },
      { kind: 'out', seconds: 5, to: 0 },
    ],
  },
};

/** The order the menu lists them in. */
export const techniqueOrder: TechniqueId[] = ['sigh', 'exhale', 'box', 'relax', 'even'];

/** Which technique each feeling gets. */
export const techniqueFor: Record<EmotionId, TechniqueId> = {
  panic: 'sigh',
  anxious: 'exhale',
  angry: 'box',
  overwhelmed: 'box',
  tense: 'relax',
  restless: 'even',
  sad: 'even',
};

/**
 * When several feelings are chosen, the most urgent one decides the technique.
 * Most urgent first. When the session ends, Lull asks how the person feels now,
 * and the feelings that remain decide what comes next.
 */
export const urgency: EmotionId[] = ['panic', 'anxious', 'angry', 'overwhelmed', 'tense', 'restless', 'sad'];

/** With no feeling chosen, for example when someone taps the circle to start. */
export const defaultTechnique: TechniqueId = 'exhale';

/**
 * Whether the technique's name shows under the circle as a small menu, so people
 * can switch. Set to false and Lull simply chooses, with nothing on screen.
 */
export const showTechniqueMenu = true;

export function pickTechnique(feelings: ReadonlySet<EmotionId>): TechniqueId {
  const first = urgency.find((id) => feelings.has(id));
  return first ? techniqueFor[first] : defaultTechnique;
}
