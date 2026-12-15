/**
 * The languages the mic can listen in. The browser's speech recognition has to be
 * told one at a time and can't detect it. The switch in the text field cycles
 * through this list. Names for screen readers are in src/i18n/strings.ts.
 */
export const speechLanguages = [
  { code: 'en-US', label: 'EN' },
  { code: 'pl-PL', label: 'PL' },
] as const;

export type SpeechLanguage = (typeof speechLanguages)[number];

/** Starts on the first language in the browser's own list that the mic supports. */
export function defaultSpeechLanguage(): number {
  for (const wanted of navigator.languages ?? [navigator.language]) {
    const found = speechLanguages.findIndex((language) => language.code.slice(0, 2) === wanted.slice(0, 2).toLowerCase());
    if (found >= 0) return found;
  }
  return 0;
}
