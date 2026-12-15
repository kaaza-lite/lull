import '@fontsource-variable/google-sans-flex';
import '@fontsource/averia-serif-libre/400.css';
import './styles.css';

import { audio } from './audio/engine';
import { BreathCircle, hexToLight, type ColorPool, type Rgb } from './breath/circle';
import { breathAt, cueOpacity, DEFAULT_SESSION_MINUTES, type SessionMinutes } from './breath/rhythm';
import { emotions, resting, support, type Emotion, type EmotionId } from './config/emotions';
import { defaultSpeechLanguage, speechLanguages } from './config/speech';
import { readText } from './detect';
import { addToHistory, loadHistory } from './history';
import { strings } from './i18n/strings';
import { createShell } from './ui/shell';
import { createListener } from './ui/speech';

const app = document.getElementById('app')!;
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const themeColor = document.querySelector('meta[name="theme-color"]')!;

/** How quickly colours and the circle's position settle. Larger is slower. */
const SETTLE_SECONDS = 0.9;
/** Going into and out of the support message's warm light is slower, so nothing feels abrupt. */
const SUPPORT_SETTLE_SECONDS = 2.4;
let settleSeconds = SETTLE_SECONDS;
let supporting = false;
/** How the still circle sits on the opening screen, from 0 (smallest) to 1 (largest). */
const RESTING_FILL = 0.55;
/** How long the cue takes to fade out, or back in, when pausing or resuming. */
const CUE_SWAP_SECONDS = 0.2;
/** How long the cue takes to fade away when a session ends. */
const CUE_LEAVE_SECONDS = 0.2;

const circle = BreathCircle.create(canvas);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const selected = new Set<EmotionId>();
// The one clock: the circle, the words, the sound and the session length all read from it.
let breathClock = 0;
let sessionMinutes: SessionMinutes = DEFAULT_SESSION_MINUTES;
let active = false;
let paused = false;
// The cue changes while it's faded out, so "Paused" never pops in over the words.
let cueShowsPaused = false;
let cueFade = 1;
let spin = 0;
let placed = false;

// One pool of colour per feeling, plus one for the opening screen. Each drifts toward its target.
const pools: (ColorPool & { id: EmotionId | 'resting'; targetX: number; targetY: number; targetWeight: number })[] = [
  ...emotions.map((emotion) => ({
    id: emotion.id,
    color: hexToLight(emotion.circle),
    x: 0,
    y: 0,
    weight: 0,
    targetX: 0,
    targetY: 0,
    targetWeight: 0,
  })),
  { id: 'resting' as const, color: hexToLight(resting.circle), x: 0, y: 0, weight: 1, targetX: 0, targetY: 0, targetWeight: 1 },
];

const look = {
  background: [...hexToLight(resting.background)] as Rgb,
  presence: resting.presence,
  fill: RESTING_FILL,
  cue: 0,
  centerY: 0,
  maxRadius: 0,
};
const target = {
  background: hexToLight(resting.background),
  presence: resting.presence,
  centerY: 0,
  maxRadius: 0,
};

const toast = document.createElement('div');
toast.className = 'toast';
toast.setAttribute('role', 'status');
document.body.append(toast);
let toastTimer = 0;
function showToast(message: string, seconds = 3.6): void {
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), seconds * 1000);
}

let voiceNoticeShown = false;
let languageIndex = defaultSpeechLanguage();
const listener = createListener({
  language: speechLanguages[languageIndex].code,
  getDraft: () => shell.getDraft(),
  onText: (text) => shell.setDraft(text),
  onChange: (listening) => shell.setListening(listening),
  onError(reason) {
    if (reason === 'not-allowed' || reason === 'service-not-allowed') showToast(strings.voice.blocked);
    else if (reason !== 'aborted' && reason !== 'no-speech') showToast(strings.voice.failed);
  },
});

const shell = createShell({
  onToggle(emotion) {
    audio.unlock();
    const next = new Set(selected);
    if (next.has(emotion.id)) next.delete(emotion.id);
    else next.add(emotion.id);
    choose(next);
  },
  onSend(text) {
    audio.unlock();
    listener.stop();
    const reading = readText(text);
    shell.showHistory(addToHistory(text));
    if (reading.kind === 'distress') {
      // No breathing, no sound: only the message and the people who can help.
      choose(new Set());
      supporting = true;
      settleSeconds = SUPPORT_SETTLE_SECONDS;
      applyScene();
      shell.showSupport();
      return;
    }
    choose(new Set(reading.feelings));
    const names = reading.feelings.map((id) => strings.emotions[id]).join(', ');
    shell.announce(`${strings.breath.chosen} ${names}`);
  },
  onMic() {
    if (!voiceNoticeShown) {
      voiceNoticeShown = true;
      showToast(strings.voice.notice, 6);
    }
    listener.toggle();
  },
  onLength(minutes) {
    sessionMinutes = minutes;
  },
  onSupportClosed() {
    supporting = false;
    settleSeconds = SUPPORT_SETTLE_SECONDS;
    applyScene();
  },
  onStop() {
    choose(new Set());
    if (active) stopSession();
  },
  onArea() {
    audio.unlock();
    if (!active) startSession();
    else setPaused(!paused);
  },
  onSwitchLanguage() {
    languageIndex = (languageIndex + 1) % speechLanguages.length;
    listener.setLanguage(speechLanguages[languageIndex].code);
    shell.setLanguage(languageIndex);
  },
  onToggleMute() {
    audio.unlock();
    audio.setMuted(!audio.isMuted);
    return audio.isMuted;
  },
});
app.append(shell.root);
shell.showHistory(loadHistory());
shell.setLanguage(languageIndex);

function averageHex(colors: string[]): string {
  const sum = [0, 0, 0];
  for (const hex of colors) {
    const n = parseInt(hex.slice(1), 16);
    sum[0] += (n >> 16) & 255;
    sum[1] += (n >> 8) & 255;
    sum[2] += n & 255;
  }
  return `#${sum.map((v) => Math.round(v / colors.length).toString(16).padStart(2, '0')).join('')}`;
}

/** Sets the colours for whatever is on now: the chosen feelings, or a neutral circle. */
function applyScene(): void {
  const chosen: Emotion[] = emotions.filter((emotion) => selected.has(emotion.id));
  const background = supporting
    ? support.background
    : chosen.length
      ? averageHex(chosen.map((e) => e.background))
      : resting.background;

  target.background = hexToLight(background);
  target.presence = supporting ? 0 : active ? 1 : resting.presence;
  pools.forEach((pool) => {
    pool.targetWeight = pool.id === 'resting' ? (chosen.length ? 0 : 1) : selected.has(pool.id) ? 1 : 0;
  });

  // Keeps the browser's own bars and the WebGL-free circle in step.
  themeColor.setAttribute('content', background);
  const css = document.documentElement.style;
  css.setProperty('--scene', background);
  const stops = (chosen.length ? chosen.map((e) => e.circle) : [resting.circle]).join(', ');
  css.setProperty('--scene-circle', chosen.length > 1 ? `linear-gradient(135deg, ${stops})` : stops);
  // One flat colour for the circle, for things tinted by the mood, like the text field.
  css.setProperty('--scene-tint', chosen.length ? averageHex(chosen.map((e) => e.circle)) : resting.circle);
  wake();
}

/** A session starts on an in-breath. */
function startSession(): void {
  active = true;
  paused = false;
  cueShowsPaused = false;
  cueFade = 1;
  breathClock = 0;
  shell.setPaused(false);
  audio.setHold(false);
  void audio.start();
  shell.setMode('breathing');
  shell.setAreaLabel(strings.breath.pause);
  shell.announce(strings.breath.started.replace('{minutes}', String(sessionMinutes)));
  applyScene();
}

function stopSession(): void {
  active = false;
  paused = false;
  shell.setPaused(false);
  audio.stop();
  shell.setMode('resting');
  shell.setAreaLabel(strings.breath.start);
  shell.announce(strings.breath.stopped);
  applyScene();
}

function setPaused(next: boolean): void {
  paused = next;
  shell.setPaused(next);
  audio.setHold(next);
  shell.setAreaLabel(next ? strings.breath.resume : strings.breath.pause);
  shell.announce(next ? strings.breath.pausedNote : strings.breath.resumedNote);
  wake();
}

/** Changes which feelings are on. Adding or removing some keeps the same rhythm and time. */
function choose(next: Set<EmotionId>): void {
  if (!supporting) settleSeconds = SETTLE_SECONDS;
  selected.clear();
  next.forEach((id) => selected.add(id));
  shell.setSelected(selected);
  if (selected.size && !active) startSession();
  else if (!selected.size && active) stopSession();
  else applyScene();
}

/** Places the circle in the open space above the controls. */
function measure(): void {
  const top = 64;
  const dockTop = shell.dock.getBoundingClientRect().top;
  const free = Math.max(dockTop - top, 80);
  target.centerY = top + free / 2;
  target.maxRadius = Math.min(Math.min(innerWidth, innerHeight) * 0.3, free * 0.36);
  if (!placed) {
    placed = true;
    look.centerY = target.centerY;
    look.maxRadius = target.maxRadius;
  }
  document.documentElement.style.setProperty('--orb-size', `${target.maxRadius * 2}px`);
  document.documentElement.style.setProperty('--dock-top', `${dockTop}px`);
  // The session duration goes straight to the centre of the open space, unlike the
  // slowly drifting circle, so it can't run into the greeting as the text field grows.
  document.documentElement.style.setProperty('--prep-y', `${target.centerY}px`);
  shell.root.classList.toggle('is-short', free < 100);
  shell.root.classList.toggle('is-cramped', free < 90);
  circle?.resize();
  wake();
}
new ResizeObserver(measure).observe(shell.dock);
window.addEventListener('resize', measure);

const orb = shell.root.querySelector<HTMLElement>('.fallback-orb')!;
if (circle) orb.remove();

/** The session has run its full length: everything settles back to the opening screen. */
function finishSession(): void {
  choose(new Set());
  if (active) stopSession();
  showToast(strings.breath.finished);
}

function step(dt: number): boolean {
  const k = 1 - Math.exp(-dt / settleSeconds);
  let moving = false;
  const near = (value: number, goal: number) => {
    if (Math.abs(value - goal) > 0.0004) moving = true;
    return value + (goal - value) * k;
  };
  for (let i = 0; i < 3; i++) look.background[i] = near(look.background[i], target.background[i]);
  look.presence = near(look.presence, target.presence);
  look.centerY = near(look.centerY, target.centerY);
  look.maxRadius = near(look.maxRadius, target.maxRadius);

  // Spreads the chosen colours evenly around the circle, and turns them very slowly.
  const running = active && !paused;
  if (running && !reducedMotion.matches) spin += dt * 0.05;
  const chosen = pools.filter((pool) => pool.id !== 'resting' && selected.has(pool.id));
  chosen.forEach((pool, rank) => {
    const angle = spin + (rank / chosen.length) * Math.PI * 2;
    const reach = chosen.length > 1 ? 0.62 : 0;
    pool.targetX = Math.cos(angle) * reach;
    pool.targetY = Math.sin(angle) * reach;
    // A colour arriving from nothing simply starts in its place.
    if (pool.weight < 0.01) {
      pool.x = pool.targetX;
      pool.y = pool.targetY;
    }
  });
  for (const pool of pools) {
    pool.x += (pool.targetX - pool.x) * k;
    pool.y += (pool.targetY - pool.y) * k;
    pool.weight = near(pool.weight, pool.targetWeight);
  }

  if (running) breathClock += dt;
  if (active) {
    const left = sessionMinutes * 60 - breathClock;
    shell.setRemaining(left);
    if (left <= 0) finishSession();
  }
  const { phase, fill } = breathAt(breathClock);
  // Fades with each phase of the breath, and away altogether when the breathing stops.
  // Leaving is quick, so the words are gone before the session duration comes back.
  if (active) look.cue = near(look.cue, 1);
  else if (look.cue > 0) {
    look.cue = Math.max(0, look.cue - dt / CUE_LEAVE_SECONDS);
    moving = true;
  }
  if (cueShowsPaused !== paused) {
    cueFade -= dt / CUE_SWAP_SECONDS;
    if (cueFade <= 0) {
      cueFade = 0;
      cueShowsPaused = paused;
    }
    moving = true;
  } else if (cueFade < 1) {
    cueFade = Math.min(1, cueFade + dt / CUE_SWAP_SECONDS);
    moving = true;
  }
  if (active) shell.setCueText(cueShowsPaused ? strings.breath.paused : phase === 'in' ? strings.breath.in : strings.breath.out);
  shell.setCueOpacity(look.cue * cueFade * (cueShowsPaused ? 1 : cueOpacity(breathClock)));
  // The words stay one size. Empty lungs melt them, and filling lungs bring them back crisp.
  shell.setCueMelt(reducedMotion.matches || cueShowsPaused ? 0 : 1 - fill);
  if (running) audio.setBreath(fill);

  // Eases between the still circle and the breath, so nothing ever jumps.
  const goal = active ? fill : RESTING_FILL;
  look.fill += (goal - look.fill) * (1 - Math.exp(-dt / 0.18));
  if (Math.abs(goal - look.fill) > 0.0005) moving = true;

  document.documentElement.style.setProperty('--orb-y', `${look.centerY}px`);

  circle?.draw({
    background: look.background,
    pools,
    presence: look.presence,
    fill: look.fill,
    centerY: look.centerY,
    maxRadius: look.maxRadius,
    time: breathClock,
    gentle: reducedMotion.matches,
  });
  if (!circle) {
    const range = reducedMotion.matches ? 0.6 : 1;
    orb.style.transform = `translate(-50%, -50%) scale(${0.43 + 0.57 * look.fill * range})`;
    orb.style.opacity = String(look.presence);
  }
  return moving || running;
}

// Only runs while something is moving, so the opening screen costs no battery.
let raf = 0;
let last = 0;
function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  raf = step(dt) ? requestAnimationFrame(frame) : 0;
}
function wake(): void {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

// While the page is hidden, the clock holds. The sound holds with it, so they stay in step.
document.addEventListener('visibilitychange', () => {
  audio.setPaused(document.hidden);
  if (!document.hidden) wake();
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && active && !document.querySelector('dialog[open]')) {
    choose(new Set());
    if (active) stopSession();
  }
});

measure();

if (import.meta.env.DEV) {
  // Lets the screenshot script freeze a moment of the breath.
  (window as unknown as Record<string, unknown>).__lull = {
    audio,
    get clock() {
      return breathClock;
    },
    /** Moves the clock on, to reach the end of a session without waiting for it. */
    jump(seconds: number) {
      breathClock = seconds;
    },
    /** Jumps to a moment of the breath with all colours settled, and stops the loop. */
    freeze(seconds: number) {
      cancelAnimationFrame(raf);
      raf = -1;
      for (let i = 0; i < 500; i++) {
        breathClock = seconds;
        step(1 / 30);
      }
    },
  };
}
