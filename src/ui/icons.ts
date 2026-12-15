const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  // The same microphone, crossed out: shown while it isn't listening.
  micOff: svg('<rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/><path d="m4 3.5 16 17"/>'),
  info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><path d="M12 7.75v.01"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11.5" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/>'),
  // Send: an arrow pointing up, with its shaft, not a bare chevron.
  send: svg('<path d="M12 19.5V5"/><path d="m5.5 11.5 6.5-6.5 6.5 6.5"/>'),
  // Done speaking: keeps what was said in the text field.
  check: svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  chevron: svg('<path d="m6 9 6 6 6-6"/>'),
  // 3 units in a 24-unit drawing shown at 16px: 2px thick lines, with round ends.
  pause: svg('<path d="M8.25 7v10" stroke-width="3"/><path d="M15.75 7v10" stroke-width="3"/>'),
  play: svg('<path fill="currentColor" d="M8.5 6.2v11.6a.6.6 0 0 0 .9.5l9-5.8a.6.6 0 0 0 0-1l-9-5.8a.6.6 0 0 0-.9.5Z"/>'),
  stop: svg('<rect fill="currentColor" x="6.5" y="6.5" width="11" height="11" rx="2"/>'),
  close: svg('<path d="m6.5 6.5 11 11"/><path d="m17.5 6.5-11 11"/>'),
  soundOn: svg('<path d="M4 9.8v4.4h3.2L12 18V6L7.2 9.8Z"/><path d="M15.6 9.2a4 4 0 0 1 0 5.6"/><path d="M18.2 6.8a7.4 7.4 0 0 1 0 10.4"/>'),
  soundOff: svg('<path d="M4 9.8v4.4h3.2L12 18V6L7.2 9.8Z"/><path d="m16 9.8 4.4 4.4"/><path d="m20.4 9.8-4.4 4.4"/>'),
};
