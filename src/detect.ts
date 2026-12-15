import { emotions, type EmotionId } from './config/emotions';
import {
  distressPhrases,
  distressRealWords,
  distressSpellings,
  fallbackFeelings,
  feelingWords,
  situations,
} from './config/keywords';

/** Lowercase, no accents, no apostrophes, single spaces, so that lists stay simple. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9*]+/g, ' ')
    .trim();
}

function compile(phrases: string[]): RegExp {
  const parts = phrases.map((phrase) => normalize(phrase).replace(/\*/g, '[a-z0-9]*'));
  return new RegExp(`(?:^| )(?:${parts.join('|')})(?= |$)`);
}

const distress = compile(distressPhrases);
const feelings = emotions.map((emotion) => ({ id: emotion.id, pattern: compile(feelingWords[emotion.id]) }));
const settings = situations.map((situation) => ({ feelings: situation.feelings, pattern: compile(situation.phrases) }));

/** The typos a word catches by itself: letters swapped, one missing (not the first), one doubled. */
function slipsOf(word: string): string[] {
  const slips: string[] = [];
  for (let i = 0; i < word.length; i++) {
    slips.push(word.slice(0, i + 1) + word[i] + word.slice(i + 1));
    if (i + 1 < word.length) slips.push(word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2));
    if (i > 0 && word.length > 3) slips.push(word.slice(0, i) + word.slice(i + 1));
  }
  return slips;
}

const spellings = Object.entries(distressSpellings).map(([word, others]) => [normalize(word), others.map(normalize)] as const);
const knownWords = new Set(spellings.map(([word]) => word));
const realWords = new Set(distressRealWords.map(normalize));
const wordFixes = new Map<string, string>();
const phraseFixes: { pattern: RegExp; to: string }[] = [];
for (const [word, others] of spellings) {
  for (const other of [...(word.includes(' ') ? [] : slipsOf(word)), ...others]) {
    if (other.includes(' ')) phraseFixes.push({ pattern: new RegExp(`(?<![a-z0-9])${other}(?![a-z0-9])`, 'g'), to: word });
    else if (other !== word && !knownWords.has(other) && !realWords.has(other)) wordFixes.set(other, word);
  }
}

/** Puts mistyped distress words right, so the distress phrases can recognise them. */
function correctSpelling(clean: string): string {
  let text = clean.replace(/([a-z])\1{2,}/g, '$1$1');
  for (const { pattern, to } of phraseFixes) text = text.replace(pattern, to);
  return text
    .split(' ')
    .map((word) => wordFixes.get(word) ?? word)
    .join(' ');
}

export type Reading = { kind: 'distress' } | { kind: 'feelings'; feelings: EmotionId[] };

/** Reads what someone wrote. The distress check always comes first. */
export function readText(text: string): Reading {
  const clean = normalize(text.replace(/\*/g, ' '));
  if (distress.test(clean) || distress.test(correctSpelling(clean))) return { kind: 'distress' };

  const found = new Set<EmotionId>();
  for (const { id, pattern } of feelings) if (pattern.test(clean)) found.add(id);
  for (const { feelings: list, pattern } of settings) if (pattern.test(clean)) list.forEach((id) => found.add(id));

  const inOrder = emotions.map((emotion) => emotion.id).filter((id) => found.has(id));
  return { kind: 'feelings', feelings: inOrder.length ? inOrder : fallbackFeelings };
}
