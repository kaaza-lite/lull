/**
 * The feelings, and the colours each one breathes in. Edit this file to reorder
 * the pills or change a colour. All colours are ordinary hex values.
 *
 *   tint        the small dot on the pill
 *   circle      the breathing circle, at its brightest
 *   background  the dark colour behind it
 *
 * Colours are meant to soothe, not to mirror the feeling: "angry" is a quiet
 * terracotta on dark brown, never red. When several feelings are chosen, their
 * circle colours flow together and their backgrounds are averaged.
 */
export type EmotionId =
  | 'anxious'
  | 'sad'
  | 'angry'
  | 'restless'
  | 'overwhelmed'
  | 'tense'
  | 'panic';

export interface Emotion {
  id: EmotionId;
  tint: string;
  circle: string;
  background: string;
}

export const emotions: Emotion[] = [
  { id: 'anxious', tint: '#7cc4c0', circle: '#4a7f7d', background: '#0a2125' },
  { id: 'sad', tint: '#8ba9c9', circle: '#587999', background: '#0d1a27' },
  { id: 'angry', tint: '#d9926b', circle: '#8f6a55', background: '#1d1511' },
  { id: 'restless', tint: '#c9c489', circle: '#787552', background: '#191a11' },
  { id: 'overwhelmed', tint: '#aab8b8', circle: '#6b797a', background: '#14191b' },
  { id: 'tense', tint: '#a3c29a', circle: '#5f7b5d', background: '#0f1c14' },
  { id: 'panic', tint: '#b7a6d6', circle: '#6f6fa3', background: '#0e1522' },
];

/** The opening screen: the same scene, with a still, barely visible circle. */
/**
 * While the support message is open: the light turns slowly warm, like a lamp,
 * instead of alarming. The circle fades out so the message stands alone.
 */
export const support = {
  background: '#1f1714',
};

export const resting = {
  circle: '#5f8488',
  background: '#0b1a1f',
  /** How visible the still circle is. 0.1 means 10%. */
  presence: 0.1,
};
