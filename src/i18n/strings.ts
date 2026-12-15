/**
 * Every word the interface shows lives here.
 * To add Polish later: copy this object into `pl`, translate the values, and
 * point `strings` at it. Helpline details are in src/config/helplines.ts.
 */
const en = {
  appName: 'Lull',
  greeting: {
    morning: 'Good morning.',
    afternoon: 'Good afternoon.',
    evening: 'Good evening.',
    night: 'Still awake?',
  },
  prompt: 'What are you carrying right now?',
  composer: {
    placeholder: 'Write whatever is there…',
    label: 'Write what you are feeling',
    send: 'Let it go',
    mic: 'Speak instead of writing',
    micStop: 'Stop listening',
  },
  voice: {
    language: 'Speech language: {current}. Switch to {next}.',
    languages: { 'en-US': 'English', 'pl-PL': 'Polish' },
    notice: 'Your browser’s speech service may process your voice to turn it into text. Lull saves nothing.',
    blocked: 'Microphone access is off. You can allow it in your browser, or write instead.',
    failed: 'That didn’t come through. You can try again, or write instead.',
  },
  history: {
    label: 'What you have written',
    toggle: 'My previous emotions',
    close: 'Close',
  },
  chipsLabel: 'Choose how you feel. You can choose more than one.',
  emotions: {
    anxious: 'Anxious',
    sad: 'Sad',
    angry: 'Angry',
    restless: 'Restless',
    overwhelmed: 'Overwhelmed',
    tense: 'Tense',
    panic: 'Panicking',
  },
  sound: {
    mute: 'Mute sound',
    unmute: 'Turn sound on',
  },
  breath: {
    in: 'Breathe in',
    out: 'Breathe out',
    started: 'Breathing guide started for {minutes} minutes. Breathe in for 4 seconds, then out for 6.',
    stopped: 'Breathing guide stopped.',
    finished: 'Session finished.',
    dizzy: 'If you feel dizzy, stop and breathe normally.',
    duration: 'Session length',
    durationNow: 'Session length: {minutes} minutes',
    paused: 'Paused',
    start: 'Start breathing',
    pause: 'Pause breathing',
    resume: 'Resume breathing',
    pausedNote: 'Breathing paused.',
    resumedNote: 'Breathing resumed.',
    length: '{minutes} min',
    stop: 'Stop',
    stopLabel: 'Stop the breathing session',
    chosen: 'Chosen feelings:',
  },
  footer: {
    note: 'Lull is a relaxation aid, not a replacement for professional help.',
  },
  about: {
    title: 'About Lull',
    close: 'Close',
    body: [
      'Lull is a quiet place to let a difficult feeling pass, one slow breath at a time.',
      'It is a relaxation aid. It is not medical advice and does not replace professional help.',
      'What you write stays only in this browser, until you clear its data for this site. This app never sends it anywhere. There are no accounts and no analytics. If you use the microphone, your browser’s speech service may process your voice.',
    ],
  },
  support: {
    title: 'You don’t have to carry this alone.',
    body: 'It sounds like you’re going through something very heavy. You matter, and you deserve real support. These people are there to listen, right now.',
    call: 'Call',
    open: 'Open',
    emergency: 'If you are in immediate danger, call',
    close: 'Close',
  },
} as const;

export const strings = en;
