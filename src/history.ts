/**
 * What someone has written, kept only in this browser's own storage. It's never
 * sent anywhere, and stays until they clear this site's data. Storage can be
 * blocked or full, for example in a private window, so the app works without it.
 */
export interface HistoryEntry {
  text: string;
  /** When it was written, in milliseconds. */
  at: number;
}

const KEY = 'lull.history.v1';
/** The oldest entries drop off beyond this, so storage can't fill up. */
const MAX_ENTRIES = 200;

/** Newest first. */
export function loadHistory(): HistoryEntry[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(saved)) return [];
    return saved.filter((entry): entry is HistoryEntry => typeof entry?.text === 'string' && typeof entry?.at === 'number');
  } catch {
    return [];
  }
}

export function addToHistory(text: string): HistoryEntry[] {
  const entries = [{ text, at: Date.now() }, ...loadHistory()].slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
  } catch {
    // Storage isn't available: the entry still shows until the page is closed.
  }
  return entries;
}

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const DATE_WITH_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** True when the entries reach across more than one year, so dates need the year to make sense. */
export function spansYears(entries: HistoryEntry[]): boolean {
  return new Set(entries.map((entry) => new Date(entry.at).getFullYear())).size > 1;
}

/** Such as "8:34 AM • 5 Nov", or "8:34 AM • 5 Nov 2026". */
export function formatWhen(at: number, withYear: boolean): string {
  const date = new Date(at);
  return `${TIME.format(date)} • ${(withYear ? DATE_WITH_YEAR : DATE).format(date)}`;
}
