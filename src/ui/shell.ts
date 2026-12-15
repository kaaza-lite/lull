import { helpForThisDevice } from '../config/helplines';
import { emotions, type Emotion, type EmotionId } from '../config/emotions';
import { DEFAULT_SESSION_MINUTES, SESSION_MINUTES, type SessionMinutes } from '../breath/rhythm';
import { speechLanguages } from '../config/speech';
import { formatWhen, spansYears, type HistoryEntry } from '../history';
import { strings } from '../i18n/strings';
import { icons } from './icons';
import { speechSupported } from './speech';

export interface ShellHandlers {
  onToggle: (emotion: Emotion) => void;
  onSend: (text: string) => void;
  onMic: () => void;
  onSwitchLanguage: () => void;
  onLength: (minutes: SessionMinutes) => void;
  onStop: () => void;
  /** The support message was closed. */
  onSupportClosed: () => void;
  /** The open area around the circle was pressed. */
  onArea: () => void;
  onToggleMute: () => boolean;
}

export interface Shell {
  root: HTMLElement;
  dock: HTMLElement;
  setSelected: (selected: ReadonlySet<EmotionId>) => void;
  /** Switches between the opening screen and a session, settling the greeting softly. */
  setMode: (mode: 'resting' | 'breathing') => void;
  /** What pressing the open area does right now, for screen readers. */
  setAreaLabel: (label: string) => void;
  /** Turns Pause into Resume while the breathing is paused, and back. */
  setPaused: (paused: boolean) => void;
  showHistory: (entries: HistoryEntry[]) => void;
  setCueText: (text: string) => void;
  setCueOpacity: (opacity: number) => void;
  /** How melted the words are: 0 is crisp, 1 is fully liquid. */
  setCueMelt: (melt: number) => void;
  announce: (text: string) => void;
  getDraft: () => string;
  setDraft: (text: string) => void;
  setListening: (listening: boolean) => void;
  /** Shows which language the mic is listening in. */
  setLanguage: (index: number) => void;
  /** Shows the time left in the session, in seconds. */
  setRemaining: (seconds: number) => void;
  showSupport: () => void;
}

/** How the greeting settles when its size changes. */
const SETTLE_MS = 700;
const SETTLE_LINE_DELAY_MS = 60;
const SETTLE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 5) return strings.greeting.night;
  if (hour < 12) return strings.greeting.morning;
  if (hour < 18) return strings.greeting.afternoon;
  return strings.greeting.evening;
}

/** The app's one screen. The greeting, feelings and text field stay at the bottom at all times. */
export function createShell(handlers: ShellHandlers): Shell {
  const root = document.createElement('main');
  root.className = 'shell';
  root.dataset.mode = 'resting';

  const micButton = speechSupported()
    ? `<button type="button" class="icon-button language" data-language></button><button type="button" class="icon-button" data-mic aria-label="${strings.composer.mic}" aria-pressed="false">${icons.micOff}</button>`
    : '';

  const help = helpForThisDevice();
  const helpLines = help.lines
    .map((line) => {
      const href = line.phone ? `tel:${line.phone}` : line.url;
      const external = line.url ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<li><a class="help-line" href="${href}"${external}>
        <strong>${line.name}</strong>
        <span>${line.detail}</span>
      </a></li>`;
    })
    .join('');

  root.innerHTML = `
    <div class="fallback-orb" aria-hidden="true"></div>
    <svg width="0" height="0" style="position: absolute" aria-hidden="true">
      <filter id="cue-goo" x="-20%" y="-60%" width="140%" height="220%" color-interpolation-filters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="0.5" />
        <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 7 -1.5" />
      </filter>
    </svg>
    <button type="button" class="breath-area" data-area aria-label="${strings.breath.start}"></button>
    <div class="prep">
      <p class="prep__note">${strings.breath.dizzy}</p>
      <p class="prep__note">${strings.footer.note}</p>
    </div>
    <div class="duration" data-duration>
      <button type="button" class="duration__toggle" data-duration-toggle aria-expanded="false" aria-controls="duration-menu"
        aria-label="${strings.breath.durationNow.replace('{minutes}', String(DEFAULT_SESSION_MINUTES))}"><span data-duration-value>${strings.breath.length.replace('{minutes}', String(DEFAULT_SESSION_MINUTES))}</span>${icons.chevron}</button>
      <div class="duration__menu" id="duration-menu" role="group" aria-label="${strings.breath.duration}">
        ${SESSION_MINUTES.map((minutes) => `<button type="button" class="duration__option" data-length="${minutes}" aria-pressed="${minutes === DEFAULT_SESSION_MINUTES}">${strings.breath.length.replace('{minutes}', String(minutes))}</button>`).join('')}
      </div>
    </div>
    <div class="session">
      <span class="session__time" data-time></span>
      <button type="button" class="session__pause" data-pause aria-label="${strings.breath.pause}">${icons.pause}</button>
      <button type="button" class="session__stop" data-stop aria-label="${strings.breath.stopLabel}">${icons.stop}</button>
    </div>
    <p class="cue" aria-hidden="true"><span class="cue__clear"></span><span class="cue__liquid"></span></p>
    <p class="sr-only" role="status" data-status></p>
    <header class="topbar">
      <div class="topbar__start">
        <h1 class="brand">${strings.appName}</h1>
        <button type="button" class="info-button" data-about aria-haspopup="dialog" aria-label="${strings.about.title}">${icons.info}</button>
      </div>
      <button type="button" class="icon-button" data-mute aria-label="${strings.sound.mute}" aria-pressed="false">${icons.soundOn}</button>
    </header>
    <div class="dock">
      <h2 class="greeting"><span class="greeting__hello">${greetingForNow()}</span> <span class="greeting__prompt">${strings.prompt}</span></h2>
      <ul class="chips" aria-label="${strings.chipsLabel}"></ul>
      <form class="composer">
        <textarea rows="1" aria-label="${strings.composer.label}" placeholder="${strings.composer.placeholder}"
          autocomplete="off" autocapitalize="sentences" spellcheck="false"></textarea>
        ${micButton}
        <button type="submit" class="icon-button send" aria-label="${strings.composer.send}" aria-disabled="true">${icons.send}</button>
      </form>
      <section class="history" aria-label="${strings.history.label}">
        <button type="button" class="history__toggle" data-history-toggle aria-expanded="false" aria-controls="history-panel">${strings.history.toggle}${icons.chevron}</button>
        <div class="history__panel" id="history-panel" aria-labelledby="history-title">
          <div class="history__head">
            <h2 class="history__title" id="history-title">${strings.history.toggle}</h2>
            <button type="button" class="icon-button dialog__x" data-history-close aria-label="${strings.history.close}">${icons.close}</button>
          </div>
          <div class="history__clip">
            <ul class="history__list" tabindex="0" aria-label="${strings.history.label}"></ul>
          </div>
        </div>
      </section>
    </div>
    <dialog class="dialog dialog--about" data-about-dialog aria-labelledby="about-title" closedby="none">
      <h2 id="about-title">${strings.about.title.replace(strings.appName, `<span class="brand-word">${strings.appName}</span>`)}</h2>
      ${strings.about.body.map((line) => `<p>${line}</p>`).join('')}
      <button type="button" class="icon-button dialog__x" data-about-close aria-label="${strings.about.close}">${icons.close}</button>
    </dialog>
    <dialog class="dialog dialog--support" data-support-dialog aria-labelledby="support-title" tabindex="-1">
      <h2 id="support-title">${strings.support.title}</h2>
      <div class="support__body">
        <p>${strings.support.body}</p>
        <ul class="help-lines">${helpLines}</ul>
      </div>
      <p class="help-emergency">${strings.support.emergency} <a href="tel:112">${help.emergency}</a>.</p>
      <button type="button" class="icon-button dialog__x" data-support-close aria-label="${strings.support.close}">${icons.close}</button>
    </dialog>
  `;

  // --- Feelings ---
  const chipList = root.querySelector<HTMLUListElement>('.chips')!;
  const chips = new Map<EmotionId, HTMLButtonElement>();
  for (const emotion of emotions) {
    const li = document.createElement('li');
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    const dot = document.createElement('span');
    dot.className = 'chip__dot';
    dot.setAttribute('aria-hidden', 'true');
    chip.append(dot, strings.emotions[emotion.id]);
    chip.style.setProperty('--tint', emotion.tint);
    chip.setAttribute('aria-pressed', 'false');
    chip.addEventListener('click', () => handlers.onToggle(emotion));
    li.append(chip);
    chipList.append(li);
    chips.set(emotion.id, chip);
  }

  // --- Writing ---
  const form = root.querySelector<HTMLFormElement>('.composer')!;
  const textarea = root.querySelector<HTMLTextAreaElement>('textarea')!;
  const send = root.querySelector<HTMLButtonElement>('.send')!;
  const syncDraft = () => {
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
    send.setAttribute('aria-disabled', String(textarea.value.trim().length === 0));
  };
  textarea.addEventListener('input', syncDraft);
  textarea.addEventListener('keydown', (event) => {
    // Enter sends and Shift+Enter makes a new line, as in chat apps. Phones keep Enter as a new line.
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (event.key === 'Enter' && !event.shiftKey && !touch && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = textarea.value.trim();
    if (!text) return;
    // The words are gone from the screen as soon as they've been read.
    textarea.value = '';
    syncDraft();
    textarea.blur();
    handlers.onSend(text);
  });
  const mic = root.querySelector<HTMLButtonElement>('[data-mic]');
  mic?.addEventListener('click', handlers.onMic);
  const languageButton = root.querySelector<HTMLButtonElement>('[data-language]');
  languageButton?.addEventListener('click', handlers.onSwitchLanguage);

  // --- Sound ---
  const mute = root.querySelector<HTMLButtonElement>('[data-mute]')!;
  mute.addEventListener('click', () => {
    const muted = handlers.onToggleMute();
    mute.innerHTML = muted ? icons.soundOff : icons.soundOn;
    mute.setAttribute('aria-label', muted ? strings.sound.unmute : strings.sound.mute);
    mute.setAttribute('aria-pressed', String(muted));
  });

  // --- The session ---
  // The session length: a small menu at the top, like "My previous emotions".
  const duration = root.querySelector<HTMLElement>('[data-duration]')!;
  const durationToggle = root.querySelector<HTMLButtonElement>('[data-duration-toggle]')!;
  const durationValue = root.querySelector<HTMLElement>('[data-duration-value]')!;
  const lengths = [...root.querySelectorAll<HTMLButtonElement>('[data-length]')];
  const setDurationOpen = (open: boolean) => {
    duration.classList.toggle('is-open', open);
    durationToggle.setAttribute('aria-expanded', String(open));
  };
  durationToggle.addEventListener('click', () => setDurationOpen(!duration.classList.contains('is-open')));
  lengths.forEach((button) =>
    button.addEventListener('click', () => {
      const minutes = Number(button.dataset.length) as SessionMinutes;
      lengths.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
      durationValue.textContent = strings.breath.length.replace('{minutes}', String(minutes));
      durationToggle.setAttribute('aria-label', strings.breath.durationNow.replace('{minutes}', String(minutes)));
      handlers.onLength(minutes);
      setDurationOpen(false);
      durationToggle.focus();
    }),
  );
  duration.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !duration.classList.contains('is-open')) return;
    event.stopPropagation();
    setDurationOpen(false);
    durationToggle.focus();
  });
  // A click anywhere else closes the menu. A click on the open area around the circle
  // only closes it, and doesn't also start the breathing.
  root.addEventListener(
    'click',
    (event) => {
      if (!duration.classList.contains('is-open') || duration.contains(event.target as Node)) return;
      setDurationOpen(false);
      if ((event.target as Element).closest('[data-area]')) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
  const stopButton = root.querySelector<HTMLButtonElement>('[data-stop]')!;
  const pauseButton = root.querySelector<HTMLButtonElement>('[data-pause]')!;
  stopButton.addEventListener('click', handlers.onStop);
  pauseButton.addEventListener('click', () => handlers.onArea());
  const area = root.querySelector<HTMLButtonElement>('[data-area]')!;
  // A tap that only closes the phone's keyboard shouldn't also start or pause the breathing.
  let leavingField = false;
  area.addEventListener('pointerdown', () => {
    leavingField = document.activeElement === textarea;
  });
  area.addEventListener('click', () => {
    if (!leavingField) handlers.onArea();
    leavingField = false;
  });
  const time = root.querySelector<HTMLElement>('[data-time]')!;

  // --- About and support ---
  const about = root.querySelector<HTMLDialogElement>('[data-about-dialog]')!;
  const support = root.querySelector<HTMLDialogElement>('[data-support-dialog]')!;
  root.querySelector('[data-about]')!.addEventListener('click', () => {
    root.classList.add('is-reading');
    about.showModal();
  });
  root.querySelector('[data-about-close]')!.addEventListener('click', () => about.close());
  about.addEventListener('close', () => root.classList.remove('is-reading'));
  // Only the X closes it: not a click outside, and not the Escape key.
  about.addEventListener('cancel', (event) => event.preventDefault());
  // Tapping beside the support message doesn't dismiss it, so it can't be lost by accident.
  root.querySelector('[data-support-close]')!.addEventListener('click', () => support.close());
  support.addEventListener('close', () => {
    root.classList.remove('is-supporting');
    handlers.onSupportClosed();
  });

  const greetingLines = [...root.querySelectorAll<HTMLElement>('.greeting > span')];
  const cue = root.querySelector<HTMLElement>('.cue')!;
  const cueClear = root.querySelector<HTMLElement>('.cue__clear')!;
  const cueLiquid = root.querySelector<HTMLElement>('.cue__liquid')!;
  const cueBlur = root.querySelector('#cue-goo feGaussianBlur')!;
  const status = root.querySelector<HTMLElement>('[data-status]')!;

  const history = root.querySelector<HTMLElement>('.history')!;
  const historyList = root.querySelector<HTMLUListElement>('.history__list')!;
  let newestShown: number | null = null;
  /** Rows dissolve at an edge only when there is more to scroll to past it. */
  const updateHistoryEdges = () => {
    const { scrollTop, clientHeight, scrollHeight } = historyList;
    history.classList.toggle('has-above', scrollTop > 1);
    history.classList.toggle('has-below', scrollTop + clientHeight < scrollHeight - 1);
  };
  historyList.addEventListener('scroll', updateHistoryEdges, { passive: true });
  // The full text shows on hover only when an entry is cut short with an ellipsis.
  historyList.addEventListener('mouseover', (event) => {
    const text = (event.target as Element).closest<HTMLElement>('.history__text');
    if (!text) return;
    if (text.scrollWidth > text.clientWidth) text.title = text.textContent ?? '';
    else text.removeAttribute('title');
  });
  // One notch of a mouse wheel moves the list by three entries, gliding there on a soft
  // spring: it eases in, eases out, and a second notch carries on from the motion already
  // under way instead of jolting. Trackpads, which send many small steps, scroll freely.
  const ROWS_PER_NOTCH = 3;
  const SPRING = 10; // lower is slower and softer
  let glideTarget = 0;
  let glideSpeed = 0;
  let glidePosition = 0;
  let glideFrame = 0;
  let glideLast = 0;
  const stopGlide = () => {
    cancelAnimationFrame(glideFrame);
    glideFrame = 0;
    glideSpeed = 0;
  };
  const glide = (now: number) => {
    const dt = Math.min(0.05, (now - glideLast) / 1000);
    glideLast = now;
    // A critically damped spring: no overshoot, no bounce.
    glideSpeed += (SPRING * SPRING * (glideTarget - glidePosition) - 2 * SPRING * glideSpeed) * dt;
    glidePosition += glideSpeed * dt;
    if (Math.abs(glideTarget - glidePosition) < 1 && Math.abs(glideSpeed) < 20) {
      historyList.scrollTop = glideTarget;
      stopGlide();
      return;
    }
    historyList.scrollTop = glidePosition;
    glideFrame = requestAnimationFrame(glide);
  };
  historyList.addEventListener(
    'wheel',
    (event) => {
      const notch = event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || Math.abs(event.deltaY) >= 50;
      if (!notch || event.deltaY === 0 || event.shiftKey) {
        stopGlide();
        return;
      }
      const room = historyList.scrollHeight - historyList.clientHeight;
      if (room <= 0) return;
      event.preventDefault();
      const row = parseFloat(getComputedStyle(historyList).getPropertyValue('--history-row')) || 27;
      const from = glideFrame ? glideTarget : historyList.scrollTop;
      const to = Math.max(0, Math.min(room, from + Math.sign(event.deltaY) * ROWS_PER_NOTCH * row));
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        historyList.scrollTop = to;
        return;
      }
      glideTarget = to;
      if (!glideFrame) {
        glidePosition = historyList.scrollTop;
        glideLast = performance.now();
        glideFrame = requestAnimationFrame(glide);
      }
    },
    { passive: false },
  );
  // Grabbing the scrollbar or touching the list hands control straight back.
  historyList.addEventListener('pointerdown', stopGlide);
  historyList.addEventListener('animationend', updateHistoryEdges);
  new ResizeObserver(updateHistoryEdges).observe(historyList);
  const historyToggle = root.querySelector<HTMLButtonElement>('[data-history-toggle]')!;
  const setHistoryOpen = (open: boolean) => {
    history.classList.toggle('is-open', open);
    historyToggle.setAttribute('aria-expanded', String(open));
  };
  // On short screens the list opens as a sheet from the bottom, so it closes like one:
  // its X, a click elsewhere, or Escape. A click on the open area only closes it.
  const floating = window.matchMedia('(max-height: 560px)');
  const historyClose = root.querySelector<HTMLButtonElement>('[data-history-close]')!;
  historyToggle.addEventListener('click', () => {
    const open = !history.classList.contains('is-open');
    setHistoryOpen(open);
    // The sheet becomes visible on the next frame; focus can only move to its X after that.
    if (open && floating.matches) setTimeout(() => historyClose.focus({ preventScroll: true }), 60);
  });
  historyClose.addEventListener('click', () => {
    setHistoryOpen(false);
    historyToggle.focus({ preventScroll: true });
  });
  root.addEventListener(
    'click',
    (event) => {
      if (!floating.matches || !history.classList.contains('is-open') || history.contains(event.target as Node)) return;
      setHistoryOpen(false);
      if ((event.target as Element).closest('[data-area]')) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true,
  );
  history.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !floating.matches || !history.classList.contains('is-open')) return;
    event.stopPropagation();
    setHistoryOpen(false);
    historyToggle.focus();
  });

  return {
    root,
    dock: root.querySelector<HTMLElement>('.dock')!,
    setSelected(selected) {
      chips.forEach((chip, id) => chip.setAttribute('aria-pressed', String(selected.has(id))));
    },
    showHistory(entries) {
      const withYear = spansYears(entries);
      // Only an entry written just now animates, never the ones restored on opening.
      const newest = entries[0]?.at ?? 0;
      const isAddition = newestShown !== null && newest > newestShown;
      newestShown = newest;
      historyList.replaceChildren(
        ...entries.map((entry, i) => {
          const item = document.createElement('li');
          if (isAddition && i === 0) item.className = 'is-new';
          const text = document.createElement('span');
          text.className = 'history__text';
          text.textContent = entry.text;
          const when = document.createElement('time');
          when.className = 'history__when';
          when.dateTime = new Date(entry.at).toISOString();
          when.textContent = formatWhen(entry.at, withYear);
          item.append(text, when);
          return item;
        }),
      );
      historyList.scrollTop = 0;
      history.classList.toggle('is-empty', entries.length === 0);
      history.setAttribute('aria-hidden', String(entries.length === 0));
      updateHistoryEdges();
    },
    setAreaLabel(label) {
      area.setAttribute('aria-label', label);
    },
    setPaused(paused) {
      root.classList.toggle('is-paused', paused);
      pauseButton.innerHTML = paused ? icons.play : icons.pause;
      pauseButton.setAttribute('aria-label', paused ? strings.breath.resume : strings.breath.pause);
    },
    setMode(mode) {
      if (root.dataset.mode === mode) return;
      setDurationOpen(false);

      // Note where each line is now, even if it's mid-animation, so a quick second tap stays smooth.
      const before = greetingLines.map((line) => line.getBoundingClientRect());
      greetingLines.forEach((line) => line.getAnimations().forEach((animation) => animation.cancel()));
      root.dataset.mode = mode;

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        greetingLines.forEach((line) => line.animate({ opacity: [0.4, 1] }, { duration: SETTLE_MS, easing: 'ease-out' }));
        return;
      }
      // The text takes its new size at once, then glides there from where it was.
      greetingLines.forEach((line, i) => {
        const after = line.getBoundingClientRect();
        const moved = before[i].top - after.top;
        const scale = before[i].height / after.height;
        line.animate(
          [
            { transform: `translateY(${moved}px) scale(${scale})`, filter: 'blur(0px)' },
            { filter: 'blur(1px)', offset: 0.35 },
            { transform: 'translateY(0) scale(1)', filter: 'blur(0px)' },
          ],
          { duration: SETTLE_MS, delay: i * SETTLE_LINE_DELAY_MS, easing: SETTLE_EASING, fill: 'backwards' },
        );
      });
    },
    setCueText(text) {
      if (cueClear.textContent === text) return;
      cueClear.textContent = text;
      cueLiquid.textContent = text;
    },
    setCueMelt(melt) {
      const ramp = (a: number, b: number) => {
        const k = Math.max(0, Math.min(1, (melt - a) / (b - a)));
        return k * k * (3 - 2 * k);
      };
      cueClear.style.opacity = (1 - ramp(0.12, 0.42)).toFixed(3);
      cueLiquid.style.opacity = ramp(0.04, 0.3).toFixed(3);
      cueBlur.setAttribute('stdDeviation', (0.3 + 1.5 * melt * melt).toFixed(2));
    },
    setCueOpacity(opacity) {
      cue.style.opacity = opacity.toFixed(3);
    },
    announce(text) {
      status.textContent = text;
    },
    getDraft() {
      return textarea.value;
    },
    setDraft(text) {
      textarea.value = text;
      syncDraft();
    },
    setRemaining(seconds) {
      const whole = Math.max(0, Math.ceil(seconds));
      const text = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
      if (time.textContent !== text) time.textContent = text;
    },
    setLanguage(index) {
      if (!languageButton) return;
      const current = speechLanguages[index];
      const next = speechLanguages[(index + 1) % speechLanguages.length];
      languageButton.textContent = current.label;
      languageButton.setAttribute(
        'aria-label',
        strings.voice.language
          .replace('{current}', strings.voice.languages[current.code])
          .replace('{next}', strings.voice.languages[next.code]),
      );
    },
    setListening(listening) {
      if (!mic) return;
      mic.classList.toggle('is-listening', listening);
      mic.innerHTML = listening ? icons.mic : icons.micOff;
      languageButton?.classList.toggle('is-shown', listening);
      mic.setAttribute('aria-pressed', String(listening));
      mic.setAttribute('aria-label', listening ? strings.composer.micStop : strings.composer.mic);
    },
    showSupport() {
      root.classList.add('is-supporting');
      support.showModal();
      support.focus();
    },
  };
}
