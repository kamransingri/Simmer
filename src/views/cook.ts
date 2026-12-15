import { countdownText, durationText, type StepTimer } from "../domain/cookSteps";
import { scaleStepHtml } from "../domain/stepScaling";
import type { Ingredient, Recipe } from "../domain/types";
import { esc, formatIngredientAmount, header } from "./common";
import { shareLeft, TIMER_STYLES, type TimerStyle, timerArtHtml } from "./timerArt";

/** A running timer as cook mode shows it: what it is for, and when it ends. */
export interface CookTimerView {
  id: string;
  step: number;
  label: string;
  endsAt: number;
  /** How long it runs in all, for the share left in its picture. */
  seconds: number;
  done: boolean;
}

export interface CookView {
  recipe: Recipe;
  /** The amounts multiplier chosen on the recipe page. */
  factor: number;
  /** The step showing, 0 for the first. */
  step: number;
  /** The times this step gives, with the timer running for each, if any. */
  offers: (StepTimer & { running: CookTimerView | null })[];
  /** The ingredients this step uses. */
  ingredients: Ingredient[];
  /** Every running or finished timer, across all steps. */
  timers: CookTimerView[];
  /** The recipe page to go back to. */
  returnHref: string;
  /** Now, in milliseconds, for the countdowns' first text. */
  now: number;
  /** How timers are drawn: pot of soup, pie or egg timer. */
  timerStyle: TimerStyle;
}

/** A timer's picture, counting down live. */
const art = (view: CookView, timer: CookTimerView, size: "large" | "small") =>
  timerArtHtml(view.timerStyle, size, timer.done ? 0 : shareLeft(timer.endsAt, timer.seconds, view.now), timer);

/** The three looks for timers, each a small still picture, with the chosen one pressed. Kept on this device. */
function styleChoice(view: CookView): string {
  const buttons = TIMER_STYLES.map(
    (style) =>
      `<button type="button" class="style-choice${style.key === view.timerStyle ? " on" : ""}" data-action="cook-timer-style" data-style="${style.key}" aria-pressed="${style.key === view.timerStyle}">${timerArtHtml(style.key, "tiny", 0.66)}<span>${style.label}</span></button>`,
  ).join("");
  return `<div class="timer-style" role="group" aria-label="Timer look"><span class="muted">Timer look</span>${buttons}</div>`;
}

const left = (timer: CookTimerView, now: number) =>
  timer.done || timer.endsAt <= now ? "done" : countdownText((timer.endsAt - now) / 1000);

/** All timers, wherever they were started: what each is for, its countdown, a tap to see its step, and a way to stop it. */
function timersList(view: CookView): string {
  if (!view.timers.length) return "";
  const items = view.timers
    .map(
      (timer) => `<li class="cook-timer${timer.done ? " done" : ""}">
      <button type="button" class="cook-timer-name" data-action="cook-go" data-step="${timer.step}" title="Show step ${timer.step + 1}">
        ${art(view, timer, "small")}<span>Step ${timer.step + 1} · ${esc(timer.label)}</span><b data-ends-at="${timer.endsAt}">${left(timer, view.now)}</b></button>
      <button type="button" class="icon-btn" data-action="cook-cancel-timer" data-timer-id="${esc(timer.id)}" aria-label="Stop the timer for step ${timer.step + 1}, ${esc(timer.label)}" title="Stop this timer">×</button>
    </li>`,
    )
    .join("");
  return `<section class="cook-timers" aria-label="Timers"><h2>Timers</h2><ul>${items}</ul>${styleChoice(view)}</section>`;
}

/** A time the step gives: a button to start its timer, or the timer counting down once it is started. */
function offerHtml(view: CookView, offer: CookView["offers"][number], index: number): string {
  const { now } = view;
  const range = offer.upToSeconds
    ? `<p class="note">The step says ${esc(offer.text)}: check it at ${durationText(offer.seconds)}, it may need up to ${durationText(offer.upToSeconds)}.</p>`
    : "";
  if (offer.running) {
    return `<div class="cook-offer running"><div class="timer-big">${art(view, offer.running, "large")}
      <p><b class="timer-big-time" data-ends-at="${offer.running.endsAt}">${left(offer.running, now)}</b><span>left to ${esc(offer.label)}</span></p></div>${range}</div>`;
  }
  return `<div class="cook-offer"><button type="button" class="btn primary big" data-action="cook-start-timer" data-index="${index}">Start ${durationText(offer.seconds)} timer</button>
    <span class="muted">for ${esc(offer.label)}</span>${range}</div>`;
}

/**
 * Cook mode: one step at a time in large text, with the ingredients it uses, timers for the times it gives, every
 * running timer, and big Back and Next buttons. The rest of the app stays one tap away in the bottom bar.
 */
export function cookPage(view: CookView): string {
  const { recipe, step } = view;
  const total = recipe.steps.length;
  const last = step === total - 1;
  const ingredients = view.ingredients.length
    ? `<section class="cook-ingredients"><h2>For this step</h2><ul>${view.ingredients
        .map((item) => {
          // With no amount ("to serve", "to taste") the note comes after the name: "Pepper (to serve)".
          if (item.qty <= 0)
            return `<li>${esc(item.name)}${item.note ? ` <span class="muted">(${esc(item.note)})</span>` : ""}</li>`;
          return `<li><b>${esc(formatIngredientAmount(item, view.factor))}</b> ${esc(item.name)}</li>`;
        })
        .join("")}</ul></section>`
    : "";
  return `${header("cook")}<main class="page cook">
    <div class="cook-top">
      <a class="link-button" href="${esc(view.returnHref)}">← Recipe</a>
      <button type="button" class="btn" data-action="cook-stop">Stop cooking</button>
    </div>
    <h1 class="cook-title">${esc(recipe.title)}</h1>
    <p class="cook-count">Step ${step + 1} of ${total}</p>
    <div class="cook-progress" role="progressbar" aria-label="Steps done" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${step + 1}"><span style="width:${((step + 1) / total) * 100}%"></span></div>
    ${timersList(view)}
    <section class="cook-step" aria-live="polite">
      <p class="cook-text">${scaleStepHtml(recipe.steps[step] ?? "", view.factor, recipe.ingredients)}</p>
      ${view.offers.map((offer, index) => offerHtml(view, offer, index)).join("")}
      ${view.offers.length && !view.timers.length ? styleChoice(view) : ""}
    </section>
    ${ingredients}
    <nav class="cook-nav" aria-label="Steps">
      ${step > 0 ? `<button type="button" class="btn big" data-action="cook-back">← Back</button>` : "<span></span>"}
      ${last ? `<button type="button" class="btn primary big" data-action="cook-finish">Finish</button>` : `<button type="button" class="btn primary big" data-action="cook-next">Next →</button>`}
    </nav>
  </main>`;
}
