/** The small part of the browser's speech recognition that the app uses. */
interface SpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

function recognitionClass(): (new () => Recognition) | null {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = (): boolean => recognitionClass() !== null;

export interface Listener {
  /** Starts listening. Does nothing if it already is. */
  start: () => void;
  /** Stops listening and keeps the last words still on their way. */
  finish: () => void;
  /** Stops listening and drops any words still on their way. */
  stop: () => void;
  setLanguage: (code: string) => void;
}

/** Problems that listening again won't solve, so the mic stops instead of retrying. */
const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported', 'network']);
/** If the browser keeps ending straight away, stop after this many tries rather than looping. */
const MAX_QUICK_RESTARTS = 3;
const QUICK_MS = 800;

const joinWords = (...parts: string[]) =>
  parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');

/**
 * Turns the results of one listening session into text.
 * Finished phrases are locked in. The phrase still being spoken comes last, and is
 * the only part the browser may still revise. Some phone browsers repeat everything
 * said so far in each new result, so a result that starts with the text before it
 * replaces that text rather than adding to it.
 */
function readResults(results: ArrayLike<SpeechResult>): { settled: string; all: string } {
  let settled = '';
  let pending = '';
  for (let i = 0; i < results.length; i++) {
    const phrase = results[i][0].transcript.trim();
    if (!phrase) continue;
    if (results[i].isFinal) {
      settled = settled && phrase.toLowerCase().startsWith(settled.toLowerCase()) ? phrase : joinWords(settled, phrase);
    } else {
      pending = joinWords(pending, phrase);
    }
  }
  if (settled && pending.toLowerCase().startsWith(settled.toLowerCase())) pending = pending.slice(settled.length);
  return { settled, all: joinWords(settled, pending) };
}

/**
 * Turns speech into text as it's spoken, added after whatever is already in the
 * field. It never sends or stores anything itself. Browsers end listening after a
 * pause, so it quietly carries on until the person stops it.
 */
export function createListener(options: {
  language: string;
  getDraft: () => string;
  onText: (text: string) => void;
  onChange: (listening: boolean) => void;
  onError: (reason: string) => void;
}): Listener {
  let recognition: Recognition | null = null;
  let wanted = false;
  let quickEnds = 0;
  let language = options.language;

  const begin = () => {
    const Class = recognitionClass();
    if (!Class) return;
    const current = new Class();
    const before = options.getDraft();
    const startedAt = performance.now();
    let latest = before;
    current.lang = language;
    current.continuous = true;
    current.interimResults = true;
    current.onresult = (event) => {
      latest = joinWords(before, readResults(event.results).all);
      options.onText(latest);
    };
    current.onerror = (event) => {
      if (FATAL_ERRORS.has(event.error)) wanted = false;
      options.onError(event.error);
    };
    current.onend = () => {
      recognition = null;
      quickEnds = performance.now() - startedAt < QUICK_MS ? quickEnds + 1 : 0;
      if (wanted && quickEnds < MAX_QUICK_RESTARTS) {
        begin();
        return;
      }
      wanted = false;
      options.onChange(false);
    };
    try {
      current.start();
      recognition = current;
    } catch {
      wanted = false;
      options.onChange(false);
      options.onError('start');
    }
  };

  return {
    /** While listening, this ends the session, and the next one starts in the new language. */
    setLanguage(code) {
      language = code;
      if (wanted) recognition?.stop();
    },
    /** Stops for good. Words still on their way are dropped, so a sent message can't reappear. */
    stop() {
      wanted = false;
      if (!recognition) return;
      recognition.onresult = null;
      recognition.stop();
    },
    finish() {
      wanted = false;
      recognition?.stop();
    },
    start() {
      if (wanted) return;
      wanted = true;
      quickEnds = 0;
      options.onChange(true);
      begin();
    },
  };
}
