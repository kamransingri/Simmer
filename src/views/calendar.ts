import { MEAL_TIMES } from "../domain/plans";
import { formatCount } from "../domain/quickAdd";
import type { MealTime } from "../domain/types";
import { esc, header, pageHead } from "./common";
import { emptyState } from "./emptyState";
import { haveBar } from "./weekPlan";

/** A meal planned for a day, as the calendar and Today show it. */
export interface PlanRow {
  id: string;
  recipeId: string;
  title: string;
  /** "Dinner", or "" for any time that day. */
  mealLabel: string;
  servings: number;
  /** Whether the recipe is still saved, so it can be opened, cooked and counted. */
  recipeSaved: boolean;
  /** For a meal from a pot that lasts a few days: whether it was cooked for an earlier one, and that in words. */
  pot?: { madeEarlier: boolean; text: string };
}

export interface CalendarDay {
  date: string;
  /** "Sat, Nov 14", for screen readers. */
  label: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  isPast: boolean;
  planned: number;
}

/** A day in the week list: its name, its date when the name is a word ("Today"), and its planned meals. */
export interface WeekRow {
  date: string;
  name: string;
  dateText: string;
  isToday: boolean;
  plans: PlanRow[];
  /** The leftovers in the fridge, on today's row only, so planning can use them. */
  leftovers: CalendarLeftover[];
}

/** Leftovers as the week shows them: "Leftovers: Chicken Curry (3) · eat by Thu". */
export interface CalendarLeftover {
  title: string;
  servings: number;
  /** "eat by Thu", "eat today", "probably past its best". */
  eatBy: string;
}

/** The Calendar shows a week as a list (the default) or a whole month as a grid. */
export type CalendarMode = "week" | "month";

export interface CalendarView {
  mode: CalendarMode;
  /** The week shown: its days, how to name it ("Nov 7 – 13"), and whether it starts today. */
  week: WeekRow[];
  weekLabel: string;
  isThisWeek: boolean;
  month: string;
  monthLabel: string;
  isThisMonth: boolean;
  weeks: CalendarDay[][];
  /** The day tapped, its name ("Today", "Sat, Nov 14"), and whether it has passed. */
  selected: string;
  selectedLabel: string;
  selectedPast: boolean;
  plans: PlanRow[];
  /** The saved recipes matching the filter, how many are saved in all, and the filter. */
  recipes: { id: string; title: string }[];
  savedCount: number;
  filter: string;
  /** The meal and servings the next recipe picked is planned for. */
  meal: MealTime | "";
  servings: number;
  /** Whether the form to add a meal to the day is open. */
  adding: boolean;
  /** Where the week shown can be planned; null when it has no days ahead. */
  planHref: string | null;
  /** Where to see what the week's planned meals need, and how much of it is at home; null when none need cooking. */
  needs: { href: string; have: number; needed: number } | null;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const servingsText = (servings: number) => `${servings} serving${servings === 1 ? "" : "s"}`;

/** A planned meal's line: the recipe, when and how much, and what can be done with it. */
export function planRowHtml(plan: PlanRow, options: { canEat: boolean; canCook: boolean }): string {
  const id = esc(plan.id);
  const title = plan.recipeSaved
    ? `<a href="#/recipe/${encodeURIComponent(plan.recipeId)}">${esc(plan.title)}</a>`
    : esc(plan.title);
  const when = [plan.mealLabel, servingsText(plan.servings), esc(plan.pot?.text ?? "")].filter(Boolean).join(" · ");
  const eat =
    options.canEat && plan.recipeSaved
      ? `<button type="button" class="btn sm primary" data-action="plan-eat" data-plan-id="${id}">I ate this</button>`
      : "";
  const cook =
    options.canCook && plan.recipeSaved && !plan.pot?.madeEarlier
      ? `<button type="button" class="btn sm" data-action="plan-cook" data-plan-id="${id}">Start cooking</button>`
      : "";
  return `<li class="plan-row">
    <div class="plan-main"><b>${title}</b><small class="muted">${when}${plan.recipeSaved ? "" : " · no longer in My recipes"}</small></div>
    <div class="plan-actions">${eat}${cook}
      <details class="plan-more"><summary aria-label="More for ${esc(plan.title)}">More</summary>
        <button type="button" class="btn sm" data-action="plan-phone" data-plan-id="${id}">Add to my phone's calendar</button>
        <button type="button" class="btn sm" data-action="plan-remove" data-plan-id="${id}">Remove from the plan</button>
      </details>
    </div>
  </li>`;
}

/** The arrows and name above the week or the month, with a way back to today once it has moved away. */
function stepper(label: string, unit: "week" | "month", atToday: boolean): string {
  return `<div class="cal-head">
          <button type="button" class="btn sm" data-action="cal-step" data-step="-1" aria-label="Previous ${unit}">←</button>
          <h2>${esc(label)}</h2>
          <button type="button" class="btn sm" data-action="cal-step" data-step="1" aria-label="Next ${unit}">→</button>
          ${atToday ? "" : `<button type="button" class="btn sm" data-action="cal-today">Today</button>`}
        </div>`;
}

function weekPanel(view: CalendarView): string {
  return `<section class="panel cal-month" aria-label="${esc(view.weekLabel)}">
        ${stepper(view.isThisWeek ? "Next 7 days" : view.weekLabel, "week", view.isThisWeek)}
        ${weekListHtml(view)}
      </section>`;
}

function monthPanel(view: CalendarView): string {
  return `<section class="panel cal-month" aria-label="${esc(view.monthLabel)}">
        ${stepper(view.monthLabel, "month", view.isThisMonth)}
        ${monthGridHtml(view)}
      </section>`;
}

function monthGridHtml(view: CalendarView): string {
  const head = WEEKDAYS.map((name) => `<span class="cal-weekday" aria-hidden="true">${name.slice(0, 1)}</span>`).join(
    "",
  );
  const days = view.weeks
    .flat()
    .map((day) => {
      const classes = [
        "cal-day",
        day.inMonth ? "" : "out",
        day.isToday ? "today" : "",
        day.isPast ? "past" : "",
        day.date === view.selected ? "on" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const planned = day.planned ? `, ${day.planned} meal${day.planned === 1 ? "" : "s"} planned` : "";
      const dots = day.planned
        ? `<span class="cal-dots" aria-hidden="true">${'<i class="cal-dot"></i>'.repeat(Math.min(day.planned, 3))}</span>`
        : "";
      return `<button type="button" class="${classes}" data-action="cal-pick" data-date="${esc(day.date)}" aria-pressed="${day.date === view.selected}" aria-label="${esc(day.label)}${day.isToday ? ", today" : ""}${planned}"><span class="cal-num">${day.day}</span>${dots}</button>`;
    })
    .join("");
  return `<div class="cal-grid">${head}${days}</div>`;
}

/** The week as a list: each day with its planned recipes, the day opening below and each recipe opening itself. */
function weekListHtml(view: CalendarView): string {
  const days = view.week
    .map((day) => {
      const meals = day.plans.length
        ? `<ul class="cal-week-meals">${day.plans
            .map((plan) => {
              const title = esc(plan.title);
              const when = plan.mealLabel ? `<span class="muted">${plan.mealLabel} · </span>` : "";
              const pot = plan.pot?.madeEarlier ? ` <span class="muted">· ${esc(plan.pot.text)}</span>` : "";
              return `<li>${when}${plan.recipeSaved ? `<a href="#/recipe/${encodeURIComponent(plan.recipeId)}">${title}</a>` : title}${pot}</li>`;
            })
            .join("")}</ul>`
        : day.leftovers.length
          ? ""
          : `<p class="muted cal-week-none">Nothing planned</p>`;
      // Leftovers open Today, where a serving can be eaten.
      const leftovers = day.leftovers.length
        ? `<ul class="cal-week-meals cal-leftovers">${day.leftovers
            .map(
              (leftover) =>
                `<li><a href="#/day">Leftovers: ${esc(leftover.title)} (${formatCount(leftover.servings)})</a> <span class="muted">· ${esc(leftover.eatBy)}</span></li>`,
            )
            .join("")}</ul>`
        : "";
      const classes = ["cal-week-day", day.isToday ? "today" : "", day.date === view.selected ? "on" : ""]
        .filter(Boolean)
        .join(" ");
      return `<li class="${classes}">
        <button type="button" class="cal-week-name" data-action="cal-pick" data-date="${esc(day.date)}" aria-pressed="${day.date === view.selected}"><b class="cal-week-title">${esc(day.name)}</b>${day.dateText ? ` <small class="muted">${esc(day.dateText)}</small>` : ""}</button>
        ${meals}${leftovers}
      </li>`;
    })
    .join("");
  return `<ol class="cal-week">${days}</ol>`;
}

/** Week or Month. */
function modeSwitch(mode: CalendarMode): string {
  const choice = (key: CalendarMode, label: string) =>
    `<button type="button" class="chip${mode === key ? " on" : ""}" data-action="cal-mode" data-mode="${key}" aria-pressed="${mode === key}">${label}</button>`;
  return `<div class="chips cal-switch" role="group" aria-label="Show the calendar as">${choice("week", "Week")}${choice("month", "Month")}</div>`;
}

/** The saved recipes that can be planned, on their own so the list can refresh while the filter is typed. */
export function calendarRecipesHtml(view: Pick<CalendarView, "recipes" | "savedCount" | "filter">): string {
  if (!view.savedCount) {
    return `<div id="cal-recipes">${emptyState({
      art: "calendar",
      title: "No recipes to plan yet",
      text: "Save a recipe, or write your own, and you can plan it for any day.",
      action: `<a class="btn primary" href="#/search">Find a recipe</a>`,
      size: "small",
    })}</div>`;
  }
  if (!view.recipes.length) {
    return `<div id="cal-recipes"><p class="muted">No saved recipe matches "${esc(view.filter)}".</p></div>`;
  }
  const rows = view.recipes
    .map(
      (recipe) => `<li class="pick-row"><span class="pick-title">${esc(recipe.title)}</span>
      <button type="button" class="btn sm primary" data-action="cal-plan" data-recipe-id="${esc(recipe.id)}">Plan</button></li>`,
    )
    .join("");
  return `<div id="cal-recipes"><ul class="pick-list">${rows}</ul></div>`;
}

/** Choosing a recipe for the day tapped: when, how many servings, and which recipe. */
function addForm(view: CalendarView): string {
  if (view.selectedPast) {
    return `<p class="note">This day has passed. Pick today or a later day to plan a meal.</p>`;
  }
  // With no saved recipe there is nothing to choose, so the form waits and the way to get one comes first.
  if (!view.savedCount) return `<div class="cal-add">${calendarRecipesHtml(view)}</div>`;
  const day = dayInSentence(view);
  if (!view.adding) {
    return `<div class="cal-add"><button type="button" class="btn" data-action="cal-add">Add a meal for ${esc(day)}</button></div>`;
  }
  const meals = [{ key: "", label: "Any time" }, ...MEAL_TIMES]
    .map(({ key, label }) => `<option value="${key}"${key === view.meal ? " selected" : ""}>${label}</option>`)
    .join("");
  return `<div class="cal-add">
    <h3 class="cal-add-title">Add a meal for ${esc(day)}</h3>
    <div class="cal-add-row">
      <label class="field"><span>Meal</span><select data-role="cal-meal">${meals}</select></label>
      <label class="field"><span>Servings</span><input type="number" min="0.1" max="50" step="any" value="${view.servings}" data-role="cal-servings"></label>
    </div>
    <label class="field"><span>Recipe</span>
      <input type="search" data-role="cal-filter" value="${esc(view.filter)}" placeholder="Search your recipes" autocomplete="off"></label>
    ${calendarRecipesHtml(view)}
    <p class="note">Or open any recipe and tap "Plan it".</p>
    <button type="button" class="btn" data-action="cal-add">Close</button>
  </div>`;
}

const dayInSentence = ({ selectedLabel: label }: CalendarView) =>
  ["Today", "Tomorrow"].includes(label) ? label.toLowerCase() : label;

/** The two ways on from the Calendar: having the week planned, and shopping for what is planned. */
function weekLinks(view: CalendarView): string {
  const plan = view.planHref
    ? `<a class="week-link" href="${view.planHref}"><span><b>Plan my week for me</b><span class="muted">Get meal ideas for the empty days</span></span><span aria-hidden="true">›</span></a>`
    : "";
  const shop = view.needs
    ? `<a class="week-link" href="${view.needs.href}"><span><b>Shop for this week</b>${haveBar(view.needs.have, view.needs.needed, `${view.needs.have} of ${view.needs.needed} ingredients at home`)}</span><span aria-hidden="true">›</span></a>`
    : "";
  return plan || shop ? `<div class="week-links">${plan}${shop}</div>` : "";
}

/**
 * The Calendar tab: a week of days with their planned recipes (or a month with planned days marked), and the day
 * tapped with its meals and a way to add one.
 */
export function calendarPage(view: CalendarView): string {
  const plans = view.plans.length
    ? `<ul class="plan-list">${view.plans.map((plan) => planRowHtml(plan, { canEat: view.selectedPast || view.selectedLabel === "Today", canCook: !view.selectedPast })).join("")}</ul>`
    : `<p class="muted">Nothing planned for this day yet.</p>`;
  return `${header("calendar")}<main class="page calendar">
    ${pageHead({ title: "Calendar", subtitle: "Plan meals ahead; Today reminds you on the day.", action: modeSwitch(view.mode) })}
    ${view.mode === "week" ? weekLinks(view) : ""}
    <div class="cal-layout">
      ${view.mode === "week" ? weekPanel(view) : monthPanel(view)}
      <section class="panel cal-dayplan" id="cal-dayplan">
        <h2>Meals for ${esc(dayInSentence(view))}</h2>
        ${plans}
        ${addForm(view)}
      </section>
    </div>
  </main>`;
}
