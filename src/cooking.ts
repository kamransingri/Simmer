/**
 * Cook mode's session: the recipe being cooked, the step the person is on, and their timers. It is kept in this
 * browser so leaving to another screen, or reloading, comes back to the same step with the timers still counting.
 * Timers keep their end time, not a count, so they stay right however long the page was away. When one ends, the
 * phone beeps and vibrates where it can, and an alert says which step's timer it was, on whatever screen is showing.
 */
import { render } from "./app";
import { countdownText, stepTimers } from "./domain/cookSteps";
import type { Recipe } from "./domain/types";
import { currentRoute, goTo } from "./router";
import { setCookingStrip } from "./views/common";
import { isTimerStyle, shareLeft, type TimerStyle } from "./views/timerArt";

export interface CookTimer {
  id: string;
  /** The step it belongs to (0 for the first) and which of that step's times it is. */
  step: number;
  index: number;
  /** What it is for, from the step's words: "simmer the sauce". */
  label: string;
  /** When it ends, in milliseconds since 1970, like Date.now(). */
  endsAt: number;
  /** How long it runs in all, in seconds, so its picture can show the share left. */
  seconds: number;
  /** The longer end of the step's range ("30-35 minutes"), in seconds, or null. */
  upToSeconds: number | null;
  /** True once it has ended and its alert was shown; it stays until the alert is dismissed. */
  done: boolean;
}

export interface CookSession {
  /** A copy of the recipe, so cook mode works after a reload even for a recipe from search. */
  recipe: Recipe;
  /** The amounts multiplier chosen on the recipe page (2 for double). */
  factor: number;
  step: number;
  timers: CookTimer[];
  /** The recipe page to go back to: "#/recipe/…" or "#/found/…". */
  returnHref: string;
}

const STORAGE_KEY = "mise.cooking";
const STYLE_KEY = "mise.timerStyle";

/** How timers are drawn: a pot of soup unless the person picked the pie or the egg timer, on this device. */
export function timerStyle(): TimerStyle {
  try {
    const saved = localStorage.getItem(STYLE_KEY);
    return isTimerStyle(saved) ? saved : "pot";
  } catch {
    return "pot";
  }
}

export function setTimerStyle(style: TimerStyle): void {
  try {
    localStorage.setItem(STYLE_KEY, style);
  } catch {
    // A private window may not keep it; timers then show the pot of soup.
  }
  updateStrip();
}

export const cookHref = (recipeId: string): string => `#/cook/${encodeURIComponent(recipeId)}`;

/** "Step 3 · simmer the sauce": how a timer is named everywhere, so it is clear what it is for. */
export const timerName = (timer: Pick<CookTimer, "step" | "label">): string =>
  `Step ${timer.step + 1} · ${timer.label}`;

function load(): CookSession | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as CookSession | null;
    if (!saved || !Array.isArray(saved.recipe?.steps) || !saved.recipe.steps.length || !Array.isArray(saved.timers)) {
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

let session: CookSession | null = load();

export const cookingSession = (): CookSession | null => session;

/** Keeps the session in this browser and updates the "Cooking…" strip that every other screen shows. */
function save(): void {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing or a full browser: cooking still works for this visit, it just won't survive a reload.
  }
  updateStrip();
}

function updateStrip(): void {
  if (!session) {
    setCookingStrip(null);
    return;
  }
  const soonest = session.timers.filter((timer) => !timer.done).sort((a, b) => a.endsAt - b.endsAt)[0];
  const finished = session.timers.find((timer) => timer.done);
  setCookingStrip({
    href: cookHref(session.recipe.id),
    title: session.recipe.title,
    step: `Step ${session.step + 1} of ${session.recipe.steps.length}`,
    timer: soonest ?? finished ?? null,
    style: timerStyle(),
  });
}

export function startCooking(recipe: Recipe, factor: number, returnHref: string): void {
  clearAlerts();
  session = { recipe, factor, step: 0, timers: [], returnHref };
  save();
}

export function setCookStep(step: number): void {
  if (!session) return;
  session.step = Math.min(Math.max(0, step), session.recipe.steps.length - 1);
  save();
}

/** Starts the timer for one of a step's times. Pressing it is also when sound is allowed to start, for the beep. */
export function startTimer(step: number, index: number): void {
  if (!session) return;
  const found = stepTimers(session.recipe.steps[step] ?? "")[index];
  if (!found || session.timers.some((timer) => timer.step === step && timer.index === index)) return;
  unlockSound();
  session.timers.push({
    id: `${step}-${index}-${Date.now()}`,
    step,
    index,
    label: found.label,
    endsAt: Date.now() + found.seconds * 1000,
    seconds: found.seconds,
    upToSeconds: found.upToSeconds,
    done: false,
  });
  save();
  keepTicking();
}

export function stopTimer(id: string): void {
  if (!session) return;
  session.timers = session.timers.filter((timer) => timer.id !== id);
  dismissAlert(id);
  save();
}

export function endCooking(): void {
  session = null;
  clearAlerts();
  save();
  keepScreenOn(false);
}

// --- the countdowns -------------------------------------------------------------------------------------------------

let ticker: number | undefined;

/** Updates every countdown on the screen once a second, and raises the alert for any timer that has just ended. */
function tick(): void {
  const now = Date.now();
  for (const element of document.querySelectorAll<HTMLElement>("[data-ends-at]")) {
    const left = (Number(element.dataset.endsAt) - now) / 1000;
    element.textContent = left > 0 ? countdownText(left) : "done";
  }
  // The pictures: only --left changes, so their drawing (and the steam) carries on undisturbed.
  for (const art of document.querySelectorAll<HTMLElement>("[data-art-ends]")) {
    const share = shareLeft(Number(art.dataset.artEnds), Number(art.dataset.artTotal), now);
    art.style.setProperty("--left", share.toFixed(4));
    art.classList.toggle("done", share <= 0);
  }
  if (!session) return;
  const ended = session.timers.filter((timer) => !timer.done && timer.endsAt <= now);
  for (const timer of ended) {
    timer.done = true;
    raiseAlert(timer);
  }
  if (ended.length) {
    save();
    render();
  }
  if (!session.timers.some((timer) => !timer.done)) {
    window.clearInterval(ticker);
    ticker = undefined;
  }
}

function keepTicking(): void {
  if (ticker === undefined) ticker = window.setInterval(tick, 1000);
}

// --- the alert, the beep and the buzz -------------------------------------------------------------------------------

let audio: AudioContext | null = null;

/** Browsers only let a page make sound after the person has pressed something, so this runs on "Start timer". */
function unlockSound(): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = null; // no sound on this browser; the alert and vibration still work
  }
}

function beep(): void {
  if (!audio) return;
  for (let i = 0; i < 3; i++) {
    const start = audio.currentTime + i * 0.35;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.25, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.25);
  }
}

let alertBox: HTMLElement | null = null;

function alertList(): HTMLElement {
  if (!alertBox) {
    alertBox = document.createElement("div");
    alertBox.className = "timer-alerts";
    alertBox.setAttribute("role", "alert");
    alertBox.addEventListener("click", (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-timer]");
      if (!button || !session) return;
      const timer = session.timers.find((candidate) => candidate.id === button.dataset.timer);
      stopTimer(button.dataset.timer ?? "");
      if (button.dataset.go && timer) {
        setCookStep(timer.step);
        if (currentRoute().name === "cook") render();
        else goTo(cookHref(session.recipe.id));
      } else {
        render();
      }
    });
    document.body.append(alertBox);
  }
  return alertBox;
}

/** Shows that a timer has ended, which step it was for, and a way to go there; it stays until it is dismissed. */
function raiseAlert(timer: CookTimer): void {
  const item = document.createElement("div");
  item.className = "timer-alert";
  item.dataset.alertFor = timer.id;
  const text = document.createElement("p");
  text.className = "timer-alert-text";
  text.textContent = `⏰ ${timerName(timer)} is done`;
  const go = document.createElement("button");
  go.type = "button";
  go.className = "btn primary";
  go.textContent = "Go to step";
  go.dataset.timer = timer.id;
  go.dataset.go = "yes";
  const ok = document.createElement("button");
  ok.type = "button";
  ok.className = "btn";
  ok.textContent = "OK";
  ok.dataset.timer = timer.id;
  item.append(text, go, ok);
  alertList().append(item);
  beep();
  navigator.vibrate?.([300, 150, 300, 150, 300]);
}

function dismissAlert(timerId: string): void {
  alertBox?.querySelector(`[data-alert-for="${CSS.escape(timerId)}"]`)?.remove();
}

function clearAlerts(): void {
  alertBox?.replaceChildren();
}

// --- keeping the screen on while cooking ----------------------------------------------------------------------------

let screenLock: WakeLockSentinel | null = null;

/** Asks the phone not to dim or lock while cook mode is showing, where the browser allows it. */
export function keepScreenOn(on: boolean): void {
  if (!on) {
    void screenLock?.release();
    screenLock = null;
    return;
  }
  if (screenLock || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
  navigator.wakeLock
    .request("screen")
    .then((lock) => {
      screenLock = lock;
      lock.addEventListener("release", () => {
        if (screenLock === lock) screenLock = null;
      });
    })
    .catch(() => undefined); // refused (battery saver, an old browser): cooking works, the screen may dim
}

window.addEventListener("hashchange", () => {
  if (currentRoute().name !== "cook") keepScreenOn(false);
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  tick(); // catch up at once on timers that ended while the phone was away
  if (currentRoute().name === "cook" && session) keepScreenOn(true);
});

// A session left from before (a reload, or the app opened again): show its strip and carry on counting.
updateStrip();
if (session?.timers.length) {
  // Timers that ended while the page was closed still need their alert, so it is clear what was done.
  for (const timer of session.timers) if (timer.done) window.setTimeout(() => raiseAlert(timer), 0);
  keepTicking();
  window.setTimeout(tick, 0);
}
