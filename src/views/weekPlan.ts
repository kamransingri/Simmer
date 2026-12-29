/**
 * "Plan my week": the page that suggests the meals, with its settings behind one button, and the page after it with
 * what to buy for them.
 */
import { MAX_COOK_DAYS } from "../domain/batches";
import { weekdayOf } from "../domain/daily";
import { dayRuleText, mealsOf, TIME_LIMITS, timeLimitText, WEEKDAYS } from "../domain/dayRules";
import { mealTimeLabel } from "../domain/plans";
import { type NewShoppingItem, type PlansShopping, shoppingKey } from "../domain/shopping";
import type { DayRule, DayRules, Goals } from "../domain/types";
import {
  type DayTotal,
  DEFAULT_WEEK_OPTIONS,
  slotKey,
  type WeekMeal,
  type WeekOptions,
  type WeekPlan,
} from "../domain/weekPlan";
import { esc, header, pageHead, stockAmount } from "./common";
import { emptyState } from "./emptyState";

/** What the week's meals need: what to buy, with a tick for each, and what is at home. */
export interface WeekShopping extends PlansShopping {
  /** The keys of the things the person doesn't want on their list. */
  unticked: ReadonlySet<string>;
  haveOpen: boolean;
  /** Whether this week's things were already added and are still to buy. */
  onList: boolean;
}

interface PlanBase {
  start: string;
  weekLabel: string;
  /** How the person cooks: how many days one pot lasts, and the servings of each meal. */
  cookDays: number;
  servings: number;
  dayRules: DayRules;
}

export type PlanPageView =
  | (PlanBase & { status: "loading" })
  | (PlanBase & { status: "failed" })
  | (PlanBase & {
      status: "ready";
      week: WeekPlan;
      goals: Goals;
      options: WeekOptions;
      cuisines: string[];
      settingsOpen: boolean;
      /** The day of the usual week that is open to be changed. */
      openDay: string | null;
      /** True when the recipe collections couldn't be loaded, so only saved recipes were used. */
      newUnavailable: boolean;
      shopping: WeekShopping;
      /** Whether the list of what the suggested meals need is open. */
      needsOpen: boolean;
      /** How to name each day: "Today", "Wed, Dec 30". */
      dayName: (date: string) => string;
    });

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const joinWords = (words: readonly string[]) =>
  words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? "");

/** A bar for how much is at home, with the same in words beside it. */
export function haveBar(have: number, needed: number, words: string): string {
  const share = needed ? Math.round((have / needed) * 100) : 0;
  return `<div class="have"><span class="have-bar" aria-hidden="true"><span style="width:${share}%"></span></span><span class="have-words">${esc(words)}</span></div>`;
}

function mealHtml(meal: WeekMeal, dayName: (date: string) => string): string {
  switch (meal.kind) {
    case "taken":
      return `<p>${esc(meal.title)} <span class="muted">· already planned</span></p>`;
    case "leftovers":
      return `<p>Leftovers: ${esc(meal.title)} <span class="muted">· ${esc(meal.eatBy)}</span></p>`;
    case "skipped":
      return `<p class="muted">Not planned, as in your settings</p>`;
    case "empty":
      return `<p class="muted">No recipe fits</p>`;
    case "again":
      return `<p>${esc(meal.recipe.title)} <span class="muted">· already cooked ${esc(weekdayOf(meal.cookedOn))}</span></p>`;
    case "recipe": {
      const { recipe, days, toCook } = meal;
      const about = [
        days.length > 1
          ? `Cook ${plural(toCook, "serving")}, for ${joinWords(days.map(weekdayOf))}`
          : plural(toCook, "serving"),
        meal.minutes === null ? "" : `about ${meal.minutes} min`,
      ].filter(Boolean);
      const unstated =
        days.length > 1
          ? "It isn't stated how many this serves, so check that it makes enough."
          : "It isn't stated how many this serves, so its nutrition isn't known.";
      const place = meal.isNew ? "found" : "recipe";
      const name = `${mealTimeLabel(meal.meal).toLowerCase()} ${dayName(meal.date)}`;
      return `<p><a class="week-dinner" href="#/${place}/${encodeURIComponent(recipe.id)}">${esc(recipe.title)}</a>${meal.isNew ? ` <span class="tag">New</span>` : ""}</p>
        <p class="note">${esc(about.join(" · "))}</p>
        ${meal.servingsKnown ? "" : `<p class="note">${unstated}</p>`}
        ${meal.unchecked.length ? `<p class="note">Couldn't check for your allergies: ${esc(meal.unchecked.join(", "))}</p>` : ""}
        ${haveBar(meal.have, meal.needed, `${meal.have} of ${meal.needed} at home`)}
        <div class="week-more"><button type="button" class="btn sm" data-action="week-swap" data-key="${esc(slotKey(meal))}" aria-label="Swap ${esc(name)}">Swap</button>
        <details class="week-why"><summary>Why this one?</summary><p class="note">${esc(meal.why)}</p></details></div>`;
    }
  }
}

/** What the day's meals add up to, a serving of each, beside the goals that are set. */
function totalText(total: DayTotal, goals: Goals): string {
  const amount = (value: number, goal: number | undefined, unit: string) =>
    `${Math.round(value)}${goal ? ` of ${goal}` : ""} ${unit}`;
  const missing = total.counted < total.meals ? `, counting ${total.counted} of ${total.meals} meals` : "";
  return `About ${amount(total.kcal, goals.kcal, "kcal")} · ${amount(total.protein, goals.protein, "g protein")}${missing}`;
}

type Choice = readonly [value: string, label: string];

function selectField(id: string, label: string, choices: readonly Choice[], chosen: string): string {
  const options = choices
    .map(([value, text]) => `<option value="${esc(value)}"${value === chosen ? " selected" : ""}>${esc(text)}</option>`)
    .join("");
  return `<label class="field"><span>${esc(label)}</span><select id="${id}" data-role="${id}">${options}</select></label>`;
}

const TIMES: readonly Choice[] = [
  ["", "Any time"],
  ...TIME_LIMITS.map((limit): Choice => [String(limit), timeLimitText(limit)]),
];

const cookText = (days: number) => (days > 1 ? `Cook once, eat for ${days} days` : "Cook every meal fresh");

function dayFields(rule: DayRule): string {
  const meals = mealsOf(rule);
  const meal = (key: "breakfast" | "lunch" | "dinner", label: string) =>
    `<label class="check"><input id="day-${key}" type="checkbox" data-role="day-${key}"${meals.includes(key) ? " checked" : ""}> ${label}</label>`;
  return `<div class="week-day-fields">
      <div class="week-meals" role="group" aria-label="Meals to plan">${meal("breakfast", "Breakfast")}${meal("lunch", "Lunch")}${meal("dinner", "Dinner")}</div>
      <div class="week-fields">
        ${selectField("day-time", "Time to cook", TIMES, String(rule.maxMinutes ?? ""))}
        ${selectField(
          "day-food",
          "Food",
          [
            ["", "Anything"],
            ["vegetarian", "Vegetarian"],
            ["meat-or-fish", "With meat or fish"],
          ],
          rule.food ?? "",
        )}
        <label class="field"><span>Servings</span><input id="day-servings" type="number" min="0.1" max="50" step="any" placeholder="As usual" value="${rule.servings ?? ""}" data-role="day-servings"></label>
      </div>
      <button type="button" class="btn sm" data-action="day-copy">Use these for every day</button>
    </div>`;
}

/** Everything that shapes the week: how the person cooks and each day's settings (kept), and choices for this week. */
function settingsPanel(view: PlanPageView & { status: "ready" }): string {
  const { options, cuisines, dayRules, openDay } = view;
  const days = WEEKDAYS.map(({ key, name }) => {
    const rule = dayRules[key];
    const open = key === openDay;
    return `<li><button type="button" class="week-day-row" data-action="week-day" data-day="${key}" aria-expanded="${open}"><b>${name}</b><span class="${rule ? "" : "muted"}">${esc(dayRuleText(rule))}</span><span aria-hidden="true">${open ? "▴" : "▾"}</span></button>${open ? dayFields(rule ?? {}) : ""}</li>`;
  }).join("");
  const cooking = Array.from(
    { length: MAX_COOK_DAYS },
    (_, index): Choice => [String(index + 1), index ? `Once for ${index + 1} days` : "Fresh every meal"],
  );
  return `<section class="panel week-panel" id="plan-settings" aria-label="Settings">
    <h2>Every week</h2>
    <div class="week-fields week-cooking">
      ${selectField("cook-days", "How you cook", cooking, String(view.cookDays))}
      <label class="field"><span>Servings</span><input id="week-servings" type="number" min="0.1" max="50" step="any" value="${view.servings}" data-role="week-servings"></label>
    </div>
    ${view.cookDays === MAX_COOK_DAYS ? `<p class="note">Cooked food generally keeps 3 to 4 days in the fridge (USDA), so ${MAX_COOK_DAYS} days is the longest.</p>` : ""}
    <p class="note">Tap a day to add breakfast or lunch, or to set its time, food or servings.</p>
    <ul class="week-days">${days}</ul>
    <h2>Just this week</h2>
    <div class="week-fields">
      ${selectField(
        "week-from",
        "Recipes from",
        [
          ["both", "Saved and new"],
          ["saved", "Only saved"],
          ["new", "Only new"],
        ],
        options.from,
      )}
      ${selectField("week-cuisine", "Cuisine", [["", "Any cuisine"], ...cuisines.map((name): Choice => [name, name])], options.cuisine)}
      ${selectField("week-time", "Time to cook", TIMES, String(options.maxMinutes ?? ""))}
    </div>
    <label class="check"><input id="week-pantry" type="checkbox" data-role="week-pantry"${options.usePantry ? " checked" : ""}> Use what I have in my pantry</label>
    ${options.maxMinutes ? `<p class="note">Times are added up from the steps. Recipes whose steps don't give enough times are left out.</p>` : ""}
    ${options.cuisine ? `<p class="note">Recipes that don't say their cuisine are left out.</p>` : ""}
    <p class="note">Your allergies, diets and the foods you don't like always count. <a href="#/profile">Change them</a></p>
    <button type="button" class="btn" data-action="plan-settings">Done</button>
  </section>`;
}

/** Why some meals are empty, naming the saved recipes that were passed over, so the person knows what to change. */
function emptyNote(week: WeekPlan): string {
  if (!week.empty) return "";
  const reasons = [
    week.notMeals ? `${plural(week.notMeals, "saved recipe")} not filed as a meal by the source` : "",
    week.offProfile
      ? `${plural(week.offProfile, "saved recipe")} that ${week.offProfile === 1 ? "doesn't" : "don't"} fit your profile`
      : "",
  ].filter(Boolean);
  return `<p class="note" role="status">${plural(week.empty, "meal")} ${week.empty === 1 ? "is" : "are"} still empty, because no other recipe fits.${reasons.length ? ` Left out: ${reasons.join(" and ")}.` : ""} Try changing the settings.</p>`;
}

const amountHtml = (item: NewShoppingItem) => {
  const amount = stockAmount(item);
  return `${esc(item.name)}${amount ? ` <span class="pantry-amount">${esc(amount)}</span>` : ""}`;
};

/** How much of the suggested week is at home, with the full list folded until it is asked for. */
function needsHtml(shopping: WeekShopping, open: boolean): string {
  const { items, have } = shopping;
  const needed = items.length + have.length;
  if (!needed) return "";
  const lists = `<div id="week-needs">
      ${items.length ? `<h3>To buy (${items.length})</h3><ul class="week-buy">${items.map((item) => `<li>${amountHtml(item)}</li>`).join("")}</ul>` : ""}
      ${have.length ? `<h3>You have (${have.length})</h3><p>${esc(have.join(", "))}</p>` : ""}
    </div>`;
  return `<section class="panel"><h2>Ingredients for the week</h2>
    ${haveBar(have.length, needed, `${have.length} of ${needed} at home`)}
    <p><button type="button" class="link-btn" data-action="week-needs" aria-expanded="${open}">${open ? "Hide the list ▴" : "See the list ▾"}</button></p>
    ${open ? lists : ""}
    <p class="note">Once you plan these meals, you choose what goes on your shopping list.</p></section>`;
}

/** The week in a few words, above its settings: "Cook once, eat for 2 days · 2 servings of each meal". */
const summaryText = (view: PlanBase) => `${cookText(view.cookDays)} · ${plural(view.servings, "serving")} of each meal`;

const optionsChanged = (options: WeekOptions) =>
  (Object.keys(DEFAULT_WEEK_OPTIONS) as (keyof WeekOptions)[]).some(
    (key) => options[key] !== DEFAULT_WEEK_OPTIONS[key],
  );

/** Step one: the suggested meals, day by day. */
export function planPage(view: PlanPageView): string {
  const page = (body: string) => `${header("calendar")}<main class="page week-plan">
    ${pageHead({
      title: "Plan my week",
      subtitle: `${esc(view.weekLabel)}. Nothing is saved until you plan it.`,
      back: { href: "#/calendar", label: "Calendar" },
    })}${body}</main>`;
  if (view.status === "loading") return page(`<p class="status" role="status">Picking your meals…</p>`);
  if (view.status === "failed") {
    return page(
      `<p class="notice error" role="alert">The food data couldn't be loaded, so meals can't be picked. Check your connection and reload the page.</p>`,
    );
  }
  const { week, dayName } = view;
  const picked = week.meals.filter((meal) => meal.kind === "recipe" || meal.kind === "again").length;
  const dates = [...new Set(week.meals.map((meal) => meal.date))];
  const days = dates
    .map((date) => {
      const total = week.totals.find((day) => day.date === date);
      const meals = week.meals
        .filter((meal) => meal.date === date)
        .map(
          (meal) =>
            `<div class="week-meal"><span class="week-when">${mealTimeLabel(meal.meal)}</span><div class="week-night">${mealHtml(meal, dayName)}</div></div>`,
        )
        .join("");
      return `<li class="panel week-date"><h2>${esc(dayName(date))}</h2>${meals}${total ? `<p class="note week-total">${esc(totalText(total, view.goals))}</p>` : ""}</li>`;
    })
    .join("");
  const nothing = week.meals.every((meal) => meal.kind === "taken" || meal.kind === "skipped");
  const repeats = week.repeats.length
    ? `<p class="note" role="status">Some meals close together have ${esc(joinWords(week.repeats))}, because not enough other recipes fit.</p>`
    : "";
  return page(`<div class="week-summary"><p>${esc(summaryText(view))}${optionsChanged(view.options) ? " · with this week's choices" : ""}</p>
      <button type="button" class="btn sm" data-action="plan-settings" aria-expanded="${view.settingsOpen}">Settings ${view.settingsOpen ? "▴" : "▾"}</button></div>
    ${view.settingsOpen ? settingsPanel(view) : ""}
    ${view.newUnavailable ? `<p class="notice" role="status">New recipes couldn't be loaded, so this week uses only your saved ones. Check your connection and try again.</p>` : ""}
    ${nothing ? `<p class="notice" role="status">There is nothing left to plan this week. To change a meal, open its day on the <a href="#/calendar/${esc(view.start)}">Calendar</a>.</p>` : ""}
    <ol class="week-dates">${days}</ol>
    ${repeats}${emptyNote(week)}
    ${picked ? needsHtml(view.shopping, view.needsOpen) : ""}
    <div class="week-foot">${picked ? `<button type="button" class="btn primary" data-action="week-accept">Plan ${picked === 1 ? "this meal" : `these ${picked} meals`}</button>` : ""}<button type="button" class="btn" data-action="week-cancel">Cancel</button></div>`);
}

const buyRow = (item: NewShoppingItem, ticked: boolean) =>
  `<li><label class="check"><input type="checkbox" data-role="week-buy" data-key="${esc(shoppingKey(item))}"${ticked ? " checked" : ""}> <span>${amountHtml(item)}</span></label></li>`;

/** Step two: what the planned meals need from the shop, each thing with a tick, and what is at home already. */
export function planShoppingPage(view: {
  weekLabel: string;
  calendarHref: string;
  planned: number;
  shopping: WeekShopping;
}): string {
  const { items, have, unticked, haveOpen, wholeRecipes, skipped, onList } = view.shopping;
  const page = (body: string) => `${header("calendar")}<main class="page week-plan">
    ${pageHead({
      title: "Shop for the week",
      subtitle: `${plural(view.planned, "planned meal")}, ${esc(view.weekLabel)}`,
      back: { href: view.calendarHref, label: "Calendar" },
    })}${body}</main>`;
  const needed = items.length + have.length;
  if (!needed) {
    return page(
      `<section class="panel">${emptyState({
        art: "shopping",
        title: "Nothing to shop for",
        text: "Plan some meals for this week, and what they need shows up here.",
        action: `<a class="btn primary" href="#/plan">Plan my week</a>`,
        size: "small",
      })}</section>`,
    );
  }
  const chosen = items.filter((item) => !unticked.has(shoppingKey(item))).length;
  const notes = [
    wholeRecipes.length
      ? `Amounts for ${wholeRecipes.join(", ")} are for the whole recipe, because it isn't stated how many it serves.`
      : "",
    skipped.length ? `Left out: ${skipped.join(", ")}.` : "",
  ].filter(Boolean);
  const buy = items.length
    ? `<h2>To buy (${items.length})</h2><p class="note">Untick anything you don't need.</p>
      <ul class="week-buy">${items.map((item) => buyRow(item, !unticked.has(shoppingKey(item)))).join("")}</ul>`
    : `<p class="shop-have-all">You have everything for these meals.</p>`;
  return page(`<section class="panel">
      ${haveBar(have.length, needed, `${have.length} of ${needed} ingredients at home`)}
      ${buy}
      ${have.length ? `<p><button type="button" class="link-btn" data-action="week-have" aria-expanded="${haveOpen}">You have (${have.length}) ${haveOpen ? "▴" : "▾"}</button></p>${haveOpen ? `<p>${esc(have.join(", "))}</p>` : ""}` : ""}
      ${notes.map((note) => `<p class="note">${esc(note)}</p>`).join("")}
      ${onList ? `<p class="note" role="status">This week's items are already on your shopping list.</p>` : ""}
    </section>
    <div class="actions">${items.length ? `<button type="button" class="btn primary" data-action="shop-week"${chosen ? "" : " disabled"}>Add ${plural(chosen, "item")} to my shopping list</button>` : ""}<a class="btn" href="${view.calendarHref}">See my calendar</a></div>`);
}
